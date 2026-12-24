// Web Push nativo (Workers): VAPID + aes128gcm, sem biblioteca Node.
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)) }
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, len * 8))
}
export async function sendPush(sub, payload, vapid) {
  const uaPublic = unb64u(sub.keys.p256dh), authSecret = unb64u(sub.keys.auth)
  const ecdh = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ecdh.publicKey))
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, ecdh.privateKey, 256))
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const keyInfo = new TextEncoder().encode('WebPush: info\0')
  const ikmInfo = new Uint8Array([...keyInfo, ...uaPublic, ...asPublic])
  const ikm = await hkdf(authSecret, shared, ikmInfo, 32)
  const cek = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: nonce\0'), 12)
  const plain = new Uint8Array([...new TextEncoder().encode(JSON.stringify(payload)), 2])
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, plain))
  const header = new Uint8Array([...salt, 0, 0, 16, 0, 65, ...asPublic])
  const body = new Uint8Array([...header, ...cipher])
  // VAPID JWT
  const aud = new URL(sub.endpoint).origin
  const enc = o => b64u(new TextEncoder().encode(JSON.stringify(o)))
  const unsigned = enc({ typ: 'JWT', alg: 'ES256' }) + '.' + enc({ aud, exp: Math.floor(Date.now() / 1000) + 3600, sub: vapid.subject })
  const pub = unb64u(vapid.publicKey), priv = unb64u(vapid.privateKey)
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: b64u(priv) }
  const signKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signKey, new TextEncoder().encode(unsigned))
  const jwt = unsigned + '.' + b64u(sig)
  const r = await fetch(sub.endpoint, {
    method: 'POST', body,
    headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Authorization: `vapid t=${jwt}, k=${vapid.publicKey}` }
  })
  if (!r.ok) { const e = new Error('push ' + r.status); e.statusCode = r.status; throw e }
  return r
}
