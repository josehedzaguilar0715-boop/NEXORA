import type { Hono } from 'hono'
import { createSession } from './auth.js'
import type { Deps, Env, UserRow } from './context.js'
import { businessCode, hashSecret, iso, localDate, newId } from './util.js'

/**
 * Negocios de demostración (uno por giro) con inventario, clientes, ventas y lo propio de cada giro, todo ficticio,
 * para conocer el sistema y capacitar. Se crean gratis y con accesos fáciles. Repetirlo no duplica nada.
 * Se cargan usando la misma API que usa la app, así todo cuadra (inventario, caja, reportes, bitácora).
 */

export const DEMO_PASSWORD = 'demo1234'
export const DEMO_CODE = '1234'
export const DEMOS: { giro: string; label: string; staff: string }[] = [
  { giro: 'abarrotes', label: 'Abarrotes', staff: 'cajero' },
  { giro: 'barberia', label: 'Barbería', staff: 'barbero' },
]
/** Nombres ficticios para los dueños de las demos. */
const OWNER_NAMES = ['Rosa Díaz', 'Jorge Méndez', 'Patricia Luna', 'Carlos Ramírez', 'Daniela Ortiz', 'Mónica Salas', 'Ernesto Vidal', 'Gabriela Ríos', 'Raúl Castillo', 'Lucía Fernández', 'Teresa Gómez', 'Arturo Navarro', 'Silvia Morales']
/** Teléfonos ficticios del dueño de cada demo: 5500000001 … 5500000013. */
export const demoPhone = (giro: string) => `55000000${String(DEMOS.findIndex((d) => d.giro === giro) + 1).padStart(2, '0')}`
export const demoStaffUser = (giro: string) => `demo.${giro}`

export function demoAccess(db: Deps['db']) {
  return DEMOS.map((d) => {
    const owner = db.prepare("SELECT u.business_id FROM users u WHERE u.role = 'owner' AND u.phone = ?").get(demoPhone(d.giro)) as { business_id: string } | undefined
    return { giro: d.giro, label: d.label, created: !!owner, businessId: owner?.business_id ?? null, phone: demoPhone(d.giro), password: DEMO_PASSWORD, staffUser: demoStaffUser(d.giro), staffPassword: DEMO_PASSWORD, code: DEMO_CODE }
  })
}

type Api = (method: string, path: string, body?: unknown) => Promise<any>

/** La app se registra al crearse, para que la carga de demos use la misma API. */
let appRef: Hono<Env> | null = null
export const setDemoApp = (a: Hono<Env>) => void (appRef = a)
export const demoApp = () => { if (!appRef) throw new Error('App no lista'); return appRef }

export async function seedDemo(app: Hono<Env>, deps: Deps, giro: string) {
  const demo = DEMOS.find((d) => d.giro === giro)
  if (!demo) throw new Error('Giro no válido')
  const { db, now } = deps
  const phone = demoPhone(giro)
  if (db.prepare("SELECT 1 FROM users WHERE role = 'owner' AND phone = ?").get(phone)) return { created: false }
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(demoStaffUser(giro))) return { created: false }

  // Negocio, sucursal y dueño (como el alta asistida), gratis y sin cambio de contraseña obligatorio.
  const t = now()
  const bizId = newId(), branchId = newId(), ownerId = newId()
  db.transaction(() => {
    db.prepare("INSERT INTO businesses (id, code, name, phone, trial_days, trial_ends_at, plan, giro, extra_giros, created_at, status, free, force_password_change) VALUES (?,?,?,?,0,?, 'profesional', ?, '[]', ?, 'activo', 1, 0)").run(
      bizId, businessCode(), `Demo · ${demo.label}`, phone, iso(t), giro, iso(t))
    db.prepare('INSERT INTO branches (id, business_id, name, created_at) VALUES (?,?,?,?)').run(branchId, bizId, 'Principal', iso(t))
    db.prepare("INSERT INTO users (id, business_id, branch_id, role, name, phone, phone_verified, password_hash, must_change_password, created_at) VALUES (?,?,?,'owner',?,?,1,?,0,?)").run(ownerId, bizId, branchId, OWNER_NAMES[DEMOS.indexOf(demo) % OWNER_NAMES.length]!, phone, hashSecret(DEMO_PASSWORD), iso(t))
  })()
  const owner = db.prepare('SELECT * FROM users WHERE id = ?').get(ownerId) as UserRow
  const { token } = createSession(deps, owner, { deviceName: 'Carga de demo' })
  const call: Api = async (method, path, body) => {
    const r = await app.request(path, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) })
    const j = (await r.json().catch(() => ({}))) as any
    if (r.status >= 400) throw new Error(`${method} ${path}: ${j?.error?.message ?? r.status}`)
    return j
  }
  await call('PUT', `/users/${ownerId}/auth-code`, { code: DEMO_CODE })
  const staff = (await call('POST', '/users', { name: demo.staff === 'barbero' ? 'Luis Pérez' : 'Karla Méndez', username: demoStaffUser(giro), password: DEMO_PASSWORD, template: demo.staff })).user
  db.prepare('UPDATE users SET must_change_password = 0 WHERE id = ?').run(staff.id)

  const day = (n: number, h = 13) => new Date(Date.parse(`${localDate(new Date(t.getTime() - n * 86_400_000))}T${String(h + 6).padStart(2, '0')}:15:00.000Z`))
  const past = (n: number, h?: number) => { const d = day(n, h); return iso(d > t ? new Date(t.getTime() - 60_000) : d) }
  const ctx = new Ctx(call, past)
  try {
    await SEEDS[giro]!(ctx, { ownerId, staffId: staff.id, t })
    // Gastos fijos para que el plan 50/30/20 y el retiro sugerido tengan números reales.
    await call('POST', '/fixed-expenses', { concept: 'Renta del local', monthlyAmount: 350000 })
    await call('POST', '/fixed-expenses', { concept: 'Luz y agua', monthlyAmount: 90000 })
    await call('PUT', '/reserve-days', { days: 15 })
  } catch (e) {
    // Si algo falla a medias, la demo queda apartada (no se borra nada) y se puede volver a crear.
    db.prepare("UPDATE users SET phone = 'x' || substr(id, 1, 9), username = CASE WHEN username IS NULL THEN NULL ELSE 'x.' || id END, active = 0 WHERE business_id = ?").run(bizId)
    db.prepare("UPDATE businesses SET name = 'Demo fallida (ignorar)', status = 'suspendido' WHERE id = ?").run(bizId)
    throw e
  }
  return { created: true, businessId: bizId }
}

/** Ayudas para cargar el catálogo y las ventas. */
class Ctx {
  constructor(readonly call: Api, readonly past: (n: number, h?: number) => string) {}
  async supplier(name: string, phone: string) { return (await this.call('POST', '/suppliers', { name, phone })).id as string }
  async product(p: Record<string, unknown>) { return (await this.call('POST', '/products', p)).product as { id: string; name: string } }
  async buy(supplierId: string | undefined, items: { productId: string; quantity?: number; packs?: number; cost: number; expiresAt?: string }[]) { return this.call('POST', '/purchases', { payment: 'contado', ...(supplierId ? { supplierId } : {}), items }) }
  async customer(name: string, phone?: string) { return (await this.call('POST', '/customers', { name, ...(phone ? { phone } : {}) })).customer as { id: string } }
  async service(s: Record<string, unknown>) { return (await this.call('POST', '/services', s)).service as { id: string } }
  async open(meal?: string) { await this.call('POST', '/shifts/open', { openingFloat: 50000, ...(meal ? { meal } : {}) }) }
  async sell(items: unknown[], n: number, extra: Record<string, unknown> = {}) {
    return this.call('POST', '/sales', { id: crypto.randomUUID(), paymentMethod: 'efectivo', createdAt: this.past(n, 10 + (n % 7)), items, ...extra })
  }
  /** Ventas de los últimos 6 días para que haya reportes y gráfica. */
  async history(lines: unknown[][]) { for (let n = 6; n >= 0; n--) for (let k = 0; k < lines.length; k++) if ((n + k) % 2 === 0 || n === 0) await this.sell(lines[k]!, n) }
}

type Seed = (c: Ctx, ids: { ownerId: string; staffId: string; t: Date }) => Promise<void>
const futureDate = (t: Date, days: number) => localDate(new Date(t.getTime() + days * 86_400_000))
const atLocal = (t: Date, days: number, hm: string) => new Date(`${futureDate(t, days)}T${hm}:00-06:00`).toISOString()

/** Clientes frecuentes ficticios. */
async function customers(c: Ctx, names: string[]) {
  const out: { id: string }[] = []
  for (let i = 0; i < names.length; i++) out.push(await c.customer(names[i]!, `96300000${String(i + 10).padStart(2, '0')}`))
  return out
}
/** Fiado: límite de crédito y deuda anterior. */
async function fiado(c: Ctx, ids: { id: string }[], debts: number[]) {
  for (let i = 0; i < debts.length; i++) {
    await c.call('PUT', `/customers/${ids[i]!.id}/credit-limit`, { limit: 200000 })
    if (debts[i]) await c.call('POST', `/customers/${ids[i]!.id}/credit-charges`, { amount: debts[i], note: 'Deuda de la libreta (demo)' })
  }
}

const SEEDS: Record<string, Seed> = {
  async abarrotes(c, { t }) {
    const sup = await c.supplier('Distribuidora del Sur', '9631000001')
    const sup2 = await c.supplier('Lácteos La Vaquita', '9631000002')
    const P = [
      await c.product({ name: 'Refresco cola 600 ml', unit: 'pieza', price: 2000, minStock: 12, barcode: '7501000000011' }),
      await c.product({ name: 'Papas fritas 45 g', unit: 'pieza', price: 1800, minStock: 10 }),
      await c.product({ name: 'Leche entera 1 L', unit: 'pieza', price: 2800, minStock: 8, trackExpiry: true }),
      await c.product({ name: 'Huevo', unit: 'kg', price: 4500, minStock: 3 }),
      await c.product({ name: 'Azúcar', unit: 'kg', price: 3200, minStock: 5 }),
      await c.product({ name: 'Frijol negro', unit: 'kg', price: 3800, minStock: 5 }),
      await c.product({ name: 'Aceite 1 L', unit: 'pieza', price: 4500, minStock: 6 }),
      await c.product({ name: 'Jabón de barra', unit: 'pieza', price: 2200, minStock: 6 }),
      await c.product({ name: 'Pan de caja', unit: 'pieza', price: 4900, minStock: 4, trackExpiry: true }),
      await c.product({ name: 'Galletas surtidas', unit: 'pieza', price: 1500, minStock: 10 }),
    ]
    await c.buy(sup, [{ productId: P[0]!.id, quantity: 48, cost: 62400 }, { productId: P[1]!.id, quantity: 30, cost: 33000 }, { productId: P[3]!.id, quantity: 15, cost: 52500 }, { productId: P[4]!.id, quantity: 20, cost: 48000 }, { productId: P[5]!.id, quantity: 15, cost: 42000 }, { productId: P[6]!.id, quantity: 12, cost: 38400 }, { productId: P[7]!.id, quantity: 4, cost: 6000 }, { productId: P[9]!.id, quantity: 40, cost: 36000 }])
    await c.buy(sup2, [{ productId: P[2]!.id, quantity: 24, cost: 48000, expiresAt: futureDate(t, 4) }, { productId: P[8]!.id, quantity: 6, cost: 20400, expiresAt: futureDate(t, 2) }])
    await c.call('PUT', `/products/${P[0]!.id}/price-tiers`, { tiers: [{ minQuantity: 12, price: 1700 }] })
    // A granel por pieza: llegan en caja o bolsa y se venden sueltos.
    const chicle = await c.product({ name: 'Chicle de menta (pieza)', unit: 'pieza', price: 100, minStock: 40, pack: { name: 'Caja', size: 100 } })
    const caramelo = await c.product({ name: 'Caramelo surtido (pieza)', unit: 'pieza', price: 50, minStock: 50, pack: { name: 'Bolsa', size: 150 } })
    await c.buy(sup, [{ productId: chicle.id, packs: 2, cost: 11000 }, { productId: caramelo.id, packs: 1, cost: 4500 }])
    P.push(chicle, caramelo)
    const cu = await customers(c, ['Doña Mari López', 'Don Beto Cruz', 'Fonda La Güera', 'Juan Hernández', 'Sofía Ramírez'])
    await fiado(c, cu, [45000, 12000, 0])
    await c.open()
    await c.history([[{ productId: P[0]!.id, quantity: 3 }, { productId: P[1]!.id, quantity: 2 }, { productId: P[10]!.id, quantity: 5 }], [{ productId: P[2]!.id, quantity: 2 }, { productId: P[3]!.id, quantity: 1 }, { productId: P[11]!.id, quantity: 10 }], [{ productId: P[4]!.id, quantity: 2 }, { productId: P[9]!.id, quantity: 3 }]])
    await c.sell([{ productId: P[0]!.id, quantity: 2 }, { productId: P[6]!.id, quantity: 1 }], 0, { paymentMethod: 'fiado', customerId: cu[2]!.id })
    await c.call('POST', '/layaways', { customerId: cu[3]!.id, items: [{ productId: P[6]!.id, quantity: 2 }], deposit: 3000, method: 'efectivo', dueDate: futureDate(t, 2) })
  },
  async barberia(c, { ownerId, staffId, t }) {
    const sup = await c.supplier('Distribuidora Barber Pro', '9631000031')
    const cera = await c.product({ name: 'Cera mate', unit: 'pieza', price: 18000, minStock: 5 })
    const gel = await c.product({ name: 'Gel fijación extrema', unit: 'pieza', price: 9500, minStock: 5 })
    const aceite = await c.product({ name: 'Aceite para barba', unit: 'pieza', price: 22000, minStock: 3 })
    await c.buy(sup, [{ productId: cera.id, quantity: 12, cost: 96000 }, { productId: gel.id, quantity: 4, cost: 18000 }, { productId: aceite.id, quantity: 6, cost: 66000 }])
    const corte = await c.service({ name: 'Corte clásico', price: 15000, durationMin: 30, category: 'cortes', cost: 1500 })
    const fade = await c.service({ name: 'Corte fade', price: 18000, durationMin: 40, category: 'cortes', cost: 1500 })
    const barba = await c.service({ name: 'Arreglo de barba', price: 10000, durationMin: 20, category: 'barba', cost: 1000 })
    const facial = await c.service({ name: 'Facial', price: 25000, durationMin: 30, category: 'facial', cost: 4000 })
    const all = [0, 1, 2, 3, 4, 5, 6].filter((w) => w !== 0).map((w) => ({ weekday: w, start: '09:00', end: '20:00' }))
    for (const id of [ownerId, staffId]) await c.call('PUT', `/staff/${id}/agenda`, { inAgenda: true, schedule: all })
    await c.call('PUT', '/commission-rules', { rules: [{ targetType: 'all', rateBp: 4000 }] })
    await c.call('PUT', '/modules', { active: ['fidelidad', 'membresias'] })
    await c.call('PUT', '/loyalty', { unit: 'sellos', earnBy: 'venta', earnPoints: 1, scope: 'todos', dailyCap: 3 })
    await c.call('POST', '/loyalty/rewards', { name: 'Corte gratis', cost: 10 })
    await c.call('POST', '/loyalty/rewards', { name: 'Arreglo de barba gratis', cost: 6 })
    const cu = await customers(c, ['Joel Zamorano', 'Miguel Ángel Pérez', 'Daniel López', 'Kevin García', 'Saúl Hernández'])
    for (const [i, n] of [[0, 7], [1, 4], [2, 9]] as const) await c.call('POST', `/customers/${cu[i]!.id}/stamps/adjust`, { delta: n, reason: 'Sellos anteriores (demo)' })
    await c.open()
    await c.history([[{ serviceId: corte.id, quantity: 1, staffId }], [{ serviceId: fade.id, quantity: 1, staffId: ownerId }, { productId: cera.id, quantity: 1 }], [{ serviceId: barba.id, quantity: 1, staffId }]])
    for (const [k, svc, who, h, d] of [[0, corte, staffId, '17:00', 0], [1, fade, ownerId, '18:00', 0], [3, barba, staffId, '11:00', 1], [4, facial, ownerId, '12:30', 1]] as const) {
      const n = ['Joel Zamorano', 'Miguel Ángel Pérez', 'Daniel López', 'Kevin García', 'Saúl Hernández'][k]!
      const startsAt = atLocal(t, d, h)
      if (startsAt > iso(t)) await c.call('POST', '/appointments', { staffId: who, serviceIds: [svc.id], customerId: cu[k]!.id, customerName: n, phone: `96300000${String(k + 10).padStart(2, '0')}`, startsAt }).catch(() => {})
    }
  },
}
