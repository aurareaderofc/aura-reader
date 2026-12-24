import * as webpushModule from 'web-push'
const webpush = webpushModule.default || webpushModule
import { admin as supa, json } from './_supa.js'
export async function onRequestPost({ request, env }) {
  const auth = request.headers.get('Authorization') || ''
  const token = auth.replace('Bearer ', '')
  if (!token) return json({ error: 'sem login' }, 401)
  const db = supa(env)
  const { data: { user } } = await db.auth.getUser(token)
  if (!user) return json({ error: 'login inválido' }, 401)
  const { title, body, url, user_id } = await request.json().catch(() => ({}))
  const target = user_id || user.id
  // só manda pra si mesmo, ou admin manda pra outro
  if (target !== user.id) {
    const { data: p } = await db.from('profiles').select('is_admin').eq('id', user.id).maybeSingle()
    if (!p?.is_admin) return json({ error: 'sem permissão' }, 403)
  }
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return json({ error: 'push em ativação' }, 503)
  webpush.setVapidDetails('mailto:aurareaderofc@gmail.com', env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY)
  const { data: subs } = await db.from('push_subscriptions').select('*').eq('user_id', target)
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
