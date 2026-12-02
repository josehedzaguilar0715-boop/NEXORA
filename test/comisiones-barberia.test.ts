import { describe, expect, it } from 'vitest'
import { negocioListo } from './helpers.js'

async function fenix() {
  const n = await negocioListo()
  const { s, o, T } = n
  s.setGiro('barberia')
  const juan = await s.createStaff(T, o.business.code, 'juan', 'barbero')
  const pepe = await s.createStaff(T, o.business.code, 'pepe', 'barbero')
  for (const x of [juan, pepe]) await s.call('POST', '/auth/change-password', { token: x.token, body: { currentPassword: 'inicial123', newPassword: 'nueva12345' } })
  const corte = (await s.call('POST', '/services', { token: T, body: { name: 'Corte', price: 15000 } })).json.service
  const barba = (await s.call('POST', '/services', { token: T, body: { name: 'Barba', price: 8000 } })).json.service
  return { ...n, juan, pepe, corte, barba }
}

describe('barbería: servicios rápidos, comisión sin cuentas y acceso de barberos', () => {
  it('el barbero entra con su usuario y contraseña (sin código de negocio) y ve sus comisiones al instante', async () => {
    const { s, T, o, juan, corte, barba, open } = await fenix()
    // Entra solo con usuario y contraseña.
    const login = await s.call('POST', '/auth/login', { body: { username: 'juan', password: 'nueva12345' } })
    expect(login.status).toBe(200); expect((await s.call('GET', '/auth/me', { token: login.json.token })).json.user.name).toBe('juan')
    const shift = (await open(10000)).json.shift
    await s.call('PUT', '/commission-rules', { token: T, body: { rules: [{ targetType: 'all', rateBp: 4000 }, { staffId: juan.id, targetType: 'all', rateBp: 5000 }] } })
    // En la caja del negocio se cobra un corte y una barba de Juan (50 %) en una sola venta.
    const v = await s.call('POST', '/sales', { token: T, body: { id: s.uuid(), shiftId: shift.id, paymentMethod: 'efectivo', staffId: juan.id, items: [{ serviceId: corte.id, quantity: 1 }, { serviceId: barba.id, quantity: 1 }] } })
    expect(v.status).toBe(201)
    // La comisión sale sola: 50 % de 230.00 = 115.00
    const pend = (await s.call('GET', '/staff-payouts/pending', { token: T })).json.staff
    expect(pend).toEqual([expect.objectContaining({ name: 'juan', commission: 11500, amount: 11500, services: 2 })])
    // El barbero ve de dónde sale cada peso; el dueño también.
    const det = await s.call('GET', `/staff-payouts/pending/${juan.id}/items`, { token: login.json.token })
    expect(det.status).toBe(200)
    expect(det.json.items.map((i: any) => [i.description, i.base, i.rateBp, i.amount]).sort()).toEqual([['Barba', 8000, 5000, 4000], ['Corte', 15000, 5000, 7500]])
    expect((await s.call('GET', `/staff-payouts/pending/${juan.id}/items`, { token: T })).json.items).toHaveLength(2)
    // Pero no puede espiar a un compañero.
    const pepeId = (await s.call('GET', '/staff/sellers', { token: T })).json.staff.find((x: any) => x.name === 'pepe').id
    expect((await s.call('GET', `/staff-payouts/pending/${pepeId}/items`, { token: login.json.token })).status).toBe(403)
    // El barbero solo ve lo suyo en la lista de pendientes.
    expect((await s.call('GET', '/staff-payouts/pending', { token: login.json.token })).json.staff).toHaveLength(1)
    expect(o.business.code).toBeTruthy()
  })

  it('Pepe sin regla propia usa el porcentaje de todos; sin quién atendió no hay comisión; la lista de la caja trae a todos los barberos', async () => {
    const { s, T, pepe, juan, corte, open } = await fenix()
    const shift = (await open(0)).json.shift
    await s.call('PUT', '/commission-rules', { token: T, body: { rules: [{ targetType: 'all', rateBp: 4000 }] } })
    const venta = (extra: object) => s.call('POST', '/sales', { token: T, body: { id: s.uuid(), shiftId: shift.id, paymentMethod: 'efectivo', items: [{ serviceId: corte.id, quantity: 1 }], ...extra } })
    expect((await venta({ staffId: pepe.id })).status).toBe(201)
    expect((await venta({})).status).toBe(201)  // nadie: sin comisión
    const pend = (await s.call('GET', '/staff-payouts/pending', { token: T })).json.staff
    expect(pend).toEqual([expect.objectContaining({ name: 'pepe', commission: 6000, services: 1 })])
    // Aunque nadie esté marcado «atiende citas», la caja ofrece a todos los barberos.
    const sellers = (await s.call('GET', '/staff/sellers', { token: T })).json.staff.map((x: any) => x.id)
    expect(sellers).toEqual(expect.arrayContaining([juan.id, pepe.id]))
  })
})

describe('barbero con permiso de caja (autorizado por el dueño)', () => {
  it('abre su caja, cobra a su nombre, la comisión sale sola, cierra su corte y no ve lo de otros', async () => {
    const { s, T, juan, pepe, corte, barba } = await fenix()
    await s.call('PUT', '/commission-rules', { token: T, body: { rules: [{ targetType: 'all', rateBp: 4000 }] } })
    // Sin permiso, no puede abrir caja.
    expect((await s.call('POST', '/shifts/open', { token: juan.token, body: { openingFloat: 0 } })).status).toBe(403)
    // El dueño le autoriza «Abrir y cerrar caja».
    const perms = ['sell', 'view_commissions', 'open_close_cash']
    expect((await s.call('PATCH', `/users/${juan.id}`, { token: T, body: { permissions: perms } })).status).toBe(200)
    const turno = await s.call('POST', '/shifts/open', { token: juan.token, body: { openingFloat: 20000 } })
    expect(turno.status).toBe(201)
    const sh = turno.json.shift
    const cobra = (token: string, staffId: string, items: object[], method = 'efectivo') => s.call('POST', '/sales', { token, body: { id: s.uuid(), shiftId: sh.id, paymentMethod: method, staffId, items } })
    // Juan cobra un corte y una barba suyos, y un corte de Pepe.
    expect((await cobra(juan.token, juan.id, [{ serviceId: corte.id, quantity: 1 }, { serviceId: barba.id, quantity: 1 }])).status).toBe(201)
    expect((await cobra(juan.token, pepe.id, [{ serviceId: corte.id, quantity: 1 }], 'tarjeta')).status).toBe(201)
    const pend = (await s.call('GET', '/staff-payouts/pending', { token: T })).json.staff
    expect(pend.find((x: any) => x.name === 'juan')).toMatchObject({ commission: 9200, services: 2 })   // 40 % de 230.00
    expect(pend.find((x: any) => x.name === 'pepe')).toMatchObject({ commission: 6000, services: 1 })   // 40 % de 150.00
    // Su Inicio: sus ventas y su caja abierta.
    const mine = (await s.call('GET', '/dashboard/mine', { token: juan.token })).json
    expect(mine.shift).toBeTruthy(); expect(mine.tickets).toBe(2); expect(mine.total).toBe(38000)
    // Cierra su corte: 200 de fondo + 230 en efectivo (lo de tarjeta no entra al cajón).
    const z = await s.call('POST', `/shifts/${sh.id}/close`, { token: juan.token, body: { countedCash: 43000 } })
    expect(z.status).toBe(200); expect(z.json.difference).toBe(0)
    // No puede pagar comisiones ni ver el turno de otro.
    expect((await s.call('POST', '/staff-payouts', { token: juan.token, body: { staffId: juan.id, method: 'efectivo' } })).status).toBe(403)
    const otro = (await s.call('POST', '/shifts/open', { token: T, body: { openingFloat: 0 } })).json.shift
    expect((await s.call('GET', `/shifts/${otro.id}`, { token: juan.token })).status).toBe(403)
  })
})
