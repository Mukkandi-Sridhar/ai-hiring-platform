import { waitUntil } from '@vercel/functions';
import { createApp } from '../server/app.js';
import { createDb } from '../server/db.js';

const { SUPABASE_URL, SUPABASE_SECRET_KEY, GROQ_API_KEY, GROQ_MODEL, AI_DAILY_LIMIT } = process.env;

const handle = SUPABASE_URL && SUPABASE_SECRET_KEY
  ? createApp({
      db: createDb({ url: SUPABASE_URL, secretKey: SUPABASE_SECRET_KEY }),
      config: {
        groqKey: GROQ_API_KEY,
        model: GROQ_MODEL || undefined,
        aiDailyLimit: Number(AI_DAILY_LIMIT) || undefined,
      },
      background: waitUntil,
    })
  : () => Response.json({ error: 'The server is missing SUPABASE_URL or SUPABASE_SECRET_KEY.' }, { status: 503 });

export default { fetch: request => handle(request) };
