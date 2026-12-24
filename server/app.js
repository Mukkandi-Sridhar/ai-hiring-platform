import { SESSION_SECONDS, newToken, readSession, sessionCookie, sha256, verifyPassword } from './auth.js';
import { DEFAULT_MODEL, redact, screen } from './screening.js';
import * as schemas from './schemas.js';

const MAX_BODY_BYTES = 200_000;
const HOUR = 3600;

class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const DB_ERRORS = {
  not_found: [404, 'That item no longer exists. Refresh and try again.'],
  job_closed: [409, 'This role has closed, so it is not taking applications.'],
  job_exists: [409, 'A role with this title already exists.'],
  invite_invalid: [401, 'This interview link has expired or been replaced. Ask the hiring team for a new one.'],
  slot_taken: [409, 'Someone just took that time. Please pick another.'],
  slot_overlap: [409, 'That overlaps another slot for the same interviewer. Nothing was saved.'],
};

const slugify = title =>
  title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || newToken().slice(0, 8);

/**
 * The whole API as one Request → Response function.
 * @param db         (name, args) => result, see db.js
 * @param config     { groqKey, model, aiDailyLimit }
 * @param background keeps the process alive for work that outlives the response
 */
export function createApp({ db, config = {}, background = () => {}, screener = screen }) {
  const { groqKey = '', model = DEFAULT_MODEL, aiDailyLimit = 200 } = config;

  async function limit(key, max, seconds, message = 'Too many attempts. Please wait a while and try again.') {
    const { ok } = await db('hit', { key, limit: max, seconds });
    if (!ok) throw new HttpError(429, message);
  }

  const spendAiCall = () =>
    limit('ai:day', aiDailyLimit, 24 * HOUR, "Today's AI screening limit has been reached. Try again tomorrow.");

  /** Screens one application. Returns false when there was nothing to do or it failed. */
  async function screenApplication(id) {
    if (!groqKey) return false;
    const claim = await db('screening_claim', { id });
    if (!claim) return false;
    try {
      await spendAiCall();
      const result = await screener({
        title: claim.job.title, criteria: claim.job.criteria, resumeText: claim.resumeText, apiKey: groqKey, model,
      });
      await db('screening_finish', { id, ...result });
      return true;
    } catch (error) {
      console.error('Screening failed:', error.message);
      await db('screening_finish', { id });
      if (error instanceof HttpError) throw error;
      return false;
    }
  }

  const routes = [
    // ── Public ──
    ['GET', '/site', async () => db('site')],

    ['POST', '/applications', async ({ body, ip }) => {
      const data = body(schemas.application);
      if (data.website) return {}; // a bot filled in the hidden field: accept quietly, store nothing
      await limit(`apply:${ip}`, 5, HOUR);
      const { name, resumeText, website: _website, consent: _consent, ...rest } = data;
      const { id } = await db('apply', { ...rest, name, resumeText: redact(resumeText, name) });
      if (id) background(screenApplication(id).catch(() => {}));
      return {}; // same answer for repeat applicants, so nobody can probe who has applied
    }],

    ['GET', '/interview', async ({ invite }) => db('interview', { tokenHash: invite })],
    ['POST', '/interview/book', async ({ invite, body }) => {
      await db('book', { tokenHash: invite, ...body(schemas.booking) });
      return db('interview', { tokenHash: invite });
    }],
    ['POST', '/interview/cancel', async ({ invite }) => {
      await db('cancel', { tokenHash: invite });
      return db('interview', { tokenHash: invite });
    }],

    // ── Sign-in ──
    ['POST', '/login', async ({ body, ip, secure, headers }) => {
      const { email, password } = body(schemas.login);
      const key = `login:${ip}:${sha256(email)}`;
      await limit(`login:${ip}`, 30, HOUR);
      await limit(key, 6, 15 * 60);
      const admin = await db('admin_find', { email });
      if (!(await verifyPassword(password, admin?.passwordHash))) {
        throw new HttpError(401, 'That email and password do not match.');
      }
      await db('clear_hits', { key });
      const token = newToken();
      await db('session_create', { tokenHash: sha256(token), adminId: admin.id, seconds: SESSION_SECONDS });
      headers.set('Set-Cookie', sessionCookie(token, secure));
      return { email: admin.email, name: admin.name };
    }],
    ['POST', '/logout', async ({ session, secure, headers }) => {
      if (session) await db('session_delete', { tokenHash: sha256(session) });
      headers.set('Set-Cookie', sessionCookie('', secure));
      return {};
    }],

    // ── Admin: every path under /admin requires a session ──
    ['GET', '/admin/me', async ({ admin }) => admin],
    ['GET', '/admin/workspace', async () => ({ ...(await db('workspace')), aiEnabled: Boolean(groqKey) })],
    ['GET', '/admin/audit', async () => db('audit')],
    ['PUT', '/admin/settings', async ({ body, actor }) => db('settings_save', { ...body(schemas.settings), actor })],

    ['PATCH', '/admin/applications/:id', async ({ id, body, actor }) =>
      db('application_update', { ...body(schemas.applicationUpdate), id, actor })],
    ['DELETE', '/admin/applications/:id', async ({ id, actor }) => db('application_delete', { id, actor })],
    ['POST', '/admin/applications/:id/invite', async ({ id, actor }) => {
      const token = newToken(); // only its hash is stored, so this is the one time it can be shown
      return { token, application: await db('invite', { id, actor, tokenHash: sha256(token) }) };
    }],
    ['POST', '/admin/applications/:id/screen', async ({ id }) => {
      if (!groqKey) throw new HttpError(503, 'AI screening is off. Add GROQ_API_KEY on the server to turn it on.');
      if (!(await screenApplication(id))) {
        throw new HttpError(502, 'Screening did not finish. Please try again in a minute.');
      }
      return {};
    }],

    ['POST', '/admin/jobs', async ({ body, actor }) => {
      const job = body(schemas.job);
      return db('job_save', { ...job, slug: slugify(job.title), actor });
    }],
    ['POST', '/admin/jobs/test', async ({ body }) => {
      if (!groqKey) throw new HttpError(503, 'AI screening is off. Add GROQ_API_KEY on the server to turn it on.');
      const data = body(schemas.screenTest);
      await spendAiCall();
      return screener({ ...data, resumeText: redact(data.resumeText), apiKey: groqKey, model }).catch(error => {
        console.error('Screening test failed:', error.message);
        throw new HttpError(502, 'The AI service did not answer. Please try again in a minute.');
      });
    }],

    ['POST', '/admin/slots', async ({ body, actor }) => db('slots_create', { ...body(schemas.slots), actor })],
    ['POST', '/admin/slots/delete', async ({ body, actor }) => db('slots_delete', { ...body(schemas.slotIds), actor })],
    ['PUT', '/admin/slots/:id', async ({ id, body, actor }) => db('slot_update', { ...body(schemas.slot), id, actor })],
    ['POST', '/admin/slots/:id/release', async ({ id, actor }) => db('slot_release', { id, actor })],
  ].map(([method, path, run]) => ({
    method, run, admin: path.startsWith('/admin'),
    pattern: new RegExp(`^${path.replace(':id', '(?<id>[0-9a-f-]{36})')}$`),
  }));

  async function dispatch(request, headers) {
    const url = new URL(request.url);
    const path = (url.searchParams.get('path') ? `/${url.searchParams.get('path')}` : url.pathname.replace(/^\/api/, ''))
      .replace(/\/$/, '');
    const secure = url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

    const matches = routes.filter(route => route.pattern.test(path));
    const route = matches.find(r => r.method === request.method);
    if (!route) throw new HttpError(matches.length ? 405 : 404, 'Not found.');

    let raw;
    if (request.method !== 'GET') {
      // Cross-site forms cannot send JSON, and browsers always attach Origin to writes.
      const origin = request.headers.get('origin');
      const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || url.host;
      if (origin && URL.parse(origin)?.host !== host) throw new HttpError(403, 'Request blocked.');
      if (!(request.headers.get('content-type') || '').startsWith('application/json')) {
        throw new HttpError(415, 'Send JSON.');
      }
      const bodyText = await request.text();
      if (bodyText.length > MAX_BODY_BYTES) throw new HttpError(413, 'That is too much text. Please shorten it.');
      try {
        raw = JSON.parse(bodyText || '{}');
      } catch {
        throw new HttpError(400, 'Send valid JSON.');
      }
    }

    const session = readSession(request, secure);
    let admin = null;
    if (route.admin) {
      admin = session ? await db('session_get', { tokenHash: sha256(session) }) : null;
      if (!admin) throw new HttpError(401, 'Please sign in again.');
    }

    return route.run({
      id: path.match(route.pattern).groups?.id,
      admin, actor: admin?.email, session, secure, headers,
      invite: sha256(request.headers.get('x-invite') || ''),
      ip: sha256(request.headers.get('x-real-ip') || 'local').slice(0, 24),
      body(schema) {
        const result = schema.safeParse(raw);
        if (result.success) return result.data;
        const fields = Object.fromEntries(result.error.issues.map(issue => [issue.path.join('.'), issue.message]));
        throw new HttpError(422, 'Please check the highlighted fields.', fields);
      },
    });
  }

  return async function handle(request) {
    const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    try {
      const result = await dispatch(request, headers);
      return new Response(JSON.stringify(result ?? {}), { headers });
    } catch (error) {
      let { status, message, fields } = error;
      if (error.known) [status, message] = DB_ERRORS[error.message];
      if (!status || (!(error instanceof HttpError) && !error.known)) {
        console.error(`${request.method} ${new URL(request.url).pathname}:`, error);
        status = 500;
        message = 'Something went wrong on our side. Please try again.';
        fields = undefined;
      }
      return new Response(JSON.stringify({ error: message, fields }), { status, headers });
    }
  };
}
