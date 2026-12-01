import { createClient } from '@supabase/supabase-js';
import { isPrivilegedSupabaseKey } from './supabasePublicKey';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_KEY)
  throw new Error('Missing Supabase URL or Key');

// The build already refuses this (next.config.js); this catches a key injected some other way.
// It cannot un-leak a key that reached a bundle, only stop this client from using it.
if (isPrivilegedSupabaseKey(SUPABASE_KEY))
  throw new Error(
    'NEXT_PUBLIC_SUPABASE_ANON_KEY holds a privileged key; it must be the publishable key',
  );

/**
 * The public client: runs as Postgres `anon`, so row-level security decides what it can read and
 * it can write nothing. Anything that needs more goes through `lib/supabaseAdmin` on the server.
 */
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
