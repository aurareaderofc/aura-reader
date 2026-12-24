import { admin, json } from './_supa.js'

// Roda sozinha no dia 1 de cada mês (03:05 UTC) e premia o mês anterior.
// Top 3 com a meta de 50 MANGÁS COMPLETOS (obra inteira lida e validada no servidor): 1º VIP 30 dias, 2º 15, 3º 7.
// Idempotente: ranking_awards tem unique(month, user_id) e unique(month, position),
// então rodar de novo não entrega VIP duas vezes.
// Teste manual: POST com header x-cron-secret = RANKING_CRON_SECRET (variável do Netlify).
// Cloudflare Pages não tem cron: disparar via cron externo (ex.: cron-job.org)
// no dia 1, POST /api/ranking-prize com header x-cron-secret. No Netlify segue agendado.

const PRIZES = [30, 15, 7]
const GOAL = 50

export async function onRequest({ request, env }) {
  const scheduled = false // Pages não tem cron; só via x-cron-secret
  const secretOk = env.RANKING_CRON_SECRET &&
    ((request.headers.get('x-cron-secret') || '') || '') === env.RANKING_CRON_SECRET
  if (!scheduled && !secretOk) return json(401, { error: 'Não autorizado.' })

  const sb = admin(env)
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const month = monthStart.toISOString().slice(0, 10)

  const { data: reads, error } = await sb.from('manga_completions')
    .select('user_id')
    .gte('completed_at', monthStart.toISOString())
    .lt('completed_at', monthEnd.toISOString())
  if (error) return json(500, { error: error.message })

  const counts = new Map()
  for (const r of reads || []) counts.set(r.user_id, (counts.get(r.user_id) || 0) + 1)
  const top = [...counts.entries()]
    .filter(([, mangas]) => mangas >= GOAL)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)

  const awarded = []
  for (let i = 0; i < top.length; i++) {
    const [userId, mangas] = top[i]
    const { data: existing } = await sb.from('ranking_awards')
      .select('id').eq('month', month).eq('user_id', userId).maybeSingle()
    if (existing) continue
    const { error: insErr } = await sb.from('ranking_awards')
      .insert({ month, user_id: userId, position: i + 1, chapters: mangas, vip_days: PRIZES[i] })
    if (insErr) continue // corrida/duplicado: não premia duas vezes
    const { data: prof } = await sb.from('profiles').select('vip_until').eq('id', userId).single()
    const base = prof?.vip_until && new Date(prof.vip_until) > now ? new Date(prof.vip_until) : now
    await sb.from('profiles')
      .update({ vip_until: new Date(base.getTime() + PRIZES[i] * 864e5).toISOString() })
      .eq('id', userId)
    awarded.push({ user_id: userId, position: i + 1, mangas_completed: mangas, vip_days: PRIZES[i] })
  }
  return json(200, { month, goal: GOAL, awarded })
}
