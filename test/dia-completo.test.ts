import { describe, expect, it } from 'vitest'
import { negocioListo } from './helpers.js'

/**
 * Procesos completos: un día de trabajo y luego se cuadra TODO
 * (existencias, corte de caja, reportes, fiado, flujo de efectivo, panel, bitácora).
 * No basta con que una pantalla abra: cada operación tiene que llegar a todos los lugares donde cuenta.
 */
describe('un día completo cuadra en todos lados', () => {
  it('abarrotes: compra, ventas en 3 formas de pago, fiado y abono, cancelación, merma, gasto y retiro', async () => {
    const { s, o, T, product, buy, sell, stock } = await negocioListo()
    const coca = await product({ name: 'Coca 600', unit: 'pieza', price: 2000, minStock: 5 })
    const frijol = await product({ name: 'Frijol', unit: 'kg', price: 3800 })
    // Se abre la caja con $500. Una compra de $568 «pagada de la caja» no cabe: se rechaza y no entra nada.
    const sh = (await s.call('POST', '/shifts/open', { token: T, body: { openingFloat: 50000 } })).json.shift
    const sinEfectivo = await buy([{ productId: coca.id, quantity: 24, cost: 28800 }, { productId: frijol.id, quantity: 10, cost: 28000 }], { paidFromCash: true })
    expect(sinEfectivo.status).toBe(400)
    expect(sinEfectivo.json.error.code).toBe('efectivo_insuficiente')
    expect(await stock(coca.id)).toBe(0)
    // Gasto de la caja mayor al efectivo: también se rechaza.
    expect((await s.call('POST', '/expenses', { token: T, body: { concept: 'Refri', amount: 60000, kind: 'variable', method: 'efectivo', fromCash: true } })).json.error.code).toBe('efectivo_insuficiente')
    // Depósito de $500 más y ahora sí alcanza.
    expect((await s.call('POST', `/shifts/${sh.id}/movements`, { token: T, body: { type: 'deposito', amount: 50000, reason: 'Fondo extra' } })).status).toBeLessThan(300)
    expect((await buy([{ productId: coca.id, quantity: 24, cost: 28800 }, { productId: frijol.id, quantity: 10, cost: 28000 }], { paidFromCash: true })).status).toBe(201)
    expect(await stock(coca.id)).toBe(24)

    const cli = (await s.call('POST', '/customers', { token: T, body: { name: 'Doña Mari', phone: '9611112233' } })).json.customer
    await s.call('PUT', `/customers/${cli.id}/credit-limit`, { token: T, body: { limit: 100000 } })

    const v1 = (await sell([{ productId: coca.id, quantity: 5 }, { productId: frijol.id, quantity: 1.5 }])).json.sale // efectivo 100 + 57 = 157
    const v2 = (await sell([{ productId: coca.id, quantity: 2 }], { paymentMethod: 'transferencia' })).json.sale // 40
    const v3 = (await sell([{ productId: coca.id, quantity: 3 }], { paymentMethod: 'fiado', customerId: cli.id })).json.sale // 60 fiado
    const v4 = (await sell([{ productId: coca.id, quantity: 2 }])).json.sale // 40 efectivo, se cancela
    expect([v1.total, v2.total, v3.total, v4.total]).toEqual([15700, 4000, 6000, 4000])
    expect((await s.call('POST', `/sales/${v4.id}/cancel`, { token: T, body: { reason: 'Se cobró dos veces', authCode: '4321' } })).status).toBe(200)

    // Abono de fiado en efectivo, merma, gasto pagado de la caja y retiro.
    expect((await s.call('POST', `/customers/${cli.id}/credit-payments`, { token: T, body: { amount: 2500, method: 'efectivo' } })).status).toBeLessThan(300)
    expect((await s.call('POST', '/inventory/waste', { token: T, body: { productId: coca.id, quantity: 1, reason: 'Se reventó' } })).status).toBeLessThan(300)
    expect((await s.call('POST', '/expenses', { token: T, body: { concept: 'Bolsas', amount: 3000, kind: 'variable', method: 'efectivo', fromCash: true } })).status).toBeLessThan(300)
    expect((await s.call('POST', `/shifts/${sh.id}/movements`, { token: T, body: { type: 'retiro', amount: 10000, reason: 'Pago de luz' } })).status).toBeLessThan(300)

    // 1) Existencias: 24 − 5 − 2 − 3 − (2 cancelada, regresa) − 1 merma = 13; frijol 10 − 1.5 = 8.5
    expect(await stock(coca.id)).toBe(13)
    expect(await stock(frijol.id)).toBeCloseTo(8.5)

    // 2) Corte: fondo 500 + depósito 500 − compra 568 + efectivo 157 + abono 25 − gasto 30 − retiro 100 = 484
    const tot = (await s.call('GET', `/shifts/${sh.id}`, { token: T })).json
    const t = tot.totals ?? tot.shift?.totals ?? tot
    const expected = 50000 + 50000 - 56800 + 15700 + 2500 - 3000 - 10000
    expect(t.cashSales).toBe(15700)
    expect(t.transferSales).toBe(4000)
    expect(t.creditSales).toBe(6000)
    expect(t.cancelled).toBe(1)
    expect(t.expectedCash).toBe(expected)

    // 3) Fiado: 60 − 25 = 35 y aparece en cuentas por cobrar.
    expect((await s.call('GET', `/customers/${cli.id}/credit`, { token: T })).json.balance).toBe(3500)
    expect((await s.call('GET', '/receivables', { token: T })).json.total).toBe(3500)

    // 4) Reporte del día: ventas sin la cancelada; costo de lo vendido coherente con las compras.
    const sum = (await s.call('GET', '/reports/summary', { token: T })).json
    expect(sum.sales.total).toBe(15700 + 4000 + 6000)
    expect(sum.cancelled).toBe(1)
    const costCoca = 1200 // 288/24
    const costFrijol = 2800 // 280/10 por kg
    expect(sum.costOfSales).toBe(10 * costCoca + 1.5 * costFrijol)
    expect(sum.expenses).toBe(3000)
    expect(sum.waste).toBe(costCoca)

    // 5) Panel: lo que de verdad entró por forma de pago (el fiado no es dinero hasta que se abona).
    const real = (await s.call('GET', '/dashboard/panel', { token: T })).json.real
    expect(real).toMatchObject({ efectivo: 15700, transferencia: 4000, abonos: 2500, fiado: 6000 })

    // 6) Libro de dinero: entradas = ventas cobradas + cobranza + depósito; salidas = compra + gasto + retiro (sin contar doble).
    const lg = (await s.call('GET', '/accounting/ledger', { token: T })).json
    expect(lg.totalIn).toBe(15700 + 4000 + 2500 + 50000)
    expect(lg.totalOut).toBe(56800 + 3000 + 10000)

    // 7) Bitácora: la cancelación quedó con motivo y con quién autorizó.
    const log = (await s.call('GET', '/audit', { token: T })).json.entries
    expect(log.find((e: any) => e.action === 'venta.cancelacion')).toMatchObject({ reason: 'Se cobró dos veces' })

    // 8) Corte Z con el efectivo contado: cuadra exacto (diferencia 0).
    const z = await s.call('POST', `/shifts/${sh.id}/close`, { token: T, body: { countedCash: expected } })
    expect(z.status).toBe(200)
    expect(z.json.difference).toBe(0)
    // Después del corte no se puede cancelar una venta de ese turno.
    expect((await s.call('POST', `/sales/${v1.id}/cancel`, { token: T, body: { reason: 'tarde', authCode: '4321' } })).json.error.code).toBe('turno_cerrado')
    void o
  })
})

describe('un día completo: barbería', () => {
  it('barbería: servicios con comisión, propinas en efectivo y tarjeta, producto, cancelación; todo cuadra', async () => {
    const { s, o, T, product, buy, sell, stock, open } = await negocioListo()
    s.setGiro('barberia')
    const juan = await s.createStaff(T, o.business.code, 'juan', 'barbero')
    const luis = await s.createStaff(T, o.business.code, 'luis', 'barbero')
    const corte = (await s.call('POST', '/services', { token: T, body: { name: 'Corte', price: 15000, durationMin: 30 } })).json.service
    const cera = await product({ name: 'Cera', unit: 'pieza', price: 18000 })
    await buy([{ productId: cera.id, quantity: 10, cost: 90000 }])
    await s.call('PUT', '/commission-rules', { token: T, body: { rules: [{ targetType: 'all', rateBp: 4000 }] } })
    const sh = (await open(20000)).json.shift

    const a = (await sell([{ serviceId: corte.id, quantity: 1, staffId: juan.id }], { tips: [{ staffId: juan.id, amount: 3000 }] })).json.sale // efectivo 150 + propina 30
    const b = (await sell([{ serviceId: corte.id, quantity: 1, staffId: luis.id }, { productId: cera.id, quantity: 1, staffId: luis.id }], { paymentMethod: 'tarjeta', tips: [{ staffId: luis.id, amount: 2000, method: 'tarjeta' }] })).json.sale
    const c = (await sell([{ serviceId: corte.id, quantity: 1, staffId: juan.id }])).json.sale
    expect([a.total, b.total, c.total]).toEqual([15000, 33000, 15000])
    await s.call('POST', `/sales/${c.id}/cancel`, { token: T, body: { reason: 'No se hizo', authCode: '4321' } })

    expect(await stock(cera.id)).toBe(9)
    // Ingreso del negocio: sin propinas y sin la cancelada.
    const sum = (await s.call('GET', '/reports/summary', { token: T })).json
    expect(sum.sales.total).toBe(15000 + 33000)
    // Comisiones: 40% de 150 (Juan) y 40% de 330 (Luis); la cancelada no cuenta.
    const com = (await s.call('GET', '/reports/commissions', { token: T })).json.staff
    const by = Object.fromEntries(com.map((x: any) => [x.name, x]))
    expect(by.juan).toMatchObject({ commission: 6000, tips: 3000, tipsCash: 3000 })
    expect(by.luis).toMatchObject({ commission: 13200, tips: 2000, tipsCash: 0 })
    // Caja: fondo 200 + corte en efectivo 150 + propina en efectivo 30 (se le entrega al barbero desde la caja).
    const t = (await s.call('GET', `/shifts/${sh.id}`, { token: T })).json.totals
    expect(t.cashSales).toBe(15000)
    expect(t.expectedCash).toBe(20000 + 15000 + 3000)
    const z = await s.call('POST', `/shifts/${sh.id}/close`, { token: T, body: { countedCash: 38000 } })
    expect(z.json.difference).toBe(0)
  })
})

describe('cancelar cuando el efectivo ya salió', () => {
  it('no deja la caja esperando dinero negativo; una venta por transferencia sí se cancela', async () => {
    const { s, T, product, buy, sell, open } = await negocioListo()
    const p = await product({ name: 'Garrafón', unit: 'pieza', price: 5000 })
    await buy([{ productId: p.id, quantity: 10, cost: 20000 }])
    const sh = (await open(0)).json.shift
    const v = (await sell([{ productId: p.id, quantity: 2 }])).json.sale // 100 efectivo
    const tr = (await sell([{ productId: p.id, quantity: 1 }], { paymentMethod: 'transferencia' })).json.sale
    await s.call('POST', `/shifts/${sh.id}/movements`, { token: T, body: { type: 'retiro', amount: 10000, reason: 'Al banco' } })
    const r = await s.call('POST', `/sales/${v.id}/cancel`, { token: T, body: { reason: 'Error de cobro', authCode: '4321' } })
    expect(r.json.error.code).toBe('efectivo_insuficiente')
    expect((await s.call('GET', `/sales/${v.id}`, { token: T })).json.sale.status).toBe('completada') // no cambió nada
    expect((await s.call('POST', `/sales/${tr.id}/cancel`, { token: T, body: { reason: 'Error de cobro', authCode: '4321' } })).status).toBe(200)
    // Con un depósito ya se puede.
    await s.call('POST', `/shifts/${sh.id}/movements`, { token: T, body: { type: 'deposito', amount: 10000, reason: 'Regreso del banco' } })
    expect((await s.call('POST', `/sales/${v.id}/cancel`, { token: T, body: { reason: 'Error de cobro', authCode: '4321' } })).status).toBe(200)
    expect((await s.call('GET', `/shifts/${sh.id}`, { token: T })).json.totals.expectedCash).toBe(0)
  })
})

describe('corregir un gasto capturado por error', () => {
  it('se anula con motivo (no se borra); el dinero regresa a la caja; sale de reportes; empleado necesita código; caja con corte no', async () => {
    const { s, o, T, open } = await negocioListo()
    const sh = (await open(50000)).json.shift
    const g = (await s.call('POST', '/expenses', { token: T, body: { concept: 'Garrafones', amount: 8000, kind: 'variable', method: 'efectivo', fromCash: true } })).json
    const g2 = (await s.call('POST', '/expenses', { token: T, body: { concept: 'Internet', amount: 50000, kind: 'fijo', method: 'transferencia' } })).json
    expect((await s.call('GET', `/shifts/${sh.id}`, { token: T })).json.totals.expectedCash).toBe(42000)
    const cajero = await s.createStaff(T, o.business.code, 'caja1', 'encargado')
    await s.call('POST', '/auth/change-password', { token: cajero.token, body: { currentPassword: 'inicial123', newPassword: 'nueva12345' } })
    const sinCodigo = await s.call('POST', `/expenses/${g.id}/void`, { token: cajero.token, body: { reason: 'Se capturó dos veces' } })
    expect(sinCodigo.status).toBeGreaterThanOrEqual(400)
    expect((await s.call('POST', `/expenses/${g.id}/void`, { token: T, body: { reason: 'Se capturó dos veces' } })).status).toBe(200)
    expect((await s.call('POST', `/expenses/${g.id}/void`, { token: T, body: { reason: 'otra vez' } })).json.error.code).toBe('ya_anulado')
    expect((await s.call('GET', `/shifts/${sh.id}`, { token: T })).json.totals.expectedCash).toBe(50000)
    const sum = (await s.call('GET', '/reports/summary', { token: T })).json
    expect(sum.expenses).toBe(50000)
    const lg = (await s.call('GET', '/accounting/ledger', { token: T })).json
    expect(lg.totalOut).toBe(50000)
    const list = (await s.call('GET', '/expenses', { token: T })).json.expenses
    expect(list.find((e: any) => e.id === g.id)).toMatchObject({ voidReason: 'Se capturó dos veces' })
    expect((await s.call('GET', '/audit', { token: T })).json.entries.some((e: any) => e.action === 'gasto.anulado')).toBe(true)
    // Un gasto de una caja que ya tiene corte no se anula.
    const g3 = (await s.call('POST', '/expenses', { token: T, body: { concept: 'Hielo', amount: 3000, kind: 'variable', method: 'efectivo', fromCash: true } })).json
    await s.call('POST', `/shifts/${sh.id}/close`, { token: T, body: { countedCash: 47000 } })
    expect((await s.call('POST', `/expenses/${g3.id}/void`, { token: T, body: { reason: 'Error' } })).json.error.code).toBe('turno_cerrado')
    void g2
  })
})

describe('fiado: corregir un abono y saldo a favor', () => {
  it('anular un abono: la deuda vuelve, el dinero sale de la caja, el cobro sale de reportes; una sola vez', async () => {
    const { s, o, T, product, buy, sell, open } = await negocioListo()
    const p = await product({ name: 'Arroz', unit: 'pieza', price: 3000 })
    await buy([{ productId: p.id, quantity: 10, cost: 15000 }])
    const sh = (await open(10000)).json.shift
    const cli = (await s.call('POST', '/customers', { token: T, body: { name: 'Don Pepe' } })).json.customer
    await s.call('PUT', `/customers/${cli.id}/credit-limit`, { token: T, body: { limit: 50000 } })
    await sell([{ productId: p.id, quantity: 3 }], { paymentMethod: 'fiado', customerId: cli.id })
    await s.call('POST', `/customers/${cli.id}/credit-payments`, { token: T, body: { amount: 5000, method: 'efectivo' } })
    const ab = (await s.call('GET', `/customers/${cli.id}/credit`, { token: T })).json.ledger.find((l: any) => l.kind === 'abono')
    const enc = await s.createStaff(T, o.business.code, 'enc', 'encargado')
    await s.call('POST', '/auth/change-password', { token: enc.token, body: { currentPassword: 'inicial123', newPassword: 'nueva12345' } })
    expect((await s.call('POST', `/credit-ledger/${ab.id}/void`, { token: enc.token, body: { reason: 'Se capturó dos veces' } })).json.error.code).toBe('codigo_requerido')
    const r = await s.call('POST', `/credit-ledger/${ab.id}/void`, { token: enc.token, body: { reason: 'Se capturó dos veces', authCode: '4321' } })
    expect(r.json.balance).toBe(9000)
    expect((await s.call('POST', `/credit-ledger/${ab.id}/void`, { token: T, body: { reason: 'otra' } })).json.error.code).toBe('ya_anulado')
    expect((await s.call('GET', `/shifts/${sh.id}`, { token: T })).json.totals.expectedCash).toBe(10000)
    const cf = (await s.call('GET', '/accounting/cash-flow', { token: T })).json
    expect(cf.inflows.filter((x: any) => x.category === 'cobranza').reduce((a: number, x: any) => a + x.amount, 0)).toBe(0)
    expect((await s.call('GET', '/dashboard/panel', { token: T })).json.real.abonos).toBe(0)
    const led = (await s.call('GET', `/customers/${cli.id}/credit`, { token: T })).json.ledger
    expect(led.find((l: any) => l.id === ab.id).voided).toBe(1)
    expect((await s.call('GET', '/audit', { token: T })).json.entries.some((e: any) => e.action === 'fiado.abono_anulado')).toBe(true)
  })

  it('devolución como saldo a favor no cuenta como dinero cobrado', async () => {
    const { s, T, product, buy, sell, open } = await negocioListo()
    s.setGiro('ferreteria')
    const p = await product({ name: 'Martillo', unit: 'pieza', price: 20000 })
    await buy([{ productId: p.id, quantity: 5, cost: 50000 }])
    await open(0)
    const cli = (await s.call('POST', '/customers', { token: T, body: { name: 'Taller Ruiz' } })).json.customer
    const v = (await sell([{ productId: p.id, quantity: 1 }], { customerId: cli.id, paymentMethod: 'transferencia' })).json.sale
    const saleItemId = (s.db.prepare('SELECT id FROM sale_items WHERE sale_id = ?').get(v.id) as any).id
    expect((await s.call('POST', '/returns', { token: T, body: { saleId: v.id, items: [{ saleItemId, quantity: 1 }], refundMethod: 'saldo', reason: 'Cambio por otro', authCode: '4321' } })).status).toBe(201)
    const cf = (await s.call('GET', '/accounting/cash-flow', { token: T })).json
    expect(cf.inflows.filter((x: any) => x.category === 'cobranza')).toHaveLength(0)
    expect((await s.call('GET', '/dashboard/panel', { token: T })).json.real.abonos).toBe(0)
    expect((await s.call('GET', '/accounting/ledger', { token: T })).json.totalIn).toBe(20000)
  })
})
