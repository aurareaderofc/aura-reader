import './style.css'
import { createClient } from '@supabase/supabase-js'
import { MEDALS, METRIC_LABEL } from './medals.js'

const $ = (s, el=document) => el.querySelector(s)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const SUPA_URL = import.meta.env.VITE_SUPABASE_URL
const SUPA_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY
const supabase = (SUPA_URL && SUPA_ANON) ? createClient(SUPA_URL, SUPA_ANON) : null
const MD = 'https://api.mangadex.org'

let user = null, profile = null, view = 'home', mangaCache = [], currentManga = null, chapters = [], isLibraryMember = false
let duet = null // { inviteId, role: 'host'|'guest', channel, mangaId }
let medalFilter = 'all', medalShown = 60, medalQuery = ''
const isVip = () => profile?.vip_until && new Date(profile.vip_until) > new Date()
const isAdmin = () => !!profile?.is_admin

setTimeout(() => { const s = $('#splash'); if (s) { s.style.opacity = 0; setTimeout(() => s.remove(), 550) } }, 1700)

async function md(path) {
  const r = await fetch(MD + path, { headers: { 'Accept': 'application/json' } })
  if (!r.ok) throw new Error('MangaDex ' + r.status)
  return r.json()
}
function coverUrl(m) {
  const rel = (m.relationships || []).find(r => r.type === 'cover_art')
  return rel?.attributes?.fileName ? `https://uploads.mangadex.org/covers/${m.id}/${rel.attributes.fileName}.256.jpg` : '/logo.webp'
}
function titleOf(m) {
  const t = m.attributes?.title || {}
  return t['pt-br'] || t.en || t['ja-ro'] || Object.values(t)[0] || 'Sem título'
}
async function searchManga(q = '') {
  const params = new URLSearchParams({ limit: '30', 'order[followedCount]': 'desc', 'includes[]': 'cover_art', 'contentRating[]': 'safe', 'contentRating[]': 'suggestive' })
  if (q) params.set('title', q)
  // PT primeiro: só obras com capítulo em português aparecem por padrão
  params.append('availableTranslatedLanguage[]', 'pt-br')
  const j = await md('/manga?' + params.toString())
  mangaCache = j.data || []
  return mangaCache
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
async function loadProfile() {
  if (!supabase || !user) return
  let { data } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (!data) {
    const username = (user.email || 'leitor').split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase() || 'leitor'
    const ins = await supabase.from('profiles').insert({ id: user.id, email: user.email, username }).select().single()
    data = ins.data
  }
  profile = data
  const { data: mem } = await supabase.from('library_members').select('id').eq('user_id', user.id).maybeSingle()
  isLibraryMember = !!mem || isAdmin()
}
const db = {
  async favs() { const { data } = await supabase.from('favorites').select('*').eq('user_id', user.id).order('created_at', { ascending: false }); return data || [] },
  async progress() { const { data } = await supabase.from('progress').select('*').eq('user_id', user.id).order('updated_at', { ascending: false }); return data || [] },
  async saveProgress(manga, chapter, page) {
    await supabase.from('progress').upsert({ user_id: user.id, manga_id: manga.id, manga_title: titleOf(manga), cover_url: coverUrl(manga), chapter_id: chapter.id, chapter_number: chapter.attributes.chapter || '', page, updated_at: new Date().toISOString() }, { onConflict: 'user_id,manga_id' })
  }
}

// ---------- Telas ----------
function adHtml() {
  if (isVip()) return ''
  return `<div class="ad"><b>AURA READER VIP</b><p class="muted">Sem anúncios, medalhas exclusivas e muito mais por R$ 9,90/mês.</p><button class="btn" onclick="go('vip')">Assinar VIP</button></div>`
}
function shell(inner) {
  const tabs = [['home','⌂','Início'],['search','⌕','Buscar'],['library','▤','Biblioteca'],['community','◎','Comunidade'],['profile','◉','Perfil']]
  if (isLibraryMember) tabs.splice(3, 0, ['private','🔒','Biblioteca'])
  return `<header class="top"><img src="/logo.webp" alt=""/><b class="brand">AURA READER</b><div class="sp"></div>
    <button class="pill vip" onclick="go('vip')">${isVip() ? 'VIP ATIVO' : 'VIP'}</button>
    <button class="pill userPill" onclick="go('profile')">@${esc(profile?.username || 'leitor')}</button></header>
  <main class="wrap">${inner}</main>
  <nav class="nav">${tabs.map(([v, i, l]) => `<button class="${view === v ? 'on' : ''}" onclick="go('${v}')"><i>${i}</i>${l}</button>`).join('')}</nav>`
}
window.go = v => { view = v; render() }

async function render() {
  const app = $('#app')
  if (!supabase) { app.innerHTML = `<div class="auth panel"><img src="/logo.webp"/><h2>Configuração pendente</h2><p class="muted">Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no Netlify e publique de novo. Passo a passo no README.</p></div>`; return }
  if (!user) return renderAuth()
  if (!user.email_confirmed_at) {
    app.innerHTML = `<div class="auth panel"><img src="/logo.webp"/><h2>Confirme seu e-mail</h2><p class="muted">Mandamos um link de confirmação para <b>${esc(user.email)}</b>. Confirme e entre de novo para usar o Aura Reader.</p><button class="btn" onclick="resendConfirm()">Reenviar e-mail</button> <button class="btn ghost" onclick="logout()">Sair</button><p id="msg"></p></div>`; return
  }
  const views = { home: vHome, search: vSearch, library: vLibrary, community: vCommunity, profile: vProfile, vip: vVip, private: vPrivate, admin: vAdmin, medals: vMedals, ranking: vRanking, chat: vChat, board: vBoard, settings: vSettings }
  app.innerHTML = shell('<p class="muted">Carregando...</p>')
  try { app.innerHTML = shell(await (views[view] || vHome)()) } catch (e) { app.innerHTML = shell(`<div class="panel"><p class="err">${esc(e.message)}</p><button class="btn" onclick="render()">Tentar de novo</button></div>`) }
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
  if (!list.length) return '<p class="muted">Nada encontrado em português por aqui.</p>'
  return `<div class="grid">${list.map(m => `<button class="card" onclick="openManga('${m.id}')"><img loading="lazy" src="${coverUrl(m)}" alt=""/><div><b>${esc(titleOf(m))}</b><small>${esc(m.attributes?.status || '')} • PT</small></div></button>`).join('')}</div>`
}
async function vHome() {
  const [prog, list] = await Promise.all([db.progress(), mangaCache.length ? mangaCache : searchManga('')])
  return `<section class="hero"><h1>Ler sozinho<br><span>nunca mais.</span></h1><p>Mangá, manhwa e manhua em português, lendo dentro do próprio app. Dueto pra ler junto, quadro privado, 1.000 medalhas e VIP sem anúncio.</p>
  <div class="search"><input id="q" placeholder="Pesquisar mangá, manhwa, manhua..." onkeydown="if(event.key==='Enter')doSearch()"/><button class="btn" onclick="doSearch()">Pesquisar</button></div></section>
  ${prog.length ? `<h2>Continuar lendo</h2><div class="grid">${prog.slice(0, 6).map(p => `<button class="card" onclick="openManga('${p.manga_id}')"><img src="${esc(p.cover_url || '/logo.webp')}"/><div><b>${esc(p.manga_title)}</b><small>Cap. ${esc(p.chapter_number)} • pág. ${p.page || 1}</small></div></button>`).join('')}</div>` : ''}
  ${adHtml()}<h2>Em alta em português</h2>${mangaGrid(list)}`
}
window.doSearch = async () => { view = 'search'; $('#app').innerHTML = shell('<p class="muted">Pesquisando...</p>'); const q = $('#q')?.value || ''; await searchManga(q); render() }
async function vSearch() {
  if (!mangaCache.length) await searchManga('')
  return `<h1>Buscar</h1><div class="search"><input id="q" placeholder="Nome da obra ou personagem..." onkeydown="if(event.key==='Enter')doSearch()"/><button class="btn" onclick="doSearch()">Pesquisar</button></div>
  <div class="chips">${['Romance','Ação','Fantasia','Shounen','Manhwa','Casal'].map(c => `<button class="chip" onclick="document.getElementById('q').value='${c}';doSearch()">${c}</button>`).join('')}</div>${adHtml()}${mangaGrid(mangaCache)}`
}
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
  return `<h1>Biblioteca</h1>${adHtml()}<h2>Continuar lendo</h2>
  ${prog.length ? `<div class="grid">${prog.map(p => `<button class="card" onclick="openManga('${p.manga_id}')"><img src="${esc(p.cover_url || '/logo.webp')}"/><div><b>${esc(p.manga_title)}</b><small>Cap. ${esc(p.chapter_number)}</small></div></button>`).join('')}</div>` : '<p class="muted">Nada por aqui ainda. Bora ler?</p>'}
  <h2>Favoritos</h2>${favs.length ? `<div class="grid">${favs.map(f => `<button class="card" onclick="openManga('${f.manga_id}')"><img src="${esc(f.cover_url || '/logo.webp')}"/><div><b>${esc(f.manga_title)}</b></div></button>`).join('')}</div>` : '<p class="muted">Sem favoritos ainda.</p>'}`
}
async function vCommunity() {
  const { data: people } = await supabase.from('profiles').select('id,username,avatar_url,vip_until').neq('id', user.id).limit(40)
  const { data: follows } = await supabase.from('follows').select('following_id').eq('follower_id', user.id)
  const following = new Set((follows || []).map(f => f.following_id))
  return `<h1>Comunidade</h1><p class="muted">Segue leitores, vê o que eles estão lendo e convida pro dueto.</p>${adHtml()}
  ${(people || []).map(p => `<div class="panel row person"><img class="avatar" style="width:52px;height:52px" src="${esc(p.avatar_url || '/logo.webp')}"/><b class="personName"><span class="uName">@${esc(p.username)}</span>${p.vip_until && new Date(p.vip_until) > new Date() ? '<span class="badge">VIP</span>' : ''}</b>
  <button class="btn small followBtn ${following.has(p.id) ? 'ghost' : ''}" onclick="toggleFollow('${p.id}')">${following.has(p.id) ? 'Seguindo' : 'Seguir'}</button></div>`).join('') || '<p class="muted">Ainda sem outros leitores por aqui.</p>'}`
}
window.toggleFollow = async id => {
  const { data } = await supabase.from('follows').select('*').eq('follower_id', user.id).eq('following_id', id).maybeSingle()
  if (data) await supabase.from('follows').delete().eq('follower_id', user.id).eq('following_id', id)
  else await supabase.from('follows').insert({ follower_id: user.id, following_id: id })
  render()
}
async function vProfile() {
  const [favs, prog] = await Promise.all([db.favs(), db.progress()])
  const { count: followers } = await supabase.from('follows').select('*', { count: 'exact', head: true }).eq('following_id', user.id)
  const { count: following } = await supabase.from('follows').select('*', { count: 'exact', head: true }).eq('follower_id', user.id)
  return `<div class="profileHead"><img class="avatar" src="${esc(profile.avatar_url || '/logo.webp')}"/>
  <div class="profileInfo"><h1 class="profileName"><span class="uName">@${esc(profile.username)}</span>${isVip() ? '<span class="badge">VIP</span>' : ''}${isAdmin() ? '<span class="badge">ADMIN</span>' : ''}</h1>
  <p class="muted">${esc(profile.bio || 'ler sozinho nunca mais')}</p>
  <div class="stats"><span><b>${prog.length}</b>obras</span><span><b>${followers || 0}</b>seguidores</span><span><b>${following || 0}</b>seguindo</span></div></div></div>
  <div class="row" style="margin:14px 0"><button class="btn ghost" onclick="go('settings')">Editar perfil</button><button class="btn ghost" onclick="navigator.clipboard?.writeText(location.href);alert('Link copiado!')">Compartilhar</button></div>
  <div class="chips"><button class="chip on" onclick="go('profile')">Lendo</button><button class="chip" onclick="go('library')">Favoritos</button>
  <button class="chip" onclick="go('medals')">Medalhas</button><button class="chip" onclick="go('ranking')">Ranking</button>
  <button class="chip" onclick="go('chat')">Chat VIP</button><button class="chip" onclick="go('board')">Quadro privado</button>
  ${isAdmin() ? `<button class="chip" onclick="go('admin')">Painel admin</button>` : ''}</div>
  <div class="grid">${prog.map(p => `<button class="card" onclick="openManga('${p.manga_id}')"><img src="${esc(p.cover_url || '/logo.webp')}"/><div><b>${esc(p.manga_title)}</b></div></button>`).join('') || '<p class="muted">Nenhuma leitura ainda.</p>'}</div>
  <br><button class="btn ghost" onclick="logout()">Sair da conta</button>`
}
async function vSettings() {
  return `<h1>Configurações</h1><div class="panel"><label>Username</label><input id="username" value="${esc(profile.username)}"/><br><br>
  <label>Bio</label><input id="bio" value="${esc(profile.bio || '')}"/><br><br>
  <label>Foto de perfil (URL)</label><input id="avatar" value="${esc(profile.avatar_url || '')}"/><br><br>
  <button class="btn" onclick="saveProfile()">Salvar</button><p id="msg"></p></div>
  <div class="panel"><h3>Trocar senha</h3><input id="newpass" type="password" placeholder="Nova senha"/><br><br><button class="btn ghost" onclick="changePass()">Trocar senha</button></div>`
}
window.saveProfile = async () => {
  const { error } = await supabase.from('profiles').update({ username: $('#username').value.trim(), bio: $('#bio').value, avatar_url: $('#avatar').value }).eq('id', user.id)
  $('#msg').textContent = error ? error.message : 'Salvo!'; await loadProfile()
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
