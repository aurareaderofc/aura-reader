// Proxy do MangaDex: o navegador não chama api.mangadex.org direto
// (403 por User-Agent/CORS). Esta função chama com User-Agent próprio,
// cacheia a resposta e devolve JSON/imagem para o app.
// Uso: /.netlify/functions/mangadex-proxy?path=/manga?...  (JSON)
//      /.netlify/functions/mangadex-proxy?cover=<mangaId>/<arquivo>.256.jpg
const UA = 'AuraReader/1.0 (app de leitura; contato aurareaderofc@gmail.com)'
const ALLOWED = [/^\/manga(\/[^/]+)?(\/feed)?$/, /^\/manga\/tag$/, /^\/at-home\/server\/[^/]+$/, /^\/chapter$/]

export default async (req) => {
  const url = new URL(req.url)
  const cover = url.searchParams.get('cover')
  try {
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
        'Cache-Control': r.ok ? 'public, max-age=120, s-maxage=600, stale-while-revalidate=1800' : 'no-store'
      }
    })
  } catch (e) {
    return new Response(JSON.stringify({ error: 'fonte indisponível' }), { status: 502, headers: { 'Content-Type': 'application/json' } })
  }
}
