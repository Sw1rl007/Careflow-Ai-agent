import 'server-only';
import Groq from 'groq-sdk';
import { createClient } from '@supabase/supabase-js';

// Server-only clients. The service-role key (if configured) bypasses RLS so the anon key can be locked down.
export const groq = new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 1, timeout: 25_000 });

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { persistSession: false } },
);

export const MODELS = {
  text: 'openai/gpt-oss-20b', // primary SLM (21B MoE, ~3.6B active params)
  guard: 'meta-llama/llama-prompt-guard-2-22m', // 22M-param injection classifier
  vision: 'qwen/qwen3.8-27b', // only used to describe text-free clinical photos
  whisper: 'whisper-large-v3',
} as const;
