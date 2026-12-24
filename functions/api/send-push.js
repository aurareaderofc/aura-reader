import { sendPush } from './_push.js'
import { admin as supa, json } from './_supa.js'

export async function onRequestPost({ request, env }) {
  const auth = request.headers.get('Authorization') || ''
  const token = auth.replace('Bearer ', '')
  if (!token) return json(401, { error: 'sem login' })
  const db = supa(env)
  const { data: { user } } = await db.auth.getUser(token)
  if (!user) return json(401, { error: 'login inválido' })
  const { title, body, url, user_id, all } = await request.json().catch(() => ({}))
  const target = user_id || user.id
  // só manda pra si mesmo, ou admin manda pra outro
  if (all || target !== user.id) {
    const { data: p } = await db.from('profiles').select('is_admin').eq('id', user.id).maybeSingle()
    if (!p?.is_admin) return json(403, { error: 'sem permissão' })
  }
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return json(503, { error: 'push em ativação' })
    let q = db.from('push_subscriptions').select('*'); if (!all) q = q.eq('user_id', target); const { data: subs } = await q
  let sent = 0
  for (const s of subs || []) {
    try {
      await sendPush({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, { title: title || 'Aura Reader', body: body || '', url: url || '/' }, { subject: 'mailto:aurareaderofc@gmail.com', publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY })
      sent++
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
    }
  }
  return json(200, { ok: true, sent })
}
