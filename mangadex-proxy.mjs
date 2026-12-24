// Proxy do MangaDex: o navegador não chama api.mangadex.org direto
// (403 por User-Agent/CORS). Esta função chama com User-Agent próprio,
// cacheia a resposta e devolve JSON/imagem para o app.
// Uso: /.netlify/functions/mangadex-proxy?path=/manga?...  (JSON)
//      /.netlify/functions/mangadex-proxy?cover=<mangaId>/<arquivo>.256.jpg
//      /.netlify/functions/mangadex-proxy?img=<url da página at-home>  (página do leitor)
const UA = 'AuraReader/1.0 (app de leitura; contato aurareaderofc@gmail.com)'
const ALLOWED = [/^\/manga(\/[^/]+)?(\/feed)?$/, /^\/manga\/tag$/, /^\/at-home\/server\/[^/]+$/, /^\/chapter$/]

export default async (req) => {
  const url = new URL(req.url)
  const cover = url.searchParams.get('cover')
  const img = url.searchParams.get('img')
  try {
    if (img) {
      // Páginas do leitor: o navegador não busca direto no host at-home
      // (*.mangadex.network bloqueia/expira); o proxy busca com UA próprio.
      let u
      try { u = new URL(img) } catch { return new Response('bad img', { status: 400 }) }
      const mangaHost = u.hostname === 'uploads.mangadex.org' || u.hostname.endsWith('.mangadex.network')
      const charHost = u.hostname === 'media.kitsu.app' || u.hostname === 'static.wikia.nocookie.net'
      const pathOk = mangaHost ? /^\/(data|data-saver|covers)\//.test(u.pathname)
        : charHost ? (/\.(jpe?g|png|webp)$/i.test(u.pathname) || /\/images\//.test(u.pathname))
        : false
      if (u.protocol !== 'https:' || !pathOk) {
        return new Response('img não permitida', { status: 400 })
      }
      const r = await fetch(u.toString(), { headers: { 'User-Agent': UA, 'Accept': 'image/avif,image/webp,image/*,*/*' } })
      if (!r.ok) return new Response('página indisponível', { status: r.status })
      return new Response(r.body, {
        headers: {
          'Content-Type': r.headers.get('content-type') || 'image/jpeg',
          'Cache-Control': 'public, max-age=86400, s-maxage=604800',
          'Access-Control-Allow-Origin': '*'
        }
      })
    }
    if (cover) {
      if (!/^[a-f0-9-]{36}\/[\w.-]+$/.test(cover)) return new Response('bad cover', { status: 400 })
      const r = await fetch(`https://uploads.mangadex.org/covers/${cover}`, { headers: { 'User-Agent': UA } })
      if (!r.ok) return new Response('cover not found', { status: 404 })
      return new Response(r.body, {
        headers: {
          'Content-Type': r.headers.get('content-type') || 'image/jpeg',
          'Cache-Control': 'public, max-age=86400, s-maxage=604800'
        }
      })
    }
    const path = url.searchParams.get('path') || ''
    const [pathname, query = ''] = path.split('?')
    if (!ALLOWED.some(re => re.test(pathname))) return new Response(JSON.stringify({ error: 'rota não permitida' }), { status: 400, headers: { 'Content-Type': 'application/json' } })
    const target = `https://api.mangadex.org${pathname}${query ? '?' + query : ''}`
    const r = await fetch(target, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } })
    const body = await r.text()
    return new Response(body, {
      status: r.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': (!r.ok || pathname.startsWith('/at-home/')) ? 'no-store' : 'public, max-age=120, s-maxage=600, stale-while-revalidate=1800'
      }
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: 'fonte indisponível' }), { status: 502, headers: { 'Content-Type': 'application/json' } })
  }
}
