import { describe, expect, it } from 'vitest'
import { negocioListo } from './helpers.js'

describe('avance de la rifa y bono por membresía (Barbería Fénix)', () => {
  it('agrupa quién cumplió cada meta, quién está por llegar y quién falta para la meta final', async () => {
    const { s, T, open } = await negocioListo()
    s.setGiro('barberia')
    await s.call('PUT', '/modules', { token: T, body: { active: ['fidelidad', 'membresias'] } })
    await s.call('PUT', '/loyalty', { token: T, body: { unit: 'sellos', earnBy: 'venta', earnPoints: 1, scope: 'todos', dailyCap: 20 } })
    expect((await s.call('GET', '/campaigns-progress', { token: T })).json.campaign).toBeNull()
    await s.call('POST', '/campaigns', { token: T, body: { name: 'Rifa', prizes: [
      { name: 'Facial', goal: 5, quantity: 2, tiebreak: 'ninguno' }, { name: 'Perfume', goal: 10, quantity: 1, tiebreak: 'ninguno' }] } })
    await open(0)
    const corte = (await s.call('POST', '/services', { token: T, body: { name: 'Corte', price: 15000, durationMin: 30 } })).json.service
    const cli = async (name: string) => (await s.call('POST', '/customers', { token: T, body: { name } })).json.customer
    const sellos = async (c: any, n: number) => { for (let i = 0; i < n; i++) await s.call('POST', '/sales', { token: T, body: { id: s.uuid(), paymentMethod: 'efectivo', customerId: c.id, items: [{ serviceId: corte.id, quantity: 1 }] } }) }
    const ana = await cli('Ana López Ruiz'), beto = await cli('Beto'), caro = await cli('Caro'), dani = await cli('Dani')
    await sellos(ana, 6); await sellos(beto, 4); await sellos(caro, 9); await sellos(dani, 1)
    const r = (await s.call('GET', '/campaigns-progress', { token: T })).json
    expect(r.finalGoal).toBe(10)
    const l5 = r.levels.find((l: any) => l.goal === 5)
    expect(l5.done.map((x: any) => x.name)).toEqual(['Caro', 'Ana López Ruiz'])
    expect(l5.done[1].short).toBe('Ana L.')
    expect(l5.almost.map((x: any) => x.name)).toEqual(['Beto'])
    expect(r.levels.find((l: any) => l.goal === 10).almost.map((x: any) => x.name)).toEqual(['Caro'])
    expect(r.toFinal.map((x: any) => [x.name, x.missing])).toEqual([['Caro', 1], ['Ana López Ruiz', 4], ['Beto', 6], ['Dani', 9]])
  })

  it('la membresía suma sellos extra solo si el dueño lo configura; respeta el tope y se revierte al cancelar', async () => {
    const { s, T, open } = await negocioListo()
    s.setGiro('barberia')
    await s.call('PUT', '/modules', { token: T, body: { active: ['fidelidad', 'membresias'] } })
    await s.call('PUT', '/loyalty', { token: T, body: { unit: 'sellos', earnBy: 'venta', earnPoints: 1, scope: 'todos', dailyCap: 3 } })
    await open(0)
    const corte = (await s.call('POST', '/services', { token: T, body: { name: 'Corte', price: 15000, durationMin: 30 } })).json.service
    const c = (await s.call('POST', '/customers', { token: T, body: { name: 'Eli' } })).json.customer
    const plan = (await s.call('POST', '/membership-plans', { token: T, body: { name: 'Gold', usesPerPeriod: 4, period: 'mes', price: 40000 } })).json.id
    await s.call('POST', `/customers/${c.id}/memberships`, { token: T, body: { planId: plan } })
    const venta = () => s.call('POST', '/sales', { token: T, body: { id: s.uuid(), paymentMethod: 'efectivo', customerId: c.id, items: [{ serviceId: corte.id, quantity: 1 }] } })
    const bal = async () => (await s.call('GET', `/public/loyalty/${c.code}`)).json.balance
    await venta(); expect(await bal()).toBe(1) // sin configurar: nada cambia
    expect((await s.call('PUT', '/settings', { token: T, body: { sellosPorMembresia: { [plan]: 1 } } })).status).toBe(200)
    const v2 = await venta(); expect(await bal()).toBe(3) // 1 + (1 base + 1 bono)
    await venta(); expect(await bal()).toBe(3) // tope diario 3: ya llevaba 3 hoy, no suma más
    const hist = (await s.call('GET', `/customers/${c.id}/loyalty`, { token: T })).json.ledger
    expect(JSON.stringify(hist)).toContain('membresía Gold')
    const cx = await s.call('POST', `/sales/${v2.json.sale?.id ?? v2.json.id}/cancel`, { token: T, body: { reason: 'prueba', authCode: '4321' } }); expect(cx.status, JSON.stringify(cx.json)).toBe(200)
    expect(await bal()).toBe(1) // se revierte lo de esa venta (base + bono)
  })

  it('por puntaje: al cierre gana quien tenga más faciales/compras aunque llegue después; avisa al dueño; no entrega antes del cierre', async () => {
    const { s, T, open } = await negocioListo()
    s.setGiro('barberia')
    await s.call('PUT', '/modules', { token: T, body: { active: ['fidelidad'] } })
    await s.call('PUT', '/loyalty', { token: T, body: { unit: 'sellos', earnBy: 'venta', earnPoints: 1, scope: 'todos', dailyCap: 20 } })
    expect((await s.call('PUT', '/settings', { token: T, body: { rifaModo: 'puntaje' } })).status).toBe(200)
    const camp = (await s.call('POST', '/campaigns', { token: T, body: { name: 'Rifa', endDate: '2027-02-13', prizes: [{ name: 'Perfume', goal: 3, quantity: 2, tiebreak: 'faciales' }] } })).json.campaign
    await open(0)
    const corte = (await s.call('POST', '/services', { token: T, body: { name: 'Corte', price: 15000, durationMin: 30 } })).json.service
    const facial = (await s.call('POST', '/services', { token: T, body: { name: 'Facial', price: 20000, durationMin: 30 } })).json.service
    const cli = async (name: string) => (await s.call('POST', '/customers', { token: T, body: { name } })).json.customer
    const venta = (c: any, sv: any) => s.call('POST', '/sales', { token: T, body: { id: s.uuid(), paymentMethod: 'efectivo', customerId: c.id, items: [{ serviceId: sv.id, quantity: 1 }] } })
    const ana = await cli('Ana Pérez'), beto = await cli('Beto Gil'), caro = await cli('Caro Ruiz')
    for (let i = 0; i < 3; i++) await venta(ana, corte) // llega primero, 0 faciales
    for (let i = 0; i < 3; i++) await venta(beto, corte) // 0 faciales
    for (let i = 0; i < 3; i++) await venta(caro, facial) // llega al final pero con 3 faciales
    const avisos = (await s.call('GET', '/notifications', { token: T })).json.items.filter((n: any) => n.kind === 'rifa')
    expect(avisos.map((n: any) => n.title)).toEqual(expect.arrayContaining(['🏆 Ana P. llegó a 3 sellos', '🏆 Caro R. llegó a 3 sellos']))
    expect(avisos.find((n: any) => n.title.startsWith('🏆 Caro')).body).toContain('lugar 1 de 2 (provisional)')
    // Una venta más no repite el aviso.
    await venta(caro, facial)
    expect((await s.call('GET', '/notifications', { token: T })).json.items.filter((n: any) => n.kind === 'rifa').length).toBe(avisos.length)
    const st = (await s.call('GET', '/campaigns', { token: T })).json.campaigns[0]
    expect(st.modo).toBe('puntaje'); expect(st.cerrada).toBe(false)
    expect(st.prizes[0].standings.map((x: any) => [x.name, x.status])).toEqual([['Caro Ruiz', 'ganador'], ['Ana Pérez', 'ganador'], ['Beto Gil', 'en_espera']])
    // Antes del cierre no se entrega.
    const prizeId = st.prizes[0].id
    const early = await s.call('POST', `/campaigns/${camp.id}/prizes/${prizeId}/deliver`, { token: T, body: { customerId: caro.id } })
    expect(early.status).toBe(409); expect(early.json.error.code).toBe('rifa_abierta')
    // Al terminar la rifa ya se puede entregar.
    await s.call('POST', `/campaigns/${camp.id}/end`, { token: T })
    expect((await s.call('POST', `/campaigns/${camp.id}/prizes/${prizeId}/deliver`, { token: T, body: { customerId: caro.id } })).status).toBe(200)
  })
})
