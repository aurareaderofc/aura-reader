import { admin, json, PLANS } from './_supa.js'
// Webhook do Mercado Pago: confirma o pagamento na API (nunca confia só
// no corpo da notificação) e ativa o VIP na hora, mesmo com o app fechado.
// Configurar no painel MP: URL https://aurareader.pages.dev/api/mp-webhook
export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json(405, { error: 'Método não permitido' })
  if (!env.MERCADO_PAGO_ACCESS_TOKEN) return json(200, { ok: true, note: 'mp não configurado' })
  let body = {}
  try { body = await request.json().catch(() => ({})) } catch {}
  const paymentId = body?.data?.id || new URL(request.url).searchParams.get('data.id')
  if (!paymentId) return json(200, { ok: true })
  const r = await fetch('https://api.mercadopago.com/v1/payments/' + paymentId, {
    headers: { Authorization: 'Bearer ' + env.MERCADO_PAGO_ACCESS_TOKEN }
  })
  if (!r.ok) return json(200, { ok: true })
  const j = await r.json()
  if (j.status !== 'approved') return json(200, { ok: true, status: j.status })
  const sb = admin(env)
  const { data: row } = await sb.from('vip_payments').select('*').eq('mp_payment_id', String(paymentId)).maybeSingle()
  if (!row || row.status === 'approved') return json(200, { ok: true })
  const days = PLANS[row.plan]?.days || 30
  const { data: prof } = await sb.from('profiles').select('vip_until').eq('id', row.user_id).single()
  const base = prof?.vip_until && new Date(prof.vip_until) > new Date() ? new Date(prof.vip_until) : new Date()
  await sb.from('profiles').update({ vip_until: new Date(base.getTime() + days * 864e5).toISOString() }).eq('id', row.user_id)
  await sb.from('vip_payments').update({ status: 'approved' }).eq('id', row.id)
  await sb.from('notifications').insert({ user_id: row.user_id, title: 'VIP ativado!', body: 'Pagamento confirmado. VIP liberado na hora.' }).then(() => {}, () => {})
  return json(200, { ok: true, activated: true })
}
