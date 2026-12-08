import { TimeSelect } from '../TimeSelect'
import { DatosNegocio } from './DatosNegocio'
import { ProfitLine } from './Productos'
import { useEffect, useState } from 'react'
import { api, mxn, toCents } from '../api'
import { ask } from '../Dialog'
import { hasGiro, type Me } from '../App'
import { Receta } from './Productos'

/**
 * Configurar el negocio: lo que cada giro necesita dar de alta para operar.
 * Solo aparecen las secciones del tipo de negocio (barbería: servicios y comisiones; restaurante: mesas; etc.).
 */

type Tab = { key: string; label: string; show: boolean; C: (p: { me: Me }) => JSX.Element }

const AGENDA = ['barberia']
const SERVICE_GIROS = ['barberia']

export function Configurar({ me }: { me: Me }) {
  const owner = me.user.role === 'owner'
  const tabs: Tab[] = [
    { key: 'servicios', label: hasGiro(me, 'barberia', 'unas', 'papeleria') ? 'Servicios' : 'Tarifas', show: hasGiro(me, ...SERVICE_GIROS), C: Servicios },
    { key: 'comisiones', label: 'Comisiones', show: owner && hasGiro(me, 'barberia', 'unas', 'perfumeria'), C: Comisiones },
    { key: 'categorias', label: 'Categorías de productos', show: true, C: Categorias },
    { key: 'datos', label: 'Respaldo y exportación de datos', show: owner, C: DatosNegocio },
  ].filter((t) => t.show)
  const [tab, setTab] = useState(tabs[0]!.key)
  const Cur = (tabs.find((t) => t.key === tab) ?? tabs[0]!).C
  return (
    <div className="page">
      <nav className="subtabs" aria-label="Qué configurar">{tabs.map((t) => <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => setTab(t.key)}>{t.label}</button>)}</nav>
      <Cur me={me} />
    </div>
  )
}

function useMsg() {
  const [msg, setMsg] = useState<{ ok?: string; err?: string }>({})
  const run = (fn: () => Promise<unknown>, ok = 'Guardado.') => async () => { try { await fn(); setMsg({ ok }) } catch (e) { setMsg({ err: (e as Error).message }) } }
  const view = <>{msg.err && <p className="error">{msg.err}</p>}{msg.ok && <p className="okmsg">{msg.ok}</p>}</>
  return { run, view, setMsg }
}

/** Lista con formulario al lado: tocar un renglón lo edita; "Quitar" lo desactiva sin borrar su historial. */
function Split({ list, form }: { list: JSX.Element; form: JSX.Element }) {
  return <div className="grid2 config">{list}{form}</div>
}

// ---------- Servicios / tarifas ----------

function Servicios({ me }: { me: Me }) {
  const agenda = hasGiro(me, ...AGENDA)
  const papel = hasGiro(me, 'papeleria')
  const unas = hasGiro(me, 'unas')
  const empty = { id: '', name: '', price: '', orig: -1, authCode: '', durationMin: agenda ? '30' : '', extraBlockMin: '', category: '', machineId: '', sheetsPerUnit: '1', cost: '', imagenUrl: '', attrsPrev: {} as Record<string, any> }
  const [list, setList] = useState<any[]>([])
  const [machines, setMachines] = useState<any[]>([])
  const [f, setF] = useState(empty)
  const [showOff, setShowOff] = useState(false)
  const { run, view } = useMsg()
  const load = async () => {
    setList((await api<any>('GET', '/services')).services.filter((s: any) => s.category !== 'boleto'))
    if (papel) setMachines((await api<any>('GET', '/machines')).machines.filter((m: any) => m.active))
  }
  useEffect(() => { void load() }, [])
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const save = run(async () => {
    const body = {
      name: f.name, price: toCents(f.price), category: f.category || null, cost: f.cost.trim() ? toCents(f.cost) : 0,
      ...(f.id && toCents(f.price) !== f.orig ? { authCode: f.authCode } : {}),
      durationMin: f.durationMin ? Number(f.durationMin) : null,
      ...(unas || f.imagenUrl.trim() !== (f.attrsPrev.imagenUrl ?? '') ? { attrs: { ...f.attrsPrev, ...(unas ? { extraBlockMin: Number(f.extraBlockMin) || 0 } : {}), imagenUrl: f.imagenUrl.trim() || undefined } } : {}),
      ...(papel ? { machineId: f.machineId || null, sheetsPerUnit: f.machineId ? Number(f.sheetsPerUnit) || 1 : 0 } : {}),
    }
    if (f.id) await api('PATCH', `/services/${f.id}`, body)
    else await api('POST', '/services', body)
    setF(empty); await load()
  }, f.id ? 'Servicio actualizado.' : 'Servicio agregado.')
  const edit = (s: any) => setF({ id: s.id, name: s.name, price: String(s.price / 100), orig: s.price, authCode: '', durationMin: s.durationMin ? String(s.durationMin) : '', extraBlockMin: s.attrs?.extraBlockMin ? String(s.attrs.extraBlockMin) : '', category: s.category ?? '', machineId: s.machineId ?? '', sheetsPerUnit: String(s.sheetsPerUnit || 1), cost: s.cost ? String(s.cost / 100) : '', imagenUrl: s.attrs?.imagenUrl ?? '', attrsPrev: s.attrs ?? {} })
  const shown = list.filter((s) => showOff || s.active)
  const noun = agenda || papel ? 'servicio' : 'tarifa'
  return (
    <Split
      list={
        <section className="card">
          <div className="card-head"><h2>{agenda || papel ? 'Servicios' : 'Tarifas de entrada'}</h2><label className="check small"><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />Ver quitados</label></div>
          {!agenda && !papel && <p className="muted small">Sanitario, regadera, casillero, toalla… Se combinan al cobrar la entrada.</p>}
          <div className="table-wrap"><table className="list"><thead><tr><th>Nombre</th>{agenda && <th className="num">Duración</th>}<th className="num">Precio</th><th /></tr></thead><tbody>
            {shown.map((s) => (
              <tr key={s.id} className={s.active ? 'clickable' : 'muted'} onClick={() => edit(s)}>
                <td>{s.name}{s.category && <><br /><small className="muted">{s.category}</small></>}</td>
                {agenda && <td className="num">{s.durationMin ? `${s.durationMin} min` : '—'}</td>}
                <td className="num">{mxn(s.price)}</td>
                <td className="num"><button className="mini" onClick={(e) => { e.stopPropagation(); void run(async () => { await api('PATCH', `/services/${s.id}`, { active: !s.active }); await load() }, s.active ? 'Eliminado. Su historial se conserva y lo puedes reactivar.' : 'Activado de nuevo.')() }}>{s.active ? 'Eliminar' : 'Reactivar'}</button></td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={4} className="muted">Todavía no hay {noun}s. Agrega el primero.</td></tr>}
          </tbody></table></div>
        </section>
      }
      form={
        <section className="card">
          <h2>{f.id ? `Editar ${noun}` : `Nuevo ${noun}`}</h2>
          <label>Nombre<input value={f.name} onChange={set('name')} placeholder={agenda ? (unas ? 'Ej. Manicure gel' : 'Ej. Corte de cabello') : papel ? 'Ej. Copia carta B/N' : 'Ej. Regadera'} /></label>
          <div className="row">
            <label>Precio<input inputMode="decimal" value={f.price} onChange={set('price')} placeholder="$0.00" /></label>
            {agenda && <label>Duración (min)<input inputMode="numeric" value={f.durationMin} onChange={set('durationMin')} /></label>}
          </div>
          <label>{agenda ? 'Costo por servicio (material: cera, gel, navajas…)' : papel ? 'Costo por unidad (hoja, tinta, luz)' : 'Costo por servicio (insumos)'} — opcional<input inputMode="decimal" value={f.cost} onChange={set('cost')} placeholder="$0.00" /></label>
          {me.access?.costs && f.cost.trim() !== '' && <ProfitLine price={toCents(f.price)} cost={toCents(f.cost)} margin={0} />}
          <p className="muted small" style={{ marginTop: -4 }}>Si el servicio gasta {agenda ? 'productos del inventario' : 'insumos del inventario'}, se descuentan solos al cobrar. Las comisiones del personal se restan aparte.</p>
          {unas && <label>Tiempo de secado que bloquea la agenda (min)<input inputMode="numeric" value={f.extraBlockMin} onChange={set('extraBlockMin')} placeholder="0" /></label>}
          <label>Foto (dirección https de la imagen, opcional)<input value={f.imagenUrl} onChange={set('imagenUrl')} placeholder="https://…" /></label>
          <label>{unas ? 'Técnica' : papel ? 'Tipo (copias, impresión, engargolado…)' : 'Categoría (opcional)'}<input value={f.category} onChange={set('category')} /></label>
          {f.id && toCents(f.price) !== f.orig && <label>Código de autorización (cambio de precio)<input type="password" value={f.authCode} onChange={set('authCode')} /></label>}
          {papel && (
            <div className="row">
              <label>Copiadora que usa<select value={f.machineId} onChange={set('machineId')}><option value="">Ninguna</option>{machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
              {f.machineId && <label>Hojas por unidad<input inputMode="numeric" value={f.sheetsPerUnit} onChange={set('sheetsPerUnit')} /></label>}
            </div>
          )}
          {view}
          <p className="row">
            {f.id && <button onClick={() => setF(empty)}>Cancelar</button>}
            <button className="primary" disabled={f.name.trim().length < 1 || !(toCents(f.price) >= 0) || f.price.trim() === ''} onClick={save}>{f.id ? 'Guardar cambios' : 'Agregar'}</button>
          </p>
          {f.id && unas && <div className="danger-zone"><h3>Consumibles de esta técnica</h3><Receta ownerId={f.id} /></div>}
        </section>
      }
    />
  )
}

// ---------- Comisiones ----------

const TARGET: Record<string, string> = { all: 'Todo lo que venda', service: 'Un servicio', product: 'Un producto', category: 'Una categoría', brand: 'Una marca' }

function Comisiones({ me }: { me: Me }) {
  const [rules, setRules] = useState<{ staffId: string; targetType: string; targetId: string; rate: string }[]>([])
  const [staff, setStaff] = useState<any[]>([])
  const [opts, setOpts] = useState<{ service: any[]; product: any[]; category: any[] }>({ service: [], product: [], category: [] })
  const { run, view } = useMsg()
  useEffect(() => {
    void (async () => {
      const [r, u, s, p, c] = await Promise.all([api<any>('GET', '/commission-rules'), api<any>('GET', '/users'), api<any>('GET', '/services'), api<any>('GET', '/products'), api<any>('GET', '/categories')])
      setRules(r.rules.map((x: any) => ({ staffId: x.staffId ?? '', targetType: x.targetType, targetId: x.targetId ?? '', rate: String(x.rateBp / 100) })))
      setStaff(u.users.filter((x: any) => x.role === 'staff' && x.active))
      setOpts({ service: s.services.filter((x: any) => x.active), product: p.products.filter((x: any) => x.active !== false), category: c.categories })
    })().catch(() => {})
  }, [])
  const upd = (i: number, k: string, v: string) => setRules(rules.map((r, j) => (j === i ? { ...r, [k]: v, ...(k === 'targetType' ? { targetId: '' } : {}) } : r)))
  const rateOf = (staffId: string) => rules.find((r) => r.targetType === 'all' && r.staffId === staffId)?.rate ?? ''
  const setRate = (staffId: string, v: string) => setRules([...rules.filter((r) => !(r.targetType === 'all' && r.staffId === staffId)), ...(v === '' ? [] : [{ staffId, targetType: 'all', targetId: '', rate: v }])])
  const choices = (t: string): { id: string; name: string }[] => (t === 'brand' ? [...new Set(opts.product.map((p: any) => p.attrs?.brand).filter(Boolean))].map((b) => ({ id: b as string, name: b as string })) : (opts as any)[t] ?? [])
  return (
    <section className="card">
      <h2>Comisiones</h2>
      <p className="muted">Sin reglas no hay comisión. La regla más específica gana (por persona y por servicio antes que «todo»). Los cambios aplican a ventas nuevas.</p>
      <h3>Lo normal: un porcentaje por persona</h3>
      <p className="muted small">Escribe cuánto gana cada quien de lo que atiende (ej. 40). El sistema lo calcula solo en cada venta y en «Comisiones» ves lo que toca pagar, sin hacer cuentas. Si dejas vacío a alguien, se usa el porcentaje de «Todos».</p>
      <div className="table-wrap"><table className="list"><tbody>
        <tr><td><b>Todos</b><br /><small className="muted">si no tienen uno propio</small></td><td className="num"><input aria-label="Porcentaje para todos" inputMode="decimal" value={rateOf('')} onChange={(e) => setRate('', e.target.value)} style={{ width: '5em' }} /> %</td></tr>
        {staff.map((s) => <tr key={s.id}><td>{s.name}</td><td className="num"><input aria-label={`Porcentaje de ${s.name}`} inputMode="decimal" placeholder={rateOf('') || '—'} value={rateOf(s.id)} onChange={(e) => setRate(s.id, e.target.value)} style={{ width: '5em' }} /> %</td></tr>)}
      </tbody></table></div>
      <h3>Reglas especiales</h3>
      <p className="muted small">Solo si algún servicio, producto o categoría paga distinto.</p>
      <div className="table-wrap"><table className="list"><thead><tr><th>Quién</th><th>Sobre qué</th><th>Cuál</th><th className="num">%</th><th /></tr></thead><tbody>
        {rules.map((r, i) => r.targetType === 'all' ? null : (
          <tr key={i}>
            <td><select value={r.staffId} onChange={(e) => upd(i, 'staffId', e.target.value)}><option value="">Todos</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></td>
            <td><select value={r.targetType} onChange={(e) => upd(i, 'targetType', e.target.value)}>{Object.entries(TARGET).filter(([k]) => k !== 'brand' || hasGiro(me, 'perfumeria')).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
            <td>{r.targetType === 'all' ? <span className="muted">—</span> : <select value={r.targetId} onChange={(e) => upd(i, 'targetId', e.target.value)}><option value="">Elige…</option>{choices(r.targetType).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}</td>
            <td><input inputMode="decimal" value={r.rate} onChange={(e) => upd(i, 'rate', e.target.value)} style={{ width: '5em' }} /></td>
            <td><button className="mini" onClick={() => setRules(rules.filter((_, j) => j !== i))}>Quitar</button></td>
          </tr>
        ))}
        {rules.every((r) => r.targetType === 'all') && <tr><td colSpan={5} className="muted">Sin reglas especiales.</td></tr>}
      </tbody></table></div>
      <p><button onClick={() => setRules([...rules, { staffId: '', targetType: 'service', targetId: '', rate: '30' }])}>+ Agregar regla</button></p>
      {view}
      <p><button className="primary" onClick={run(() => api('PUT', '/commission-rules', { rules: rules.map((r) => ({ staffId: r.staffId || null, targetType: r.targetType, targetId: r.targetType === 'all' ? null : r.targetId || null, rateBp: Math.round(Number(r.rate) * 100) || 0 })) }), 'Comisiones guardadas.')}>Guardar comisiones</button></p>
    </section>
  )
}

// ---------- Categorías ----------

function Categorias(_: { me: Me }) {
  const [list, setList] = useState<any[]>([])
  const [f, setF] = useState({ id: '', name: '', margin: '' })
  const { run, view } = useMsg()
  const load = async () => setList((await api<any>('GET', '/categories')).categories)
  useEffect(() => { void load() }, [])
  return (
    <Split
      list={
        <section className="card">
          <h2>Categorías</h2>
          <p className="muted small">Agrupan productos. Con margen, el sistema sugiere el precio de venta según el costo.</p>
          <div className="table-wrap"><table className="list"><tbody>
            {list.map((c) => <tr key={c.id} className="clickable" onClick={() => setF({ id: c.id, name: c.name, margin: c.marginBp != null ? String(c.marginBp / 100) : '' })}><td>{c.name}</td><td className="num muted">{c.marginBp != null ? `margen ${c.marginBp / 100} %` : 'sin margen'}</td></tr>)}
            {list.length === 0 && <tr><td className="muted">Ej. Bebidas, Lácteos, Limpieza.</td></tr>}
          </tbody></table></div>
        </section>
      }
      form={
        <section className="card">
          <h2>{f.id ? 'Editar categoría' : 'Nueva categoría'}</h2>
          <label>Nombre<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label>Margen sugerido % (opcional)<input inputMode="decimal" value={f.margin} onChange={(e) => setF({ ...f, margin: e.target.value })} placeholder="Ej. 30" /></label>
          {view}
          <p className="row">
            {f.id && <button onClick={() => setF({ id: '', name: '', margin: '' })}>Cancelar</button>}
            <button className="primary" disabled={f.name.trim().length < 2} onClick={run(async () => {
              const body = { name: f.name, marginBp: f.margin.trim() ? Math.round(Number(f.margin) * 100) : null }
              if (f.id) await api('PATCH', `/categories/${f.id}`, body); else await api('POST', '/categories', body)
              setF({ id: '', name: '', margin: '' }); await load()
            })}>{f.id ? 'Guardar cambios' : 'Agregar'}</button>
          </p>
        </section>
      }
    />
  )
}
