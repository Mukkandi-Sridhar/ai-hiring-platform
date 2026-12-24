import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/** Serves /api for `npm run dev` and `npm run preview`, on a local Postgres with sample data. Never part of a build. */
function localApi(env) {
  const serve = server => {
    let app;
    const start = async () => {
      const [{ createApp }, { createLocalDb }, { seed }] = await Promise.all([
        import('./server/app.js'), import('./server/localDb.js'), import('./scripts/seed.js'),
      ]);
      const { db, pg, fresh } = await createLocalDb('.data/pg');
      if (fresh) await seed(db, pg);
      return createApp({ db, config: { groqKey: env.GROQ_API_KEY, model: env.GROQ_MODEL || undefined } });
    };
    server.middlewares.use('/api', async (req, res) => {
      try {
        const handle = await (app ??= start().catch(error => { app = undefined; throw error; }));
        const hasBody = !['GET', 'HEAD'].includes(req.method);
        const response = await handle(new Request(`http://${req.headers.host}/api${req.url}`, {
          method: req.method, headers: req.headers,
          ...(hasBody && { body: Readable.toWeb(req), duplex: 'half' }),
        }));
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      } catch (error) {
        console.error(error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end('{"error":"The local API failed. See the terminal."}');
      }
    });
  };
  return { name: 'local-api', configureServer: serve, configurePreviewServer: serve };
}

// Preview sends the same security headers as production, so a blocked script shows up here first.
const productionHeaders = () => Object.fromEntries(
  JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map(h => [h.key, h.value]),
);

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), localApi(loadEnv(mode, process.cwd(), ''))],
  preview: { headers: productionHeaders() },
  server: { watch: { ignored: ['**/.data/**'] } },
}));
