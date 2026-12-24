// Excluir a própria conta (Meus dados). Apaga o usuário do Auth;
// as tabelas com chave estrangeira em cascata apagam o resto.
import { admin, requireUser, json } from './_supa.js'

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json(405, { error: 'method' })
  const user = await requireUser(env, request)
  if (!user) return json(401, { error: 'login' })
  let body = {}
  try { body = await request.json().catch(() => ({})) } catch {}
  if (body.confirm !== 'EXCLUIR') return json(400, { error: 'Confirmação inválida.' })
  const db = admin(env)
  // Limpa o que não está em cascata antes de apagar o usuário.
  for (const table of ['page_seen', 'notifications', 'support_tickets']) {
    try { await db.from(table).delete().eq('user_id', user.id) } catch {}
  }
  const { error } = await db.auth.admin.deleteUser(user.id)
  if (error) return json(500, { error: 'Não deu pra excluir agora: ' + error.message })
  return json(200, { ok: true })
}
