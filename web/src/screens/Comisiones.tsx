import { useEffect, useState } from 'react'
import { api, mxn } from '../api'
import { can, hasGiro, type Me } from '../App'
import { ask, askCode } from '../Dialog'
import { vocab } from '../giros'

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date())
const when = (iso: string) => new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Comisiones y propinas por persona. Cada quien ve las suyas; el dueño, las de todos. También: lo que falta pagar y los pagos hechos. */
export function Comisiones({ me }: { me: Me }) {
  const tips = vocab(me).tips
  // Restaurante y palapa: solo propinas por mesero (no hay comisiones).
  const comm = hasGiro(me, 'barberia', 'unas', 'perfumeria')
  const manager = me.user.role === 'owner' || can(me, 'cancel_discount')
  const [from, setFrom] = useState(today().slice(0, 8) + '01')
  const [to, setTo] = useState(today())
  const [rows, setRows] = useState<any[]>([])
  const [pending, setPending] = useState<any[] | null>(null)
  const [paid, setPaid] = useState<any[]>([])
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [busy, setBusy] = useState('')
  useEffect(() => { api<any>('GET', `/reports/commissions?from=${from}&to=${to}`).then((r) => setRows(r.staff)).catch((e) => setErr(e.message)) }, [from, to])
  const [open, setOpen] = useState('')
  const [detail, setDetail] = useState<{ items: any[]; tips: any[] } | null>(null)
  const verDetalle = async (id: string) => {
    if (open === id) { setOpen(''); return }
    setOpen(id); setDetail(null)
    try { setDetail(await api<any>('GET', `/staff-payouts/pending/${id}/items`)) } catch (e) { setErr((e as Error).message) }
  }
  const preset = (k: 'hoy' | 'semana' | 'quincena' | 'mes') => {
    const t = today(); const d = new Date(`${t}T12:00:00`)
    const f = (x: Date) => new Intl.DateTimeFormat('en-CA').format(x)
    if (k === 'hoy') setFrom(t)
    else if (k === 'semana') { const x = new Date(d); x.setDate(d.getDate() - ((d.getDay() + 6) % 7)); setFrom(f(x)) }
    else if (k === 'quincena') setFrom(t.slice(0, 8) + (d.getDate() <= 15 ? '01' : '16'))
    else setFrom(t.slice(0, 8) + '01')
    setTo(t)
  }
  const loadPay = () => Promise.all([
    api<any>('GET', '/staff-payouts/pending').then((r) => setPending(r.staff)),
    api<any>('GET', '/staff-payouts').then((r) => setPaid(r.payouts)),
  ]).catch((e) => setErr(e.message))
  useEffect(() => { void loadPay() }, [])

  const pay = async (r: any) => {
    setErr(''); setOk('')
    const method = await ask({
      title: `Pagar a ${r.name} ${mxn(r.amount)}`,
      hint: `${comm ? `Comisiones ${mxn(r.commission)}` : ''}${comm && tips ? ' + ' : ''}${tips ? `propinas ${mxn(r.tips)}` : ''}${r.adjustments ? ` − ${mxn(-r.adjustments)} de ventas canceladas ya pagadas` : ''}. Se paga todo lo pendiente hasta hoy.`,
      choices: [{ value: 'efectivo', label: 'Efectivo de mi caja' }, { value: 'transferencia', label: 'Transferencia' }],
    })
    if (!method) return
    const authCode = me.user.role === 'owner' ? undefined : await askCode('Para pagar al personal se necesita el código del dueño.')
    if (me.user.role !== 'owner' && !authCode) return
    setBusy(r.staffId)
    try {
      await api('POST', '/staff-payouts', { id: crypto.randomUUID(), staffId: r.staffId, method, authCode })
      setOk(`Pago a ${r.name} registrado.`)
      await loadPay()
    } catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }

  return (
    <div className="stack" style={{ maxWidth: 900 }}>
      {err && <p className="error">{err}</p>}
      {ok && <p className="okmsg">{ok}</p>}
      {pending && pending.length > 0 && <section className="card">
        <h2>{manager ? 'Por pagar' : 'Lo que te deben'}</h2>
        <div className="table-wrap"><table className="list">
          <thead><tr><th>Persona</th>{comm && <th className="num">Comisión</th>}{tips && <th className="num hide-sm">Propinas</th>}<th className="num">Total</th></tr></thead>
          <tbody>{pending.map((r) => <tr key={r.staffId}>
            <td>{r.name}<br /><small className="muted">{r.services} {r.services === 1 ? 'servicio' : 'servicios'}</small><div className="row" style={{ gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
              {manager && (r.amount > 0 ? <button className="primary" disabled={busy === r.staffId} onClick={() => pay(r)} style={{ whiteSpace: 'nowrap' }}>Pagar</button> : <small className="muted">Se descuenta del siguiente pago</small>)}
              <button className="link" style={{ whiteSpace: 'nowrap' }} onClick={() => void verDetalle(r.staffId)}>{open === r.staffId ? 'Ocultar detalle' : 'Ver detalle'}</button>
            </div>{r.adjustments < 0 && <><br /><small className="muted">− {mxn(-r.adjustments)} de ventas canceladas</small></>}</td>
            {comm && <td className="num">{mxn(r.commission)}</td>}{tips && <td className="num hide-sm">{mxn(r.tips)}</td>}
            <td className="num"><b>{mxn(r.amount)}</b></td>
          </tr>)}</tbody>
        </table></div>
        {open && <div className="card" style={{ marginTop: 8 }}>
          <h3>Detalle de lo pendiente de {pending?.find((x) => x.staffId === open)?.name}</h3>
          {!detail ? <p className="muted">Cargando…</p> : <div className="table-wrap"><table className="list">
            <thead><tr><th>Cuándo</th><th>Qué</th><th className="num hide-sm">Base</th><th className="num hide-sm">%</th><th className="num">Comisión</th></tr></thead>
            <tbody>
              {detail.items.map((i) => <tr key={i.id}><td className="nowrap">{when(i.at)}</td><td>{i.description}</td><td className="num hide-sm">{mxn(i.base)}</td><td className="num hide-sm">{i.rateBp / 100}%</td><td className="num">{mxn(i.amount)}</td></tr>)}
              {detail.tips.map((t) => <tr key={t.id}><td className="nowrap">{when(t.at)}</td><td>Propina</td><td className="hide-sm" /><td className="hide-sm" /><td className="num">{mxn(t.amount)}</td></tr>)}
              {detail.items.length === 0 && detail.tips.length === 0 && <tr><td colSpan={5} className="muted">Nada pendiente.</td></tr>}
            </tbody>
          </table></div>}
        </div>}
      </section>}
      <section className="card">
        <h2>{!comm ? 'Propinas' : tips ? 'Comisiones y propinas' : 'Comisiones'}</h2>
        <div className="chips" role="group" aria-label="Periodo">
          {([['hoy', 'Hoy'], ['semana', 'Esta semana'], ['quincena', 'Esta quincena'], ['mes', 'Este mes']] as const).map(([k, l]) => <button key={k} className="chip" onClick={() => preset(k)}>{l}</button>)}
        </div>
        <div className="row"><label>Desde<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label><label>Hasta<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label></div>
        <div className="table-wrap"><table className="list">
          <thead><tr><th>Persona</th>{comm && <><th className="num hide-sm">Vendido</th><th className="num">Comisión</th></>}{tips && <th className="num">Propinas</th>}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.staffId}><td>{r.name}{comm && <><br /><small className="muted">vendió {mxn(r.base)}</small></>}</td>{comm && <><td className="num hide-sm">{mxn(r.base)}</td><td className="num"><b>{mxn(r.commission)}</b></td></>}{tips && <td className="num">{mxn(r.tips)}<br /><small className="muted">efectivo {mxn(r.tipsCash)}</small></td>}</tr>)}</tbody>
        </table></div>
        {rows.length === 0 && <p className="muted">{comm ? 'Sin comisiones en este periodo.' : 'Sin propinas en este periodo.'}</p>}
      </section>
      {paid.length > 0 && <section className="card">
        <h2>Pagos hechos</h2>
        <div className="table-wrap"><table className="list">
          <thead><tr><th>Fecha</th><th>Persona</th><th className="num">Importe</th></tr></thead>
          <tbody>{paid.map((p) => <tr key={p.id}><td className="nowrap">{when(p.createdAt)}</td><td>{p.name}<br /><small className="muted">{p.method === 'efectivo' ? 'Efectivo' : 'Transferencia'}</small></td><td className="num">{mxn(p.amount)}</td></tr>)}</tbody>
        </table></div>
      </section>}
    </div>
  )
}
