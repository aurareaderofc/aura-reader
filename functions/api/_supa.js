// Helpers compartilhados das Cloudflare Pages Functions.
// Equivalente ao _supa.mjs do Netlify, mas o env vem de context.env.
import { createClient } from '@supabase/supabase-js'

export const admin = env => createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
})

export async function requireUser(env, request) {
  const token = (request.headers.get('authorization') || '').replace('Bearer ', '')
  if (!token) return null
  const { data } = await admin(env).auth.getUser(token)
  return data?.user || null
}

export const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' }
})

export const PLANS = {
  monthly: { amount: 9.90, days: 30, label: 'Aura Reader VIP mensal' },
  yearly: { amount: 39.90, days: 365, label: 'Aura Reader VIP anual' }
}
