import { admin, json } from './_supa.mjs'
// Recuperação de senha: gera senha temporária e manda e-mail bonito preto/vermelho via Brevo.
// A confirmação de conta usa o e-mail do próprio Supabase Auth (configurável no painel).
export async function handler(event) {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Método não permitido' })
  const { action, email } = JSON.parse(event.body || '{}')
  if (action !== 'password-reset' || !email) return json(400, { error: 'Pedido inválido.' })
  const sb = admin()
  const { data: prof } = await sb.from('profiles').select('id,username').eq('email', email.toLowerCase()).maybeSingle()
  // Resposta genérica sempre (não revela quais e-mails têm conta)
  if (!prof) return json(200, { ok: true })
  const temp = 'Aura-' + Math.random().toString(36).slice(2, 8) + '-' + Math.floor(1000 + Math.random() * 9000)
  const { error } = await sb.auth.admin.updateUserById(prof.id, { password: temp })
  if (error) return json(500, { error: 'Não deu pra gerar a senha temporária.' })
  if (process.env.BREVO_API_KEY) {
    await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { email: process.env.BREVO_SENDER_EMAIL || 'aurareaderofc@gmail.com', name: process.env.BREVO_SENDER_NAME || 'Aura Reader' },
        to: [{ email }],
        subject: 'Aura Reader — sua senha temporária',
        htmlContent: `<div style="background:#050505;color:#fff;padding:32px;font-family:Arial;border-radius:18px">
          <h1 style="color:#ff2020;margin:0">AURA READER</h1>
          <p>ler sozinho nunca mais</p>
          <p>Oi, @${prof.username}. Sua senha temporária é:</p>
          <p style="font-size:26px;font-weight:bold;letter-spacing:2px;color:#ff2020">${temp}</p>
          <p>Entra com ela e troca em Perfil → Configurações → Trocar senha.</p></div>`
      })
    })
  }
  return json(200, { ok: true })
}
