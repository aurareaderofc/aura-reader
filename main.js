import './style.css'
import { createClient } from '@supabase/supabase-js'
import { MEDALS, METRIC_LABEL } from './medals.js'

const $ = (s, el=document) => el.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const SUPA_URL = import.meta.env.VITE_SUPABASE_URL
const SUPA_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY
const supabase = (SUPA_URL && SUPA_ANON) ? createClient(SUPA_URL, SUPA_ANON) : null

let user = null, profile = null, view = 'home', mangaCache = [], currentManga = null, chapters = [], isLibraryMember = false
let duet = null // { inviteId, role: 'host'|'guest', channel, mangaId }
let medalFilter = 'all', medalShown = 60, medalQuery = ''
let heroIdx = 0, homeData = null, searchState = { q: '', type: 'all', genre: 'all', sort: 'followed', onlyPT: true, total: 0, list: null }, profileTab = 'grid', communityQuery = ''
const isVip = () => profile?.vip_until && new Date(profile.vip_until) > new Date()
const isAdmin = () => !!profile?.is_admin

setTimeout(() => { const s = $('#splash'); if (s) { s.style.opacity = 0; setTimeout(() => s.remove(), 550) } }, 1700)

async function md(path) {
  const r = await fetch('/.netlify/functions/mangadex-proxy?path=' + encodeURIComponent(path), { headers: { 'Accept': 'application/json' } })
  if (!r.ok) throw new Error('O catálogo não respondeu agora. Tenta de novo em instantes.')
  return r.json()
}
function coverUrl(m) {
  const rel = (m.relationships || []).find(r => r.type === 'cover_art')
  return rel?.attributes?.fileName ? `/.netlify/functions/mangadex-proxy?cover=${m.id}/${rel.attributes.fileName}.512.jpg` : '/logo.webp'
}
function titleOf(m) {
  const t = m.attributes?.title || {}
  return t['pt-br'] || t.en || t['ja-ro'] || Object.values(t)[0] || 'Sem título'
}
function descOf(m) {
  const d = m.attributes?.description || {}
  return d['pt-br'] || d.en || Object.values(d)[0] || ''
}
function typeOf(m) {
  const lang = m.attributes?.originalLanguage || ''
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
  return tagCache.find(t => t.attributes?.name?.en === nameEn)?.id || ''
}
async function loadChapters(mangaId) {
  let all = [], offset = 0
  for (let i = 0; i < 6; i++) {
    const p = new URLSearchParams({ limit: '100', offset: String(offset), 'order[chapter]': 'asc', 'translatedLanguage[]': 'pt-br' })
    const j = await md(`/manga/${mangaId}/feed?` + p.toString())
    const rows = (j.data || []).filter(c => (c.attributes?.pages || 0) > 0 && !c.attributes?.externalUrl)
    all = all.concat(rows)
    offset += 100
    if (offset >= (j.total || 0)) break
  }
  if (!all.length) { // sem PT: mostra EN (sem botão de traduzir, decisão do dono)
    const p = new URLSearchParams({ limit: '100', 'order[chapter]': 'asc', 'translatedLanguage[]': 'en' })
    const j = await md(`/manga/${mangaId}/feed?` + p.toString())
    all = (j.data || []).filter(c => (c.attributes?.pages || 0) > 0 && !c.attributes?.externalUrl)
  }
  const seen = new Set(); chapters = []
  for (const c of all) { const k = c.attributes.chapter || c.id; if (!seen.has(k)) { seen.add(k); chapters.push(c) } }
  return chapters
}
async function chapterPages(chapterId) {
  const j = await md(`/at-home/server/${chapterId}`)
  const base = j.baseUrl, hash = j.chapter.hash
  const files = j.chapter.dataSaver?.length ? j.chapter.dataSaver : j.chapter.data
  const folder = j.chapter.dataSaver?.length ? 'data-saver' : 'data'
  return files.map(f => `${base}/${folder}/${hash}/${f}`)
}

// ---------- Supabase helpers ----------
function defaultProfile() {
  const base = (user?.email || 'leitor').split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'leitor'
  return { id: user?.id, email: user?.email || '', username: base, bio: 'ler sozinho nunca mais', avatar_url: '', banner_url: '', display_name: '', is_admin: false, vip_until: null }
}
async function loadProfile() {
  if (!supabase || !user) { profile = defaultProfile(); return }
  try {
    let { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
    if (!data) {
      // Primeiro login: cria o perfil. Se o username já existir, tenta com sufixo.
      const base = defaultProfile().username
      for (const username of [base, base + Math.floor(Math.random() * 900 + 100), base + Date.now().toString().slice(-5)]) {
        const ins = await supabase.from('profiles').insert({ id: user.id, email: user.email, username }).select().maybeSingle()
        if (ins.data) { data = ins.data; break }
        if (ins.error && !/duplicate|unique/i.test(ins.error.message || '')) break
      }
    }
    profile = data || defaultProfile()
  } catch { profile = defaultProfile() }
  try {
    const { data: mem } = await supabase.from('library_members').select('id').eq('user_id', user.id).maybeSingle()
    isLibraryMember = !!mem || isAdmin()
  } catch { isLibraryMember = isAdmin() }
}
const db = {
  async favs() { const { data } = await supabase.from('favorites').select('*').eq('user_id', user.id).order('created_at', { ascending: false }); return data || [] },
  async progress() { const { data } = await supabase.from('progress').select('*').eq('user_id', user.id).order('updated_at', { ascending: false }); return data || [] },
  async saveProgress(manga, chapter, page) {
    await supabase.from('progress').upsert({ user_id: user.id, manga_id: manga.id, manga_title: titleOf(manga), cover_url: coverUrl(manga), chapter_id: chapter.id, chapter_number: chapter.attributes.chapter || '', page, updated_at: new Date().toISOString() }, { onConflict: 'user_id,manga_id' })
  }
}

// ---------- Telas ----------
const ICONS = {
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
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M2 12h3M19 12h3M4.9 19.1l2.2-2.2M16.9 7.1l2.2-2.2"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10"/>',
  medal: '<circle cx="12" cy="14" r="6"/><path d="m8.5 9-2-7h4l1.5 4L13.5 2h4l-2 7"/>'
}
const icon = (n, size = 22) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`
function adHtml() {
  if (isVip()) return ''
  return `<div class="ad"><b>AURA READER VIP</b><p class="muted">Sem anúncios, medalhas exclusivas e muito mais por R$ 9,90/mês.</p><button class="btn" onclick="go('vip')">Assinar VIP</button></div>`
}
function shell(inner) {
  const tabs = [['home','home','Início'],['search','search','Buscar'],['library','library','Biblioteca'],['community','users','Comunidade'],['profile','user','Perfil']]
  if (isLibraryMember) tabs.splice(3, 0, ['private','lock','Biblioteca'])
  const avatar = profile?.avatar_url || '/logo.webp'
  return `<header class="top"><img class="topLogo" src="/logo.webp" alt=""/><b class="brand">AURA <span>READER</span></b><div class="sp"></div>
    <button class="vipPill" onclick="go('vip')">${icon('crown', 16)}${isVip() ? 'VIP ativo' : 'VIP'}</button>
    <button class="topAvatar" onclick="go('profile')" aria-label="Perfil"><img src="${esc(avatar)}" alt=""/></button></header>
  <main class="wrap">${inner}</main>
  <nav class="nav">${tabs.map(([v, i, l]) => `<button class="${view === v ? 'on' : ''}" onclick="go('${v}')">${icon(i, 24)}<span>${l}</span></button>`).join('')}</nav>`
}
window.go = v => { view = v; render() }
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
  if (!user.email_confirmed_at) {
    app.innerHTML = `<div class="auth panel"><img src="/logo.webp"/><h2>Confirme seu e-mail</h2><p class="muted">Mandamos um link de confirmação para <b>${esc(user.email)}</b>. Confirme e entre de novo para usar o Aura Reader.</p><button class="btn" onclick="resendConfirm()">Reenviar e-mail</button> <button class="btn ghost" onclick="logout()">Sair</button><p id="msg"></p></div>`; return
  }
  const views = { home: vHome, search: vSearch, library: vLibrary, community: vCommunity, profile: vProfile, vip: vVip, private: vPrivate, admin: vAdmin, medals: vMedals, ranking: vRanking, chat: vChat, board: vBoard, settings: vSettings }
  app.innerHTML = shell('<p class="muted">Carregando...</p>')
  try { app.innerHTML = shell(await (views[view] || vHome)()) } catch (e) { app.innerHTML = shell(`<div class="panel errorPanel"><p class="err">${esc(/MangaDex|fetch|network/i.test(e.message || '') ? 'O catálogo não respondeu agora. Tenta de novo em instantes.' : e.message)}</p><button class="btn" onclick="render()">Tentar de novo</button></div>`) }
}
window.render = render
window.logout = async () => { await supabase.auth.signOut(); user = null; profile = null; render() }
window.resendConfirm = async () => { const { error } = await supabase.auth.resend({ type: 'signup', email: user.email }); $('#msg').textContent = error ? error.message : 'E-mail reenviado. Olha a caixa de entrada e o spam.' }

function renderAuth(tab = 'in') {
  $('#app').innerHTML = `<div class="auth panel"><img src="/logo.webp"/>
  <h1 style="text-align:center;margin:0">AURA READER</h1><p class="muted" style="text-align:center">ler sozinho nunca mais</p>
  <div class="tabs"><button class="btn ${tab === 'in' ? '' : 'ghost'}" onclick="renderAuth('in')">Entrar</button><button class="btn ${tab === 'up' ? '' : 'ghost'}" onclick="renderAuth('up')">Criar conta</button></div>
  ${tab === 'up' ? `<label>Você é</label><select id="gender"><option value="mulher">Mulher</option><option value="homem">Homem</option><option value="nao-binario">Pessoa não binária</option></select><br><br>` : ''}
  <label>E-mail</label><input id="email" type="email" autocomplete="email" placeholder="seu@email.com"/><br><br>
  <label>Senha</label><input id="pass" type="password" autocomplete="${tab === 'in' ? 'current-password' : 'new-password'}"/><br><br>
  <button class="btn" style="width:100%" onclick="authSubmit('${tab}')">${tab === 'in' ? 'Entrar' : 'Criar conta'}</button>
  ${tab === 'in' ? `<p style="text-align:center"><a href="#" onclick="forgot(event)">Esqueci minha senha</a></p>` : '<p class="muted">Ao criar a conta você recebe um e-mail para confirmar. Só usa o app depois de confirmar.</p>'}
  <p id="msg"></p><p class="muted" style="text-align:center">Instalar: menu do navegador → Adicionar à tela inicial.</p></div>`
}
window.renderAuth = renderAuth
window.authSubmit = async tab => {
  const email = $('#email').value.trim(), password = $('#pass').value, msg = $('#msg')
  msg.textContent = 'Aguenta aí...'
  if (tab === 'up') {
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { gender: $('#gender')?.value || '' } } })
    msg.innerHTML = error ? `<span class="err">${esc(error.message)}</span>` : '<span class="ok">Conta criada! Confirme o e-mail que mandamos e depois entre.</span>'
  } else {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) { msg.innerHTML = `<span class="err">${esc(error.message)}</span>`; return }
    user = data.user; await loadProfile(); view = 'home'; render()
  }
}
window.forgot = async e => {
  e.preventDefault(); const email = $('#email').value.trim()
  if (!email) { $('#msg').textContent = 'Digita teu e-mail primeiro.'; return }
  const r = await fetch('/.netlify/functions/brevo-email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'password-reset', email }) })
  $('#msg').textContent = r.ok ? 'Se esse e-mail tiver conta, a senha temporária chega nele.' : 'Não deu pra enviar agora. Tenta de novo em instantes.'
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
  const hero = heroes[Math.min(heroIdx, heroes.length - 1)]
  const chips = [['Mangá','manga'],['Manhwa','manhwa'],['Manhua','manhua'],['Romance','romance']]
  return `
  ${hero ? `<section class="heroCard">
    <img class="heroBg" src="${coverUrl(hero)}" alt=""/>
    <div class="heroShade"></div>
    <div class="heroBody">
      <p class="heroGenres">${esc(genresOf(hero, 5).join(' · ').toUpperCase())}</p>
      <h1>${esc(titleOf(hero))}</h1>
      <p class="heroDesc">${esc(descOf(hero).slice(0, 180))}${descOf(hero).length > 180 ? '...' : ''}</p>
      <button class="btn heroBtn" onclick="openManga('${hero.id}')">${icon('play', 16)} Ler agora, no app</button>
      <button class="btn heroGhost" onclick="go('search')">${icon('grid', 16)} Catálogo completo</button>
      <div class="heroDots">${heroes.map((_, i) => `<button class="${i === heroIdx ? 'on' : ''}" onclick="heroIdx=${i};render()" aria-label="Destaque ${i + 1}"></button>`).join('')}</div>
    </div></section>` : ''}
  <div class="typeChips">${chips.map(([label, t]) => `<button class="typeChip" onclick="quickType('${t}')">${icon(t === 'romance' ? 'heart' : 'library', 17)} ${label}</button>`).join('')}</div>
  ${prog.length ? `<div class="sectionHead"><span class="sectionIcon">${icon('clock', 20)}</span><h2>Continuar lendo</h2><div class="sp"></div><button class="seeAll" onclick="go('library')">Biblioteca</button></div>
  <div class="rail">${prog.slice(0, 8).map(progressCard).join('')}</div>` : ''}
  ${adHtml()}
  ${railHtml('Em alta agora', 'trending', homeData.trending)}
  ${railHtml('Capítulos recentes', 'clock', homeData.recent)}`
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
window.doSearch = async () => { searchState.q = $('#q')?.value.trim() || ''; searchState.list = null; view = 'search'; render() }
window.hotSearch = q => { searchState.q = q === 'Romance' ? '' : q; if (q === 'Romance') searchState.genre = 'Romance'; searchState.list = null; render() }
window.setSearch = (k, v) => { searchState[k] = v; searchState.list = null; render() }
window.togglePT = () => { searchState.onlyPT = !searchState.onlyPT; searchState.list = null; render() }
window.openManga = async id => {
  $('#app').innerHTML = shell('<p class="muted">Abrindo obra...</p>')
  let m = mangaCache.find(x => x.id === id)
  if (!m) { const j = await md(`/manga/${id}?includes[]=cover_art`); m = j.data }
  currentManga = m
  const [chs, favs] = await Promise.all([loadChapters(id), db.favs()])
  const isFav = favs.some(f => f.manga_id === id)
  const desc = m.attributes?.description?.['pt-br'] || m.attributes?.description?.en || ''
  const { data: comments } = await supabase.from('comments').select('*,profiles(username)').eq('manga_id', id).order('created_at', { ascending: false }).limit(30)
  const { data: ratings } = await supabase.from('ratings').select('stars').eq('manga_id', id)
  const avg = ratings?.length ? (ratings.reduce((a, r) => a + r.stars, 0) / ratings.length).toFixed(1) : '—'
  $('#app').innerHTML = shell(`
  <button class="btn ghost" onclick="go('home')">← Voltar</button>
  <div class="panel"><div class="workHead"><img class="workCover" src="${coverUrl(m)}"/><div class="workInfo">
  <h1 class="workTitle">${esc(titleOf(m))}</h1><p class="muted">${esc(desc.slice(0, 420))}</p>
  <p>★ ${avg} (${ratings?.length || 0} avaliações) • ${chs.length} capítulos</p>
  <div class="row"><button class="btn" onclick="toggleFav('${id}')">${isFav ? '♥ Favoritado' : '♡ Favoritar'}</button>
  <button class="btn ghost" onclick="inviteDuet('${id}')">Convidar pra ler junto</button></div>
  <p>Avaliar: ${[1,2,3,4,5].map(n => `<button class="chip" onclick="rate('${id}',${n})">${'★'.repeat(n)}</button>`).join(' ')}</p>
  </div></div></div>${adHtml()}
  <h2>Capítulos</h2>${chs.length ? chs.map((c, i) => `<button class="chapter" onclick="readChapter(${i})"><span>Capítulo ${esc(c.attributes.chapter || i + 1)} ${esc(c.attributes.title || '')}</span><span class="chip">${esc((c.attributes.translatedLanguage || '').toUpperCase())}</span></button>`).join('') : '<p class="muted">Sem capítulos legíveis na fonte agora.</p>'}
  <h2>Comentários</h2><div class="panel"><textarea id="comment" placeholder="Comenta aí..."></textarea><br><button class="btn" onclick="sendComment('${id}')">Comentar</button></div>
  ${(comments || []).map(c => `<div class="panel"><b>@${esc(c.profiles?.username || 'leitor')}</b><p>${esc(c.body)}</p></div>`).join('')}`)
}
window.toggleFav = async id => {
  const favs = await db.favs()
  if (favs.some(f => f.manga_id === id)) await supabase.from('favorites').delete().eq('user_id', user.id).eq('manga_id', id)
  else await supabase.from('favorites').insert({ user_id: user.id, manga_id: id, manga_title: titleOf(currentManga), cover_url: coverUrl(currentManga) })
  openManga(id)
}
window.rate = async (id, stars) => { await supabase.from('ratings').upsert({ user_id: user.id, manga_id: id, stars }, { onConflict: 'user_id,manga_id' }); openManga(id) }
window.sendComment = async id => { const body = $('#comment').value.trim(); if (!body) return; await supabase.from('comments').insert({ user_id: user.id, manga_id: id, body }); openManga(id) }
window.inviteDuet = async id => {
  if (!isVip()) { alert('Chat de convite e dueto são do VIP.'); go('vip'); return }
  const username = prompt('Username de quem você segue pra convidar:')
  if (!username) return
  const { data: target } = await supabase.from('profiles').select('id').eq('username', username.replace('@', '')).maybeSingle()
  if (!target) { alert('Não achei esse @.'); return }
  const { data: inv, error } = await supabase.from('invites').insert({ from_user: user.id, to_user: target.id, manga_id: id, manga_title: titleOf(currentManga), message: `Estou lendo ${titleOf(currentManga)} agora, vem ler comigo!`, status: 'pending' }).select().single()
  if (error) { alert(error.message); return }
  joinDuet(inv.id, 'host', id)
  alert('Convite enviado! Abre um capítulo: quem aceitar acompanha tua rolagem em tempo real.')
}
function joinDuet(inviteId, role, mangaId) {
  leaveDuet()
  const channel = supabase.channel('duet-' + inviteId, { config: { broadcast: { self: false } } })
  duet = { inviteId, role, channel, mangaId }
  channel.on('broadcast', { event: 'pos' }, async ({ payload }) => {
    if (!duet || duet.role !== 'guest') return
    if (payload.mangaId !== currentManga?.id || payload.chapterIndex !== duet.chapterIndex) {
      if (payload.mangaId !== currentManga?.id) await openManga(payload.mangaId)
      duet.chapterIndex = payload.chapterIndex
      await readChapter(payload.chapterIndex, true)
    }
    const el = document.querySelector(`#reader [data-page="${payload.page}"]`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
  channel.on('broadcast', { event: 'joined' }, () => {
    const el = $('#duetStatus'); if (el) el.textContent = 'Dueto conectado 🔥'
    if (duet?.role === 'host' && duet.lastPos) broadcastPos(duet.lastPos)
  })
  channel.subscribe(status => {
    if (status === 'SUBSCRIBED') channel.send({ type: 'broadcast', event: 'joined', payload: { role } })
  })
}
function broadcastPos(pos) {
  if (!duet || duet.role !== 'host') return
  duet.lastPos = pos
  duet.channel.send({ type: 'broadcast', event: 'pos', payload: pos })
  supabase.from('invites').update({ chapter_id: chapters[pos.chapterIndex]?.id || null, chapter_index: pos.chapterIndex }).eq('id', duet.inviteId).then(() => {})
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
window.readChapter = async (i, fromDuet = false) => {
  const c = chapters[i]; if (!c) return
  if (duet) duet.chapterIndex = i
  document.querySelector('#reader')?.remove()
  document.body.insertAdjacentHTML('beforeend', `<div class="reader" id="reader"><div class="bar2"><button class="btn ghost small" onclick="closeReader()">←</button><b class="readerTitle">Cap. ${esc(c.attributes.chapter || i + 1)}</b><div style="flex:1"></div><span class="muted" id="duetStatus">${duet ? (duet.role === 'host' ? 'Dueto: você guia a rolagem' : 'Dueto: acompanhando') : esc((c.attributes.translatedLanguage || '').toUpperCase())}</span></div><p class="muted" style="padding:16px">Carregando páginas...</p></div>`)
  try {
    const pages = await chapterPages(c.id)
    $('#reader').innerHTML = `<div class="bar2"><button class="btn ghost small" onclick="closeReader()">←</button><b class="readerTitle">${esc(titleOf(currentManga))} • Cap. ${esc(c.attributes.chapter || i + 1)}</b><div style="flex:1"></div>
    <span class="muted" id="duetStatus">${duet ? (duet.role === 'host' ? 'Dueto: você guia a rolagem' : 'Dueto: acompanhando') : ''}</span>
    ${i > 0 ? `<button class="btn ghost small" onclick="readChapter(${i - 1})">Anterior</button>` : ''}
    ${i < chapters.length - 1 ? `<button class="btn small" onclick="readChapter(${i + 1})">Próximo</button>` : ''}</div>
    ${pages.map((p, n) => `<img class="page" data-page="${n + 1}" loading="${n < 2 ? 'eager' : 'lazy'}" src="${p}" alt="Página ${n + 1}"/>`).join('')}`
    await db.saveProgress(currentManga, c, 1)
    observePages(i, c)
    if (duet?.role === 'host') broadcastPos({ mangaId: currentManga.id, chapterIndex: i, page: 1 })
  } catch (e) { $('#reader').innerHTML += `<p class="err" style="padding:16px">${esc(e.message)}</p>` }
}
let pageObserver = null, lastBroadcast = 0
function observePages(chapterIndex, chapter) {
  pageObserver?.disconnect()
  const seen = new Set()
  pageObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue
      const page = Number(e.target.dataset.page)
      if (!seen.has(page)) { seen.add(page); recordPage(currentManga, chapter, page) }
      if (duet?.role === 'host' && Date.now() - lastBroadcast > 350) {
        lastBroadcast = Date.now()
        broadcastPos({ mangaId: currentManga.id, chapterIndex, page })
      }
    }
  }, { root: $('#reader'), threshold: 0.35 })
  document.querySelectorAll('#reader img.page').forEach(img => pageObserver.observe(img))
}
async function recordPage(manga, chapter, page) {
  // Página repetida não conta: chave primária única no banco.
  await supabase.from('page_views').upsert(
    { user_id: user.id, manga_id: manga.id, chapter_id: chapter.id, page_number: page },
    { onConflict: 'user_id,manga_id,chapter_id,page_number', ignoreDuplicates: true })
  const { count } = await supabase.from('page_views').select('*', { count: 'exact', head: true })
    .eq('user_id', user.id).eq('manga_id', manga.id).eq('chapter_id', chapter.id)
  const pagesRead = count || 0
  const { data: existing } = await supabase.from('chapter_reads').select('completed_at')
    .eq('user_id', user.id).eq('manga_id', manga.id).eq('chapter_id', chapter.id).maybeSingle()
  await supabase.from('chapter_reads').upsert({
    user_id: user.id, manga_id: manga.id, chapter_id: chapter.id, pages_read: pagesRead,
    completed_at: existing?.completed_at || (pagesRead >= 5 ? new Date().toISOString() : null)
  }, { onConflict: 'user_id,manga_id,chapter_id' })
  if (page % 5 === 0) db.saveProgress(manga, chapter, page)
}
window.closeReader = () => { pageObserver?.disconnect(); $('#reader')?.remove() }

async function vLibrary() {
  const [favs, prog] = await Promise.all([db.favs(), db.progress()])
  return `<div class="pageHead"><span class="pageIcon">${icon('library', 26)}</span><h1>Biblioteca</h1></div>
  <p class="pageSub">Continue de onde parou, capítulo e página, e suas obras favoritas.</p>
  ${adHtml()}
  <div class="sectionHead"><span class="sectionIcon plain">${icon('clock', 20)}</span><h2>Continuar lendo</h2><span class="muted sectionNote">· seu histórico de leitura</span></div>
  ${prog.length ? `<div class="grid">${prog.map(progressCard).join('')}</div>` : '<p class="muted">Nada por aqui ainda. Bora ler?</p>'}
  <div class="sectionHead"><span class="sectionIcon plain">${icon('heart', 20)}</span><h2>Favoritos</h2></div>
  ${favs.length ? `<div class="grid">${favs.map(f => `<button class="card" onclick="openManga('${f.manga_id}')"><span class="coverWrap"><img loading="lazy" src="${esc(f.cover_url || '/logo.webp')}" alt=""/><span class="lerBadge">${icon('play', 11)} LER</span></span><span class="cardBody"><b>${esc(f.manga_title)}</b></span></button>`).join('')}</div>` : '<p class="muted">Sem favoritos ainda.</p>'}`
}
async function vCommunity() {
  const { data: people } = await supabase.from('profiles').select('id,username,display_name,avatar_url,vip_until').neq('id', user.id).limit(60)
  const { data: follows } = await supabase.from('follows').select('following_id').eq('follower_id', user.id)
  const following = new Set((follows || []).map(f => f.following_id))
  const q = communityQuery.toLowerCase()
  const list = (people || []).filter(p => !q || (p.username + ' ' + (p.display_name || '')).toLowerCase().includes(q))
  return `<div class="pageHead"><span class="pageIcon">${icon('users', 26)}</span><h1>Comunidade</h1></div>
  <p class="pageSub">Siga outros leitores, veja o que eles comentam e descubra obras novas.</p>
  <div class="communityCards">
    <div class="miniCard"><span class="miniIcon">${icon('userPlus', 22)}</span><b>Siga leitores</b><p>Toque em Seguir e acompanhe quem lê o mesmo que você.</p></div>
    <div class="miniCard"><span class="miniIcon">${icon('message', 22)}</span><b>Veja os comentários</b><p>O que quem você segue comentou aparece aqui no feed.</p></div>
    <div class="miniCard"><span class="miniIcon">${icon('star', 22)}</span><b>Dê estrelas</b><p>Avalie as obras e ajude outros leitores a escolher.</p></div>
  </div>
  <div class="communityCards two">
    <button class="bigCard" onclick="go('chat')"><span class="miniIcon">${icon('message', 22)}</span><b>Chat VIP</b><p>Convite "vem ler comigo" e dueto sincronizado</p></button>
    <button class="bigCard" onclick="go('board')"><span class="miniIcon">${icon('heart', 22)}</span><b>Quadro privado</b><p>Só você e seu amor/amigo, com senha</p></button>
  </div>
  <button class="rankingBanner" onclick="go('ranking')"><span class="miniIcon">${icon('trophy', 24)}</span>
    <span class="rankingText"><b>Ranking do mês — top 3 ganha VIP grátis</b><small>Meta de 50 capítulos no mês · 1º lugar 30 dias, 2º 15 dias, 3º 7 dias</small></span>
    <span class="rankingArrow">›</span></button>
  ${adHtml()}
  <div class="sectionHead"><span class="sectionIcon plain">${icon('users', 20)}</span><h2>Leitores</h2></div>
  <div class="search big"><span class="searchIc">${icon('search', 20)}</span><input id="cq" placeholder="Buscar leitor pelo nome ou @usuário" value="${esc(communityQuery)}" oninput="communityQuery=this.value;clearTimeout(window._cqT);window._cqT=setTimeout(render,450)"/></div>
  ${list.map(p => `<div class="panel row person"><img class="avatar" style="width:52px;height:52px" src="${esc(p.avatar_url || '/logo.webp')}"/><b class="personName"><span class="uName">@${esc(p.username)}</span>${p.vip_until && new Date(p.vip_until) > new Date() ? '<span class="badge">VIP</span>' : ''}</b>
  <button class="btn small followBtn ${following.has(p.id) ? 'ghost' : ''}" onclick="toggleFollow('${p.id}')">${following.has(p.id) ? 'Seguindo' : 'Seguir'}</button></div>`).join('') || '<p class="muted">Ainda sem outros leitores por aqui.</p>'}`
}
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
  const banner = profile.banner_url || prog[0]?.cover_url || ''
  const gridItems = profileTab === 'favs'
    ? favs.map(f => `<button class="card" onclick="openManga('${f.manga_id}')"><span class="coverWrap"><img loading="lazy" src="${esc(f.cover_url || '/logo.webp')}" alt=""/><span class="lerBadge">${icon('play', 11)} LER</span></span><span class="cardBody"><b>${esc(f.manga_title)}</b></span></button>`).join('')
    : prog.map(progressCard).join('')
  return `<div class="profileTop">
    <h1 class="profileUser"><span class="uName">@${esc(profile.username || 'leitor')}</span>${isVip() ? '<span class="badge big">VIP</span>' : ''}${isAdmin() ? '<span class="badge big">ADMIN</span>' : ''}</h1>
    <div class="sp"></div>
    <button class="iconBtn" onclick="navigator.clipboard?.writeText(location.href);alert('Link copiado!')" aria-label="Compartilhar">${icon('share', 21)}</button>
    <button class="iconBtn" onclick="go('settings')" aria-label="Configurações">${icon('settings', 21)}</button></div>
  <div class="profileBanner">${banner ? `<img src="${esc(banner)}" alt=""/>` : ''}<div class="bannerShade"></div></div>
  <div class="profileMain">
    <img class="profileAvatar" src="${esc(profile.avatar_url || '/logo.webp')}" alt=""/>
    <div class="stats profileStats"><span><b>${prog.length}</b>obras</span><span><b>${followers || 0}</b>seguidores</span><span><b>${following || 0}</b>seguindo</span></div>
  </div>
  <p class="displayName">${esc(profile.display_name || profile.username || 'leitor')}</p>
  <p class="profileBio">${esc(profile.bio || 'ler sozinho nunca mais')}</p>
  <p class="profileMeta"><span>${icon('clock', 15)} ${minutes} min lendo</span><span class="ep">${icon('zap', 15)} ${ep} EP</span><span>${icon('medal', 15)} ${medalsGot} medalhas · ${stats.streak} dias seguidos</span></p>
  <div class="row profileActions"><button class="btn ghost grow" onclick="go('settings')">Editar perfil</button><button class="btn ghost grow" onclick="navigator.clipboard?.writeText(location.href);alert('Link copiado!')">Compartilhar perfil</button></div>
  ${isAdmin() ? `<button class="btn adminBtn" onclick="go('admin')">${icon('shield', 18)} Painel admin</button>` : ''}
  <div class="chips profileLinks"><button class="chip" onclick="go('medals')">Medalhas</button><button class="chip" onclick="go('ranking')">Ranking</button>
  <button class="chip" onclick="go('chat')">Chat VIP</button><button class="chip" onclick="go('board')">Quadro privado</button>
  ${isLibraryMember ? `<button class="chip" onclick="go('private')">Nossa biblioteca</button>` : ''}</div>
  <div class="profileTabs">
    <button class="${profileTab === 'grid' ? 'on' : ''}" onclick="profileTab='grid';render()" aria-label="Lendo">${icon('grid', 24)}</button>
    <button class="${profileTab === 'favs' ? 'on' : ''}" onclick="profileTab='favs';render()" aria-label="Favoritos">${icon('heart', 24)}</button>
    <button onclick="go('settings')" aria-label="Configurações">${icon('settings', 24)}</button></div>
  <div class="grid">${gridItems || '<p class="muted">Nenhuma leitura ainda. Bora ler?</p>'}</div>
  <br><button class="btn ghost" onclick="logout()">Sair da conta</button>`
}
window.profileTab = 'grid'
Object.defineProperty(window, 'profileTab', { get: () => profileTab, set: v => profileTab = v })
async function vSettings() {
  if (!profile) profile = defaultProfile()
  return `<h1 class="pageTitle">Configurações</h1><div class="panel"><label>Username</label><input id="username" value="${esc(profile.username || '')}"/><br><br>
  <label>Nome de exibição</label><input id="displayName" value="${esc(profile.display_name || '')}" placeholder="Ex.: zorak rs"/><br><br>
  <label>Bio</label><input id="bio" value="${esc(profile.bio || '')}"/><br><br>
  <label>Foto de perfil (URL)</label><input id="avatar" value="${esc(profile.avatar_url || '')}"/><br><br>
  <label>Banner do perfil (URL)</label><input id="banner" value="${esc(profile.banner_url || '')}"/><br><br>
  <button class="btn" onclick="saveProfile()">Salvar</button><p id="msg"></p></div>
  <div class="panel"><h3>Trocar senha</h3><input id="newpass" type="password" placeholder="Nova senha"/><br><br><button class="btn ghost" onclick="changePass()">Trocar senha</button></div>`
}
window.saveProfile = async () => {
  const base = { username: $('#username').value.trim(), bio: $('#bio').value, avatar_url: $('#avatar').value }
  let { error } = await supabase.from('profiles').update({ ...base, display_name: $('#displayName').value, banner_url: $('#banner').value }).eq('id', user.id)
  if (error && /display_name|banner_url|column/i.test(error.message || '')) {
    // Banco antigo sem as colunas novas: salva o básico sem quebrar.
    ;({ error } = await supabase.from('profiles').update(base).eq('id', user.id))
    if (!error) profile = { ...profile, ...base, display_name: $('#displayName').value, banner_url: $('#banner').value }
  }
  $('#msg').textContent = error ? error.message : 'Salvo!'
  if (!error) await loadProfile()
}
window.changePass = async () => { const { error } = await supabase.auth.updateUser({ password: $('#newpass').value }); alert(error ? error.message : 'Senha trocada!') }

async function readingStats() {
  const [{ count: pages }, { count: chaptersDone }, { data: days }] = await Promise.all([
    supabase.from('page_views').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
    supabase.from('chapter_reads').select('*', { count: 'exact', head: true }).eq('user_id', user.id).not('completed_at', 'is', null),
    supabase.from('page_views').select('created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(2000)
  ])
  const daySet = new Set((days || []).map(d => d.created_at.slice(0, 10)))
  let streak = 0
  const cursor = new Date(); 
  if (!daySet.has(cursor.toISOString().slice(0, 10))) cursor.setDate(cursor.getDate() - 1)
  while (daySet.has(cursor.toISOString().slice(0, 10))) { streak++; cursor.setDate(cursor.getDate() - 1) }
  return { pages: pages || 0, chapters: chaptersDone || 0, streak }
}
async function vMedals() {
  const stats = await readingStats()
  const unlocked = m => stats[m.metric] >= m.goal && (!m.vip || isVip())
  const totalUnlocked = MEDALS.filter(unlocked).length
  let list = MEDALS.filter(m =>
    (medalFilter === 'all' || (medalFilter === 'free' && !m.vip) || (medalFilter === 'vip' && m.vip) || (medalFilter === 'unlocked' && unlocked(m))) &&
    (!medalQuery || (m.name + m.character + m.work).toLowerCase().includes(medalQuery)))
  const shown = list.slice(0, medalShown)
  return `<h1>Medalhas</h1><p class="muted">1.000 medalhas de personagem: 300 no gratuito, 700 no VIP. Você desbloqueou <b>${totalUnlocked}</b>. Página repetida não conta; capítulo só conta com 5+ páginas.</p>
  <p class="muted">Teu progresso: ${stats.pages} páginas únicas • ${stats.chapters} capítulos concluídos • ${stats.streak} dias seguidos</p>
  <div class="search"><input id="mq" placeholder="Pesquisar medalha, personagem ou obra..." value="${esc(medalQuery)}" oninput="medalQuery=this.value.toLowerCase();medalShown=60;render()"/></div>
  <div class="chips">${[['all','Todas'],['free','Grátis (300)'],['vip','VIP (700)'],['unlocked','Desbloqueadas']].map(([f,l]) => `<button class="chip ${medalFilter===f?'on':''}" onclick="medalFilter='${f}';medalShown=60;render()">${l}</button>`).join('')}</div>
  ${shown.map(m => { const got = unlocked(m); const pct = Math.min(100, Math.floor(stats[m.metric] / m.goal * 100)); return `<div class="panel medal ${got ? '' : 'locked'}">
    <span class="medalArt pose${m.pose}" style="--hue:${m.hue}">${m.initials}<small>pose ${m.pose}</small></span>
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
  const { data } = await supabase.rpc('monthly_ranking')
  return `<h1>Ranking mensal</h1><p class="muted">Meta: 50 capítulos concluídos no mês (5+ páginas cada). Top 3 ganha VIP grátis automático na virada do mês: 1º 30 dias, 2º 15 dias, 3º 7 dias.</p>
  ${(data || []).map((r, i) => `<div class="panel row"><b style="font-size:22px">${['🥇','🥈','🥉'][i] || (i + 1) + 'º'}</b><b style="flex:1">@${esc(r.username)}</b><span>${r.chapters} capítulos</span></div>`).join('') || '<p class="muted">Ninguém pontuou ainda esse mês.</p>'}`
}
async function vChat() {
  if (!isVip()) return `<h1>Chat VIP</h1><div class="panel"><p>Convites de dueto são do VIP: nada de conversa livre, só o convite “estou lendo esse mangá agora, vem ler comigo”.</p><button class="btn" onclick="go('vip')">Assinar VIP — R$ 9,90/mês</button></div>`
  const { data } = await supabase.from('invites').select('*,profiles!invites_from_user_fkey(username)').eq('to_user', user.id).order('created_at', { ascending: false })
  return `<h1>Chat VIP</h1><p class="muted">Convites recebidos pra ler junto.</p>
  ${(data || []).map(i => `<div class="panel"><b>@${esc(i.profiles?.username || 'leitor')}</b><p>${esc(i.message)}</p><button class="btn" onclick="acceptDuet('${i.id}')">Ler junto agora (acompanha a rolagem)</button></div>`).join('') || '<p class="muted">Nenhum convite ainda.</p>'}`
}
async function vBoard() {
  const { data: boards } = await supabase.from('boards').select('*').or(`owner_id.eq.${user.id},partner_email.eq.${user.email}`)
  return `<h1>Quadro privado</h1><p class="muted">Quadro de casal/amigo com senha, só dos dois.</p>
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
  const pass = prompt('Senha do quadro:'); if (pass === null) return
  const { data: b } = await supabase.from('boards').select('*').eq('id', id).single()
  if (!b || b.password_hash !== await sha256(pass)) { alert('Senha errada.'); return }
  const { data: items } = await supabase.from('board_items').select('*').eq('board_id', id)
  $('#app').innerHTML = shell(`<button class="btn ghost" onclick="go('board')">← Voltar</button><h1>${esc(b.name)}</h1>
  <div class="grid">${(items || []).map(i => `<button class="card" onclick="openManga('${i.manga_id}')"><img src="${esc(i.cover_url || '/logo.webp')}"/><div><b>${esc(i.manga_title)}</b></div></button>`).join('') || '<p class="muted">Quadro vazio. Favorita uma obra e adiciona aqui depois.</p>'}</div>`)
}

async function vVip() {
  return `<section class="hero"><h1>Aura Reader <span>VIP</span></h1><p>Sem anúncios, 700 medalhas exclusivas, chat de convite, dueto sincronizado, quadro privado e personalização de perfil. Sem renovação automática: você só paga quando quiser.</p></section>
  ${isVip() ? `<div class="panel"><b class="ok">VIP ativo até ${new Date(profile.vip_until).toLocaleDateString('pt-BR')}</b></div>` : ''}
  <div class="panel"><h2>Mensal — R$ 9,90</h2><p class="muted">30 dias de VIP, Pix dentro do app, ativa na hora que o pagamento confirma.</p><button class="btn" onclick="payVip('monthly')">Pagar e ativar na hora</button></div>
  <div class="panel"><h2>Anual — R$ 39,90</h2><p class="muted">365 dias de VIP pelo preço de 4 meses.</p><button class="btn" onclick="payVip('yearly')">Pagar e ativar na hora</button></div>
  <div id="pay"></div>`
}
window.payVip = async plan => {
  const box = $('#pay'); box.innerHTML = '<div class="panel">Gerando Pix...</div>'
  const { data: { session } } = await supabase.auth.getSession()
  const r = await fetch('/.netlify/functions/mp-create-payment', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ plan }) })
  const j = await r.json()
  if (!r.ok) { box.innerHTML = `<div class="panel err">${esc(j.error || 'Erro ao gerar Pix')}</div>`; return }
  box.innerHTML = `<div class="panel" style="text-align:center"><h3>Paga o Pix pra ativar</h3>
  <img class="qr" src="data:image/png;base64,${j.qr_code_base64}"/><br><br>
  <textarea readonly rows="3">${esc(j.qr_code)}</textarea><br>
  <button class="btn ghost" onclick="navigator.clipboard.writeText('${j.qr_code}');alert('Código copiado!')">Copiar código Pix</button>
  <p class="muted" id="payStatus">Aguardando pagamento... ativa sozinho quando confirmar, sem sair do app.</p></div>`
  const timer = setInterval(async () => {
    const c = await fetch('/.netlify/functions/mp-check-payment', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ payment_id: j.id }) })
    const cj = await c.json()
    if (cj.status === 'approved') { clearInterval(timer); await loadProfile(); $('#payStatus').innerHTML = '<span class="ok">VIP ativado! 🔥</span>'; setTimeout(render, 1200) }
  }, 5000)
  setTimeout(() => clearInterval(timer), 10 * 60 * 1000)
}

// ---------- Biblioteca privada (só contas autorizadas pelo admin; RLS no servidor) ----------
async function vPrivate() {
  if (!isLibraryMember) return `<div class="panel"><h1>Nossa biblioteca</h1><p class="muted">Área privada. Só contas autorizadas pelo dono enxergam aqui.</p></div>`
  const { data: works } = await supabase.from('library_works').select('*').order('created_at', { ascending: false })
  return `<h1>Nossa biblioteca</h1><p class="muted">Só vocês veem aqui. Catálogo completo em português, leitura limpa.</p>
  <div class="search"><input id="pq" placeholder="Pesquisar na nossa biblioteca..." oninput="filterPrivate(this.value)"/></div>
  <div class="grid" id="pgrid">${(works || []).map(w => `<button class="card" data-title="${esc(w.title.toLowerCase())}" onclick="openPrivateWork('${w.id}')"><img src="${esc(w.cover_url || '/logo.webp')}"/><div><b>${esc(w.title)}</b><small>${esc(w.genre || '')}</small></div></button>`).join('') || '<p class="muted">Nenhuma obra ainda. O dono envia os PDFs pelo painel admin.</p>'}</div>`
}
window.filterPrivate = q => document.querySelectorAll('#pgrid .card').forEach(c => c.style.display = c.dataset.title.includes(q.toLowerCase()) ? '' : 'none')
window.openPrivateWork = async id => {
  const { data: w } = await supabase.from('library_works').select('*').eq('id', id).single()
  const { data: chs } = await supabase.from('library_chapters').select('*').eq('work_id', id).order('number')
  $('#app').innerHTML = shell(`<button class="btn ghost" onclick="go('private')">← Voltar</button>
  <div class="panel row"><img src="${esc(w.cover_url || '/logo.webp')}" style="width:120px;border-radius:16px"/><div><h1 style="margin:0">${esc(w.title)}</h1><p class="muted">${esc(w.description || '')}</p></div></div>
  <h2>Capítulos</h2>${(chs || []).map(c => `<button class="chapter" onclick="readPrivate('${c.id}')"><span>Capítulo ${c.number} ${esc(c.title || '')}</span><span>${c.page_count || ''} págs</span></button>`).join('') || '<p class="muted">Sem capítulos ainda.</p>'}`)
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
async function vAdmin() {
  if (!isAdmin()) return '<div class="panel">Só o dono entra aqui.</div>'
  const [{ data: users }, { data: members }, { data: works }] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(50),
    supabase.from('library_members').select('*'),
    supabase.from('library_works').select('*').order('created_at', { ascending: false })
  ])
  return `<h1>Painel admin</h1>
  <div class="panel"><h3>Nossa biblioteca — autorizar conta</h3><p class="muted">Só e-mails autorizados aqui enxergam a biblioteca privada. Ninguém mais vê, nem na pesquisa.</p>
  <div class="search"><input id="memberEmail" placeholder="e-mail dela/dele"/><button class="btn" onclick="addMember()">Autorizar</button></div>
  ${(members || []).map(m => `<p>🔒 ${esc(m.email)} <button class="chip" onclick="removeMember('${m.id}')">remover</button></p>`).join('')}</div>
  <div class="panel"><h3>Enviar obra em PDF</h3><input id="workTitle" placeholder="Título da obra"/><br><br><input id="workGenre" placeholder="Gênero"/><br><br>
  <label>PDFs dos capítulos (vários de uma vez, em ordem)</label><input id="pdfs" type="file" accept="application/pdf" multiple/><br><br>
  <button class="btn" onclick="uploadPdfs()">Enviar e publicar na biblioteca privada</button><p id="upMsg"></p></div>
  <div class="panel"><h3>Obras da biblioteca</h3>${(works || []).map(w => `<p><b>${esc(w.title)}</b> <button class="chip" onclick="deleteWork('${w.id}')">apagar</button></p>`).join('') || '<p class="muted">Nenhuma ainda.</p>'}</div>
  <div class="panel"><h3>Usuários</h3>${(users || []).map(u => `<p>@${esc(u.username)} — ${esc(u.email)} ${u.vip_until && new Date(u.vip_until) > new Date() ? '<span class="chip on">VIP</span>' : ''} <button class="chip" onclick="grantVip('${u.id}')">dar VIP 30d</button></p>`).join('')}</div>`
}
window.addMember = async () => {
  const email = $('#memberEmail').value.trim().toLowerCase(); if (!email) return
  const { data: p } = await supabase.from('profiles').select('id').eq('email', email).maybeSingle()
  const { error } = await supabase.from('library_members').insert({ email, user_id: p?.id || null })
  if (error) alert(error.message); render()
}
window.removeMember = async id => { await supabase.from('library_members').delete().eq('id', id); render() }
window.deleteWork = async id => { if (confirm('Apagar essa obra da biblioteca?')) { await supabase.from('library_works').delete().eq('id', id); render() } }
window.grantVip = async id => { await supabase.from('profiles').update({ vip_until: new Date(Date.now() + 30 * 864e5).toISOString() }).eq('id', id); render() }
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

// ---------- Boot ----------
async function boot() {
  if (!supabase) { render(); return }
  const { data } = await supabase.auth.getSession()
  user = data.session?.user || null
  if (user) await loadProfile()
  supabase.auth.onAuthStateChange(async (_e, session) => { user = session?.user || null; if (user) await loadProfile(); render() })
  render()
}
boot()
