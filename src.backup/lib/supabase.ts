import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('MWISECO: VITE_SUPABASE_URL na VITE_SUPABASE_ANON_KEY hazipo kwenye .env.local')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
