import * as webpushNs from 'web-push'
const webpush = webpushNs.default || webpushNs
import { admin as supa, json } from './_supa.js'

export async function onRequestPost({ request, env }) {
  const auth = request.headers.get('Authorization') || ''
  const token = auth.replace('Bearer ', '')
  if (!token) return json({ error: 'sem login' }, 401)
  const db = supa(env)
  const { data: { user } } = await db.auth.getUser(token)
  if (!user) return json({ error: 'login inválido' }, 401)
  const { title, body, url, user_id, all } = await request.json().catch(() => ({}))
  const target = user_id || user.id
  // só manda pra si mesmo, ou admin manda pra outro / pra todos
  if (all || target !== user.id) {
    const { data: p } = await db.from('profiles').select('is_admin').eq('id', user.id).maybeSingle()
    if (!p?.is_admin) return json({ error: 'sem permissão' }, 403)
  }
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return json({ error: 'push em ativação' }, 503)
  webpush.setVapidDetails('mailto:aurareaderofc@gmail.com', env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY)
  let q = db.from('push_subscriptions').select('*'); if (!all) q = q.eq('user_id', target); const { data: subs } = await q
  let sent = 0
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: title || 'Aura Reader', body: body || '', url: url || '/' }))
      sent++
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
    }
  }
  return json({ ok: true, sent })
}
