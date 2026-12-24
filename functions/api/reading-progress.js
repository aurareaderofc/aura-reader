// Validação de leitura no servidor (anti-burla do ranking/medalhas).
// Regras:
// - Página só conta depois de "vista" (seen) e "confirmada" (confirm)
//   com tempo mínimo medido pelo relógio do servidor.
// - Sem pular: confirmações rápidas demais entre páginas diferentes são recusadas.
// - Capítulo completo = páginas únicas validadas >= 90% do total.
// - Mangá completo = todos os capítulos legíveis concluídos (conferido
//   contra a lista de capítulos da fonte, não contra o número do cliente).
// - Releitura não conta de novo (chaves únicas no banco).
import { admin, requireUser, json } from './_supa.js'

const MIN_PAGE_MS = 2000        // tempo mínimo numa página pra ela contar
const MIN_GAP_MS = 1500         // tempo mínimo entre validar páginas diferentes
const MAX_PAGE_MS = 30 * 60e3   // seen velho demais não confirma

async function readableChapterNumbers(mangaId) {
  // Mesma regra do app: capítulos legíveis (páginas > 0, sem link externo),
  // juntando entradas irmãs de mesmo título, PT > EN > ES.
  const headers = { 'User-Agent': 'AuraReader/1.0 (+https://aurareader.pages.dev)' }
  const get = async path => {
    const r = await fetch('https://api.mangadex.org' + path, { headers })
    if (!r.ok) throw new Error('mangadex ' + r.status)
    return r.json()
  }
  const meta = await get(`/manga/${mangaId}`)
  const title = (meta.data.attributes.title.en || Object.values(meta.data.attributes.title)[0] || '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  let ids = [mangaId]
  if (title) {
    const search = await get(`/manga?title=${encodeURIComponent(title)}&limit=20&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica`)
    const same = (search.data || []).filter(m => {
      const t = (m.attributes.title.en || Object.values(m.attributes.title)[0] || '')
        .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      return t === title
    }).map(m => m.id)
    if (same.length) ids = [...new Set([mangaId, ...same])]
  }
  const numbers = new Set()
  for (const id of ids) {
    let offset = 0
    while (offset < 3000) {
      const feed = await get(`/manga/${id}/feed?limit=500&offset=${offset}` +
        '&translatedLanguage[]=pt-br&translatedLanguage[]=en&translatedLanguage[]=es&translatedLanguage[]=es-la' +
        '&contentRating[]=safe&contentRating[]=suggestive&contentRating[]=erotica&order[chapter]=asc')
      for (const c of feed.data || []) {
        if (c.attributes.pages > 0 && !c.attributes.externalUrl && c.attributes.chapter != null) {
          numbers.add(String(parseFloat(c.attributes.chapter)))
        }
      }
      offset += (feed.data || []).length
      if (!feed.data?.length || offset >= (feed.total || 0)) break
    }
  }
  return numbers
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json(405, { error: 'method' })
  const user = await requireUser(env, request)
  if (!user) return json(401, { error: 'login' })
  let body
  try { body = await request.json().catch(() => ({})) } catch { return json(400, { error: 'json' }) }
  const { manga_id, manga_title, chapter_id, chapter_number, page, total_pages, phase } = body
  if (!manga_id || !chapter_id || !Number.isInteger(page) || page < 1 ||
      !Number.isInteger(total_pages) || total_pages < 1 || page > total_pages ||
      !['seen', 'confirm'].includes(phase)) {
    return json(400, { error: 'dados' })
  }
  const db = admin(env)
  const now = Date.now()

  if (phase === 'seen') {
    await db.from('page_seen').upsert(
      { user_id: user.id, manga_id, chapter_id, page, seen_at: new Date(now).toISOString() },
      { onConflict: 'user_id,chapter_id,page', ignoreDuplicates: true })
    return json(200, { seen: true })
  }

  // confirm: precisa ter visto antes, com tempo mínimo, sem metralhar páginas.
  const { data: seen } = await db.from('page_seen')
    .select('seen_at').eq('user_id', user.id).eq('chapter_id', chapter_id).eq('page', page).maybeSingle()
  if (!seen) return json(200, { counted: false, reason: 'nao-vista' })
  const dwell = now - new Date(seen.seen_at).getTime()
  if (dwell < MIN_PAGE_MS) return json(200, { counted: false, reason: 'rapido-demais' })
  if (dwell > MAX_PAGE_MS) return json(200, { counted: false, reason: 'velha-demais' })

  const { data: last } = await db.from('page_views')
    .select('chapter_id,page,created_at').eq('user_id', user.id)
    .order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (last && !(last.chapter_id === chapter_id && last.page === page) &&
      now - new Date(last.created_at).getTime() < MIN_GAP_MS) {
    return json(200, { counted: false, reason: 'sem-pular' })
  }

  const { error: insErr } = await db.from('page_views').insert({
    user_id: user.id, manga_id, chapter_id, chapter_number: String(chapter_number ?? ''), page
  })
  if (insErr && !/duplicate|unique/i.test(insErr.message || '')) {
    return json(500, { error: insErr.message })
  }

  const { count: viewed } = await db.from('page_views')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id).eq('chapter_id', chapter_id)
  const chapterDone = viewed >= Math.ceil(total_pages * 0.9)
  let chapterCompleted = false, mangaCompleted = false

  if (chapterDone) {
    const { data: existing } = await db.from('chapter_reads')
      .select('id').eq('user_id', user.id).eq('chapter_id', chapter_id).maybeSingle()
    if (!existing) {
      const { error } = await db.from('chapter_reads').insert({
        user_id: user.id, manga_id, chapter_id,
        chapter_number: String(chapter_number ?? ''),
        pages_viewed: viewed, total_pages, completed_at: new Date(now).toISOString()
      })
      if (!error) chapterCompleted = true
    }
  }

  if (chapterDone) {
    const { data: already } = await db.from('manga_completions')
      .select('id').eq('user_id', user.id).eq('manga_id', manga_id).maybeSingle()
    if (!already) {
      try {
        const needed = await readableChapterNumbers(manga_id)
        if (needed.size > 0) {
          const { data: doneRows } = await db.from('chapter_reads')
            .select('chapter_number').eq('user_id', user.id).eq('manga_id', manga_id)
            .not('completed_at', 'is', null)
          const done = new Set((doneRows || []).map(r => String(parseFloat(r.chapter_number))))
          if ([...needed].every(n => done.has(n))) {
            const { error } = await db.from('manga_completions').insert({
              user_id: user.id, manga_id, manga_title: manga_title || '',
              chapters_total: needed.size, completed_at: new Date(now).toISOString()
            })
            if (!error) mangaCompleted = true
          }
        }
      } catch { /* fonte fora do ar: completa na próxima confirmação */ }
    }
  }

  return json(200, {
    counted: true, viewed, total_pages,
    chapter_completed: chapterCompleted, manga_completed: mangaCompleted
  })
}
