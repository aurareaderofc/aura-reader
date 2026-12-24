import * as webpushNs from 'web-push'
import { admin as supa, json } from './_supa.js'
const webpush = webpushNs.default || webpushNs
export async function onRequestPost({ request, env }) {
  const db = supa(env)
  const { data: st } = await db.from('app_settings').select('value').eq('key', 'maintenance_schedule').maybeSingle()
  const v = st?.value
  if (!v?.at || v.notified) return json({ ok: true, sent: 0, reason: 'nada agendado' })
  const when = new Date(v.at).getTime(), now = Date.now()
  if (when - now > 3600000 || when < now) return json({ ok: true, sent: 0, reason: 'fora da janela' })
  const hora = new Date(v.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
  webpush.setVapidDetails('mailto:aurareaderofc@gmail.com', env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY)
  const { data: subs } = await db.from('push_subscriptions').select('*')
  let sent = 0
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title: 'Aura Reader em manutenção às ' + hora, body: v.msg || 'Daqui a 1 hora o app entra em manutenção pra atualização. Termina teu capítulo, leitor 🔥', url: '/' }))
      sent++
    } catch {}
  }
  await db.from('app_settings').upsert({ key: 'maintenance_schedule', value: { ...v, notified: true } })
  return json({ ok: true, sent })
}
