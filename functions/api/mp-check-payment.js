import { admin, requireUser, json, PLANS } from './_supa.js'
export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json(405, { error: 'Método não permitido' })
  const user = await requireUser(env, request)
  if (!user) return json(401, { error: 'Entra na conta primeiro.' })
  const { payment_id } = await request.json().catch(() => ({}))
  const sb = admin(env)
  const { data: row } = await sb.from('vip_payments').select('*').eq('mp_payment_id', String(payment_id)).eq('user_id', user.id).maybeSingle()
  if (!row) return json(404, { error: 'Pagamento não encontrado.' })
  if (row.status === 'approved') return json(200, { status: 'approved' })
  const r = await fetch('https://api.mercadopago.com/v1/payments/' + payment_id, { headers: { Authorization: 'Bearer ' + env.MERCADO_PAGO_ACCESS_TOKEN } })
  const j = await r.json()
  if (j.status === 'approved') {
    const days = PLANS[row.plan]?.days || 30
    const { data: prof } = await sb.from('profiles').select('vip_until').eq('id', user.id).single()
    const base = prof?.vip_until && new Date(prof.vip_until) > new Date() ? new Date(prof.vip_until) : new Date()
    await sb.from('profiles').update({ vip_until: new Date(base.getTime() + days * 864e5).toISOString() }).eq('id', user.id)
    await sb.from('vip_payments').update({ status: 'approved' }).eq('id', row.id)
  }
  return json(200, { status: j.status })
}
