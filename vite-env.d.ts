/// <reference types="vite/client" />

interface ImportMetaEnv {
  // NOTE: the Gemini key is NOT here — it lives server-side in /api/extract.
  // Anything VITE_-prefixed is bundled into the public client JS.
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
