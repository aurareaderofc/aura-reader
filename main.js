import './style.css'
import { createClient } from '@supabase/supabase-js'
import { MEDALS, METRIC_LABEL, CHARACTERS, WORK_COVERS, CHARACTER_IMAGES, CHARACTER_VARIATIONS, medalImage, characterArt } from './medals.js'

const $ = (s, el=document) => el.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const SUPA_URL = import.meta.env.VITE_SUPABASE_URL
const SUPA_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY
const supabase = (SUPA_URL && SUPA_ANON) ? createClient(SUPA_URL, SUPA_ANON) : null

let user = null, profile = null, view = 'home', mangaCache = [], currentManga = null, chapters = [], isLibraryMember = false
let duet = null // { inviteId, role: 'host'|'guest', channel, mangaId }
let medalFilter = 'all', medalShown = 60, medalQuery = ''
let communityTab = 'groups', publicUserId = null, currentGroupId = null, groupQuery = ''
let heroIdx = 0, homeData = null, searchState = { q: '', type: 'all', genre: 'all', sort: 'followed', onlyPT: true, total: 0, list: null }, profileTab = 'grid', communityQuery = ''
const isVip = () => profile?.vip_until && new Date(profile.vip_until) > new Date()
const isAdmin = () => !!profile?.is_admin
const SUPPORT_EMAIL = 'aurareaderofc@gmail.com'
const VAPID_PUBLIC_KEY = 'BKOdhdn144OTy_1V94i8rqHydLUicRiYxCFmX9Xf32epCRCtBVI_yQx4WYno6OZh9ljytfSRXLUBauJNCqG5Q-w'
async function registerPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !user) return false
  try {
    const reg = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      if (Notification.permission !== 'granted') return false
      const key = Uint8Array.from(atob(VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    }
    const j = sub.toJSON()
    await supabase.from('push_subscriptions').upsert({ user_id: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth })
    return true
  } catch { return false }
}
window.enablePush = async () => {
  if (!('Notification' in window)) { toast('Teu navegador não suporta notificação. Instala o app na tela inicial.'); return }
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') { toast('Permissão negada. Libera nas configurações do navegador.'); return }
  const ok = await registerPush()
  toast(ok ? 'Notificações no celular ativadas!' : 'Não ativou. Instala o app na tela inicial e tenta de novo.', ok)
  if (ok) sendPushToMe('Aura Reader', 'Notificação ativada! Capítulo novo e avisos chegam aqui. 🔥')
  render()
}
async function sendPushToMe(title, body, url = '/') {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    await fetch('/api/send-push', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ title, body, url }) })
  } catch {}
}
const SUPPORT_WHATS = '(21) 99925-6736'
const SUPPORT_WHATS_LINK = 'https://wa.me/5521999256736?text=' + encodeURIComponent('Oi! Preciso de ajuda no Aura Reader.')
const supportCards = () => `<div class="supportGrid">
  <a class="supportCard" href="mailto:${SUPPORT_EMAIL}">${icon('mail', 22)}<span><b>E-mail</b><small>${SUPPORT_EMAIL}</small></span></a>
  <a class="supportCard whats" href="${SUPPORT_WHATS_LINK}" target="_blank" rel="noopener">${icon('message', 22)}<span><b>WhatsApp</b><small>${SUPPORT_WHATS}</small></span></a>
</div>`

setTimeout(() => { const s = $('#splash'); if (s) { s.style.opacity = 0; setTimeout(() => s.remove(), 550) } }, 1700)

const sleep = ms => new Promise(r => setTimeout(r, ms))
async function md(path, tries = 3) {
  let lastErr
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch('/api/mangadex-proxy?path=' + encodeURIComponent(path), { headers: { 'Accept': 'application/json' } })
      if (r.ok) return r.json()
      lastErr = new Error('catalogo-' + r.status)
      if (r.status === 404) break
    } catch (e) { lastErr = e }
    if (i < tries - 1) await sleep(700 * (i + 1))
  }
  throw lastErr || new Error('catalogo')
}
// Preferências de leitura/aparência (aparelho)
const prefs = {
  get(k, d) { try { const v = localStorage.getItem('aura-pref-' + k); return v == null ? d : JSON.parse(v) } catch { return d } },
  set(k, v) { try { localStorage.setItem('aura-pref-' + k, JSON.stringify(v)) } catch {} }
}
function toast(text, ok = false) {
  let el = document.querySelector('.toast')
  if (!el) { el = document.createElement('div'); el.className = 'toast'; document.body.appendChild(el) }
  el.textContent = text
  el.className = 'toast show' + (ok ? ' ok' : '')
  clearTimeout(window._toastT)
  window._toastT = setTimeout(() => el.classList.remove('show'), 3400)
}
window.toast = toast
// Erro de banco em português amigável; técnico só no console.
function dbErr(error, fallback = 'Não salvou agora. Tenta de novo em instantes.') {
  console.warn('[AuraReader]', error?.code || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44', error?.message || error)
  const m = String(error?.message || error || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')
  if (/permission denied|row-level security|42501/i.test(m)) return 'O banco ainda não liberou essa ação. O dono precisa rodar a atualização do banco (schema) — tenta de novo depois.'
  if (/duplicate|unique/i.test(m)) return 'Isso já existe na tua conta.'
  if (/foreign key/i.test(m)) return 'Tua conta ainda não terminou de sincronizar. Sai e entra de novo.'
  if (/fetch|network|timeout/i.test(m)) return 'Sem conexão com o servidor agora. Confere a internet e tenta de novo.'
  return fallback
}
// Modal premium preto/vermelho (substitui alert/confirm/prompt do navegador)
function auraModal({ title, body = '', input = null, okText = 'Entendi', cancelText = null, danger = false }) {
  return new Promise(resolve => {
    document.querySelector('.auraModalWrap')?.remove()
    const wrap = document.createElement('div'); wrap.className = 'auraModalWrap'
    wrap.innerHTML = `<div class="auraModal" role="dialog" aria-modal="true">
      <img class="auraModalLogo" src="/logo.webp" alt=""/>
      <h3>${esc(title)}</h3>${body ? `<p>${esc(body)}</p>` : ''}
      ${input ? `<input id="auraModalInput" type="${input.type || 'text'}" placeholder="${esc(input.placeholder || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}" autocomplete="off"/>` : ''}
      <div class="auraModalBtns">${cancelText ? `<button class="btn ghost" data-a="cancel">${esc(cancelText)}</button>` : ''}
      <button class="btn ${danger ? 'danger' : ''}" data-a="ok">${esc(okText)}</button></div></div>`
    document.body.appendChild(wrap)
    const done = v => { wrap.classList.add('out'); setTimeout(() => wrap.remove(), 180); resolve(v) }
    wrap.addEventListener('click', e => { if (e.target === wrap) done(cancelText || input ? null : true) })
    wrap.querySelector('[data-a=ok]').onclick = () => done(input ? wrap.querySelector('#auraModalInput').value : true)
    const c = wrap.querySelector('[data-a=cancel]'); if (c) c.onclick = () => done(null)
    const inp = wrap.querySelector('#auraModalInput')
    if (inp) { setTimeout(() => inp.focus(), 60); inp.onkeydown = e => { if (e.key === 'Enter') done(inp.value) } }
  })
}
const auraAlert = (title, body) => auraModal({ title, body })
const auraConfirm = (title, body, okText = 'Confirmar') => auraModal({ title, body, okText, cancelText: 'Cancelar', danger: true }).then(v => v === true)
window.auraAlert = auraAlert
const auraLoad = (title = 'Abrindo sua leitura', sub = 'Preparando as páginas com a tua aura...') => `
  <div class="auraLoad"><div class="auraLogoWrap"><span class="auraRing"></span><span class="auraRing r2"></span>
  <img src="/logo.webp" alt="Aura Reader"/></div><b>${esc(title)}</b><p>${esc(sub)}</p>
  <div class="auraBar"><i></i></div></div>`
const backBtn = (onclick, label = 'Voltar') => `<button class="backBtn" onclick="${onclick}" aria-label="${label}">
  <span class="backCircle"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 5.5-6.5 6.5 6.5 6.5"/></svg></span>${label}</button>`
function coverUrl(m) {
  const rel = (m.relationships || []).find(r => r.type === 'cover_art')
  return rel?.attributes?.fileName ? `/api/mangadex-proxy?cover=${m.id}/${rel.attributes.fileName}.512.jpg` : '/logo.webp'
}
function titleOf(m) {
  const t = m.attributes?.title || {}
  return t['pt-br'] || t.en || t['ja-ro'] || Object.values(t)[0] || 'Sem título'
}
function descOf(m) {
  const d = m.attributes?.description || {}
  return d['pt-br'] || d.en || Object.values(d)[0] || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'
}
function typeOf(m) {
  const lang = m.attributes?.originalLanguage || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'
  if (lang === 'ko') return 'MANHWA'
  if (lang.startsWith('zh')) return 'MANHUA'
  return 'MANGÁ'
}
const GENRE_PT = { Action:'Ação', Adventure:'Aventura', Drama:'Drama', Fantasy:'Fantasia', Romance:'Romance', Comedy:'Comédia', Horror:'Terror', Mystery:'Mistério', 'Sci-Fi':'Ficção', 'Slice of Life':'Slice of Life', Sports:'Esporte', Supernatural:'Sobrenatural', Thriller:'Suspense', Historical:'Histórico', Psychological:'Psicológico', Tragedy:'Tragédia', 'Martial Arts':'Artes Marciais', School:'Escola', Mecha:'Mecha', Music:'Música', 'Award Winning':'Premiado' }
function genresOf(m, max = 3) {
  return (m.attributes?.tags || []).filter(t => t.attributes?.group === 'genre')
    .map(t => GENRE_PT[t.attributes.name?.en] || t.attributes.name?.en).filter(Boolean).slice(0, max)
}
let ratingMap = {}
async function loadRatings(list) {
  const ids = list.map(m => m.id).filter(id => !(id in ratingMap))
  if (!ids.length || !supabase) return
  try {
    const [{ data: ratings }, { data: comments }] = await Promise.all([
      supabase.from('ratings').select('manga_id,stars').in('manga_id', ids),
      supabase.from('comments').select('manga_id').in('manga_id', ids)
    ])
    for (const id of ids) {
      const rs = (ratings || []).filter(r => r.manga_id === id)
      ratingMap[id] = { avg: rs.length ? (rs.reduce((a, r) => a + r.stars, 0) / rs.length).toFixed(1) : null, comments: (comments || []).filter(c => c.manga_id === id).length }
    }
  } catch { for (const id of ids) ratingMap[id] = { avg: null, comments: 0 } }
}
function mangaParams({ q = '', type = 'all', genreTag = '', sort = 'followed', onlyPT = true, limit = '30' } = {}) {
  const orders = { followed: 'order[followedCount]', rating: 'order[rating]', latest: 'order[latestUploadedChapter]', created: 'order[createdAt]' }
  const params = new URLSearchParams({ limit, 'includes[]': 'cover_art' })
  params.append('contentRating[]', 'safe'); params.append('contentRating[]', 'suggestive')
  params.set(orders[sort] || orders.followed, 'desc')
  if (q) params.set('title', q)
  if (onlyPT) params.append('availableTranslatedLanguage[]', 'pt-br')
  if (type === 'manga') params.append('originalLanguage[]', 'ja')
  if (type === 'manhwa') params.append('originalLanguage[]', 'ko')
  if (type === 'manhua') { params.append('originalLanguage[]', 'zh'); params.append('originalLanguage[]', 'zh-hk') }
  if (genreTag) params.append('includedTags[]', genreTag)
  return params
}
async function searchManga(q = '') {
  const j = await md('/manga?' + mangaParams({ q }).toString())
  mangaCache = j.data || []
  await loadRatings(mangaCache)
  return mangaCache
}
let tagCache = null
async function genreTagId(nameEn) {
  if (!tagCache) { const j = await md('/manga/tag'); tagCache = j.data || [] }
  return tagCache.find(t => t.attributes?.name?.en === nameEn)?.id || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'
}
const LANG_PRIORITY = { 'pt-br': 0, en: 1, es: 2, 'es-la': 3 }
const chapterCache = {}
async function feedAll(mangaId) {
  const langs = Object.keys(LANG_PRIORITY)
  const page = async offset => {
    const p = new URLSearchParams({ limit: '100', offset: String(offset), 'order[chapter]': 'asc' })
    langs.forEach(l => p.append('translatedLanguage[]', l))
    return md(`/manga/${mangaId}/feed?` + p.toString())
  }
  const first = await page(0)
  let rows = first.data || []
  const total = first.total || rows.length
  const offsets = []
  for (let o = 100; o < total; o += 100) offsets.push(o)
  for (let i = 0; i < offsets.length; i += 6) {
    const batch = await Promise.all(offsets.slice(i, i + 6).map(page))
    for (const j of batch) rows = rows.concat(j.data || [])
  }
  return rows.filter(c => (c.attributes?.pages || 0) > 0 && !c.attributes?.externalUrl)
}
const normTitle = t => String(t || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').toLowerCase().replace(/\s*\([^)]*\)\s*/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
async function siblingIds(manga) {
  // Mesma obra em outra entrada da fonte (ex.: One Piece e a edição
  // colorida, que concentra os capítulos). Junta pra não faltar capítulo.
  try {
    const base = titleOf(manga)
    const j = await md('/manga?' + new URLSearchParams({ title: base.replace(/\s*\([^)]*\)\s*/g, '').trim(), limit: '20' }).toString())
    return (j.data || [])
      .filter(m => m.id !== manga.id && Object.values(m.attributes?.title || {}).some(t => normTitle(t) === normTitle(base)))
      .map(m => m.id)
  } catch { return [] }
}
async function loadChapters(mangaId) {
  if (chapterCache[mangaId]) { chapters = chapterCache[mangaId]; return chapters }
  const ids = [mangaId]
  if (currentManga?.id === mangaId) ids.push(...await siblingIds(currentManga))
  const perId = await Promise.all(ids.map(id => feedAll(id).catch(() => [])))
  const rows = perId.flat()
  const num = c => { const n = parseFloat(c.attributes.chapter); return Number.isNaN(n) ? Infinity : n }
  rows.sort((a, b) => num(a) - num(b) || (LANG_PRIORITY[a.attributes.translatedLanguage] ?? 9) - (LANG_PRIORITY[b.attributes.translatedLanguage] ?? 9))
  const seen = new Map(); chapters = []
  for (const c of rows) {
    const k = c.attributes.chapter != null && c.attributes.chapter !== '' ? 'n' + parseFloat(c.attributes.chapter) : c.id
    if (!seen.has(k)) { c._alts = []; seen.set(k, c); chapters.push(c) }
    else seen.get(k)._alts.push(c) // outra versão do mesmo capítulo, pra tentar se a primeira falhar
  }
  chapterCache[mangaId] = chapters
  return chapters
}
const pageProxy = u => '/api/mangadex-proxy?img=' + encodeURIComponent(u)
// Foto de personagem (Kitsu/wikia) sempre pelo proxy: direto quebra hotlink.
const imgSrc = u => (!u || u.startsWith('/') || u.startsWith('data:')) ? (u || '/logo.webp')
  : /media\.kitsu\.app|static\.wikia\.nocookie\.net|uploads\.mangadex\.org|\.mangadex\.network/.test(u) ? pageProxy(u) : u
window.imgSrc = imgSrc
async function chapterPages(chapterId) {
  const j = await md(`/at-home/server/${chapterId}`)
  const base = j.baseUrl, hash = j.chapter.hash
  const saver = j.chapter.dataSaver || [], full = j.chapter.data || []
  const fullFirst = prefs.get('quality', 'saver') === 'full' && full.length
  const main = fullFirst ? full : (saver.length ? saver : full)
  const mainFolder = fullFirst ? 'data' : (saver.length ? 'data-saver' : 'data')
  return main.map((f, i) => ({
    src: pageProxy(`${base}/${mainFolder}/${hash}/${f}`),
    fallback: mainFolder === 'data' && saver[i] ? pageProxy(`${base}/data-saver/${hash}/${saver[i]}`)
      : full[i] && mainFolder !== 'data' ? pageProxy(`${base}/data/${hash}/${full[i]}`) : '',
    direct: `${base}/${mainFolder}/${hash}/${f}`
  }))
}

// ---------- Supabase helpers ----------
function defaultProfile() {
  const base = (user?.email || 'leitor').split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'leitor'
  return { id: user?.id, email: user?.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44', username: base, bio: 'ler sozinho nunca mais', avatar_url: '', banner_url: '', display_name: '', phone: '', frame: 'none', name_color: '', avatar_animated: false, is_admin: false, vip_until: null }
}
let profileRowOk = false
async function ensureProfileRow() {
  // Garante a linha do perfil no banco. Sem ela, update salva em 0 linhas
  // sem dar erro e progresso/favoritos quebram na chave estrangeira —
  // era o 'não salva nada no Supabase'.
  if (!supabase || !user) return null
  const { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
  if (data) { profileRowOk = true; return data }
  const base = defaultProfile().username
  const gender = user.user_metadata?.gender || null
  for (const username of [base, base + Math.floor(Math.random() * 900 + 100), base + Date.now().toString().slice(-5), 'leitor' + Date.now().toString().slice(-6)]) {
    const ins = await supabase.from('profiles')
      .upsert({ id: user.id, email: user.email, username, gender }, { onConflict: 'id' })
      .select().maybeSingle()
    if (ins.data) { profileRowOk = true; return ins.data }
    if (ins.error && !/duplicate|unique/i.test(ins.error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')) {
      // e-mail já usado por outra linha antiga: tenta sem gender e com username único
      const retry = await supabase.from('profiles')
        .insert({ id: user.id, email: user.email, username: 'leitor' + Date.now().toString().slice(-6) })
        .select().maybeSingle()
      if (retry.data) { profileRowOk = true; return retry.data }
      console.warn('perfil não criado:', ins.error.message)
      return null
    }
  }
  return null
}
async function loadProfile() {
  if (!supabase || !user) { profile = defaultProfile(); return }
  try {
    const data = await ensureProfileRow()
    profile = { ...defaultProfile(), ...(data || {}) }
  } catch { profile = defaultProfile() }
  // Personalização salva localmente enquanto o schema novo não roda no banco.
  try { Object.assign(profile, JSON.parse(localStorage.getItem('aura-profile-extra-' + user.id) || '{}')) } catch {}
  try {
    const { data: mem } = await supabase.from('library_members').select('id').eq('user_id', user.id).maybeSingle()
    isLibraryMember = !!mem || isAdmin()
  } catch { isLibraryMember = isAdmin() }
}
async function updateProfile(fields) {
  Object.assign(profile, fields)
  try {
    const extra = JSON.parse(localStorage.getItem('aura-profile-extra-' + user.id) || '{}')
    localStorage.setItem('aura-profile-extra-' + user.id, JSON.stringify({ ...extra, ...fields }))
  } catch {}
  if (!supabase || !user) return new Error('Sem conexão com o banco agora. Ficou salvo neste aparelho.')
  if (!profileRowOk) await ensureProfileRow()
  let payload = { ...fields }
  const dropped = []
  for (let i = 0; i < 10; i++) {
    const { data, error } = await supabase.from('profiles').update(payload).eq('id', user.id).select('id')
    if (!error) {
      if (data?.length) {
        return dropped.length
          ? new Error('Salvo no aparelho. No banco falta rodar o schema.sql novo (coluna ' + dropped.join(', ') + ').')
          : null
      }
      // 0 linhas: a linha não existia. Cria com upsert completo.
      const row = await ensureProfileRow()
      if (!row) return new Error('Não deu pra criar teu perfil no banco. Ficou salvo neste aparelho.')
      continue
    }
    const col = (error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').match(/'([a-z_]+)' column/)?.[1]
      || (error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').match(/column "?([a-z_]+)"? of relation/)?.[1]
    if (col && col in payload) { dropped.push(col); delete payload[col]; if (!Object.keys(payload).length) return new Error('Salvo no aparelho. No banco falta rodar o schema.sql novo (coluna ' + dropped.join(', ') + ').'); continue }
    if (/duplicate|unique/i.test(error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')) return new Error('Esse username já existe. Escolhe outro.')
    return new Error(dbErr(error))
  }
  return null
}
const canCustomize = () => isVip() || isAdmin()
const FRAME_LABEL = { none: 'Sem moldura', neon: 'Neon vermelho', ouro: 'Ouro VIP', roxo: 'Roxo aura', fogo: 'Fogo', arcoiris: 'Arco-íris' }
const NAME_COLORS = ['', '#ff1e2d', '#ff7a93', '#a855f7', '#2563eb', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#facc15', '#ffffff']
const BANNER_GRADIENTS = {
  vermelho: 'linear-gradient(120deg,#7f1d1d,#ff1e2d 55%,#450a0a)',
  roxo: 'linear-gradient(120deg,#3b0764,#a855f7 55%,#2e1065)',
  azul: 'linear-gradient(120deg,#172554,#2563eb 55%,#0c1a3d)',
  laranja: 'linear-gradient(120deg,#7c2d12,#f59e0b 55%,#431407)',
  verde: 'linear-gradient(120deg,#052e22,#10b981 55%,#022c22)',
  rosa: 'linear-gradient(120deg,#500724,#ec4899 55%,#3b0a24)'
}
const PROFILE_THEMES = {
  none: { label:'Padrão', bg:'', accent:'#ff1e2d', glow:'rgba(255,30,45,.35)' },
  vermelho: { label:'Aura vermelha', bg:'linear-gradient(180deg,rgba(255,30,45,.28),rgba(20,2,4,.96) 420px)', accent:'#ff1e2d', glow:'rgba(255,30,45,.55)' },
  roxo: { label:'Aura roxa', bg:'linear-gradient(180deg,rgba(168,85,247,.30),rgba(18,4,32,.96) 420px)', accent:'#a855f7', glow:'rgba(168,85,247,.55)' },
  azul: { label:'Aura azul', bg:'linear-gradient(180deg,rgba(37,99,235,.32),rgba(3,10,32,.96) 420px)', accent:'#3b82f6', glow:'rgba(59,130,246,.55)' },
  dourado: { label:'Ouro VIP', bg:'linear-gradient(180deg,rgba(245,158,11,.30),rgba(32,20,2,.96) 420px)', accent:'#f59e0b', glow:'rgba(245,158,11,.55)' },
  rosa: { label:'Aura rosa', bg:'linear-gradient(180deg,rgba(236,72,153,.30),rgba(34,4,22,.96) 420px)', accent:'#ec4899', glow:'rgba(236,72,153,.55)' },
  verde: { label:'Aura verde', bg:'linear-gradient(180deg,rgba(16,185,129,.28),rgba(2,28,20,.96) 420px)', accent:'#10b981', glow:'rgba(16,185,129,.5)' },
  arcoiris: { label:'Arco-íris', bg:'linear-gradient(180deg,rgba(255,30,45,.25),rgba(168,85,247,.22) 220px,rgba(6,182,212,.20) 420px,rgba(5,5,5,.97) 640px)', accent:'#a855f7', glow:'rgba(168,85,247,.6)' }
}
const PROFILE_DECOR = {
  none:'Sem enfeite', chamas:'🔥 Chamas', estrelas:'✦ Estrelas', raios:'⚡ Raios', coroa:'👑 Coroa VIP', aura:'◉ Aura neon'
}
const themeOf = p => PROFILE_THEMES[p?.profile_theme] && (p?.vip_until && new Date(p.vip_until) > new Date() || p?.is_admin) ? PROFILE_THEMES[p.profile_theme] : PROFILE_THEMES.none
const decorHtml = p => {
  if (!p?.profile_decoration || p.profile_decoration==='none') return ''
  if (!(p?.vip_until && new Date(p.vip_until) > new Date() || p?.is_admin)) return ''
  const map={chamas:'🔥',estrelas:'✦',raios:'⚡',coroa:'👑',aura:'◉'}
  const ch=map[p.profile_decoration]; if(!ch) return ''
  return `<div class="profileDecor" aria-hidden="true">${Array.from({length:14},(_,i)=>`<span style="left:${(i*73)%96}%;animation-delay:${(i%7)*.45}s;font-size:${15+(i%4)*6}px">${ch}</span>`).join('')}</div>`
}
const avatarSrc = p => imgSrc(p?.avatar_url || CHARACTER_IMAGES['Itoshi Rin'] || '/logo.webp')
const frameClass = p => 'frame-' + (FRAME_LABEL[p?.frame] ? p.frame : 'none') + (p?.avatar_animated && (p?.vip_until && new Date(p.vip_until) > new Date() || p?.is_admin) ? ' auraPulse' : '')
const localProgress = {
  all() { try { return JSON.parse(localStorage.getItem('aura-progress-' + user?.id) || '[]') } catch { return [] } },
  save(row) {
    try {
      const list = localProgress.all().filter(r => r.manga_id !== row.manga_id)
      list.unshift(row)
      localStorage.setItem('aura-progress-' + user.id, JSON.stringify(list.slice(0, 60)))
    } catch {}
  }
}
let completedChapters = new Set()
const completedKey = () => 'aura-completed-' + (user?.id || 'anon')
function localCompleted() { try { return new Set(JSON.parse(localStorage.getItem(completedKey()) || '[]')) } catch { return new Set() } }
function markChapterCompleted(mangaId, chapterId) {
  if (!mangaId || !chapterId) return
  completedChapters.add(chapterId)
  try { const set=localCompleted(); set.add(mangaId+':'+chapterId); localStorage.setItem(completedKey(), JSON.stringify([...set].slice(-3000))) } catch {}
}
async function loadCompleted(mangaId) {
  completedChapters = new Set([...localCompleted()].filter(k=>k.startsWith(mangaId+':')).map(k=>k.slice(mangaId.length+1)))
  try {
    const { data } = await supabase.from('chapter_reads').select('chapter_id,completed_at').eq('user_id', user.id).eq('manga_id', mangaId)
    for (const r of data||[]) if (r.completed_at) completedChapters.add(r.chapter_id)
  } catch {}
  return completedChapters
}
let chapterProgress = {}
const chapterProgressKey = () => 'aura-chapter-progress-' + (user?.id || 'anon')
function loadChapterProgress(mangaId) {
  try { const all=JSON.parse(localStorage.getItem(chapterProgressKey())||'{}'); chapterProgress=all[mangaId]||{} } catch { chapterProgress={} }
  return chapterProgress
}
function saveChapterProgress(mangaId, chapterId, page, total) {
  if (!mangaId || !chapterId || !total) return
  const pct=Math.min(100, Math.round(page/total*100))
  try {
    const all=JSON.parse(localStorage.getItem(chapterProgressKey())||'{}')
    all[mangaId]=all[mangaId]||{}
    const cur=all[mangaId][chapterId]
    if (!cur || pct>cur.pct) all[mangaId][chapterId]={page,total,pct}
    localStorage.setItem(chapterProgressKey(), JSON.stringify(all))
    chapterProgress=all[mangaId]
  } catch {}
}
const chapterPct = c => completedChapters.has(c.id) ? 100 : (chapterProgress[c.id]?.pct || 0)
const db = {
  async favs() {
    try { const { data } = await supabase.from('favorites').select('*').eq('user_id', user.id).order('created_at', { ascending: false }); return data || [] }
    catch { return [] }
  },
  async progress() {
    // Continuar lendo aparece mesmo se o banco falhar: mistura aparelho + Supabase.
    let remote = []
    try {
      const { data } = await supabase.from('progress').select('*').eq('user_id', user.id).order('updated_at', { ascending: false })
      remote = data || []
    } catch {}
    const byId = new Map()
    for (const r of [...localProgress.all(), ...remote]) {
      const cur = byId.get(r.manga_id)
      if (!cur || new Date(r.updated_at || 0) > new Date(cur.updated_at || 0)) byId.set(r.manga_id, r)
    }
    return [...byId.values()].sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0))
  },
  async saveProgress(manga, chapter, page) {
    const row = { user_id: user.id, manga_id: manga.id, manga_title: titleOf(manga), cover_url: coverUrl(manga), chapter_id: chapter.id, chapter_number: String(chapter.attributes.chapter ?? ''), page, updated_at: new Date().toISOString() }
    localProgress.save(row)
    if (!profileRowOk) await ensureProfileRow()
    const { error } = await supabase.from('progress').upsert(row, { onConflict: 'user_id,manga_id' })
    if (error && !window._progressWarned) {
      window._progressWarned = true
      toast('Progresso salvo neste aparelho. ' + dbErr(error))
    }
    return !error
  }
}

// ---------- Telas ----------
const ICONS = {
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22v-8h6v8"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  library: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  userPlus: '<path d="M2 21a8 8 0 0 1 13.3-6"/><circle cx="10" cy="8" r="5"/><path d="M19 16v6M22 19h-6"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26"/>',
  crown: '<path d="m2 4 3 12h14l3-12-6 7-4-7-4 7z"/><path d="M5 20h14"/>',
  play: '<polygon points="6 3 20 12 6 21" fill="currentColor" stroke="none"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  trending: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0z"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10"/>',
  medal: '<circle cx="12" cy="14" r="6"/><path d="m8.5 9-2-7h4l1.5 4L13.5 2h4l-2 7"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  chevL: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  book: '<path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
  database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 13h6M9 17h6"/>',
  palette: '<circle cx="12" cy="12" r="10"/><circle cx="8.5" cy="10" r="1" fill="currentColor"/><circle cx="12" cy="7.5" r="1" fill="currentColor"/><circle cx="15.5" cy="10" r="1" fill="currentColor"/><path d="M12 22a2.5 2.5 0 0 1 0-5h2a4 4 0 0 0 4-4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>'
}
const icon = (n, size = 22) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'}</svg>`
function adHtml() {
  if (isVip()) return ''
  return `<div class="ad"><b>AURA READER VIP</b><p class="muted">Sem anúncios, medalhas exclusivas e muito mais por R$ 9,90/mês.</p><button class="btn" onclick="go('vip')">Assinar VIP</button></div>`
}
function shell(inner) {
  const tabs = [['home','home','Início'],['search','search','Buscar'],['library','library','Biblioteca'],['community','users','Comunidade'],['profile','user','Perfil']]
  const avatar = avatarSrc(profile)
  return `<header class="top"><img class="topLogo" src="/logo.webp" alt=""/><b class="brand">AURA <span>READER</span></b><div class="sp"></div>
    <button class="vipPill" onclick="go('vip')">${icon('crown', 16)}${isVip() ? 'VIP ativo' : 'VIP'}</button>
    <button class="topAvatar" onclick="go('profile')" aria-label="Perfil"><img class="${frameClass(profile)}" src="${esc(avatar)}" alt=""/></button></header>
  <main class="wrap viewIn">${inner}</main>
  <nav class="nav">${tabs.map(([v, i, l]) => `<button class="${view === v ? 'on' : ''}" onclick="go('${v}')">${icon(i, 24)}<span>${l}</span></button>`).join('')}</nav>`
}
window.go = v => { if (v !== 'home') clearInterval(window._heroTimer); view = v; render() }
function cardHtml(m, extra = '') {
  const r = ratingMap[m.id] || {}
  return `<button class="card" onclick="openManga('${m.id}')">
    <span class="coverWrap"><img loading="lazy" src="${coverUrl(m)}" alt=""/>
    <span class="typeBadge">${typeOf(m)}</span><span class="lerBadge">${icon('play', 11)} LER</span></span>
    <span class="cardBody"><b>${esc(titleOf(m))}</b>
    <small class="cardGenres">${esc(genresOf(m).join(' · ') || 'Mangá')}</small>
    <small class="cardMeta"><span class="star">${icon('star', 13)}</span> ${r.avg ? `${r.avg} · ${r.comments} comentários` : 'Novo · 0 comentários'}${extra}</small></span></button>`
}
function progressCard(p) {
  return `<button class="card" onclick="openManga('${p.manga_id}')">
    <span class="coverWrap"><img loading="lazy" src="${esc(p.cover_url || '/logo.webp')}" alt=""/>
    <span class="typeBadge">MANHWA</span><span class="lerBadge">${icon('play', 11)} LER</span></span>
    <span class="cardBody"><b>${esc(p.manga_title)}</b>
    <small class="cardMeta"><span class="star">${icon('star', 13)}</span> Novo · Continuar · cap. ${esc(p.chapter_number || 1)} · pág. ${p.page || 1}</small></span></button>`
}
function railHtml(title, iconName, list, viewAll = 'search') {
  if (!list.length) return ''
  return `<div class="sectionHead"><span class="sectionIcon">${icon(iconName, 20)}</span><h2>${title}</h2><div class="sp"></div><button class="seeAll" onclick="go('${viewAll}')">Ver tudo</button></div>
  <div class="rail">${list.map(m => cardHtml(m)).join('')}</div>`
}

async function render() {
  const app = $('#app')
  if (!supabase) { app.innerHTML = `<div class="auth panel"><img src="/logo.webp"/><h2>Configuração pendente</h2><p class="muted">Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no Netlify e publique de novo. Passo a passo no README.</p></div>`; return }
  if (!user) return renderAuth()
  if (!user.email_confirmed_at) { renderOtp(user.email); return }
  const views = { home: vHome, search: vSearch, library: vLibrary, community: vCommunity, profile: vProfile, vip: vVip, private: vPrivate, admin: vAdmin, medals: vMedals, ranking: vRanking, chat: vChat, board: vBoard, settings: vSettings, customize: vCustomize, notifications: vNotifications, appearance: vAppearance, about: vAbout, support: vSupport, data: vData, publicProfile: vPublicProfile, group: vGroup }
  app.innerHTML = shell(auraLoad('Carregando', 'Um instante, leitor...'))
  try { app.innerHTML = shell(await (views[view] || vHome)()) } catch (e) { app.innerHTML = shell(`<div class="panel errorPanel"><p class="err">${esc(/MangaDex|fetch|network/i.test(e.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44') ? 'O catálogo não respondeu agora. Tenta de novo em instantes.' : e.message)}</p><button class="btn" onclick="render()">Tentar de novo</button></div>`) }
}
window.render = render
window.logout = async () => { await supabase.auth.signOut(); user = null; profile = null; render() }
window.resendConfirm = async () => { const { error } = await supabase.auth.resend({ type: 'signup', email: user.email }); $('#msg').textContent = error ? error.message : 'E-mail reenviado. Olha a caixa de entrada e o spam.' }

function renderAuth(tab = 'in') {
  $('#app').innerHTML = `<div class="authWrap"><div class="authCard">
  <img class="authLogo" src="/logo.webp" alt="Aura Reader"/>
  <h1>AURA <span>READER</span></h1><p class="authTag">ler sozinho nunca mais</p>
  <div class="authTabs"><button class="${tab === 'in' ? 'on' : ''}" onclick="renderAuth('in')">Entrar</button>
  <button class="${tab === 'up' ? 'on' : ''}" onclick="renderAuth('up')">Criar conta</button></div>
  ${tab === 'up' ? `<label>Você é</label><select id="gender"><option value="mulher">Mulher</option><option value="homem">Homem</option><option value="nao-binario">Pessoa não binária</option></select>
  <label>Data de nascimento (idade mínima: 15 anos)</label><input id="birth" type="date"/>` : ''}
  <label>E-mail</label><input id="email" type="email" autocomplete="email" placeholder="seu@email.com"/>
  <label>Senha</label><input id="pass" type="password" autocomplete="${tab === 'in' ? 'current-password' : 'new-password'}" placeholder="Sua senha" onkeydown="if(event.key==='Enter')authSubmit('${tab}')"/>
  <button class="btn authMain" onclick="authSubmit('${tab}')">${tab === 'in' ? 'Entrar' : 'Criar conta'}</button>
  ${tab === 'in' ? `<button class="authLink" onclick="forgot(event)">Esqueci minha senha</button>`
    : '<p class="muted" style="text-align:center;font-size:14px">Você recebe um código de 6 dígitos no e-mail pra confirmar a conta aqui dentro do app.</p>'}
  <p class="authMsg" id="msg"></p>
  <p class="muted" style="text-align:center;font-size:13px">Instalar: menu do navegador → Adicionar à tela inicial.</p>
  </div></div>`
}
window.renderAuth = renderAuth
const authErrorPt = m => {
  m = String(m || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha errados. Confere e tenta de novo.'
  if (/email not confirmed/i.test(m)) return 'Confirma teu e-mail com o código de 6 dígitos.'
  if (/already registered|already been registered/i.test(m)) return 'Esse e-mail já tem conta. Toca em Entrar.'
  if (/password.*(least|short|6)/i.test(m)) return 'Senha muito curta: usa pelo menos 6 caracteres.'
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Espera um minutinho e tenta de novo.'
  if (/invalid.*email|valid email/i.test(m)) return 'Esse e-mail não parece válido.'
  if (/token.*(expired|invalid)|otp/i.test(m)) return 'Código errado ou vencido. Pede um código novo.'
  return m
}
window.authSubmit = async tab => {
  const email = $('#email').value.trim().toLowerCase(), password = $('#pass').value, msg = $('#msg')
  if (!email || !password) { msg.innerHTML = '<span class="err">Preenche e-mail e senha.</span>'; return }
  msg.textContent = 'Aguenta aí...'
  if (tab === 'up') {
    const birth = $('#birth')?.value
    if (!birth) { msg.innerHTML = '<span class="err">Coloca tua data de nascimento.</span>'; return }
    if (ageFrom(birth) < 15) { msg.innerHTML = '<span class="err">Idade mínima do Aura Reader: 15 anos.</span>'; return }
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { gender: $('#gender')?.value || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44', birth_date: birth } } })
    if (error) { msg.innerHTML = `<span class="err">${esc(authErrorPt(error.message))}</span>`; return }
    if (data.session?.user) { user = data.session.user; await loadProfile(); view = 'home'; render(); return }
    renderOtp(email)
  } else {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      if (/email not confirmed/i.test(error.message)) { renderOtp(email); return }
      msg.innerHTML = `<span class="err">${esc(authErrorPt(error.message))}</span>`; return
    }
    user = data.user; await loadProfile(); view = 'home'; render()
  }
}
let otpEmail = '', otpCooldown = 0
function renderOtp(email) {
  otpEmail = email
  $('#app').innerHTML = `<div class="authWrap"><div class="authCard">
  <img class="authLogo" src="/logo.webp" alt="Aura Reader"/>
  <h1>Confirma teu <span>e-mail</span></h1>
  <p class="authTag">Mandamos um código de 6 dígitos para<br/><b style="color:#fff">${esc(email)}</b></p>
  <div class="otpRow">${[0,1,2,3,4,5].map(i =>
    `<input id="otp${i}" inputmode="numeric" autocomplete="one-time-code" maxlength="1" aria-label="Dígito ${i + 1}"
      oninput="otpInput(this,${i})" onkeydown="otpKey(event,${i})" onpaste="otpPaste(event)"/>`).join('')}</div>
  <button class="btn authMain" onclick="verifyOtp()">Confirmar e entrar</button>
  <button class="authLink" id="resendBtn" onclick="resendOtp()">Reenviar código</button>
  <button class="authLink" onclick="logout()">Usar outro e-mail</button>
  <p class="authMsg" id="msg"></p>
  <p class="muted" style="text-align:center;font-size:13px">Não chegou? Olha o spam/lixo eletrônico. O código vale por pouco tempo.</p>
  </div></div>`
  setTimeout(() => $('#otp0')?.focus(), 60)
}
window.renderOtp = renderOtp
window.otpInput = (el, i) => {
  el.value = el.value.replace(/\D/g, '').slice(-1)
  if (el.value && i < 5) $('#otp' + (i + 1))?.focus()
  if (i === 5 && el.value) verifyOtp()
}
window.otpKey = (e, i) => { if (e.key === 'Backspace' && !e.target.value && i > 0) $('#otp' + (i - 1))?.focus() }
window.otpPaste = e => {
  e.preventDefault()
  const digits = (e.clipboardData.getData('text') || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').replace(/\D/g, '').slice(0, 6)
  digits.split('').forEach((d, i) => { const el = $('#otp' + i); if (el) el.value = d })
  if (digits.length === 6) verifyOtp()
}
window.verifyOtp = async () => {
  const token = [0,1,2,3,4,5].map(i => $('#otp' + i)?.value || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').join('')
  const msg = $('#msg')
  if (token.length < 6) { msg.innerHTML = '<span class="err">Digita os 6 dígitos do código.</span>'; return }
  msg.textContent = 'Confirmando...'
  const { data, error } = await supabase.auth.verifyOtp({ email: otpEmail, token, type: 'signup' })
  if (error) { msg.innerHTML = `<span class="err">${esc(authErrorPt(error.message))}</span>`; return }
  user = data.user
  await loadProfile()
  toast('Conta confirmada. Bem-vindo ao Aura Reader!', true)
  view = 'home'; render()
}
window.resendOtp = async () => {
  const msg = $('#msg')
  if (Date.now() < otpCooldown) { msg.textContent = 'Espera uns segundos pra pedir outro código.'; return }
  otpCooldown = Date.now() + 45000
  const { error } = await supabase.auth.resend({ type: 'signup', email: otpEmail })
  msg.innerHTML = error ? `<span class="err">${esc(authErrorPt(error.message))}</span>`
    : '<span class="ok">Código novo enviado. Olha a caixa de entrada e o spam.</span>'
}
window.forgot = async e => {
  e.preventDefault(); const email = $('#email').value.trim()
  if (!email) { $('#msg').textContent = 'Digita teu e-mail primeiro.'; return }
  $('#msg').textContent = 'Enviando...'
  const r = await fetch('/api/brevo-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'password-reset', email }) })
  $('#msg').textContent = r.ok ? 'Se esse e-mail tiver conta, a senha temporária chega nele (remetente Aura Reader).' : 'Não deu pra enviar agora. Tenta de novo em instantes.'
}

function mangaGrid(list) {
  if (!list.length) return '<p class="muted">Nada encontrado por aqui. Tenta outro nome ou desliga o filtro de português.</p>'
  return `<div class="grid">${list.map(m => cardHtml(m)).join('')}</div>`
}
async function vHome() {
  if (!homeData) {
    const [trending, recent] = await Promise.all([
      md('/manga?' + mangaParams({ limit: '12' }).toString()),
      md('/manga?' + mangaParams({ sort: 'latest', limit: '12' }).toString())
    ])
    homeData = { trending: trending.data || [], recent: recent.data || [] }
    mangaCache = homeData.trending
    await loadRatings([...homeData.trending, ...homeData.recent])
  }
  const prog = await db.progress()
  const heroes = homeData.trending.slice(0, 5)
  clearInterval(window._heroTimer)
  window._heroes = heroes
  if (heroes.length > 1 && view === 'home') window._heroTimer = setInterval(() => {
    if (view !== 'home' || !document.querySelector('.heroCard')) { clearInterval(window._heroTimer); return }
    heroIdx = (heroIdx + 1) % heroes.length
    swapHero(heroIdx)
  }, 6000)
  const hero = heroes[Math.min(heroIdx, heroes.length - 1)]
  const chips = [['Mangá','manga'],['Manhwa','manhwa'],['Manhua','manhua'],['Romance','romance']]
  return `
  ${hero ? `<section class="heroCard">${heroCardHtml(hero)}</section>` : ''}
  <div class="typeChips">${chips.map(([label, t]) => `<button class="typeChip" onclick="quickType('${t}')">${icon(t === 'romance' ? 'heart' : 'library', 17)} ${label}</button>`).join('')}</div>
  ${await weeklyChallengeHtml()}
  ${prog.length ? `<div class="sectionHead"><span class="sectionIcon">${icon('clock', 20)}</span><h2>Continuar lendo</h2><div class="sp"></div><button class="seeAll" onclick="go('library')">Biblioteca</button></div>
  <div class="rail">${prog.slice(0, 8).map(progressCard).join('')}</div>` : ''}
  ${adHtml()}
  ${railHtml('Em alta agora', 'trending', homeData.trending)}
  ${railHtml('Capítulos recentes', 'clock', homeData.recent)}`
}
function heroCardHtml(hero) {
  const heroes = window._heroes || [hero]
  return `<img class="heroBg" src="${coverUrl(hero)}" alt=""/>
    <div class="heroShade"></div>
    <div class="heroBody">
      <p class="heroGenres">${esc(genresOf(hero, 5).join(' · ').toUpperCase())}</p>
      <h1>${esc(titleOf(hero))}</h1>
      <p class="heroDesc">${esc(descOf(hero).slice(0, 180))}${descOf(hero).length > 180 ? '...' : ''}</p>
      <button class="btn heroBtn" onclick="openManga('${hero.id}')">${icon('play', 16)} Ler agora, no app</button>
      <button class="btn heroGhost" onclick="go('search')">${icon('grid', 16)} Catálogo completo</button>
      <div class="heroDots">${heroes.map((_, i) => `<button class="${i === heroIdx ? 'on' : ''}" onclick="heroIdx=${i};swapHero(${i})" aria-label="Destaque ${i + 1}"></button>`).join('')}</div>
    </div>`
}
window.swapHero = i => {
  const el = document.querySelector('.heroCard'); const hero = (window._heroes || [])[i]
  if (!el || !hero) return
  el.classList.add('heroSwap')
  setTimeout(() => { el.innerHTML = heroCardHtml(hero); el.classList.remove('heroSwap') }, 220)
}
window.heroIdx = 0
Object.defineProperty(window, 'heroIdx', { get: () => heroIdx, set: v => heroIdx = v })
window.quickType = t => {
  if (t === 'romance') { searchState = { ...searchState, q: '', type: 'all', genre: 'Romance', list: null } }
  else searchState = { ...searchState, q: '', type: t, genre: 'all', list: null }
  view = 'search'; render()
}
const SEARCH_GENRES = [['all','Todos'],['Action','Ação'],['Romance','Romance'],['Drama','Drama'],['Fantasy','Fantasia'],['Comedy','Comédia'],['Adventure','Aventura']]
async function runSearch() {
  const tag = searchState.genre !== 'all' ? await genreTagId(searchState.genre) : ''
  const j = await md('/manga?' + mangaParams({ q: searchState.q, type: searchState.type, genreTag: tag, sort: searchState.sort, onlyPT: searchState.onlyPT, limit: '36' }).toString())
  searchState.list = j.data || []
  searchState.total = j.total || searchState.list.length
  mangaCache = searchState.list
  await loadRatings(searchState.list)
}
async function vSearch() {
  if (!searchState.list) await runSearch()
  const types = [['all','Todos'],['manga','Mangá'],['manhwa','Manhwa'],['manhua','Manhua']]
  return `<h1 class="pageTitle">Buscar</h1>
  <div class="search big"><span class="searchIc">${icon('search', 20)}</span><input id="q" placeholder="Obra ou personagem (ex.: Solo Leveling)" value="${esc(searchState.q)}" onkeydown="if(event.key==='Enter')doSearch()"/><button class="btn" onclick="doSearch()">${icon('search', 16)} Pesquisar</button></div>
  <div class="hotRow"><span class="hotLabel">${icon('trending', 15)} Em alta:</span>${['Solo Leveling','One Piece','Jujutsu Kaisen','Romance'].map(c => `<button class="chip" onclick="hotSearch('${c}')">${c}</button>`).join('')}</div>
  <div class="chips">${types.map(([t, l]) => `<button class="chip ${searchState.type === t ? 'on' : ''}" onclick="setSearch('type','${t}')">${l}</button>`).join('')}</div>
  <div class="chips">${SEARCH_GENRES.map(([g, l]) => `<button class="chip light ${searchState.genre === g ? 'onLight' : ''}" onclick="setSearch('genre','${g}')">${l}</button>`).join('')}</div>
  <div class="sortRow"><label>Ordenar por</label>
    <select id="sortSel" onchange="setSearch('sort',this.value)">
      <option value="followed" ${searchState.sort === 'followed' ? 'selected' : ''}>Em alta</option>
      <option value="rating" ${searchState.sort === 'rating' ? 'selected' : ''}>Nota</option>
      <option value="latest" ${searchState.sort === 'latest' ? 'selected' : ''}>Capítulo recente</option>
      <option value="created" ${searchState.sort === 'created' ? 'selected' : ''}>Novidades</option>
    </select>
    <div class="sp"></div><span class="muted">${searchState.total.toLocaleString('pt-BR')} obras</span></div>
  <button class="ptToggle" onclick="togglePT()">
    <span><b>Só obras em português</b><small>${searchState.onlyPT ? 'Mostrando só obra com capítulo em português. Toque para ver o catálogo inteiro.' : 'Mostrando o catálogo inteiro, inclusive sem português. Toque para filtrar.'}</small></span>
    <span class="switch ${searchState.onlyPT ? 'on' : ''}"><i></i></span></button>
  ${adHtml()}${mangaGrid(searchState.list)}`
}
window.doSearch = async () => { searchState.q = $('#q')?.value.trim() || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'; searchState.list = null; view = 'search'; render() }
window.hotSearch = q => { searchState.q = q === 'Romance' ? '' : q; if (q === 'Romance') searchState.genre = 'Romance'; searchState.list = null; render() }
window.setSearch = (k, v) => { searchState[k] = v; searchState.list = null; render() }
window.togglePT = () => { searchState.onlyPT = !searchState.onlyPT; searchState.list = null; render() }
let chapterQuery = '', descOpen = false
function chapterListHtml() {
  const q = chapterQuery.trim().toLowerCase()
  const list = chapters.map((c, i) => [c, i]).filter(([c]) => !q ||
    String(c.attributes.chapter || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').includes(q) || (c.attributes.title || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').toLowerCase().includes(q))
  if (!list.length) return '<p class="muted">Nenhum capítulo encontrado nessa busca.</p>'
  return list.map(([c, i]) => { const done = completedChapters.has(c.id); const pct = chapterPct(c); return `<button class="chapter ${done ? 'chapterDone' : ''}" style="--pct:${pct}%" onclick="readChapter(${i})">
    <span class="chapterCheck">${done ? '✓' : ''}</span>
    <span class="chapterMain"><b>Capítulo ${esc(c.attributes.chapter || i + 1)}</b>${c.attributes.title ? `<small>${esc(c.attributes.title)}</small>` : ''}${done ? '<small class="doneLabel">Lido</small>' : pct ? `<small class="doneLabel">Lendo · ${pct}%</small><span class="chapterBar"><i style="width:${pct}%"></i></span>` : ''}</span>
    <span class="langBadge">${esc((c.attributes.translatedLanguage || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').toUpperCase())}</span></button>` }).join('')
}
window.filterChapters = v => { chapterQuery = v; const el = $('#chapterList'); if (el) el.innerHTML = chapterListHtml() }
window.openManga = async id => {
  clearInterval(window._heroTimer)
  $('#app').innerHTML = shell(auraLoad('Abrindo a obra', 'Buscando capítulos em português...'))
  let m = mangaCache.find(x => x.id === id)
  if (!m) { const j = await md(`/manga/${id}?includes[]=cover_art`); m = j.data }
  currentManga = m
  chapterQuery = ''; descOpen = false
  const [chs, favs] = await Promise.all([loadChapters(id), db.favs(), loadCompleted(id), Promise.resolve(loadChapterProgress(id))])
  const isFav = favs.some(f => f.manga_id === id)
  const desc = descOf(m)
  const { data: comments } = await supabase.from('comments').select('*,profiles(username,avatar_url,vip_until,is_admin)').eq('manga_id', id).order('created_at', { ascending: false }).limit(30)
  const { data: ratings } = await supabase.from('ratings').select('stars,user_id').eq('manga_id', id)
  const avg = ratings?.length ? (ratings.reduce((a, r) => a + r.stars, 0) / ratings.length).toFixed(1) : '—'
  const myStars = ratings?.find(r => r.user_id === user.id)?.stars || 0
  const ptCount = chs.filter(c => c.attributes.translatedLanguage === 'pt-br').length
  $('#app').innerHTML = shell(`
  ${backBtn("go('home')")}
  <section class="workHero">
    <img class="workHeroBg" src="${coverUrl(m)}" alt=""/>
    <div class="workHeroShade"></div>
    <div class="workHeroBody">
      <img class="workCoverBig" src="${coverUrl(m)}" alt=""/>
      <div class="workHeroInfo">
        <p class="heroGenres">${esc([typeOf(m), ...genresOf(m, 4)].join(' · ').toUpperCase())}</p>
        <h1 class="workTitle">${esc(titleOf(m))}</h1>
        <p class="workMeta"><span class="star">${icon('star', 15)}</span> ${avg} (${ratings?.length || 0} avaliações) · ${comments?.length || 0} comentários</p>
        <p class="workMeta"><b>${chs.length.toLocaleString('pt-BR')} capítulos</b>${ptCount ? ` · ${ptCount} em português` : ''}</p>
      </div>
    </div>
  </section>
  ${desc ? `<div class="workDesc"><p class="${descOpen ? '' : 'clamp'}">${esc(desc)}</p>
  ${desc.length > 260 ? `<button class="linkBtn" onclick="descOpen=!descOpen;openManga('${id}')">${descOpen ? 'Mostrar menos' : 'Ler sinopse completa'}</button>` : ''}</div>` : ''}
  <div class="workActions">
    <button class="btn" onclick="toggleFav('${id}')">${icon('heart', 16)} ${isFav ? 'Favoritado' : 'Favoritar'}</button>
    <button class="btn ghost" onclick="inviteDuet('${id}')">${icon('users', 16)} Convidar pra ler junto</button>
  </div>
  <div class="rateRow"><span>Avaliar:</span><span class="stars">${[1,2,3,4,5].map(n =>
    `<button class="starBtn ${n <= myStars ? 'on' : ''}" onclick="rate('${id}',${n})" aria-label="${n} estrelas">${icon('star', 26)}</button>`).join('')}</span></div>
  ${adHtml()}
  <div class="sectionHead"><h2>Capítulos</h2><div class="sp"></div><span class="muted">${completedChapters.size ? completedChapters.size.toLocaleString('pt-BR') + ' lidos · ' : ''}${chs.length.toLocaleString('pt-BR')}</span></div>
  <div class="search big"><span class="searchIc">${icon('search', 20)}</span>
    <input placeholder="Buscar capítulo (ex.: 100)" inputmode="numeric" oninput="filterChapters(this.value)"/></div>
  <div id="chapterList">${chs.length ? chapterListHtml() : '<p class="muted">Sem capítulos legíveis na fonte agora.</p>'}</div>
  <h2>Comentários</h2><div class="panel"><textarea id="comment" placeholder="Comenta aí... (Aura Guard ativo)"></textarea>
  <label class="spoilerToggle"><input type="checkbox" id="commentSpoiler"/> <span>Contém spoiler — esconder até a pessoa tocar</span></label><br>
  <button class="btn" onclick="sendComment('${id}')">Comentar</button></div>
  ${(comments || []).map(c => `<div class="panel groupMsg"><div class="row" style="align-items:center;gap:10px">
    <img class="avatar" style="width:38px;height:38px" src="${esc(avatarSrc(c.profiles))}" alt=""/>
    <b><button class="linkBtn" onclick="openPublicProfile('${c.user_id}')">@${esc(c.profiles?.username || 'leitor')}</button>${badgesHtml(c.profiles || {}, {})}</b></div>
    ${spoilerHtml(c.body, c.is_spoiler)}</div>`).join('')}`)
}
window.descOpen = false
Object.defineProperty(window, 'descOpen', { get: () => descOpen, set: v => descOpen = v })
window.toggleFav = async id => {
  if (!profileRowOk) await ensureProfileRow()
  const favs = await db.favs()
  const isFav = favs.some(f => f.manga_id === id)
  const { error } = isFav
    ? await supabase.from('favorites').delete().eq('user_id', user.id).eq('manga_id', id)
    : await supabase.from('favorites').insert({ user_id: user.id, manga_id: id, manga_title: titleOf(currentManga), cover_url: coverUrl(currentManga) })
  if (error) { toast(dbErr(error, 'Não salvou o favorito agora.')); return }
  toast(isFav ? 'Removido dos favoritos' : 'Favoritado!', true)
  openManga(id)
}
window.rate = async (id, stars) => {
  if (!profileRowOk) await ensureProfileRow()
  const { error } = await supabase.from('ratings').upsert({ user_id: user.id, manga_id: id, stars }, { onConflict: 'user_id,manga_id' })
  if (error) { toast(dbErr(error, 'Não salvou a avaliação agora.')); return }
  toast('Avaliação salva!', true); openManga(id)
}
const spoilerHtml = (body, isSpoiler) => isSpoiler
  ? `<button class="spoilerBox" onclick="this.classList.add('revealed')" aria-label="Revelar spoiler"><span class="spoilerTag">${icon('eye', 15)} Spoiler — toca pra revelar</span><p>${esc(body)}</p></button>`
  : `<p>${esc(body)}</p>`
window.sendComment = async id => {
  const body = $('#comment').value.trim(); if (!body) return
  if (!await guardCheck(body, 'comentário')) return
  if (!profileRowOk) await ensureProfileRow()
  const is_spoiler = !!$('#commentSpoiler')?.checked || /^\s*spoiler\b/i.test(body)
  let { error } = await supabase.from('comments').insert({ user_id: user.id, manga_id: id, body, is_spoiler })
  if (error && /is_spoiler|column/i.test(error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'))
    ({ error } = await supabase.from('comments').insert({ user_id: user.id, manga_id: id, body }))
  if (error) { toast(dbErr(error, 'Não salvou o comentário agora.')); return }
  openManga(id)
}
window.inviteDuet = async id => {
  if (!isVip()) { await auraAlert('Recurso VIP', 'Chat de convite e dueto são do VIP. Assina e ativa na hora pelo Pix.'); go('vip'); return }
  const username = await auraModal({ title: 'Convidar pra ler junto', body: 'Username de quem você segue:', input: { placeholder: '@username' }, okText: 'Convidar', cancelText: 'Cancelar' })
  if (!username) return
  const { data: target } = await supabase.from('profiles').select('id').eq('username', username.replace('@', '')).maybeSingle()
  if (!target) { toast('Não achei esse @. Confere o username.'); return }
  const { data: inv, error } = await supabase.from('invites').insert({ from_user: user.id, to_user: target.id, manga_id: id, manga_title: titleOf(currentManga), message: `Estou lendo ${titleOf(currentManga)} agora, vem ler comigo!`, status: 'pending' }).select().single()
  if (error) { toast(dbErr(error, 'Convite não enviado agora.')); return }
  joinDuet(inv.id, 'host', id)
  await auraAlert('Convite enviado!', 'Abre um capítulo: quem aceitar acompanha tua rolagem em tempo real.')
}
function joinDuet(inviteId, role, mangaId, groupId = null) {
  leaveDuet()
  const channel = supabase.channel((groupId ? 'group-live-' : 'duet-') + inviteId, { config: { broadcast: { self: false }, presence: { key: user.id } } })
  duet = { inviteId, role, channel, mangaId, groupId, participants: 1 }
  channel.on('presence', { event: 'sync' }, () => {
    const n = Object.keys(channel.presenceState() || {}).length
    if (duet) duet.participants = Math.max(1, n)
    const el = $('#duetStatus')
    if (el && duet) el.textContent = liveStatusText()
  })
  channel.on('broadcast', { event: 'pos' }, async ({ payload }) => {
    if (!duet || duet.role !== 'guest') return
    if (payload.mangaId !== currentManga?.id || payload.chapterIndex !== duet.chapterIndex) {
      if (payload.mangaId !== currentManga?.id) await openManga(payload.mangaId)
      duet.chapterIndex = payload.chapterIndex
      await readChapter(payload.chapterIndex, true)
    }
    if (readerState?.mode === 'pages') gotoPage(payload.page, true)
    else {
      const el = document.querySelector(`#reader [data-page="${payload.page}"]`)
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  })
  channel.on('broadcast', { event: 'joined' }, () => {
    const el = $('#duetStatus'); if (el) el.textContent = 'Dueto conectado 🔥'
    if (duet?.role === 'host' && duet.lastPos) broadcastPos(duet.lastPos)
  })
  channel.subscribe(async status => {
    if (status === 'SUBSCRIBED') {
      try { await channel.track({ username: profile?.username || 'leitor', role }) } catch {}
      channel.send({ type: 'broadcast', event: 'joined', payload: { role } })
    }
  })
}
const liveStatusText = () => !duet ? 'Toca na tela pra esconder os controles'
  : duet.groupId
    ? (duet.role === 'host' ? `Ao vivo no grupo · você guia · ${duet.participants || 1} na sala` : `Ao vivo no grupo · acompanhando · ${duet.participants || 1} na sala`)
    : (duet.role === 'host' ? 'Dueto: você guia a rolagem' : 'Dueto: acompanhando')
function broadcastPos(pos) {
  if (!duet || duet.role !== 'host') return
  duet.lastPos = pos
  duet.channel.send({ type: 'broadcast', event: 'pos', payload: pos })
  if (duet.groupId) {
    supabase.from('live_sessions').update({
      manga_id: pos.mangaId, manga_title: currentManga ? titleOf(currentManga) : '',
      chapter_index: pos.chapterIndex, page: pos.page, updated_at: new Date().toISOString()
    }).eq('id', duet.inviteId).then(() => {})
  } else {
    supabase.from('invites').update({ chapter_id: chapters[pos.chapterIndex]?.id || null, chapter_index: pos.chapterIndex }).eq('id', duet.inviteId).then(() => {})
  }
}
window.startGroupLive = async groupId => {
  const title = await auraModal({ title: 'Ler junto ao vivo', body: 'Qual obra o grupo vai ler agora? Você guia a rolagem e todo mundo acompanha a página em tempo real.', input: { placeholder: 'Ex.: Jujutsu Kaisen' }, okText: 'Buscar', cancelText: 'Cancelar' })
  if (!title?.trim()) return
  if (!await guardCheck(title, 'grupo')) return
  let list = []
  try { list = await searchManga(title.trim()) } catch {}
  if (!list.length) { toast('Não achei essa obra no catálogo.'); return }
  const m = list[0]
  const { data: sess, error } = await supabase.from('live_sessions')
    .insert({ group_id: groupId, host_id: user.id, manga_id: m.id, manga_title: titleOf(m), chapter_index: 0, page: 1 })
    .select().single()
  if (error) { toast(dbErr(error, 'Não abriu a sala ao vivo agora. O dono precisa rodar a atualização do banco.')); return }
  joinDuet(sess.id, 'host', m.id, groupId)
  await openManga(m.id)
  toast('Sala ao vivo aberta! Abre um capítulo: o grupo acompanha tua página.', true)
  if (chapters.length) readChapter(0, true)
}
window.joinGroupLive = async sessionId => {
  const { data: sess } = await supabase.from('live_sessions').select('*').eq('id', sessionId).maybeSingle()
  if (!sess) { toast('Essa sala já fechou.'); return }
  joinDuet(sess.id, 'guest', sess.manga_id, sess.group_id)
  await openManga(sess.manga_id)
  const idx = sess.chapter_index || 0
  if (chapters[idx]) { duet.chapterIndex = idx; readChapter(idx, true); setTimeout(() => gotoPage(sess.page || 1, false), 600) }
  toast('Você entrou na leitura ao vivo do grupo!', true)
}
window.endGroupLive = async () => {
  if (duet?.groupId && duet.role === 'host')
    await supabase.from('live_sessions').delete().eq('id', duet.inviteId)
  leaveDuet(); toast('Leitura ao vivo encerrada.', true); render()
}
function leaveDuet() { if (duet?.channel) supabase.removeChannel(duet.channel); duet = null }
window.acceptDuet = async inviteId => {
  const { data: inv } = await supabase.from('invites').select('*').eq('id', inviteId).single()
  if (!inv) return
  await supabase.from('invites').update({ status: 'accepted' }).eq('id', inviteId)
  joinDuet(inviteId, 'guest', inv.manga_id)
  await openManga(inv.manga_id)
  if (inv.chapter_index != null && chapters[inv.chapter_index]) { duet.chapterIndex = inv.chapter_index; readChapter(inv.chapter_index, true) }
}
let readerState = null // { index, chapter, pages, page, mode, brightness, uiTimer }
async function fetchChapterPages(chapter) {
  // Tenta a versão principal e as alternativas do mesmo número (outro grupo/idioma).
  const versions = [chapter, ...(chapter._alts || [])]
  let lastErr
  for (const v of versions) {
    try {
      const pages = await chapterPages(v.id)
      if (pages.length) return { pages, version: v }
    } catch (e) { lastErr = e }
  }
  throw lastErr || new Error('sem-paginas')
}
window.readChapter = async (i, fromDuet = false) => {
  const c = chapters[i]; if (!c) return
  if (duet) duet.chapterIndex = i
  document.querySelector('#reader')?.remove()
  document.querySelector('.chapterDrawer')?.remove()
  document.body.insertAdjacentHTML('beforeend',
    `<div class="reader" id="reader">${auraLoad('Capítulo ' + esc(c.attributes.chapter ?? i + 1), 'Carregando as páginas...')}</div>`)
  document.body.style.overflow = 'hidden'
  try {
    const { pages, version } = await fetchChapterPages(c)
    const saved = localProgress.all().find(r => r.manga_id === currentManga.id)
    const startPage = saved?.chapter_id === c.id && saved.page > 1 && saved.page <= pages.length ? saved.page : 1
    readerState = {
      index: i, chapter: c, version, pages, page: startPage,
      mode: prefs.get('readerMode', 'scroll'),
      brightness: prefs.get('brightness', 100),
      totalPages: pages.length
    }
    renderReader()
    db.saveProgress(currentManga, c, startPage)
    observePages(i, c)
    if (duet?.role === 'host') broadcastPos({ mangaId: currentManga.id, chapterIndex: i, page: startPage })
    if (startPage > 1) setTimeout(() => gotoPage(startPage, false), 80)
  } catch (e) {
    const el = $('#reader')
    if (el) el.innerHTML = `<div class="readerError">
      <img src="/logo.webp" alt=""/>
      <h2 style="margin:0">Esse capítulo não abriu</h2>
      <p class="muted" style="max-width:380px">A fonte tirou ou travou esse capítulo agora. Tenta de novo em instantes ou abre outro capítulo — tua leitura continua salva.</p>
      <div class="row" style="justify-content:center">
        <button class="btn" onclick="readChapter(${i})">Tentar de novo</button>
        ${i < chapters.length - 1 ? `<button class="btn ghost" onclick="readChapter(${i + 1})">Próximo capítulo</button>` : ''}
        <button class="btn ghost" onclick="closeReader()">Voltar</button>
      </div></div>`
  }
}
function readerToolsHtml() {
  const st = readerState, i = st.index
  const done = completedChapters.has(st.chapter.id)
  return `
  <div class="brightOverlay" style="opacity:${Math.max(0, (100 - st.brightness)) / 130}"></div>
  <div class="readerTop">
    <button class="iconCircle" onclick="closeReader()" aria-label="Voltar">${icon('chevL', 20)}</button>
    <b class="readerTitle">${esc(titleOf(currentManga))} · Cap. ${esc(st.chapter.attributes.chapter ?? i + 1)}${done ? ' <span class="readerDone">✓ lido</span>' : ''}</b>
    <span class="readerPageInfo" id="readerPageInfo">${st.page}/${st.totalPages}</span>
  </div>
  ${st.mode === 'pages' ? `<button class="tapZone left" onclick="stepPage(-1)" aria-label="Página anterior"></button>
  <button class="tapZone right" onclick="stepPage(1)" aria-label="Próxima página"></button>` : ''}
  <div class="readerBottom">
    <div class="readerProgress"><i id="readerBar" style="width:${Math.round(st.page / st.totalPages * 100)}%"></i></div>
    <div class="readerTools">
      <button class="toolBtn" onclick="readChapter(${i - 1})" ${i === 0 ? 'disabled' : ''}>${icon('chevL', 21)}Anterior</button>
      <button class="toolBtn" onclick="openChapterDrawer()">${icon('list', 21)}Capítulos</button>
      <button class="toolBtn ${st.mode === 'pages' ? 'on' : ''}" onclick="toggleReaderMode()">${icon('book', 21)}${st.mode === 'pages' ? 'Páginas' : 'Rolagem'}</button>
      <button class="toolBtn" onclick="toggleReaderMore()">${icon('settings', 21)}Opções</button>
      <button class="toolBtn" onclick="readChapter(${i + 1})" ${i >= chapters.length - 1 ? 'disabled' : ''}><span style="transform:scaleX(-1);display:flex">${icon('chevL', 21)}</span>Próximo</button>
    </div>
    <div class="readerMore" id="readerMore" hidden>
      <div class="brightRow">${icon('sun', 18)}
        <input type="range" min="25" max="100" value="${st.brightness}" aria-label="Brilho" oninput="setBrightness(this.value)"/>
        <span id="brightVal">${st.brightness}%</span></div>
      <div class="readerMoreRow">
        <button class="toolBtn" onclick="readerFav()">${icon('heart', 20)}Favoritar</button>
        <button class="toolBtn" onclick="readerComment()">${icon('message', 20)}Comentar</button>
        <button class="toolBtn" onclick="readerFullscreen()">${icon('maximize', 20)}Tela cheia</button>
        <button class="toolBtn" onclick="downloadChapter(${i})">${icon('download', 20)}Offline${isVip() ? '' : ' VIP'}</button>
      </div>
    </div>
    <p class="muted readerHint" id="duetStatus">${liveStatusText() || 'Toca na tela pra esconder os controles'}</p>
  </div>`
}
window.toggleReaderMore = () => { const el=$('#readerMore'); if(el) el.hidden=!el.hidden; pokeReaderUi() }
function renderReader() {
  const st = readerState, el = $('#reader')
  if (!el || !st) return
  el.className = 'reader' + (st.mode === 'pages' ? ' modePages' : '')
  el.innerHTML = `<div class="readerPages" onclick="readerTap(event)">
    ${st.pages.map((p, n) => `<figure class="pageWrap ${n + 1 === st.page ? 'current' : ''}" data-page="${n + 1}">
      <span class="pageLoading">Carregando página ${n + 1}...</span>
      <img class="page" data-page="${n + 1}" loading="${n < 3 ? 'eager' : 'lazy'}" src="${esc(p.src)}"
        data-fallback="${esc(p.fallback)}" data-direct="${esc(p.direct)}" alt=""
        onload="this.parentElement.classList.add('loaded')" onerror="pageError(this)"/></figure>`).join('')}
    <section class="readerEnd">
      <div class="readerEndCheck">✓</div>
      <h2>Capítulo ${esc(st.chapter.attributes.chapter ?? st.index + 1)} concluído</h2>
      <p>Ele fica marcado como <b>lido</b> na lista de capítulos.</p>
      <div class="row" style="justify-content:center;flex-wrap:wrap">
        ${st.index < chapters.length - 1 ? `<button class="btn" onclick="readChapter(${st.index + 1})">Próximo capítulo</button>` : ''}
        <button class="btn ghost" onclick="openChapterDrawer()">Ver capítulos</button>
        <button class="btn ghost" onclick="closeReader()">Voltar pra obra</button>
      </div>
    </section>
  </div>${readerToolsHtml()}`
  el.scrollTop = 0
  pokeReaderUi()
}
function pokeReaderUi() {
  const el = $('#reader'); if (!el) return
  el.classList.remove('uiHidden')
  clearTimeout(readerState?.uiTimer)
  if (readerState) readerState.uiTimer = setTimeout(() => $('#reader')?.classList.add('uiHidden'), 4200)
}
window.readerTap = e => {
  if (e.target.closest('button,input,.readerTop,.readerBottom')) return
  const el = $('#reader')
  if (el.classList.contains('uiHidden')) pokeReaderUi()
  else if (readerState?.mode !== 'pages') el.classList.add('uiHidden')
}
window.setBrightness = v => {
  readerState.brightness = Number(v)
  prefs.set('brightness', readerState.brightness)
  const o = document.querySelector('.brightOverlay')
  if (o) o.style.opacity = Math.max(0, (100 - readerState.brightness)) / 130
  const label = $('#brightVal'); if (label) label.textContent = v + '%'
  pokeReaderUi()
}
window.toggleReaderMode = () => {
  readerState.mode = readerState.mode === 'pages' ? 'scroll' : 'pages'
  prefs.set('readerMode', readerState.mode)
  const page = readerState.page
  renderReader()
  observePages(readerState.index, readerState.chapter)
  setTimeout(() => gotoPage(page, false), 60)
}
window.stepPage = dir => gotoPage(readerState.page + dir, true)
function gotoPage(page, animate = true) {
  const st = readerState; if (!st) return
  st.page = Math.min(st.totalPages, Math.max(1, page))
  if (st.mode === 'pages') {
    document.querySelectorAll('#reader .pageWrap').forEach(el =>
      el.classList.toggle('current', Number(el.dataset.page) === st.page))
    markPageSeen(st.page)
  } else {
    document.querySelector(`#reader [data-page="${st.page}"]`)
      ?.scrollIntoView({ behavior: animate ? 'smooth' : 'auto', block: 'start' })
  }
  updateReaderInfo()
  pokeReaderUi()
  if (duet?.role === 'host' && currentManga)
    broadcastPos({ mangaId: currentManga.id, chapterIndex: st.index, page: st.page })
}
function updateReaderInfo() {
  const st = readerState; if (!st) return
  const info = $('#readerPageInfo'); if (info) info.textContent = `${st.page}/${st.totalPages}`
  const bar = $('#readerBar'); if (bar) bar.style.width = Math.round(st.page / st.totalPages * 100) + '%'
}
window.openChapterDrawer = () => {
  if (!readerState) return
  document.querySelector('.chapterDrawer')?.remove()
  const st = readerState
  document.body.insertAdjacentHTML('beforeend', `<div class="sheetOverlay" onclick="closeChapterDrawer()"></div>
  <aside class="chapterDrawer">
    <div class="row" style="justify-content:space-between;margin-bottom:14px">
      <b style="font-size:18px">Capítulos</b>
      <button class="iconCircle" onclick="closeChapterDrawer()" aria-label="Fechar">${icon('x', 19)}</button></div>
    <div class="search big"><span class="searchIc">${icon('search', 19)}</span>
      <input placeholder="Buscar capítulo" inputmode="numeric" oninput="filterDrawer(this.value)"/></div>
    <div id="drawerList">${chapters.map((c, i) => { const done=completedChapters.has(c.id); const pct=chapterPct(c); return `<button class="chapter ${done?'chapterDone':''}" data-num="${esc(c.attributes.chapter ?? i + 1)}"
      style="--pct:${pct}%;${i === st.index ? 'border-color:var(--red)' : ''}" onclick="closeChapterDrawer();readChapter(${i})">
      <span class="chapterCheck">${done?'✓':''}</span>
      <span class="chapterMain"><b>Capítulo ${esc(c.attributes.chapter ?? i + 1)}</b>${c.attributes.title ? `<small>${esc(c.attributes.title)}</small>` : ''}${done?'<small class="doneLabel">Lido</small>':pct?`<small class="doneLabel">Lendo · ${pct}%</small><span class="chapterBar"><i style="width:${pct}%"></i></span>`:''}</span>
      <span class="langBadge">${esc((c.attributes.translatedLanguage || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').toUpperCase())}</span></button>` }).join('')}</div>
  </aside>`)
}
window.closeChapterDrawer = () => { document.querySelector('.chapterDrawer')?.remove(); document.querySelector('.sheetOverlay')?.remove() }
window.filterDrawer = q => document.querySelectorAll('#drawerList .chapter').forEach(el =>
  el.style.display = el.dataset.num.includes(q.trim()) ? '' : 'none')
window.readerFav = async () => { await toggleFav(currentManga.id) }
window.readerComment = () => { closeReader(); setTimeout(() => $('#comment')?.focus(), 350) }
window.readerFullscreen = () => {
  const el = $('#reader')
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  else el?.requestFullscreen?.().catch(() => toast('Tela cheia não disponível neste navegador.'))
  pokeReaderUi()
}
let pageObserver = null, lastBroadcast = 0
const pageSeenAt = new Map()
function observePages(chapterIndex, chapter) {
  pageObserver?.disconnect()
  pageSeenAt.clear()
  if (readerState?.mode === 'pages') { markPageSeen(readerState.page); return }
  pageObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      const page = Number(e.target.dataset.page)
      if (e.isIntersecting && e.intersectionRatio >= 0.35) {
        if (readerState) { readerState.page = page; updateReaderInfo() }
        markPageSeen(page)
        if (duet?.role === 'host' && Date.now() - lastBroadcast > 350) {
          lastBroadcast = Date.now()
          broadcastPos({ mangaId: currentManga.id, chapterIndex, page })
        }
      }
    }
  }, { root: $('#reader'), threshold: [0.35, 0.6] })
  document.querySelectorAll('#reader .pageWrap').forEach(el => pageObserver.observe(el))
}
function markPageSeen(page) {
  // Anti-burla: página só conta depois de ficar visível de verdade por
  // alguns segundos, e quem valida é o servidor (função reading-progress).
  if (!readerState || pageSeenAt.has(page)) return
  pageSeenAt.set(page, Date.now())
  const { chapter, totalPages } = readerState
  const manga = currentManga
  sendPageEvent(manga, chapter, page, totalPages, 'seen')
  setTimeout(() => {
    if (!readerState || readerState.chapter.id !== chapter.id) return
    const stillHere = readerState.mode === 'pages'
      ? readerState.page === page
      : Math.abs(readerState.page - page) <= 1
    if (stillHere) sendPageEvent(manga, chapter, page, totalPages, 'confirm')
  }, 2600)
  saveChapterProgress(manga.id, chapter.id, page, totalPages)
  if (page === totalPages) markChapterCompleted(manga.id, chapter.id)
  if (page % 4 === 0 || page === totalPages) db.saveProgress(manga, chapter, page)
}
let pageEventQueue = Promise.resolve()
function sendPageEvent(manga, chapter, page, totalPages, phase) {
  pageEventQueue = pageEventQueue.then(async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      const r = await fetch('/api/reading-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({
          manga_id: manga.id, manga_title: titleOf(manga),
          chapter_id: chapter.id, chapter_number: String(chapter.attributes.chapter ?? ''),
          page, total_pages: totalPages, phase,
          total_chapters: chapters.length
        })
      })
      const j = await r.json().catch(() => ({}))
      if (j.chapter_completed) { markChapterCompleted(manga.id, chapter.id); toast('Capítulo concluído e marcado como lido!', true) }
      if (j.manga_completed) toast('Mangá completo! Conta pro ranking do mês.', true)
    } catch {}
  })
}
window.closeReader = () => {
  pageObserver?.disconnect()
  const listEl = $('#chapterList'); if (listEl) listEl.innerHTML = chapterListHtml()
  if (readerState && currentManga) db.saveProgress(currentManga, readerState.chapter, readerState.page)
  readerState = null
  $('#reader')?.remove()
  closeChapterDrawer()
  document.body.style.overflow = ''
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
}
window.pageError = img => {
  const step = Number(img.dataset.step || 0)
  const next = step === 0 ? img.dataset.fallback : step === 1 ? img.dataset.direct : ''
  img.dataset.step = step + 1
  if (next) { img.src = next; return }
  const wrap = img.parentElement
  wrap.classList.add('failed')
  wrap.querySelector('.pageLoading').innerHTML = `Página ${img.dataset.page} não carregou. <button class="btn small" onclick="retryPage(this)">Tentar de novo</button>`
}
window.retryPage = btn => {
  const wrap = btn.closest('.pageWrap'), img = wrap.querySelector('img.page')
  wrap.classList.remove('failed')
  wrap.querySelector('.pageLoading').textContent = 'Carregando página ' + img.dataset.page + '...'
  img.dataset.step = 0
  img.src = img.src.split('&retry=')[0] + '&retry=' + Date.now()
}

async function vLibrary() {
  const [favs, prog, downloads] = await Promise.all([db.favs(), db.progress(), offlineList().catch(() => [])])
  return `<div class="pageHead"><span class="pageIcon">${icon('library', 26)}</span><h1>Biblioteca</h1></div>
  <p class="pageSub">Continue de onde parou, capítulo e página, e suas obras favoritas.</p>
  ${adHtml()}
  <div class="sectionHead"><span class="sectionIcon plain">${icon('clock', 20)}</span><h2>Continuar lendo</h2><span class="muted sectionNote">· seu histórico de leitura</span></div>
  ${prog.length ? `<div class="grid">${prog.map(progressCard).join('')}</div>` : '<p class="muted">Nada por aqui ainda. Bora ler?</p>'}
  <div class="sectionHead"><span class="sectionIcon plain">${icon('heart', 20)}</span><h2>Favoritos</h2></div>
  ${favs.length ? `<div class="grid">${favs.map(f => `<button class="card" onclick="openManga('${f.manga_id}')"><span class="coverWrap"><img loading="lazy" src="${esc(f.cover_url || '/logo.webp')}" alt=""/><span class="lerBadge">${icon('play', 11)} LER</span></span><span class="cardBody"><b>${esc(f.manga_title)}</b></span></button>`).join('')}</div>` : '<p class="muted">Sem favoritos ainda.</p>'}
  <div class="sectionHead"><span class="sectionIcon plain">${icon('download', 20)}</span><h2>Baixados pra ler offline</h2><span class="muted sectionNote">· VIP, fica só neste aparelho</span></div>
  ${downloads.length ? downloads.map(d => `<div class="panel row person">
    <img class="avatar" style="width:52px;height:52px;border-radius:16px" src="${esc(d.cover_url || '/logo.webp')}" alt=""/>
    <b class="personName"><span class="uName">${esc(d.manga_title)}</span><small class="muted" style="display:block">Capítulo ${esc(d.chapter_number)} · ${d.pages} páginas · ${(d.bytes / 1048576).toFixed(1)} MB</small></b>
    <button class="btn small" onclick="openOffline('${esc(d.key)}')">Ler offline</button>
    <button class="btn small ghost" onclick="deleteOffline('${esc(d.key)}')">Apagar</button></div>`).join('')
    : `<p class="muted">${isVip() ? 'Nenhum capítulo baixado ainda. Abre um capítulo e toca em Offline no leitor.' : 'Baixar capítulo pra ler sem internet é do VIP.'}</p>${isVip() ? '' : '<button class="btn" onclick="go(\'vip\')">Assinar VIP</button>'}`}`
}
async function vCommunity() {
  const tabs = [['groups','users','Grupos'],['readers','search','Leitores'],['chat','message','Chat VIP'],['board','heart','Quadro privado'],['ranking','trophy','Ranking']]
  const head = `<div class="pageHead"><span class="pageIcon">${icon('users', 26)}</span><h1>Comunidade</h1></div>
  <p class="pageSub">Grupos por obra, leitores pra seguir, chat VIP, quadro privado e ranking.</p>
  <div class="chips communityTabs">${tabs.map(([t,i,l]) => `<button class="chip ${communityTab===t?'on':''}" onclick="communityTab='${t}';render()">${icon(i,15)} ${l}</button>`).join('')}</div>`
  if (communityTab === 'chat') return head + await vChat()
  if (communityTab === 'board') return head + await vBoard()
  if (communityTab === 'ranking') return head + await vRanking()
  if (communityTab === 'groups') return head + await vGroups()
  const { data: people } = await supabase.from('profiles').select('id,username,display_name,avatar_url,vip_until,is_admin,created_at').neq('id', user.id).limit(80)
  const { data: follows } = await supabase.from('follows').select('following_id').eq('follower_id', user.id)
  const following = new Set((follows || []).map(f => f.following_id))
  const q = communityQuery.toLowerCase().replace(/^@/, '')
  const list = (people || []).filter(p => !q || (p.username + ' ' + (p.display_name || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')).toLowerCase().includes(q))
  return head + `<div class="sectionHead"><span class="sectionIcon plain">${icon('users', 20)}</span><h2>Pesquisar leitores</h2></div>
  <div class="search big"><span class="searchIc">${icon('search', 20)}</span><input id="cq" placeholder="Buscar pelo @usuário ou nome" value="${esc(communityQuery)}" oninput="communityQuery=this.value;clearTimeout(window._cqT);window._cqT=setTimeout(render,450)"/></div>
  ${list.map(p => `<div class="panel row person">
    <button class="personMain" onclick="openPublicProfile('${p.id}')">
      <img class="avatar" style="width:52px;height:52px" src="${esc(avatarSrc(p))}" alt=""/>
      <b class="personName"><span class="uName">@${esc(p.username)}</span>${badgesHtml(p, {})}<small class="muted" style="display:block">${esc(p.display_name || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}</small></b>
    </button>
    <button class="btn small followBtn ${following.has(p.id) ? 'ghost' : ''}" onclick="toggleFollow('${p.id}')">${following.has(p.id) ? 'Seguindo' : 'Seguir'}</button></div>`).join('') || '<p class="muted">Nenhum leitor encontrado com esse nome.</p>'}`
}
window.communityTab = 'groups'
Object.defineProperty(window, 'communityTab', { get: () => communityTab, set: v => communityTab = v })
window.communityQuery = ''
Object.defineProperty(window, 'communityQuery', { get: () => communityQuery, set: v => communityQuery = v })
window.toggleFollow = async id => {
  const { data } = await supabase.from('follows').select('*').eq('follower_id', user.id).eq('following_id', id).maybeSingle()
  if (data) await supabase.from('follows').delete().eq('follower_id', user.id).eq('following_id', id)
  else await supabase.from('follows').insert({ follower_id: user.id, following_id: id })
  render()
}
async function vProfile() {
  if (!profile) profile = defaultProfile()
  const [favs, prog, stats] = await Promise.all([db.favs(), db.progress(), readingStats()])
  const { count: followers } = await supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', user.id)
  const { count: following } = await supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', user.id)
  const medalsGot = MEDALS.filter(m => stats[m.metric] >= m.goal && (!m.vip || isVip())).length
  const ep = stats.chapters * 10 + stats.pages
  const minutes = Math.floor(stats.pages / 2)
  const banner = profile.banner_url || prog[0]?.cover_url || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'
  const bannerGradient = banner.startsWith('gradient:') ? BANNER_GRADIENTS[banner.slice(9)] : ''
  const gridItems = profileTab === 'favs'
    ? favs.map(f => `<button class="card" onclick="openManga('${f.manga_id}')"><span class="coverWrap"><img loading="lazy" src="${esc(f.cover_url || '/logo.webp')}" alt=""/><span class="lerBadge">${icon('play', 11)} LER</span></span><span class="cardBody"><b>${esc(f.manga_title)}</b></span></button>`).join('')
    : prog.map(progressCard).join('')
  const th = themeOf(profile)
  return `<div class="profileTheme" style="${th.bg ? `background:${th.bg};` : ''}--profile-accent:${th.accent};--profile-glow:${th.glow}">${decorHtml(profile)}<div class="profileTop">
    <h1 class="profileUser"><span class="uName">@${esc(profile.username || 'leitor')}</span>${isVip() ? '<span class="badge big">VIP</span>' : ''}${isAdmin() ? '<span class="badge big">ADMIN</span>' : ''}</h1>
    <div class="sp"></div>
    <button class="menuBtn" onclick="openProfileMenu()" aria-label="Menu do perfil">${icon('menu', 23)}</button></div>
  <div class="profileBanner" ${bannerGradient ? `style="background:${bannerGradient}"` : ''}>${banner && !bannerGradient ? `<img src="${esc(banner)}" alt=""/>` : ''}<div class="bannerShade"></div></div>
  <div class="profileMain">
    <img class="profileAvatar ${frameClass(profile)}" src="${esc(avatarSrc(profile))}" alt=""/>
    <div class="stats profileStats"><span><b>${prog.length}</b>obras</span><span><b>${followers || 0}</b>seguidores</span><span><b>${following || 0}</b>seguindo</span></div>
  </div>
  <p class="displayName" ${profile.name_color ? `style="color:${esc(profile.name_color)}"` : ''}>${esc(profile.display_name || profile.username || 'leitor')}</p>
  <div class="achRow" id="ownBadges">${badgesHtml(profile, { mangas: stats.mangas, streak: stats.streak, medals: medalsGot })}</div>
  ${!profile.birth_date ? `<div class="panel agePanel"><b>Confirma tua idade</b><p class="muted">Idade mínima do Aura Reader: 15 anos. Precisa pra criar grupos e manter a conta.</p>
    <div class="row" style="gap:10px"><input type="date" id="birthDate" style="flex:1"/><button class="btn small" onclick="confirmAge()">Confirmar</button></div></div>` : ''}
  <p class="profileBio">${esc(profile.bio || 'ler sozinho nunca mais')}</p>
  <p class="profileMeta"><span>${icon('clock', 15)} ${minutes} min lendo</span><span class="ep">${icon('zap', 15)} ${ep} EP</span><span>${icon('medal', 15)} ${medalsGot} medalhas · ${stats.streak} dias seguidos</span></p>
  <div class="row profileActions"><button class="btn ghost grow" onclick="go('customize')">Editar perfil</button><button class="btn ghost grow" onclick="shareProfile()">Compartilhar perfil</button></div>
  ${isAdmin() ? `<button class="btn adminBtn" onclick="go('admin')">${icon('shield', 18)} Painel admin</button>` : ''}
  <div class="profileTabs">
    <button class="${profileTab === 'grid' ? 'on' : ''}" onclick="profileTab='grid';render()" aria-label="Lendo">${icon('grid', 24)}</button>
    <button class="${profileTab === 'favs' ? 'on' : ''}" onclick="profileTab='favs';render()" aria-label="Favoritos">${icon('heart', 24)}</button></div>
  ${medalShowcaseHtml(stats, isVip())}
  <div class="grid">${gridItems || '<p class="muted">Nenhuma leitura ainda. Bora ler?</p>'}</div></div>`
}
window.shareProfile = async () => {
  const text = `Me segue no Aura Reader: @${profile?.username || 'leitor'} — ler sozinho nunca mais`
  try {
    if (navigator.share) await navigator.share({ title: 'Aura Reader', text, url: location.href })
    else { await navigator.clipboard.writeText(text + ' ' + location.href); toast('Link copiado!', true) }
  } catch {}
}
// Menu três risquinhos: tudo organizado aqui, nada jogado no perfil.
window.openProfileMenu = () => {
  closeProfileMenu()
  const item = (ic, title, sub, onclick, danger = '') =>
    `<button class="menuItem ${danger}" onclick="closeProfileMenu();${onclick}">
      <span class="menuIc">${icon(ic, 21)}</span>
      <span>${title}<small>${sub}</small></span><span class="chev">›</span></button>`
  document.body.insertAdjacentHTML('beforeend', `<div class="sheetOverlay" onclick="closeProfileMenu()"></div>
  <div class="sheet" role="dialog" aria-label="Menu do perfil">
    <div class="sheetHandle"></div>
    <div class="sheetHead"><img class="${frameClass(profile)}" src="${esc(avatarSrc(profile))}" alt=""/>
      <div><b>${esc(profile.display_name || profile.username || 'leitor')}</b>
      <small>@${esc(profile.username || 'leitor')} · ${esc(user.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}</small></div></div>
    <p class="menuSection">MINHA CONTA</p>
    ${item('user', 'Minha conta', 'Nome, bio, e-mail, telefone e senha', "go('settings')")}
    ${item('palette', 'Personalizar perfil', 'Foto de personagem, banner, moldura e cor', "go('customize')")}
    ${item('bell', 'Notificações', 'Avisos e preferências', "go('notifications')")}
    ${item('sun', 'Aparência e leitura', 'Brilho, modo de leitura e qualidade', "go('appearance')")}
    <p class="menuSection">AURA READER</p>
    ${item('medal', 'Medalhas', '1.000 medalhas de personagem', "go('medals')")}
    ${item('trophy', 'Ranking do mês', '50 mangás completos · top 3 VIP grátis', "go('ranking')")}
    ${item('message', 'Chat VIP', 'Convites pra ler junto e dueto', "go('chat')")}
    ${item('heart', 'Quadro privado', 'Casal/amigo, com senha', "go('board')")}
    ${item('crown', 'Assinatura VIP', isVip() ? 'VIP ativo' : 'R$ 9,90/mês · Pix no app', "go('vip')")}
    ${isAdmin() ? item('shield', 'Painel admin', 'Usuários e biblioteca privada', "go('admin')") : ''}
    <p class="menuSection">MAIS</p>
    ${item('info', 'Sobre nós', 'Aura Reader · @aurareaderofc', "go('about')")}
    ${item('help', 'Suporte', 'Ajuda e abrir chamado', "go('support')")}
    ${item('database', 'Meus dados', 'Privacidade, baixar dados e excluir conta', "go('data')")}
    ${item('logout', 'Sair', 'Encerrar sessão neste aparelho', 'logout()', 'danger')}
  </div>`)
}
window.closeProfileMenu = () => {
  document.querySelector('.sheet')?.remove()
  document.querySelector('.sheetOverlay')?.remove()
}
const menuHead = title => `<div class="menuPageHead">
  <button class="iconCircle" onclick="go('profile')" aria-label="Voltar ao perfil">${icon('chevL', 20)}</button>
  <h1>${title}</h1></div>`
let showAllChars = false
const AVATAR_FIRST = [
  ['Tanjiro Kamado','Demon Slayer'],['Monkey D. Luffy','One Piece'],['Naruto Uzumaki','Naruto'],
  ['Nezuko Kamado','Demon Slayer'],['Satoru Gojo','Jujutsu Kaisen'],['Itoshi Rin','Blue Lock'],
  ['Asta','Black Clover'],['Son Goku','Dragon Ball'],['Izuku Midoriya','My Hero Academia'],
  ['Anya Forger','Spy x Family'],['Kakashi Hatake','Naruto'],['Zenitsu Agatsuma','Demon Slayer'],
  ['Nami','One Piece'],['Sung Jinwoo','Solo Leveling'],['Frieren','Frieren']
]
const AVATAR_CHARACTERS = (() => {
  const first = AVATAR_FIRST.map(([name, work]) => ({ name, work }))
  const seen = new Set(first.map(c => c.name))
  return [...first, ...CHARACTERS.filter(c => !seen.has(c.name))].slice(0, 100)
})()
async function vSettings() {
  if (!profile) profile = defaultProfile()
  return `${menuHead('Minha conta')}
  <section class="settingsCard">
    <h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('user', 20)}</span> Minha conta</h2>
    <label>Nome de exibição</label>
    <input id="displayName" value="${esc(profile.display_name || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}" placeholder="Ex.: zorak rs"/>
    <label style="margin-top:14px;display:block">Bio</label>
    <textarea id="bio" rows="3">${esc(profile.bio || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}</textarea>
    <button class="btn" style="margin-top:14px" onclick="saveNameBio()">Salvar nome e bio</button>
    <p id="msg"></p>
    <hr class="settingsHr"/>
    <label>✉ E-mail da conta</label>
    <input id="emailField" value="${esc(user.email || profile.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}" readonly/>
    <p class="muted settingsNote">Serve para entrar na conta, gerar o Pix do VIP e receber a senha temporária se você esquecer a senha. E-mail confirmado ✓. Se trocar, pedimos confirmação nova com código de 6 dígitos no e-mail novo.</p>
    <label>Telefone / WhatsApp</label>
    <input id="phone" inputmode="tel" placeholder="(11) 99999-9999" value="${esc(profile.phone || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}"/>
    <button class="btn ghost" style="margin-top:12px" onclick="savePhone()">Salvar telefone</button>
    <hr class="settingsHr"/>
    <label>Username (@)</label>
    <input id="username" value="${esc(profile.username || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}"/>
    <button class="btn ghost" style="margin-top:12px" onclick="saveUsername()">Salvar username</button>
    <hr class="settingsHr"/>
    <label>Trocar senha</label>
    <input id="newpass" type="password" placeholder="Nova senha"/>
    <button class="btn ghost" style="margin-top:12px" onclick="changePass()">Trocar senha</button>
  </section>`
}
async function vCustomize() {
  if (!profile) profile = defaultProfile()
  const chars = showAllChars ? AVATAR_CHARACTERS : AVATAR_CHARACTERS.slice(0, 15)
  const vipLock = canCustomize() ? '' : ' <span class="badge">VIP</span>'
  return `${menuHead('Personalizar perfil')}
  <section class="settingsCard">
    <h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('palette', 21)}</span> Personalizar perfil</h2>
    <p class="muted">Foto de personagem para todo mundo. No <b>VIP</b>: foto animada, banner atrás do perfil, moldura e cor do perfil — visível para quem te segue.</p>
    <h3 class="settingsLabel">FOTO DE PERFIL · PERSONAGEM DE ANIME</h3>
    <div class="charGrid">${chars.map((c, i) => { const art = characterArt(c, i); const on = profile.avatar_url === art.src; return `
      <button class="charPick ${on ? 'on' : ''}" onclick="pickCharacter(${i})" title="${esc(c.name)} de ${esc(c.work)}">
        <img loading="lazy" src="${esc(imgSrc(art.src))}" alt="${esc(c.name)}" style="object-position:${art.pos}" onerror="this.onerror=null;this.src='/logo.webp'"/></button>` }).join('')}</div>
    <button class="linkBtn" onclick="showAllChars=!showAllChars;render()">${showAllChars ? 'Ver menos personagens' : 'Ver os 100 personagens'}</button>
    <div class="row" style="margin-top:10px">
      <label class="btn ghost uploadBtn">📷 Enviar minha foto<input type="file" accept="image/*" hidden onchange="uploadPhoto(this,'avatar')"/></label>
      <span class="muted">Foto comum é grátis; GIF animado é VIP.</span>
    </div>
    <button class="animatedRow" onclick="toggleAnimated()">
      <span><b>✦ Foto animada${vipLock}</b><small>Aura neon pulsante em volta da sua foto, em todo o app.</small></span>
      <span class="checkBox ${profile.avatar_animated && canCustomize() ? 'on' : ''}">${profile.avatar_animated && canCustomize() ? '✓' : ''}</span>
    </button>
    <h3 class="settingsLabel">BANNER ATRÁS DO PERFIL${vipLock}</h3>
    <div class="bannerGrid">
      ${Object.entries(BANNER_GRADIENTS).map(([name, g]) => `<button class="bannerPick ${profile.banner_url === 'gradient:' + name ? 'on' : ''}" style="background:${g}" onclick="pickBanner('gradient:${name}')" aria-label="Banner ${name}"></button>`).join('')}
      ${AVATAR_CHARACTERS.slice(0, 6).map((c, i) => { const art = characterArt(c, i); return `<button class="bannerPick img ${profile.banner_url === art.src ? 'on' : ''}" onclick="pickBanner('${esc(art.src)}')" title="${esc(c.name)}"><img loading="lazy" src="${esc(imgSrc(art.src))}" alt="${esc(c.name)}" style="object-position:${art.pos}" onerror="this.onerror=null;this.src='/logo.webp'"/></button>` }).join('')}
    </div>
    <div class="row" style="margin-top:10px">
      <label class="btn ghost uploadBtn">🖼 Minha imagem<input type="file" accept="image/*" hidden onchange="uploadPhoto(this,'banner')"/></label>
      <button class="btn ghost" onclick="pickBanner('')">Tirar banner</button>
    </div>
    <h3 class="settingsLabel">MOLDURA DO PERFIL${vipLock}</h3>
    <div class="frameRow">${Object.entries(FRAME_LABEL).map(([key, label]) => `
      <button class="framePick ${(profile.frame || 'none') === key ? 'on' : ''}" onclick="pickFrame('${key}')">
        <img class="frame-${key}" src="${esc(avatarSrc(profile))}" alt=""/><small class="${key === 'ouro' ? 'goldLabel' : ''}">${label}</small></button>`).join('')}</div>
    <h3 class="settingsLabel">COR DO SEU NOME${vipLock}</h3>
    <div class="colorRow">${NAME_COLORS.map(c => `
      <button class="colorPick ${(profile.name_color || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44') === c ? 'on' : ''}" style="background:${c || '#141011'}" onclick="pickNameColor('${c}')">${c ? 'A' : '–'}</button>`).join('')}
      <b style="color:${esc(profile.name_color || '#3d8bff')}">${esc(profile.display_name || profile.username || 'seu nome')}</b></div>
    <h3 class="settingsLabel">PERFIL COLORIDO ESTILO DISCORD${vipLock}</h3>
    <p class="muted" style="margin:0 0 12px">Pinta a tela do perfil inteira — a tua e a que os outros veem. Só VIP.</p>
    <div class="themeGrid">${Object.entries(PROFILE_THEMES).map(([key,t]) => `
      <button class="themePick ${(profile.profile_theme||'none')===key?'on':''}" style="background:${t.bg||'#141011'}" onclick="pickProfileTheme('${key}')"><span style="color:${t.accent}">●</span>${t.label}</button>`).join('')}</div>
    <h3 class="settingsLabel">ENFEITE DE ANIME NO PERFIL${vipLock}</h3>
    <div class="chips">${Object.entries(PROFILE_DECOR).map(([key,label]) => `
      <button class="chip ${(profile.profile_decoration||'none')===key?'on':''}" onclick="pickProfileDecor('${key}')">${label}</button>`).join('')}</div>
    <p id="customMsg"></p>
  </section>`
}
window.showAllChars = false
Object.defineProperty(window, 'showAllChars', { get: () => showAllChars, set: v => showAllChars = v })
const customMsg = t => { const el = $('#customMsg'); if (el) el.textContent = t }
function vipGate() {
  if (canCustomize()) return true
  customMsg('Isso é do VIP: foto animada, banner, moldura e cor do nome.')
  go('vip')
  return false
}
window.saveNameBio = async () => {
  const name = $('#displayName').value.trim()
  if (!name) { toast('Coloca um nome de exibição.'); return }
  const err = await updateProfile({ display_name: name, bio: $('#bio').value.trim() })
  $('#msg').innerHTML = err ? `<span class="err">${esc(err.message)}</span>` : '<span class="ok">Nome e bio salvos no banco!</span>'
  toast(err ? err.message : 'Nome e bio salvos!', !err)
}
window.savePhone = async () => {
  const err = await updateProfile({ phone: $('#phone').value.trim() })
  $('#msg').innerHTML = err ? `<span class="err">${esc(err.message)}</span>` : '<span class="ok">Telefone salvo!</span>'
  toast(err ? err.message : 'Telefone salvo!', !err)
}
window.saveUsername = async () => {
  const username = $('#username').value.trim().replace(/^@/, '').toLowerCase()
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) { toast('Username: 3 a 30 letras, números, ponto ou _.'); return }
  const err = await updateProfile({ username })
  $('#msg').innerHTML = err ? `<span class="err">${esc(err.message)}</span>` : '<span class="ok">Username salvo!</span>'
  toast(err ? err.message : 'Username salvo!', !err)
}
window.pickCharacter = async i => {
  const c = AVATAR_CHARACTERS[i]
  await updateProfile({ avatar_url: characterArt(c, i).src })
  customMsg('Foto de perfil: ' + c.name + ' ✓')
  render()
}
window.toggleAnimated = async () => {
  if (!vipGate()) return
  await updateProfile({ avatar_animated: !profile.avatar_animated })
  render()
}
window.pickBanner = async v => { if (v && !vipGate()) return; await updateProfile({ banner_url: v }); render() }
window.pickFrame = async v => { if (v !== 'none' && !vipGate()) return; await updateProfile({ frame: v }); render() }
window.pickProfileTheme = async v => { if (v !== 'none' && !vipGate()) return; await updateProfile({ profile_theme: v }); customMsg('Tema do perfil: ' + PROFILE_THEMES[v].label + ' ✓'); render() }
window.pickProfileDecor = async v => { if (v !== 'none' && !vipGate()) return; await updateProfile({ profile_decoration: v }); customMsg('Enfeite do perfil salvo ✓'); render() }
window.pickNameColor = async v => { if (v && !vipGate()) return; await updateProfile({ name_color: v }); render() }
window.uploadPhoto = async (input, kind) => {
  const file = input.files?.[0]
  if (!file) return
  if (kind === 'banner' && !vipGate()) return
  if (file.type === 'image/gif' && !canCustomize()) { customMsg('GIF animado é do VIP.'); go('vip'); return }
  customMsg('Enviando imagem...')
  try {
    const dataUrl = file.type === 'image/gif'
      ? await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file) })
      : await resizeImage(file, kind === 'banner' ? 1200 : 512)
    if (dataUrl.length > 1800000) { customMsg('Imagem muito grande. Tenta uma menor.'); return }
    await updateProfile(kind === 'banner' ? { banner_url: dataUrl } : { avatar_url: dataUrl })
    customMsg('Imagem salva ✓')
    render()
  } catch { customMsg('Não deu pra ler essa imagem.') }
}
function resizeImage(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale)
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(img.src)
      resolve(canvas.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}
window.changePass = async () => { const { error } = await supabase.auth.updateUser({ password: $('#newpass').value }); toast(error ? dbErr(error, 'Não trocou a senha agora.') : 'Senha trocada!', !error) }

// ---------- Telas do menu três risquinhos ----------
async function vNotifications() {
  const pref = k => prefs.get('notif-' + k, true)
  let items = []
  try {
    const { data } = await supabase.from('notifications').select('*')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(40)
    items = data || []
  } catch {}
  if (!items.length) {
    try {
      const { data: invs } = await supabase.from('invites')
        .select('*,profiles!invites_from_user_fkey(username)')
        .eq('to_user', user.id).order('created_at', { ascending: false }).limit(10)
      items = (invs || []).map(i => ({
        id: i.id, title: 'Convite pra ler junto',
        body: `@${i.profiles?.username || 'leitor'}: ${i.message || 'vem ler comigo!'}`,
        created_at: i.created_at, read_at: i.status === 'accepted' ? i.created_at : null
      }))
    } catch {}
  }
  const row = (k, title, sub) => `<div class="prefRow"><div class="prefTxt"><b>${title}</b><small>${sub}</small></div>
    <button class="switch ${pref(k) ? 'on' : ''}" onclick="toggleNotifPref('${k}')" aria-label="${title}"><i></i></button></div>`
  return `${menuHead('Notificações')}
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('bell', 20)}</span> Preferências</h2>
    ${row('invites', 'Convites de dueto', 'Quando alguém te chamar pra ler junto')}
    ${row('comments', 'Comentários', 'Respostas e comentários nas obras que você segue')}
    ${row('ranking', 'Ranking e medalhas', 'Virada do mês, prêmio VIP e medalha nova')}
    ${row('newchapters', 'Capítulo novo de favorito', 'Avisa quando sair capítulo novo de obra favoritada')}
    ${row('news', 'Novidades do Aura Reader', 'Avisos do app')}
    <button class="btn" style="margin-top:14px" onclick="enablePush()">${icon('bell', 16)} ${typeof Notification !== 'undefined' && Notification.permission === 'granted' ? 'Notificação no celular: ativada ✓' : 'Ativar notificação no celular'}</button>
    <button class="btn ghost" style="margin-top:10px" onclick="checkNewChapters(true)">Verificar capítulos novos agora</button>
  </section>
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('mail', 20)}</span> Avisos</h2>
    ${items.length ? items.map(n => `<div class="notifItem"><span class="notifDot ${n.read_at ? 'read' : ''}"></span>
      <div><b>${esc(n.title || 'Aviso')}</b><p class="muted" style="margin:3px 0">${esc(n.body || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}</p>
      <small class="muted">${new Date(n.created_at).toLocaleString('pt-BR')}</small></div></div>`).join('')
      : '<p class="muted">Nenhum aviso por aqui ainda. Quando alguém te convidar pra ler junto, aparece aqui.</p>'}
    ${items.some(n => !n.read_at) ? '<button class="btn ghost" style="margin-top:16px" onclick="markNotifsRead()">Marcar tudo como lido</button>' : ''}
  </section>`
}
window.toggleNotifPref = k => { prefs.set('notif-' + k, !prefs.get('notif-' + k, true)); render() }
window.markNotifsRead = async () => {
  try { await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null) } catch {}
  toast('Avisos marcados como lidos.', true); render()
}
async function vAppearance() {
  const mode = prefs.get('readerMode', 'scroll')
  const bright = prefs.get('brightness', 100)
  const quality = prefs.get('quality', 'saver')
  const seg = (cur, val, label, fn) => `<button class="chip ${cur === val ? 'on' : ''}" onclick="${fn}('${val}')">${label}</button>`
  return `${menuHead('Aparência e leitura')}
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('book', 20)}</span> Leitura</h2>
    <label>Modo de leitura</label>
    <div class="chips" style="margin:10px 0 20px">${seg(mode, 'scroll', 'Rolagem', 'setReaderModePref')}${seg(mode, 'pages', 'Página por página', 'setReaderModePref')}</div>
    <label>Brilho padrão da leitura · <span id="brightPrefVal">${bright}%</span></label>
    <div class="brightRow" style="color:var(--sub)">${icon('sun', 18)}
      <input type="range" min="25" max="100" value="${bright}" oninput="setBrightnessPref(this.value)"/></div>
    <label>Qualidade das páginas</label>
    <div class="chips" style="margin:10px 0 4px">${seg(quality, 'saver', 'Leve (celular fraco)', 'setQualityPref')}${seg(quality, 'full', 'Alta qualidade', 'setQualityPref')}</div>
    <p class="muted" style="font-size:13.5px">Leve carrega mais rápido e gasta menos internet. Alta deixa a página mais nítida.</p>
  </section>
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('palette', 20)}</span> Aparência</h2>
    <p class="muted">O Aura Reader é preto com vermelho neon — a aura da casa. Foto, banner, moldura e cor do nome ficam em <b>Personalizar perfil</b>.</p>
    <button class="btn ghost" onclick="go('customize')">Personalizar perfil</button>
  </section>`
}
window.setReaderModePref = v => { prefs.set('readerMode', v); toast('Modo de leitura salvo!', true); render() }
window.setBrightnessPref = v => { prefs.set('brightness', Number(v)); const el = $('#brightPrefVal'); if (el) el.textContent = v + '%' }
window.setQualityPref = v => { prefs.set('quality', v); toast('Qualidade salva!', true); render() }
async function vAbout() {
  return `${menuHead('Sobre nós')}
  <section class="settingsCard" style="text-align:center">
    <img class="aboutLogo" src="/logo.webp" alt="Aura Reader"/>
    <h2 style="margin:0;font-size:27px;font-weight:900">AURA <span style="color:var(--red2)">READER</span></h2>
    <p class="muted" style="margin:8px 0 18px">ler sozinho nunca mais</p>
    <p style="line-height:1.65;text-align:left">O Aura Reader nasceu pra ler mangá, manhwa, manhua e romance de casal num lugar só, com comunidade, medalhas de personagem, dueto sincronizado e quadro privado pra ler com quem você ama.</p>
    <p style="line-height:1.65;text-align:left">Quem faz: <b>@aurareaderofc</b>, criador oficial do app. Segue a gente no Instagram pra novidade, capítulo novo e bastidor.</p>
    <div class="row" style="justify-content:center;margin-top:18px">
      <a class="btn" style="text-decoration:none" href="https://www.instagram.com/aurareaderofc" target="_blank" rel="noopener">Instagram @aurareaderofc</a>
    </div>
    <h3 class="settingsLabel" style="text-align:left;margin-top:24px">FALA COM A GENTE</h3>
    ${supportCards()}
    <p class="muted" style="font-size:13px;margin-top:20px">Versão web · Feito no Brasil</p>
  </section>`
}
async function vSupport() {
  let tickets = []
  try {
    const { data } = await supabase.from('support_tickets').select('*')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(10)
    tickets = data || []
  } catch {}
  const faq = [
    ['O capítulo não abre', 'Fecha e abre de novo; o app tenta outra versão do mesmo capítulo sozinho. Se continuar, abre chamado aqui embaixo com o nome da obra e do capítulo.'],
    ['Não chegou o código do e-mail', 'Olha spam/lixo eletrônico e pede um código novo na tela de confirmação. O remetente é o Aura Reader.'],
    ['Paguei o VIP e não ativou', 'O Pix ativa sozinho quando confirma, sem sair do app. Se passar de 10 minutos, abre chamado com o horário do pagamento.'],
    ['Como ganho VIP grátis no ranking?', 'Lendo 50 mangás completos no mês. Top 3 ganha 30, 15 e 7 dias de VIP na virada do mês.']
  ]
  return `${menuHead('Suporte')}
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('message', 20)}</span> Fala com a gente</h2>
    <p class="muted" style="margin-top:0">Suporte oficial do Aura Reader. Chama no e-mail ou no WhatsApp que a gente responde.</p>
    ${supportCards()}
  </section>
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('help', 20)}</span> Ajuda rápida</h2>
    ${faq.map(([q, a]) => `<div class="prefRow"><div class="prefTxt"><b>${q}</b><small>${a}</small></div></div>`).join('')}
  </section>
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('message', 20)}</span> Abrir chamado</h2>
    <label>Assunto</label>
    <select id="ticketSubject"><option>Capítulo não abre</option><option>Conta e e-mail</option><option>VIP e pagamento</option><option>Ranking e medalhas</option><option>Outro</option></select>
    <label style="display:block;margin-top:16px">Conta o que aconteceu</label>
    <textarea id="ticketBody" rows="4" placeholder="Ex.: One Piece capítulo 1191 não abre, fica carregando..."></textarea>
    <button class="btn" style="margin-top:16px" onclick="sendTicket()">Enviar chamado</button>
    <p class="muted" style="font-size:13.5px">Ou chama direto: <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> · WhatsApp <a href="${SUPPORT_WHATS_LINK}" target="_blank" rel="noopener">${SUPPORT_WHATS}</a> · Instagram <a href="https://www.instagram.com/aurareaderofc" target="_blank" rel="noopener">@aurareaderofc</a></p>
    ${tickets.length ? `<hr class="settingsHr"/><h3 class="settingsLabel">TEUS CHAMADOS</h3>
      ${tickets.map(t => `<div class="notifItem"><span class="notifDot ${t.status === 'open' ? '' : 'read'}"></span>
        <div><b>${esc(t.subject)}</b><p class="muted" style="margin:3px 0">${esc(t.body)}</p>
        <small class="muted">${new Date(t.created_at).toLocaleString('pt-BR')} · ${t.status === 'open' ? 'aberto' : esc(t.status)}</small></div></div>`).join('')}` : ''}
  </section>`
}
window.sendTicket = async () => {
  const subject = $('#ticketSubject').value, body = $('#ticketBody').value.trim()
  if (!body) { toast('Conta o que aconteceu antes de enviar.'); return }
  if (!profileRowOk) await ensureProfileRow()
  const { error } = await supabase.from('support_tickets').insert({ user_id: user.id, email: user.email, subject, body })
  if (error) {
    toast(dbErr(error, 'Chamado não salvou.') + ' Manda pro e-mail aurareaderofc@gmail.com.')
    return
  }
  toast('Chamado aberto! A gente responde no teu e-mail.', true)
  render()
}
async function vData() {
  return `${menuHead('Meus dados')}
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('database', 20)}</span> O que guardamos</h2>
    <p class="muted" style="line-height:1.65">Conta (e-mail, @, nome, bio, foto), leitura (progresso, páginas e capítulos pra medalha/ranking), favoritos, avaliações, comentários, quem você segue e pagamentos VIP. Senha fica só no sistema de login, nunca em texto aberto. Não vendemos teus dados.</p>
    <div class="prefRow"><div class="prefTxt"><b>E-mail da conta</b><small>${esc(user.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}</small></div></div>
    <div class="prefRow"><div class="prefTxt"><b>Username</b><small>@${esc(profile?.username || 'leitor')}</small></div></div>
    <div class="prefRow"><div class="prefTxt"><b>Conta criada em</b><small>${user.created_at ? new Date(user.created_at).toLocaleDateString('pt-BR') : '—'}</small></div></div>
  </section>
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('download', 20)}</span> Baixar meus dados</h2>
    <p class="muted">Um arquivo com teu perfil, favoritos, progresso, avaliações e comentários.</p>
    <button class="btn" onclick="downloadMyData()">${icon('download', 17)} Baixar arquivo</button>
  </section>
  <section class="settingsCard"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('fileText', 20)}</span> Termos e privacidade</h2>
    <p class="muted" style="line-height:1.65">Usando o Aura Reader você concorda em não burlar medalhas/ranking (leitura falsa não conta e pode zerar o prêmio), idade mínima de 15 anos (data de nascimento no cadastro; menor de 15 não cria conta nem grupo), não postar conteúdo proibido/ofensivo em grupos, chat ou comentários — o robô moderador Aura Guard analisa toda mensagem antes de publicar, bloqueia palavras proibidas e variações, links suspeitos, spam e assédio, conta infrações e silencia (1h, 24h, ban de grupo) em caso de reincidência; denúncias vão pra fila do admin — e cuidar da tua senha. VIP é assinatura sem renovação automática: pagou, ativou pelo período; não pagou de novo, volta pro grátis sem dívida. Dúvida sobre dados: aurareaderofc@gmail.com.</p>
  </section>
  <section class="settingsCard" style="border-color:#5a0d14"><h2 class="settingsTitle"><span class="settingsTitleIcon">${icon('trash', 20)}</span> Excluir conta</h2>
    <p class="muted">Apaga perfil, favoritos, progresso, comentários e medalhas. Não tem volta. Se tiver VIP ativo, perde o resto do período.</p>
    <label>Digita EXCLUIR pra confirmar</label>
    <input id="deleteConfirm" placeholder="EXCLUIR" style="margin-top:8px"/>
    <button class="btn" style="margin-top:16px;background:#7f1d1d" onclick="deleteAccount()">Excluir minha conta</button>
  </section>`
}
window.downloadMyData = async () => {
  toast('Preparando teu arquivo...')
  const grab = async (table, col = 'user_id') => {
    try { const { data } = await supabase.from(table).select('*').eq(col, user.id); return data || [] } catch { return [] }
  }
  const [favorites, progress, ratings, comments] = await Promise.all([
    grab('favorites'), grab('progress'), grab('ratings'), grab('comments')])
  const payload = {
    exportado_em: new Date().toISOString(),
    conta: { email: user.email, username: profile?.username, nome: profile?.display_name, bio: profile?.bio, criada_em: user.created_at },
    favoritos: favorites, progresso: progress, avaliacoes: ratings, comentarios: comments
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }))
  a.download = 'aura-reader-meus-dados.json'
  a.click()
  URL.revokeObjectURL(a.href)
  toast('Arquivo baixado!', true)
}
window.deleteAccount = async () => {
  if ($('#deleteConfirm').value.trim() !== 'EXCLUIR') { toast('Digita EXCLUIR pra confirmar.'); return }
  if (!await auraConfirm('Excluir conta?', 'Isso apaga tua conta e toda a leitura. Não tem volta.', 'Excluir pra sempre')) return
  const { data: { session } } = await supabase.auth.getSession()
  const r = await fetch('/api/delete-account', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
    body: JSON.stringify({ confirm: 'EXCLUIR' })
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { toast(j.error || 'Não deu pra excluir agora. Chama o suporte.'); return }
  await supabase.auth.signOut()
  user = null; profile = null
  toast('Conta excluída. Sentiremos tua falta, leitor.', true)
  render()
}

async function readingStats() {
  try {
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0)
    const [pages, chapters, mangaDone, monthDone] = await Promise.all([
      supabase.from('page_views').select('user_id', { count: 'exact', head: true }).eq('user_id', user.id),
      supabase.from('chapter_reads').select('user_id', { count: 'exact', head: true }).eq('user_id', user.id),
      supabase.from('manga_completions').select('user_id', { count: 'exact', head: true }).eq('user_id', user.id),
      supabase.from('manga_completions').select('user_id', { count: 'exact', head: true }).eq('user_id', user.id).gte('completed_at', monthStart.toISOString())
    ])
    const { data: days } = await supabase.from('page_views').select('created_at').eq('user_id', user.id)
      .order('created_at', { ascending: false }).limit(600)
    const daySet = new Set((days || []).map(d => new Date(d.created_at).toDateString()))
    let streak = 0; const cursor = new Date()
    if (!daySet.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1)
    while (daySet.has(cursor.toDateString())) { streak++; cursor.setDate(cursor.getDate() - 1) }
    let localPages = 0, localChapters = 0
    try {
      const all = JSON.parse(localStorage.getItem('aura-chapter-progress-' + user.id) || '{}')
      for (const manga of Object.values(all)) for (const c of Object.values(manga)) { localPages += c.page || 0; if (c.pct >= 90) localChapters++ }
    } catch {}
    return {
      pages: Math.max(pages.count || 0, localPages), chapters: Math.max(chapters.count || 0, localChapters),
      mangas: mangaDone.count || 0, monthMangas: monthDone.count || 0, streak
    }
  } catch { return { pages: 0, chapters: 0, mangas: 0, monthMangas: 0, streak: 0 } }
}
async function vMedals() {
  const stats = await readingStats()
  const unlocked = m => stats[m.metric] >= m.goal && (!m.vip || isVip())
  const totalUnlocked = MEDALS.filter(unlocked).length
  let list = MEDALS.filter(m =>
    (medalFilter === 'all' || (medalFilter === 'free' && !m.vip) || (medalFilter === 'vip' && m.vip) || (medalFilter === 'unlocked' && unlocked(m))) &&
    (!medalQuery || (m.name + m.character + m.work).toLowerCase().includes(medalQuery)))
  const shown = list.slice(0, medalShown)
  return `${menuHead('Medalhas')}${await weeklyChallengeHtml()}<p class="muted">1.000 medalhas de personagem: 300 no gratuito, 700 no VIP, cada uma com a foto do personagem certo. Você desbloqueou <b>${totalUnlocked}</b>. Só conta página vista de verdade: sem pular, sem releitura, capítulo completo com 90% das páginas.</p>
  <p class="muted">Teu progresso: <b style="color:#fff">${stats.mangas} mangás completos</b> • ${stats.chapters} capítulos • ${stats.pages} páginas validadas • ${stats.streak} dias seguidos</p>
  <div class="search"><input id="mq" placeholder="Pesquisar medalha, personagem ou obra..." value="${esc(medalQuery)}" oninput="medalQuery=this.value.toLowerCase();medalShown=60;render()"/></div>
  <div class="chips">${[['all','Todas'],['free','Grátis (300)'],['vip','VIP (700)'],['unlocked','Desbloqueadas']].map(([f,l]) => `<button class="chip ${medalFilter===f?'on':''}" onclick="medalFilter='${f}';medalShown=60;render()">${l}</button>`).join('')}</div>
  ${shown.map(m => { const got = unlocked(m); const pct = Math.min(100, Math.floor(stats[m.metric] / m.goal * 100)); return `<div class="panel medal ${got ? '' : 'locked'}">
    <span class="medalArt" style="--hue:${m.hue}">${medalImgHtml(m)}<small>${esc(m.character.split(' ').slice(-1)[0])}</small></span>
    <div style="flex:1"><b>${got ? '🏅' : '🔒'} ${esc(m.name)} ${m.vip ? '<span class="chip on">VIP</span>' : '<span class="chip">GRÁTIS</span>'}</b>
    <p class="muted" style="margin:2px 0">${esc(m.description)}</p>
    <div class="medalBar"><i style="width:${pct}%"></i></div>
    <small class="muted">${Math.min(stats[m.metric], m.goal)}/${m.goal} ${METRIC_LABEL[m.metric]}${m.vip && !isVip() ? ' • assina o VIP pra desbloquear' : ''}</small></div></div>` }).join('')}
  ${list.length > medalShown ? `<button class="btn" style="width:100%" onclick="medalShown+=120;render()">Mostrar mais (${list.length - medalShown} restantes)</button>` : ''}`
}
window.medalFilter = medalFilter
Object.defineProperty(window, 'medalFilter', { get: () => medalFilter, set: v => medalFilter = v })
Object.defineProperty(window, 'medalShown', { get: () => medalShown, set: v => medalShown = v })
Object.defineProperty(window, 'medalQuery', { get: () => medalQuery, set: v => medalQuery = v })

async function vRanking() {
  let rows = [], stats = { monthMangas: 0 }
  try {
    const [{ data }, st] = await Promise.all([supabase.rpc('monthly_ranking'), readingStats()])
    rows = data || []; stats = st
  } catch {}
  const goal = 50
  const pct = Math.min(100, Math.round((stats.monthMangas || 0) / goal * 100))
  return `${menuHead('Ranking do mês')}
  <section class="panel" style="text-align:center">
    <p style="margin:0;font-size:15px">Meta do mês: <b>50 mangás COMPLETOS</b></p>
    <p class="muted" style="font-size:14px">Obra inteira lida, capítulo por capítulo — não é 50 capítulos soltos. Só conta página vista de verdade, sem pular e sem releitura.</p>
    <p style="font-size:34px;font-weight:900;margin:14px 0 4px">${stats.monthMangas || 0}<span class="muted" style="font-size:18px"> / ${goal}</span></p>
    <div class="readerProgress" style="max-width:340px;margin:0 auto"><i style="width:${pct}%"></i></div>
    <p class="muted" style="font-size:14px">Top 3 ganha VIP grátis na virada do mês: 1º 30 dias · 2º 15 dias · 3º 7 dias</p>
  </section>
  ${rows.length ? rows.map((r, i) => `<div class="panel rankRow" style="margin:12px 0;padding:18px">
      <span class="rankPos">${['🥇','🥈','🥉'][i] || (i + 1) + 'º'}</span>
      <img class="avatar" src="${esc(r.avatar_url || '/logo.webp')}" alt=""/>
      <div style="flex:1;min-width:0"><b>@${esc(r.username || 'leitor')}</b>
      <p class="muted" style="margin:2px 0 0;font-size:14px">${r.mangas_completed ?? r.chapters_completed ?? 0} mangás completos no mês</p></div>
      ${(r.mangas_completed ?? 0) >= goal ? '<span class="badge">META BATIDA</span>' : ''}
    </div>`).join('')
    : '<p class="muted">Ninguém completou mangá ainda neste mês. Lê uma obra inteira e estreia no topo.</p>'}`
}
async function vChat() {
  if (!isVip()) return `${menuHead('Chat VIP')}<div class="panel"><p>Convites de dueto são do VIP: nada de conversa livre, só o convite “estou lendo esse mangá agora, vem ler comigo”.</p><button class="btn" onclick="go('vip')">Assinar VIP — R$ 9,90/mês</button></div>`
  const { data } = await supabase.from('invites').select('*,profiles!invites_from_user_fkey(username)').eq('to_user', user.id).order('created_at', { ascending: false })
  return `${menuHead('Chat VIP')}<p class="muted">Convites recebidos pra ler junto.</p>
  ${(data || []).map(i => `<div class="panel"><b>@${esc(i.profiles?.username || 'leitor')}</b><p>${esc(i.message)}</p><button class="btn" onclick="acceptDuet('${i.id}')">Ler junto agora (acompanha a rolagem)</button></div>`).join('') || '<p class="muted">Nenhum convite ainda.</p>'}`
}
async function vBoard() {
  const { data: boards } = await supabase.from('boards').select('*').or(`owner_id.eq.${user.id},partner_email.eq.${user.email}`)
  return `${menuHead('Quadro privado')}<p class="muted">Quadro de casal/amigo com senha, só dos dois.</p>
  <div class="panel"><input id="boardName" placeholder="Nome do quadro (ex.: Eu e ela)"/><br><br><input id="partner" placeholder="E-mail do parceiro(a)"/><br><br>
  <input id="boardPass" type="password" placeholder="Senha do quadro"/><br><br><button class="btn" onclick="createBoard()">Criar quadro</button></div>
  ${(boards || []).map(b => `<div class="panel row"><b style="flex:1">${esc(b.name)}</b><button class="btn ghost" onclick="openBoard('${b.id}')">Abrir</button></div>`).join('')}`
}
async function sha256(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('') }
window.createBoard = async () => {
  await supabase.from('boards').insert({ owner_id: user.id, name: $('#boardName').value || 'Nosso quadro', partner_email: $('#partner').value.trim(), password_hash: await sha256($('#boardPass').value) })
  render()
}
window.openBoard = async id => {
  const pass = await auraModal({ title: 'Quadro privado', body: 'Digita a senha do quadro:', input: { type: 'password', placeholder: 'Senha' }, okText: 'Abrir', cancelText: 'Cancelar' }); if (pass === null) return
  const { data: b } = await supabase.from('boards').select('*').eq('id', id).single()
  if (!b || b.password_hash !== await sha256(pass)) { toast('Senha errada.'); return }
  const { data: items } = await supabase.from('board_items').select('*').eq('board_id', id)
  $('#app').innerHTML = shell(`${backBtn("go('board')")}<h1>${esc(b.name)}</h1>
  <div class="grid">${(items || []).map(i => `<button class="card" onclick="openManga('${i.manga_id}')"><img src="${esc(i.cover_url || '/logo.webp')}"/><div><b>${esc(i.manga_title)}</b></div></button>`).join('') || '<p class="muted">Quadro vazio. Favorita uma obra e adiciona aqui depois.</p>'}</div>`)
}

async function vVip() {
  return `<section class="hero"><h1>Aura Reader <span>VIP</span></h1><p>Sem anúncios, 700 medalhas exclusivas, chat de convite, dueto sincronizado, quadro privado, perfil colorido estilo Discord e enfeites de anime. Sem renovação automática: você só paga quando quiser.</p>
  <p class="muted"><b style="color:#fff">Ativação automática:</b> pagou o Pix aqui dentro, o VIP liga sozinho na tua conta na hora — ninguém precisa aprovar na mão.</p></section>
  ${isVip() ? `<div class="panel"><b class="ok">VIP ativo até ${new Date(profile.vip_until).toLocaleDateString('pt-BR')}</b></div>` : ''}
  <div class="panel"><h2>Mensal — R$ 9,90</h2><p class="muted">30 dias de VIP, Pix dentro do app, ativa na hora que o pagamento confirma.</p><button class="btn" onclick="payVip('monthly')">Pagar e ativar na hora</button></div>
  <div class="panel"><h2>Anual — R$ 39,90</h2><p class="muted">365 dias de VIP pelo preço de 4 meses.</p><button class="btn" onclick="payVip('yearly')">Pagar e ativar na hora</button></div>
  <div id="pay"></div>`
}
window.payVip = async plan => {
  const box = $('#pay'); box.innerHTML = '<div class="panel">Gerando Pix...</div>'
  const { data: { session } } = await supabase.auth.getSession()
  const r = await fetch('/api/mp-create-payment', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ plan }) })
  const j = await r.json()
  if (!r.ok) { box.innerHTML = j.code === 'mp_not_configured'
    ? `<div class="panel payPending"><b>Pagamento em ativação</b><p class="muted">O Pix do VIP está sendo ligado pelo dono. Volta em instantes — quando liberar, paga aqui e o VIP ativa na hora, sem sair do app.</p></div>`
    : `<div class="panel err">${esc(j.error || 'Não gerou o Pix agora. Tenta de novo.')}</div>`; return }
  box.innerHTML = `<div class="panel" style="text-align:center"><h3>Paga o Pix pra ativar</h3>
  <img class="qr" src="data:image/png;base64,${j.qr_code_base64}"/><br><br>
  <textarea readonly rows="3">${esc(j.qr_code)}</textarea><br>
  <button class="btn ghost" onclick="navigator.clipboard.writeText('${j.qr_code}');toast('Código Pix copiado!',true)">Copiar código Pix</button>
  <p class="muted" id="payStatus">Aguardando pagamento... ativa sozinho quando confirmar, sem sair do app.</p></div>`
  const timer = setInterval(async () => {
    const c = await fetch('/api/mp-check-payment', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ payment_id: j.id }) })
    const cj = await c.json()
    if (cj.status === 'approved') { clearInterval(timer); await loadProfile(); await auraAlert('VIP ativado!', 'Pagamento confirmado e VIP liberado na hora. Sem anúncios, 700 medalhas e tudo desbloqueado.'); render() }
  }, 3000)
  setTimeout(() => clearInterval(timer), 10 * 60 * 1000)
}

// ---------- Biblioteca privada (só contas autorizadas pelo admin; RLS no servidor) ----------
async function vPrivate() {
  if (!isLibraryMember) return `<div class="panel"><h1>Nossa biblioteca</h1><p class="muted">Área privada. Só contas autorizadas pelo dono enxergam aqui.</p></div>`
  const { data: works } = await supabase.from('library_works').select('*').order('created_at', { ascending: false })
  return `<h1>Nossa biblioteca</h1><p class="muted">Só vocês veem aqui. Catálogo completo em português, leitura limpa.</p>
  <div class="search"><input id="pq" placeholder="Pesquisar na nossa biblioteca..." oninput="filterPrivate(this.value)"/></div>
  <div class="grid" id="pgrid">${(works || []).map(w => `<button class="card" data-title="${esc(w.title.toLowerCase())}" onclick="openPrivateWork('${w.id}')"><img src="${esc(w.cover_url || '/logo.webp')}"/><div><b>${esc(w.title)}</b><small>${esc(w.genre || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}</small></div></button>`).join('') || '<p class="muted">Nenhuma obra ainda. O dono envia os PDFs pelo painel admin.</p>'}</div>`
}
window.filterPrivate = q => document.querySelectorAll('#pgrid .card').forEach(c => c.style.display = c.dataset.title.includes(q.toLowerCase()) ? '' : 'none')
window.openPrivateWork = async id => {
  const { data: w } = await supabase.from('library_works').select('*').eq('id', id).single()
  const { data: chs } = await supabase.from('library_chapters').select('*').eq('work_id', id).order('number')
  $('#app').innerHTML = shell(`${backBtn("go('private')")}
  <div class="panel row"><img src="${esc(w.cover_url || '/logo.webp')}" style="width:120px;border-radius:16px"/><div><h1 style="margin:0">${esc(w.title)}</h1><p class="muted">${esc(w.description || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}</p></div></div>
  <h2>Capítulos</h2>${(chs || []).map(c => `<button class="chapter" onclick="readPrivate('${c.id}')"><span>Capítulo ${c.number} ${esc(c.title || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}</span><span>${c.page_count || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'} págs</span></button>`).join('') || '<p class="muted">Sem capítulos ainda.</p>'}`)
}
window.readPrivate = async chapterId => {
  const { data: pages } = await supabase.from('library_pages').select('*').eq('chapter_id', chapterId).order('page_number')
  document.body.insertAdjacentHTML('beforeend', `<div class="reader" id="reader"><div class="bar2"><button class="btn ghost small" onclick="closeReader()">←</button><b class="readerTitle">Nossa biblioteca</b></div><p class="muted" style="padding:16px">Carregando páginas...</p></div>`)
  const imgs = []
  for (const p of pages || []) {
    const { data } = await supabase.storage.from('private-library').createSignedUrl(p.storage_path, 3600)
    if (data?.signedUrl) imgs.push(data.signedUrl)
  }
  $('#reader').innerHTML = `<div class="bar2"><button class="btn ghost small" onclick="closeReader()">←</button><b class="readerTitle">Nossa biblioteca</b></div>` +
    (imgs.length ? imgs.map((u, n) => `<img class="page" loading="${n < 2 ? 'eager' : 'lazy'}" src="${u}"/>`).join('') : '<p class="muted" style="padding:16px">Sem páginas acessíveis.</p>')
}

// ---------- Painel admin (aba separada do perfil) ----------
let adminQuery = ''
const vipActive = u => !!(u?.vip_until && new Date(u.vip_until) > new Date())
const fmtDate = d => d ? new Date(d).toLocaleDateString('pt-BR') : '—'
async function vAdmin() {
  if (!isAdmin()) return '<div class="panel">Só o dono entra aqui.</div>'
  const [{ data: users }, { data: members }, { data: works }] = await Promise.all([
    supabase.from('profiles').select('id,username,display_name,email,avatar_url,is_admin,vip_until,created_at').order('created_at', { ascending: false }).limit(200),
    supabase.from('library_members').select('*'),
    supabase.from('library_works').select('*').order('created_at', { ascending: false })
  ])
  const { data: reports } = await supabase.from('message_reports')
    .select('*,profiles!message_reports_reporter_id_fkey(username)').eq('status','open')
    .order('created_at', { ascending: false }).limit(50).then(r => r, () => ({ data: [] }))
  const list = users || [], mems = members || []
  const memberEmails = new Set(mems.map(m => (m.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').toLowerCase()))
  const memberIds = new Set(mems.map(m => m.user_id).filter(Boolean))
  const inLibrary = u => u.is_admin || memberIds.has(u.id) || memberEmails.has((u.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').toLowerCase())
  const vipCount = list.filter(vipActive).length
  const userCard = u => {
    const vip = vipActive(u), lib = inLibrary(u), owner = (u.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').toLowerCase() === SUPPORT_EMAIL
    const search = `@${u.username || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'} ${u.display_name || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'} ${u.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'}`.toLowerCase()
    return `<article class="adminUser" data-search="${esc(search)}">
      <div class="adminUserHead">
        <img class="avatar" src="${esc(u.avatar_url || '/logo.webp')}" alt=""/>
        <div class="adminUserInfo">
          <b>@${esc(u.username || 'leitor')}${u.display_name ? ` <span class="muted">· ${esc(u.display_name)}</span>` : ''}</b>
          <small>${esc(u.email || 'sem e-mail')}</small>
          <div class="adminBadges">
            ${u.is_admin ? '<span class="badge big">ADMIN</span>' : ''}
            ${vip ? `<span class="badge big">VIP até ${fmtDate(u.vip_until)}</span>` : '<span class="adminBadgeOff">Sem VIP</span>'}
            ${lib ? '<span class="adminBadgeLib">Biblioteca privada</span>' : '<span class="adminBadgeOff">Sem biblioteca</span>'}
          </div>
        </div>
      </div>
      <div class="adminActions">
        <button class="btn small" onclick="grantVip('${u.id}',30)">${icon('crown', 15)} VIP 30 dias</button>
        <button class="btn small" onclick="grantVip('${u.id}',365)">${icon('crown', 15)} VIP 1 ano</button>
        ${vip && !owner ? `<button class="btn ghost small" onclick="revokeVip('${u.id}','@${esc(u.username || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}')">Tirar VIP</button>` : ''}
        ${owner ? '' : lib
          ? `<button class="btn ghost small" onclick="toggleLibrary('${u.id}','${esc(u.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}',false)">Remover da biblioteca</button>`
          : `<button class="btn ghost small" onclick="toggleLibrary('${u.id}','${esc(u.email || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')}',true)">Autorizar biblioteca</button>`}
      </div>
    </article>`
  }
  return `<h1>Painel admin</h1>
  <p class="muted" style="margin-top:-6px">Dá VIP pra quem pagou por fora, tira de quem não pagou e autoriza a biblioteca privada. Salva na hora no banco.</p>
  <div class="adminStats">
    <div><b>${list.length}</b><small>usuários</small></div>
    <div><b>${vipCount}</b><small>VIP ativos</small></div>
    <div><b>${mems.length}</b><small>na biblioteca</small></div>
  </div>
  <section class="panel"><h3>${icon('crown', 19)} Usuários e VIP</h3>
    <div class="search"><input id="adminSearch" placeholder="Buscar por @, nome ou e-mail..." value="${esc(adminQuery)}" oninput="filterAdminUsers(this.value)"/></div>
    <div id="adminUsers">${list.map(userCard).join('') || '<p class="muted">Nenhum usuário ainda.</p>'}</div>
    <p class="muted" id="adminNoResult" style="display:none">Ninguém encontrado com essa busca.</p>
  </section>
  <section class="panel"><h3>${icon('shield', 19)} Aura Guard — denúncias (${(reports || []).length})</h3>
    ${(reports || []).map(r => `<div class="adminMember"><span><b>@${esc(r.profiles?.username || 'leitor')}</b> denunciou: ${esc(r.reason)}</span>
      <button class="chip" onclick="resolveReport('${r.id}')">resolver</button></div>`).join('') || '<p class="muted">Nenhuma denúncia aberta. Comunidade limpa.</p>'}
  </section>
  <section class="panel"><h3>${icon('shield', 19)} Nossa biblioteca — autorizar por e-mail</h3>
    <p class="muted">Só contas autorizadas enxergam a biblioteca privada. Também dá pra autorizar direto no card do usuário aqui em cima.</p>
    <div class="search"><input id="memberEmail" placeholder="e-mail dela/dele"/><button class="btn" onclick="addMember()">Autorizar</button></div>
    ${mems.map(m => `<div class="adminMember"><span>${icon('shield', 16)} ${esc(m.email)}</span><button class="chip" onclick="removeMember('${m.id}')">remover</button></div>`).join('') || '<p class="muted">Ninguém autorizado ainda.</p>'}
  </section>
  <section class="panel"><h3>Enviar obra em PDF</h3><input id="workTitle" placeholder="Título da obra"/><br><br><input id="workGenre" placeholder="Gênero"/><br><br>
  <label>PDFs dos capítulos (vários de uma vez, em ordem)</label><input id="pdfs" type="file" accept="application/pdf" multiple/><br><br>
  <button class="btn" onclick="uploadPdfs()">Enviar e publicar na biblioteca privada</button><p id="upMsg"></p></section>
  <section class="panel"><h3>Obras da biblioteca</h3>${(works || []).map(w => `<p><b>${esc(w.title)}</b> <button class="chip" onclick="deleteWork('${w.id}')">apagar</button></p>`).join('') || '<p class="muted">Nenhuma ainda.</p>'}</section>`
}
window.resolveReport = async id => {
  await supabase.from('message_reports').update({ status: 'resolved' }).eq('id', id)
  toast('Denúncia resolvida', true); render()
}
window.filterAdminUsers = q => {
  adminQuery = q
  const needle = q.trim().toLowerCase().replace(/^@/, '')
  let visible = 0
  document.querySelectorAll('#adminUsers .adminUser').forEach(card => {
    const show = !needle || card.dataset.search.includes(needle)
    card.style.display = show ? '' : 'none'
    if (show) visible++
  })
  const empty = $('#adminNoResult'); if (empty) empty.style.display = visible ? 'none' : ''
}
async function notifyUser(userId, title, body) {
  try { await supabase.from('notifications').insert({ user_id: userId, title, body }) } catch {}
}
window.grantVip = async (id, days) => {
  const { data: target, error: readErr } = await supabase.from('profiles').select('username,vip_until').eq('id', id).maybeSingle()
  if (readErr || !target) { toast(dbErr(readErr, 'Não achei esse usuário.')); return }
  const base = Math.max(Date.now(), target.vip_until ? new Date(target.vip_until).getTime() : 0)
  const until = new Date(base + days * 864e5).toISOString()
  const { data, error } = await supabase.from('profiles').update({ vip_until: until }).eq('id', id).select('id')
  if (error || !data?.length) { toast(dbErr(error, 'Não salvou o VIP. Roda o schema.sql atualizado no Supabase.')); return }
  await notifyUser(id, 'VIP ativado!', `Teu VIP Aura Reader tá ativo até ${fmtDate(until)}. Sem anúncios e com tudo liberado.`)
  toast(`VIP de @${target.username} ativo até ${fmtDate(until)}!`, true)
  render()
}
window.revokeVip = async (id, label) => {
  if (!await auraConfirm('Tirar o VIP?', `${label} volta pro plano grátis agora.`, 'Tirar VIP')) return
  const { data, error } = await supabase.from('profiles').update({ vip_until: null }).eq('id', id).select('id')
  if (error || !data?.length) { toast(dbErr(error, 'Não consegui tirar o VIP.')); return }
  await notifyUser(id, 'VIP encerrado', 'Teu VIP Aura Reader foi encerrado. Qualquer dúvida, chama o suporte.')
  toast(`VIP de ${label} removido.`, true)
  render()
}
window.toggleLibrary = async (id, email, authorize) => {
  if (authorize) {
    const { error } = await supabase.from('library_members').insert({ email: email.toLowerCase(), user_id: id })
    if (error && !/duplicate|unique/i.test(error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')) { toast(dbErr(error, 'Não autorizou a biblioteca.')); return }
    await notifyUser(id, 'Biblioteca privada liberada', 'O dono te autorizou na Nossa biblioteca. Ela aparece no menu do teu perfil.')
    toast('Biblioteca privada autorizada!', true)
  } else {
    const { error } = await supabase.from('library_members').delete().or(`user_id.eq.${id},email.eq.${email.toLowerCase()}`)
    if (error) { toast(dbErr(error, 'Não removeu da biblioteca.')); return }
    toast('Removido da biblioteca privada.', true)
  }
  render()
}
window.addMember = async () => {
  const email = $('#memberEmail').value.trim().toLowerCase(); if (!email) { toast('Digita o e-mail pra autorizar.'); return }
  const { data: p } = await supabase.from('profiles').select('id').eq('email', email).maybeSingle()
  const { error } = await supabase.from('library_members').insert({ email, user_id: p?.id || null })
  if (error) { toast(/duplicate|unique/i.test(error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44') ? 'Esse e-mail já tá autorizado.' : dbErr(error)); return }
  toast('Biblioteca autorizada pra ' + email, true)
  render()
}
window.removeMember = async id => {
  const { error } = await supabase.from('library_members').delete().eq('id', id)
  if (error) { toast(dbErr(error)); return }
  toast('Autorização removida.', true); render()
}
window.deleteWork = async id => { if (await auraConfirm('Apagar obra?', 'Apagar essa obra da biblioteca privada?', 'Apagar')) { await supabase.from('library_works').delete().eq('id', id); render() } }
window.uploadPdfs = async () => {
  const msg = $('#upMsg'), files = [...$('#pdfs').files], title = $('#workTitle').value.trim()
  if (!title || !files.length) { msg.textContent = 'Coloca o título e escolhe os PDFs.'; return }
  msg.textContent = 'Preparando...'
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  const { data: work, error } = await supabase.from('library_works').insert({ title, genre: $('#workGenre').value }).select().single()
  if (error) { msg.textContent = error.message; return }
  let chapterNumber = 1
  for (const file of files) {
    msg.textContent = `Capítulo ${chapterNumber}: lendo ${file.name}...`
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
    const { data: ch } = await supabase.from('library_chapters').insert({ work_id: work.id, number: chapterNumber, title: file.name.replace(/\.pdf$/i, ''), page_count: pdf.numPages }).select().single()
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n)
      const viewport = page.getViewport({ scale: 1.6 })
      const canvas = document.createElement('canvas'); canvas.width = viewport.width; canvas.height = viewport.height
      await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
      const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.82))
      const path = `${work.id}/${ch.id}/${String(n).padStart(4, '0')}.jpg`
      const up = await supabase.storage.from('private-library').upload(path, blob, { contentType: 'image/jpeg' })
      if (up.error) { msg.textContent = 'Erro no upload: ' + up.error.message; return }
      await supabase.from('library_pages').insert({ chapter_id: ch.id, page_number: n, storage_path: path })
      if (chapterNumber === 1 && n === 1) {
        const { data: signed } = await supabase.storage.from('private-library').createSignedUrl(path, 60 * 60 * 24 * 365)
        if (signed?.signedUrl) await supabase.from('library_works').update({ cover_url: signed.signedUrl }).eq('id', work.id)
      }
      msg.textContent = `Capítulo ${chapterNumber}: página ${n}/${pdf.numPages}`
    }
    chapterNumber++
  }
  msg.innerHTML = '<span class="ok">Pronto! Obra na biblioteca privada.</span>'
}


// ---------- Aura Guard (robô moderador) ----------
const GUARD_WORDS = ['estupro','estuprar','estuprador','pornografia','pornografico','porno','pedofilia','pedofilo','cp','childporn','zoofilia','necrofilia','incesto']
const GUARD_HARASS = ['se mata','suicida','vou te matar','te mato','morre logo']
function guardNormalize(t) {
  return String(t || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[@4]/g,'a').replace(/3/g,'e').replace(/1|!/g,'i').replace(/0/g,'o').replace(/5|\$/g,'s').replace(/7/g,'t')
}
function auraGuard(text) {
  const raw = String(text || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')
  const norm = guardNormalize(raw)
  const squashed = norm.replace(/[^a-z0-9]/g, '')
  for (const w of GUARD_WORDS) {
    if (w.length <= 2 ? new RegExp('(^|[^a-z])' + w + '([^a-z]|$)').test(norm) : squashed.includes(w))
      return { ok: false, reason: 'conteúdo proibido', detail: 'Esse tipo de conteúdo não entra no Aura Reader.' }
  }
  for (const w of GUARD_HARASS)
    if (norm.includes(w)) return { ok: false, reason: 'assédio', detail: 'Mensagem de assédio/ameaça bloqueada pelo Aura Guard.' }
  const links = raw.match(/https?:\/\/[^\s]+|www\.[^\s]+|\b[a-z0-9-]+\.(com|net|org|io|xyz|top|click|link)\b/gi) || []
  const safeLink = l => /mangadex\.org|instagram\.com|wa\.me|aurareader|netlify\.app|pages\.dev/i.test(l)
  if (links.some(l => !safeLink(l))) return { ok: false, reason: 'link suspeito', detail: 'Link externo bloqueado pelo Aura Guard pra tua segurança.' }
  if (/(.)\1{14,}/.test(raw) || (raw.match(/!/g) || []).length > 12)
    return { ok: false, reason: 'spam', detail: 'Parece spam. Escreve normal que passa.' }
  const recent = JSON.parse(sessionStorage.getItem('aura-guard-recent') || '[]')
  if (recent.filter(x => x === squashed).length >= 2)
    return { ok: false, reason: 'spam repetido', detail: 'Você já mandou isso. Sem repetir, leitor.' }
  recent.push(squashed); sessionStorage.setItem('aura-guard-recent', JSON.stringify(recent.slice(-8)))
  return { ok: true }
}
async function guardCheck(text, context = 'mensagem') {
  const g = auraGuard(text)
  if (g.ok) return true
  try {
    await supabase.from('moderation_infractions').insert({ user_id: user.id, context, reason: g.reason, excerpt: String(text).slice(0, 200) })
    const { count } = await supabase.from('moderation_infractions').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).gte('created_at', new Date(Date.now() - 864e5).toISOString())
    if (count >= 5) toast('Aura Guard: muitas infrações. Você foi silenciado por 24h.', false)
    else if (count >= 3) toast('Aura Guard: reincidência. Silenciado por 1h nos grupos/chat.', false)
  } catch {}
  await auraAlert('Aura Guard bloqueou', g.detail + ' Reincidência silencia (1h, depois 24h) e pode banir do grupo.')
  return false
}

// ---------- Selos de conquista ----------
const BADGE_DEFS = [
  { id: 'vip', label: 'VIP', desc: 'Assinante VIP do Aura Reader', icon: 'crown', cls: 'gold', test: (p, s) => p.vip_until && new Date(p.vip_until) > new Date() },
  { id: 'admin', label: 'Admin', desc: 'Equipe oficial do Aura Reader', icon: 'shield', cls: 'red', test: p => p.is_admin },
  { id: 'founder', label: 'Fundador', desc: 'Entre os primeiros leitores do Aura Reader', icon: 'zap', cls: 'purple', test: (p, s) => s.founder },
  { id: 'oneyear', label: '1 ano', desc: 'Um ano lendo no Aura Reader', icon: 'clock', cls: 'blue', test: p => p.created_at && Date.now() - new Date(p.created_at) > 365 * 864e5 },
  { id: 'top', label: 'Top ranking', desc: 'Já ficou no top 3 do ranking mensal', icon: 'trophy', cls: 'gold', test: (p, s) => s.topRanking },
  { id: 'voracious', label: 'Leitor voraz', desc: '10+ mangás completos lidos', icon: 'book', cls: 'green', test: (p, s) => (s.mangas || 0) >= 10 },
  { id: 'streak', label: 'Sequência viva', desc: '7+ dias seguidos lendo', icon: 'trending', cls: 'orange', test: (p, s) => (s.streak || 0) >= 7 },
  { id: 'medalist', label: 'Medalhista', desc: '50+ medalhas conquistadas', icon: 'medal', cls: 'pink', test: (p, s) => (s.medals || 0) >= 50 }
]
const badgesHtml = (p, s = {}) => BADGE_DEFS.filter(b => { try { return b.test(p, s) } catch { return false } })
  .map(b => `<button class="achBadge ${b.cls}" title="${esc(b.label)} — ${esc(b.desc)}" onclick="auraAlert('${esc(b.label)}','${esc(b.desc)}')">${icon(b.icon, 14)}<span>${esc(b.label)}</span></button>`).join('')
async function badgeStats(uid, stats) {
  const out = { ...stats }
  try {
    const [{ data: awards }, { data: prof }] = await Promise.all([
      supabase.from('ranking_awards').select('id').eq('user_id', uid).limit(1),
      supabase.from('profiles').select('created_at').eq('id', uid).maybeSingle()
    ])
    out.topRanking = !!(awards && awards.length)
    if (prof?.created_at) {
      const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).lt('created_at', prof.created_at)
      out.founder = (count || 0) < 100
    }
  } catch {}
  return out
}
window.medalImgError = img => {
  const list = (img.dataset.fallbacks || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').split('|').filter(Boolean)
  const next = list.shift()
  img.dataset.fallbacks = list.join('|')
  img.src = next || '/logo.webp'
  if (!next) img.onerror = null
}
const medalImgHtml = (m, cls='') => {
  const vars = CHARACTER_VARIATIONS[m.character] || []
  const start = (m.level - 1) % Math.max(vars.length, 1)
  const ordered = [...vars.slice(start), ...vars.slice(0, start), CHARACTER_IMAGES[m.character]].filter(Boolean)
  const uniq = [...new Set(ordered)]
  return `<img class="${cls}" loading="lazy" src="${esc(pageProxy(uniq[0] || '/logo.webp'))}" data-fallbacks="${esc(uniq.slice(1).map(u => pageProxy(u)).join('|'))}" alt="${esc(m.character)}" onerror="medalImgError(this)"/>`
}
const earnedMedals = (stats, vip) => MEDALS.filter(m => stats[m.metric] >= m.goal && (!m.vip || vip))
function medalShowcaseHtml(stats, vip, limit = 6) {
  const got = earnedMedals(stats, vip)
  if (!got.length) return `<div class="showcaseHead"><span>${icon('medal', 17)} Vitrine de medalhas</span><small>nenhuma ainda — bora ler</small></div>`
  const shown = [...got].sort((a, b) => b.level - a.level).slice(0, limit)
  return `<div class="showcaseHead"><span>${icon('medal', 17)} Vitrine de medalhas</span><small>${got.length} conquistadas</small></div>
  <div class="showcase">${shown.map(m => `<button class="showMedal" title="${esc(m.name)} — ${esc(m.character)}" onclick="auraAlert('${esc(m.name)}','${esc(m.character)} · ${esc(m.work)}. ${esc(m.description)}')">
    ${medalImgHtml(m)}<small>${esc(m.character.split(' ').slice(-1)[0])}</small></button>`).join('')}</div>`
}
async function readingStatsFor(uid) {
  const keep = user
  try {
    const [pages, chapters, mangaDone] = await Promise.all([
      supabase.from('page_views').select('user_id', { count: 'exact', head: true }).eq('user_id', uid),
      supabase.from('chapter_reads').select('user_id', { count: 'exact', head: true }).eq('user_id', uid),
      supabase.from('manga_completions').select('user_id', { count: 'exact', head: true }).eq('user_id', uid)
    ])
    const { data: days } = await supabase.from('page_views').select('created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(600)
    const daySet = new Set((days || []).map(d => new Date(d.created_at).toDateString()))
    let streak = 0; const cursor = new Date()
    if (!daySet.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1)
    while (daySet.has(cursor.toDateString())) { streak++; cursor.setDate(cursor.getDate() - 1) }
    return { pages: pages.count || 0, chapters: chapters.count || 0, mangas: mangaDone.count || 0, monthMangas: 0, streak }
  } catch { return { pages: 0, chapters: 0, mangas: 0, monthMangas: 0, streak: 0 } }
}

// ---------- Perfil público ----------
window.openPublicProfile = id => { if (id === user.id) { go('profile'); return } publicUserId = id; view = 'publicProfile'; render() }
async function vPublicProfile() {
  const id = publicUserId
  const { data: p } = await supabase.from('profiles')
    .select('*')
    .eq('id', id).maybeSingle()
  if (!p) return `${backBtn("go('community')")}<p class="muted">Leitor não encontrado.</p>`
  const vip = p.vip_until && new Date(p.vip_until) > new Date()
  const [stats0, favsR, progR, followersR, followingR, followR] = await Promise.all([
    readingStatsFor(id),
    supabase.from('favorites').select('*').eq('user_id', id).limit(24),
    supabase.from('progress').select('*').eq('user_id', id).order('updated_at', { ascending: false }).limit(24),
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', id),
    supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', id),
    supabase.from('follows').select('*').eq('follower_id', user.id).eq('following_id', id).maybeSingle()
  ])
  const stats = await badgeStats(id, stats0)
  stats.medals = earnedMedals(stats, vip).length
  const favs = favsR.data || [], prog = progR.data || []
  const banner = p.banner_url || prog[0]?.cover_url || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'
  const bannerGradient = banner.startsWith('gradient:') ? BANNER_GRADIENTS[banner.slice(9)] : ''
  const th = themeOf(p)
  return `${backBtn("go('community')")}<div class="profileTheme" style="${th.bg ? `background:${th.bg};` : ''}--profile-accent:${th.accent};--profile-glow:${th.glow}">${decorHtml(p)}
  <div class="profileBanner" ${bannerGradient ? `style="background:${bannerGradient}"` : ''}>${banner && !bannerGradient ? `<img src="${esc(imgSrc(banner))}" alt=""/>` : ''}<div class="bannerShade"></div></div>
  <div class="profileMain">
    <img class="profileAvatar ${frameClass(p)}" src="${esc(avatarSrc(p))}" alt=""/>
    <div class="stats profileStats"><span><b>${prog.length}</b>obras</span><span><b>${followersR.count || 0}</b>seguidores</span><span><b>${followingR.count || 0}</b>seguindo</span></div>
  </div>
  <p class="displayName" ${p.name_color ? `style="color:${esc(p.name_color)}"` : ''}>${esc(p.display_name || p.username)}</p>
  <p class="profileUserSub">@${esc(p.username)}</p>
  <div class="achRow">${badgesHtml(p, stats)}</div>
  <p class="profileBio">${esc(p.bio || 'ler sozinho nunca mais')}</p>
  <p class="profileMeta"><span>${icon('medal', 15)} ${stats.medals} medalhas</span><span>${icon('book', 15)} ${stats.mangas} mangás completos</span><span>${icon('trending', 15)} ${stats.streak} dias seguidos</span></p>
  <div class="row profileActions"><button class="btn grow ${followR.data ? 'ghost' : ''}" onclick="toggleFollow('${p.id}')">${followR.data ? 'Seguindo' : 'Seguir'}</button></div>
  ${medalShowcaseHtml(stats, vip)}
  <div class="sectionHead"><h2>Lendo</h2></div>
  <div class="grid">${prog.map(progressCard).join('') || '<p class="muted">Nada por aqui ainda.</p>'}</div>
  <div class="sectionHead"><h2>Favoritos</h2></div>
  <div class="grid">${favs.map(f => `<button class="card" onclick="openManga('${f.manga_id}')"><span class="coverWrap"><img loading="lazy" src="${esc(f.cover_url || '/logo.webp')}" alt=""/><span class="lerBadge">${icon('play', 11)} LER</span></span><span class="cardBody"><b>${esc(f.manga_title)}</b></span></button>`).join('') || '<p class="muted">Sem favoritos públicos.</p>'}</div></div>`
}

// ---------- Grupos / comunidades ----------
const GROUP_WORKS = ['Jujutsu Kaisen','One Piece','Solo Leveling','Demon Slayer','Blue Lock','Naruto','Chainsaw Man','Dragon Ball','Bleach','Attack on Titan','My Hero Academia','Black Clover','Death Note','Hunter x Hunter','Fairy Tail','Dandadan','Frieren','Spy x Family']
async function myGroups() {
  const { data } = await supabase.from('group_members').select('group_id,role').eq('user_id', user.id)
  return data || []
}
async function vGroups() {
  const mine = await myGroups()
  const mineIds = new Set(mine.map(g => g.group_id))
  let q = supabase.from('groups').select('*').order('created_at', { ascending: false }).limit(80)
  const { data: groups } = await q
  const { data: counts } = await supabase.from('group_members').select('group_id')
  const countMap = {}
  for (const c of counts || []) countMap[c.group_id] = (countMap[c.group_id] || 0) + 1
  const query = groupQuery.toLowerCase()
  const list = (groups || []).filter(g => !query || (g.name + ' ' + (g.work || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')).toLowerCase().includes(query))
  return `<p class="muted">Comunidades por obra pra conversar e ler junto ao vivo. Grátis: cria até <b>3</b> e entra em até <b>3 no total</b>. VIP: ilimitado. Você criou <b>${mine.filter(g => g.role === 'owner').length}</b> e está em <b>${mine.length}</b>.</p>
  <div class="search big"><span class="searchIc">${icon('search', 20)}</span><input placeholder="Buscar grupo ou obra (ex.: Jujutsu Kaisen)" value="${esc(groupQuery)}" oninput="groupQuery=this.value;clearTimeout(window._gqT);window._gqT=setTimeout(render,450)"/></div>
  <button class="btn" style="width:100%;margin:12px 0" onclick="createGroup()">${icon('users', 17)} Criar grupo</button>
  ${list.map(g => `<div class="panel row person">
    <img class="avatar" style="width:52px;height:52px;border-radius:16px" src="${esc(g.cover_url || '/logo.webp')}" alt=""/>
    <b class="personName"><span class="uName">${esc(g.name)}</span><small class="muted" style="display:block">${esc(g.work || 'Comunidade')} · ${countMap[g.id] || 0} membros</small></b>
    ${mineIds.has(g.id)
      ? `<button class="btn small" onclick="openGroup('${g.id}')">Abrir</button>`
      : `<button class="btn small ghost" onclick="joinGroup('${g.id}')">Entrar</button>`}
  </div>`).join('') || '<p class="muted">Nenhum grupo ainda. Cria o primeiro da tua obra favorita.</p>'}`
}
window.groupQuery = ''
Object.defineProperty(window, 'groupQuery', { get: () => groupQuery, set: v => groupQuery = v })
window.createGroup = async () => {
  if (!profile?.birth_date) { await auraAlert('Confirma tua idade', 'Pra criar grupo, confirma tua data de nascimento no perfil (idade mínima: 15 anos).'); go('settings'); return }
  const mine = await myGroups()
  const created = mine.filter(g => g.role === 'owner').length
  if (!isVip() && created >= 3) { await auraAlert('Limite do plano grátis', 'No grátis você cria até 3 comunidades. VIP cria ilimitado e ativa na hora pelo Pix.'); go('vip'); return }
  if (!isVip() && mine.length >= 3) { await auraAlert('Limite do plano grátis', 'No grátis você entra em até 3 comunidades no total (criadas + participando). Sai de uma ou vira VIP ilimitado.'); go('vip'); return }
  const name = await auraModal({ title: 'Criar grupo', body: 'Nome do grupo (ex.: Fãs de Jujutsu Kaisen):', input: { placeholder: 'Nome do grupo' }, okText: 'Continuar', cancelText: 'Cancelar' })
  if (!name?.trim()) return
  if (!await guardCheck(name, 'grupo')) return
  const work = await auraModal({ title: 'Qual obra?', body: 'Obra do grupo (ex.: ' + GROUP_WORKS.slice(0, 4).join(', ') + '):', input: { placeholder: 'Jujutsu Kaisen' }, okText: 'Criar', cancelText: 'Cancelar' })
  if (work === null) return
  if (work?.trim() && !await guardCheck(work, 'grupo')) return
  const cover = WORK_COVERS[work?.trim()] || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'
  const { data: g, error } = await supabase.from('groups')
    .insert({ name: name.trim(), work: (work || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44').trim(), cover_url: cover, owner_id: user.id }).select().single()
  if (error) { toast(dbErr(error, 'Não criou o grupo agora.')); return }
  const { error: e2 } = await supabase.from('group_members').insert({ group_id: g.id, user_id: user.id, role: 'owner' })
  if (e2) { toast(dbErr(e2, 'Grupo criado, mas não entrou nele.')); return }
  toast('Grupo criado!', true); openGroup(g.id)
}
window.joinGroup = async id => {
  const mine = await myGroups()
  if (mine.some(g => g.group_id === id)) { openGroup(id); return }
  if (!isVip() && mine.length >= 3) { await auraAlert('Limite do plano grátis', 'No grátis você entra em até 3 comunidades no total. VIP é ilimitado.'); go('vip'); return }
  const { error } = await supabase.from('group_members').insert({ group_id: id, user_id: user.id, role: 'member' })
  if (error) { toast(dbErr(error, 'Não entrou no grupo agora.')); return }
  toast('Você entrou no grupo!', true); openGroup(id)
}
window.openGroup = id => { currentGroupId = id; view = 'group'; render() }
async function vGroup() {
  const id = currentGroupId
  const { data: g } = await supabase.from('groups').select('*').eq('id', id).maybeSingle()
  if (!g) return `${backBtn("go('community')")}<p class="muted">Grupo não encontrado.</p>`
  const { data: members } = await supabase.from('group_members')
    .select('user_id,role,profiles(username,display_name,avatar_url,vip_until,is_admin)').eq('group_id', id)
  const me = (members || []).find(m => m.user_id === user.id)
  const { data: msgs } = await supabase.from('group_messages')
    .select('*,profiles(username,avatar_url,vip_until,is_admin)').eq('group_id', id)
    .order('created_at', { ascending: false }).limit(80)
  const canMod = me && ['owner','moderator'].includes(me.role)
  let liveSessions = [], groupRank = []
  try {
    const [{ data: live }, { data: rank }] = await Promise.all([
      supabase.from('live_sessions').select('*,profiles(username,avatar_url)')
        .eq('group_id', id).gte('updated_at', new Date(Date.now() - 2 * 3600e3).toISOString())
        .order('updated_at', { ascending: false }),
      supabase.rpc('group_ranking', { p_group_id: id })
    ])
    liveSessions = live || []; groupRank = rank || []
  } catch {}
  return `${backBtn("go('community')")}
  <div class="pageHead"><span class="pageIcon">${icon('users', 26)}</span><h1>${esc(g.name)}</h1></div>
  <p class="pageSub">${esc(g.work || 'Comunidade')} · ${(members || []).length} membros${me ? ' · você é ' + (me.role === 'owner' ? 'dono' : me.role === 'moderator' ? 'moderador' : 'membro') : ''}</p>
  <div class="row" style="gap:10px;margin:10px 0;flex-wrap:wrap">
    ${me ? `<button class="btn small" onclick="startGroupLive('${g.id}')">${icon('play', 15)} Ler junto ao vivo</button>
    <button class="btn ghost small" onclick="leaveGroup('${g.id}')">Sair do grupo</button>` : `<button class="btn small" onclick="joinGroup('${g.id}')">Entrar no grupo</button>`}
  </div>
  ${liveSessions.length ? `<div class="sectionHead"><span class="sectionIcon">${icon('zap', 20)}</span><h2>Lendo ao vivo agora</h2></div>
  ${liveSessions.map(sess => `<div class="panel liveCard row person">
    <img class="avatar" style="width:48px;height:48px" src="${esc(avatarSrc(sess.profiles))}" alt=""/>
    <b class="personName"><span class="uName">${esc(sess.manga_title || 'Leitura ao vivo')}</span>
    <small class="muted" style="display:block">@${esc(sess.profiles?.username || 'leitor')} guia · capítulo ${(sess.chapter_index || 0) + 1} · página ${sess.page || 1}</small></b>
    ${me ? `<button class="btn small" onclick="joinGroupLive('${sess.id}')">Entrar na sala</button>` : ''}</div>`).join('')}` : ''}
  <div class="sectionHead"><span class="sectionIcon plain">${icon('trophy', 20)}</span><h2>Ranking do grupo</h2><span class="muted sectionNote">· mangás completos no mês</span></div>
  ${groupRank.length ? groupRank.map((r, i) => `<div class="panel rankRow" style="margin:10px 0;padding:14px 16px">
      <span class="rankPos">${['🥇','🥈','🥉'][i] || (i + 1) + 'º'}</span>
      <img class="avatar" src="${esc(avatarSrc(r))}" alt=""/>
      <div style="flex:1;min-width:0"><b><button class="linkBtn" onclick="openPublicProfile('${r.user_id}')">@${esc(r.username || 'leitor')}</button></b>
      <p class="muted" style="margin:2px 0 0;font-size:14px">${r.mangas_completed || 0} mangás completos · ${r.chapters_completed || 0} capítulos no mês</p></div>
    </div>`).join('') : '<p class="muted">Ninguém do grupo completou mangá neste mês ainda. Quem lê uma obra inteira estreia no topo.</p>'}
  <div class="sectionHead"><h2>Membros</h2></div>
  <div class="memberRow">${(members || []).map(m => `<button class="memberChip" onclick="openPublicProfile('${m.user_id}')">
    <img src="${esc(avatarSrc(m.profiles))}" alt=""/><span>@${esc(m.profiles?.username || 'leitor')}${m.role !== 'member' ? ` <small>${m.role === 'owner' ? 'dono' : 'mod'}</small>` : ''}</span></button>`).join('')}</div>
  <div class="sectionHead"><h2>Chat do grupo</h2></div>
  ${me ? `<div class="panel"><textarea id="groupMsg" placeholder="Mensagem pro grupo... (Aura Guard ativo)"></textarea>
    <label class="spoilerToggle"><input type="checkbox" id="groupSpoiler"/> <span>Contém spoiler — esconder até tocar</span></label><br>
    <button class="btn" onclick="sendGroupMsg('${g.id}')">Enviar</button></div>`
    : '<p class="muted">Entra no grupo pra conversar.</p>'}
  ${(msgs || []).map(m => `<div class="panel groupMsg">
    <div class="row" style="align-items:center;gap:10px">
      <img class="avatar" style="width:38px;height:38px" src="${esc(avatarSrc(m.profiles))}" alt=""/>
      <b><button class="linkBtn" onclick="openPublicProfile('${m.user_id}')">@${esc(m.profiles?.username || 'leitor')}</button>
      ${badgesHtml(m.profiles || {}, {})}</b>
      <div class="sp"></div>
      ${m.user_id !== user.id ? `<button class="linkBtn" onclick="reportMsg('${m.id}','${g.id}')">Denunciar</button>` : ''}
      ${(m.user_id === user.id || canMod) ? `<button class="linkBtn" onclick="deleteGroupMsg('${m.id}')">Apagar</button>` : ''}
    </div>${spoilerHtml(m.body, m.is_spoiler)}</div>`).join('') || '<p class="muted">Sem mensagens ainda. Puxa o assunto, leitor.</p>'}`
}
window.sendGroupMsg = async id => {
  const body = $('#groupMsg').value.trim(); if (!body) return
  if (!await guardCheck(body, 'grupo')) return
  const is_spoiler = !!$('#groupSpoiler')?.checked || /^\s*spoiler\b/i.test(body)
  let { error } = await supabase.from('group_messages').insert({ group_id: id, user_id: user.id, body, is_spoiler })
  if (error && /is_spoiler|column/i.test(error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'))
    ({ error } = await supabase.from('group_messages').insert({ group_id: id, user_id: user.id, body }))
  if (error) { toast(/silenciado|muted|proibido|guard/i.test(error.message) ? 'Aura Guard: você está silenciado ou a mensagem foi bloqueada.' : dbErr(error, 'Não enviou agora.')); return }
  render()
}
window.deleteGroupMsg = async id => {
  const { error } = await supabase.from('group_messages').delete().eq('id', id)
  if (error) { toast(dbErr(error, 'Não apagou agora.')); return }
  toast('Mensagem apagada', true); render()
}
window.reportMsg = async (msgId, groupId) => {
  const reason = await auraModal({ title: 'Denunciar mensagem', body: 'Motivo (vai pra fila do admin):', input: { placeholder: 'Spam, assédio, link suspeito...' }, okText: 'Denunciar', cancelText: 'Cancelar' })
  if (!reason?.trim()) return
  const { error } = await supabase.from('message_reports').insert({ reporter_id: user.id, message_id: msgId, group_id: groupId, reason: reason.trim() })
  toast(error ? dbErr(error, 'Não denunciou agora.') : 'Denúncia enviada pro admin. Valeu por cuidar da comunidade.', !error)
}
window.leaveGroup = async id => {
  const ok = await auraModal({ title: 'Sair do grupo?', body: 'Você pode entrar de novo depois.', okText: 'Sair', cancelText: 'Ficar', danger: true })
  if (!ok) return
  await supabase.from('group_members').delete().eq('group_id', id).eq('user_id', user.id)
  toast('Você saiu do grupo', true); go('community')
}

// ---------- Idade mínima 15 ----------
const ageFrom = birth => { const b = new Date(birth), n = new Date(); let a = n.getFullYear() - b.getFullYear(); if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--; return a }
window.confirmAge = async () => {
  const birth = $('#birthDate')?.value
  if (!birth) { toast('Coloca tua data de nascimento.'); return }
  if (ageFrom(birth) < 15) { await auraAlert('Idade mínima: 15 anos', 'O Aura Reader é pra maiores de 15 anos. Conta e grupos ficam bloqueados até lá.'); return }
  const { error } = await supabase.from('profiles').update({ birth_date: birth }).eq('id', user.id)
  if (error) { toast(dbErr(error, 'Não salvou agora.')); return }
  profile.birth_date = birth; toast('Idade confirmada!', true); render()
}

// ---------- Desafio semanal + medalha exclusiva ----------
const WEEKLY_GOALS = [
  { metric: 'chapters', goal: 30, label: 'capítulos concluídos', title: 'Maratona da semana' },
  { metric: 'pages', goal: 600, label: 'páginas validadas', title: 'Olho de águia' },
  { metric: 'mangas', goal: 2, label: 'mangás completos', title: 'Fecha a obra' },
  { metric: 'chapters', goal: 50, label: 'capítulos concluídos', title: 'Sem pausa' },
  { metric: 'pages', goal: 1000, label: 'páginas validadas', title: 'Aura crescente' },
  { metric: 'mangas', goal: 3, label: 'mangás completos', title: 'Trinca lendária' }
]
function weekInfo(now = new Date()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0)
  const dow = (d.getDay() + 6) % 7 // segunda = 0
  const monday = new Date(d); monday.setDate(d.getDate() - dow)
  const sunday = new Date(monday); sunday.setDate(monday.getDate() + 7)
  const jan1 = new Date(monday.getFullYear(), 0, 1)
  const week = Math.ceil((((monday - jan1) / 864e5) + jan1.getDay() + 1) / 7)
  const key = `${monday.getFullYear()}-W${String(week).padStart(2, '0')}`
  return { monday, sunday, week, key }
}
function weeklyChallenge() {
  const { monday, sunday, week, key } = weekInfo()
  const def = WEEKLY_GOALS[week % WEEKLY_GOALS.length]
  const character = CHARACTERS[(week * 7) % CHARACTERS.length]
  return { ...def, monday, sunday, week, key, character,
    medalName: `Exclusiva da semana ${week} — ${character.name}`,
    daysLeft: Math.max(0, Math.ceil((sunday - Date.now()) / 864e5)) }
}
async function weeklyProgress(ch) {
  const since = ch.monday.toISOString()
  const table = ch.metric === 'pages' ? 'page_views' : ch.metric === 'chapters' ? 'chapter_reads' : 'manga_completions'
  const dateCol = ch.metric === 'pages' ? 'created_at' : 'completed_at'
  try {
    const { count } = await supabase.from(table).select('user_id', { count: 'exact', head: true })
      .eq('user_id', user.id).gte(dateCol, since)
    return count || 0
  } catch { return 0 }
}
async function weeklyChallengeHtml() {
  if (!user || !supabase) return ''
  const ch = weeklyChallenge()
  const [progress, claimR] = await Promise.all([
    weeklyProgress(ch),
    supabase.from('weekly_challenge_claims').select('id').eq('user_id', user.id).eq('week_key', ch.key).maybeSingle()
      .then(r => r, () => ({ data: null }))
  ])
  const claimed = !!claimR?.data
  const done = progress >= ch.goal
  const pct = Math.min(100, Math.round(progress / ch.goal * 100))
  const art = CHARACTER_IMAGES[ch.character.name] || WORK_COVERS[ch.character.work] || '/logo.webp'
  return `<section class="panel weeklyCard">
    <img class="weeklyArt" src="${esc(imgSrc(art))}" alt="${esc(ch.character.name)}" onerror="this.src='/logo.webp'"/>
    <div style="flex:1;min-width:0">
      <p class="weeklyKicker">${icon('zap', 14)} Desafio semanal · termina em ${ch.daysLeft} ${ch.daysLeft === 1 ? 'dia' : 'dias'}</p>
      <h2 style="margin:4px 0">${esc(ch.title)}</h2>
      <p class="muted" style="margin:2px 0">${ch.goal} ${esc(ch.label)} até domingo e ganha a medalha exclusiva de <b style="color:#fff">${esc(ch.character.name)}</b> (${esc(ch.character.work)}). Só conta leitura validada, sem pular página.</p>
      <div class="medalBar" style="margin:12px 0 6px"><i style="width:${pct}%"></i></div>
      <small class="muted">${Math.min(progress, ch.goal)}/${ch.goal} ${esc(ch.label)} · ${pct}%</small>
      <div style="margin-top:12px">${claimed
        ? '<span class="badge">MEDALHA EXCLUSIVA CONQUISTADA</span>'
        : done ? `<button class="btn small" onclick="claimWeeklyMedal()">Resgatar medalha exclusiva</button>`
        : `<button class="btn small ghost" onclick="go('search')">Ler pra completar</button>`}</div>
    </div></section>`
}
window.claimWeeklyMedal = async () => {
  const ch = weeklyChallenge()
  const progress = await weeklyProgress(ch)
  if (progress < ch.goal) { toast(`Ainda falta: ${progress}/${ch.goal} ${ch.label}.`); return }
  const { error } = await supabase.from('weekly_challenge_claims').insert({
    user_id: user.id, week_key: ch.key, medal_name: ch.medalName,
    character: ch.character.name, work: ch.character.work, goal: ch.goal, progress
  })
  if (error && !/duplicate|unique/i.test(error.message || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44')) {
    toast(dbErr(error, 'Não resgatou agora. O dono precisa rodar a atualização do banco.')); return
  }
  try {
    await supabase.from('notifications').insert({ user_id: user.id,
      title: 'Medalha exclusiva da semana!', body: `Você conquistou: ${ch.medalName}. Ela fica na tua vitrine.` })
  } catch {}
  await auraAlert('Medalha exclusiva!', `${ch.medalName} entrou pra tua coleção. Semana que vem tem outra.`)
  render()
}

// ---------- Notificação de capítulo novo de favorito ----------
window.checkNewChapters = async (manual = false) => {
  if (!user || !supabase) return 0
  if (!prefs.get('notif-newchapters', true) && !manual) return 0
  const lastCheck = Number(localStorage.getItem('aura-newchap-check') || 0)
  if (!manual && Date.now() - lastCheck < 6 * 3600e3) return 0
  localStorage.setItem('aura-newchap-check', String(Date.now()))
  const favs = await db.favs()
  if (!favs.length) { if (manual) toast('Sem favoritos pra verificar.'); return 0 }
  const seen = JSON.parse(localStorage.getItem('aura-fav-seen-' + user.id) || '{}')
  let found = 0
  for (let i = 0; i < favs.length; i += 50) {
    const batch = favs.slice(i, i + 50)
    const params = new URLSearchParams({ limit: '50' })
    for (const f of batch) params.append('ids[]', f.manga_id)
    let list = []
    try { list = (await md('/manga?' + params.toString())).data || [] } catch { continue }
    for (const m of list) {
      const latestId = m.attributes?.latestUploadedChapter
      if (!latestId) continue
      const prev = seen[m.id]
      seen[m.id] = latestId
      if (!prev || prev === latestId) continue // primeira vez só marca a base
      let num = ''
      try {
        const cj = await md(`/chapter/${latestId}`)
        num = cj.data?.attributes?.chapter || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBnb2xteXN0bGx3cnVzZHBubGhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNjMxMjUsImV4cCI6MjExMzYzOTEyNX0.ajzzy1UxkixFLTb59vYEDdhr0NeqlwdJrwqdVin4g44'
      } catch {}
      const title = batch.find(f => f.manga_id === m.id)?.manga_title || titleOf(m)
      found++
      try {
        await supabase.from('notifications').insert({ user_id: user.id,
          title: 'Capítulo novo!', body: `${title}${num ? ' — capítulo ' + num : ''} acabou de sair. Bora ler!` })
      } catch {}
      toast(`Capítulo novo de ${title}${num ? ' · cap. ' + num : ''}!`, true)
      sendPushToMe('Capítulo novo!', `${title}${num ? ' — capítulo ' + num : ''} acabou de sair. Bora ler!`)
    }
  }
  localStorage.setItem('aura-fav-seen-' + user.id, JSON.stringify(seen))
  if (manual && !found) toast('Nenhum capítulo novo nos favoritos por enquanto.', true)
  if (found && view === 'notifications') render()
  return found
}

// ---------- Modo offline VIP (cache só neste aparelho, sem exportar) ----------
const offlineDb = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('aura-reader-offline', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('chapters', { keyPath: 'key' })
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
const idbReq = (mode, fn) => offlineDb().then(db => new Promise((resolve, reject) => {
  const tx = db.transaction('chapters', mode)
  const req = fn(tx.objectStore('chapters'))
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
}))
const offlineList = async () => (await idbReq('readonly', st => st.getAll()) || [])
  .map(({ blobs, ...meta }) => meta)
  .sort((a, b) => (b.downloaded_at || 0) - (a.downloaded_at || 0))
window.downloadChapter = async i => {
  if (!isVip() && !isAdmin()) {
    await auraAlert('Modo offline é VIP', 'Baixar capítulo pra ler sem internet é do VIP. Assina e ativa na hora pelo Pix.')
    closeReader(); go('vip'); return
  }
  const chapter = chapters[i] || readerState?.chapter
  if (!chapter || !currentManga) return
  toast('Baixando capítulo pra ler offline...')
  try {
    const { pages } = readerState && readerState.index === i
      ? { pages: readerState.pages } : await fetchChapterPages(chapter)
    const blobs = []
    let bytes = 0
    for (let n = 0; n < pages.length; n++) {
      let blob = null
      for (const src of [pages[n].src, pages[n].fallback].filter(Boolean)) {
        try {
          const r = await fetch(src)
          if (r.ok) { blob = await r.blob(); break }
        } catch {}
      }
      if (!blob) throw new Error('pagina-' + (n + 1))
      blobs.push(blob); bytes += blob.size
      if ((n + 1) % 10 === 0) toast(`Baixando... ${n + 1}/${pages.length} páginas`)
    }
    const key = currentManga.id + ':' + chapter.id
    await idbReq('readwrite', st => st.put({
      key, manga_id: currentManga.id, manga_title: titleOf(currentManga),
      cover_url: coverUrl(currentManga), chapter_id: chapter.id,
      chapter_number: String(chapter.attributes.chapter ?? i + 1),
      pages: blobs.length, bytes, blobs, downloaded_at: Date.now()
    }))
    toast(`Capítulo ${chapter.attributes.chapter ?? i + 1} baixado! Lê offline na Biblioteca.`, true)
  } catch (e) {
    console.warn('[AuraReader] offline', e)
    toast('Não baixou agora. Confere a internet e tenta de novo.')
  }
}
window.openOffline = async key => {
  if (!isVip() && !isAdmin()) { await auraAlert('Modo offline é VIP', 'Ler capítulo baixado é do VIP.'); go('vip'); return }
  const rec = await idbReq('readonly', st => st.get(key))
  if (!rec) { toast('Esse download não está mais no aparelho.'); render(); return }
  currentManga = { id: rec.manga_id, attributes: { title: { 'pt-br': rec.manga_title }, originalLanguage: 'ja' }, relationships: [] }
  const chapter = { id: rec.chapter_id, attributes: { chapter: rec.chapter_number, translatedLanguage: 'pt-br' } }
  chapters = [chapter]
  document.querySelector('#reader')?.remove()
  document.body.insertAdjacentHTML('beforeend', `<div class="reader" id="reader"></div>`)
  document.body.style.overflow = 'hidden'
  readerState = {
    index: 0, chapter, version: chapter,
    pages: rec.blobs.map(b => { const u = URL.createObjectURL(b); return { src: u, fallback: u, direct: u } }),
    page: 1, mode: prefs.get('readerMode', 'scroll'),
    brightness: prefs.get('brightness', 100), totalPages: rec.blobs.length, offline: true
  }
  renderReader()
  observePages(0, chapter)
  toast('Lendo offline, sem gastar internet.', true)
}
window.deleteOffline = async key => {
  if (!await auraConfirm('Apagar download?', 'O capítulo sai deste aparelho. Dá pra baixar de novo depois.', 'Apagar')) return
  await idbReq('readwrite', st => st.delete(key))
  toast('Download apagado.', true); render()
}


// ---------- Boot ----------
async function boot() {
  if (!supabase) { render(); return }
  const { data } = await supabase.auth.getSession()
  user = data.session?.user || null
  if (user) { await loadProfile(); registerPush(); checkNewChapters().catch(() => {}) }
  supabase.auth.onAuthStateChange(async (_e, session) => { user = session?.user || null; if (user) await loadProfile(); render() })
  render()
}
boot()
