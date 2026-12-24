import { createClient } from '@supabase/supabase-js';

// Error codes raised on purpose by the SQL functions.
const KNOWN = ['not_found', 'job_closed', 'job_exists', 'invite_invalid', 'slot_taken', 'slot_overlap'];

export class DbError extends Error {
  constructor(message) {
    super(message);
    this.known = KNOWN.includes(message);
  }
}

/** Calls `public.hiring_<name>(p)` with the server's secret key. */
export function createDb({ url, secretKey }) {
  const client = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return async (name, args = {}) => {
    const { data, error } = await client.rpc(`hiring_${name}`, { p: args });
    if (error) throw new DbError(error.message);
    return data;
  };
}
