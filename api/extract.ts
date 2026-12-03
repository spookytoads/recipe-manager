/**
 * Auth-gated Gemini proxy (Vercel serverless function).
 *
 * The browser bundle must NOT contain the Gemini key (anything VITE_-prefixed is
 * public). Instead the client POSTs the Gemini `generateContent` request body
 * here with the signed-in user's Supabase access token in the Authorization
 * header. We verify that token with Supabase — so only logged-in users of this
 * app can spend the Gemini quota, not the whole internet — then forward the
 * request to Gemini using the server-only GEMINI_API_KEY and return Gemini's
 * response verbatim (same status + body the client already knows how to parse).
 */
import { createClient } from '@supabase/supabase-js'

// Must match GEMINI_MODEL in src/lib/extraction.ts (model lives in the URL path).
const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'

// Gemini extraction calls can take a while; allow more than the 10s default.
export const config = { maxDuration: 60 }

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: { message: 'Method not allowed.' } })
    return
  }

  // 1. Require a valid Supabase session — only signed-in users may use the key.
  const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const supabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  if (!supabaseUrl || !supabaseAnonKey) {
    res.status(500).json({ error: { message: 'Server auth is not configured.' } })
    return
  }
  const authHeader = String(req.headers['authorization'] || '')
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
  if (!token) {
    res.status(401).json({ error: { message: 'Sign in required.' } })
    return
  }
  const supabase = createClient(supabaseUrl, supabaseAnonKey)
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data?.user) {
    res.status(401).json({ error: { message: 'Invalid or expired session.' } })
    return
  }

  // 2. Forward the request to Gemini with the server-only key.
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    res.status(500).json({ error: { message: 'GEMINI_API_KEY is not configured on the server.' } })
    return
  }
  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {})

  let geminiRes: Response
  try {
    geminiRes = await fetch(`${GEMINI_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })
  } catch {
    res.status(502).json({ error: { message: 'Failed to reach the Gemini API.' } })
    return
  }

  const text = await geminiRes.text()
  res.status(geminiRes.status)
  res.setHeader('content-type', 'application/json')
  res.send(text)
}
