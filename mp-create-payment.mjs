import { admin, requireUser, json, PLANS } from './_supa.mjs'
export async function handler(event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Método não permitido' })
  const user = await requireUser(event)
  if (!user) return json(401, { error: 'Entra na conta primeiro.' })
  const { plan } = JSON.parse(event.body || '{}')
  const p = PLANS[plan]
  if (!p) return json(400, { error: 'Plano inválido.' })
  if (!process.env.MERCADO_PAGO_ACCESS_TOKEN) return json(503, { code: 'mp_not_configured', error: 'Pagamento em ativação.' })
  const r = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + process.env.MERCADO_PAGO_ACCESS_TOKEN, 'Content-Type': 'application/json', 'X-Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify({ transaction_amount: p.amount, description: p.label, payment_method_id: 'pix', payer: { email: user.email }, notification_url: (process.env.URL || 'https://aura-reader-48xz.netlify.app') + '/.netlify/functions/mp-webhook', external_reference: user.id })
  })
  const j = await r.json()
  if (!r.ok) return json(502, { error: j.message || 'Mercado Pago recusou.' })
  await admin().from('vip_payments').insert({ user_id: user.id, plan, amount: p.amount, mp_payment_id: String(j.id), status: j.status })
  const tx = j.point_of_interaction?.transaction_data || {}
  return json(200, { id: j.id, qr_code: tx.qr_code, qr_code_base64: tx.qr_code_base64 })
}
