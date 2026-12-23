import { createClient } from '@supabase/supabase-js'
export const admin = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
export async function requireUser(event) {
  const token = (event.headers.authorization || '').replace('Bearer ', '')
  if (!token) return null
  const { data } = await admin().auth.getUser(token)
  return data?.user || null
}
export const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
export const PLANS = { monthly: { amount: 9.90, days: 30, label: 'Aura Reader VIP mensal' }, yearly: { amount: 39.90, days: 365, label: 'Aura Reader VIP anual' } }
