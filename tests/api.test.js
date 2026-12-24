import assert from 'node:assert/strict';
import { before, beforeEach, test } from 'node:test';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/auth.js';
import { createLocalDb } from '../server/localDb.js';

const ORIGIN = 'https://hiring.test';
const ADMIN = { email: 'admin@example.com', password: 'test-only-password' };
const RESUME = `Built a retrieval chatbot in Python used by 400 students each week. ${'Wrote tests and reviewed code. '.repeat(10)}`;
const HOUR = 3600_000;

let db, pg, jobs, passwordHash, screener, pending, app;

before(async () => {
  ({ db, pg } = await createLocalDb());
  passwordHash = await hashPassword(ADMIN.password);
});

beforeEach(async () => {
  await pg.exec('truncate hiring.applications, hiring.slots, hiring.counters, hiring.admins, hiring.audit cascade');
  await db('admin_save', { ...ADMIN, name: 'Test Admin', passwordHash });
  jobs = (await db('site')).jobs;
  pending = [];
  screener = async () => ({ score: 70, screening: { summary: 's', criteria: [], questions: [], flags: [] } });
  app = createApp({
    db, config: { groqKey: 'test', aiDailyLimit: 5 },
    background: work => pending.push(work), screener: args => screener(args),
  });
});

async function call(method, path, { body, cookie, invite, headers, ip = '1.1.1.1' } = {}) {
  const response = await app(new Request(`${ORIGIN}/api${path}`, {
    method,
    headers: {
      ...(method !== 'GET' && { 'content-type': 'application/json', origin: ORIGIN }),
      'x-real-ip': ip, host: 'hiring.test',
      ...(cookie && { cookie }), ...(invite && { 'x-invite': invite }), ...headers,
    },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  }));
  return { status: response.status, data: await response.json(), headers: response.headers };
}

const signIn = async () =>
  (await call('POST', '/login', { body: ADMIN })).headers.get('set-cookie').split(';')[0];

const applicant = (over = {}) => ({
  jobId: jobs[0].id, name: 'Priya Kumar', email: 'priya@example.com', profileUrl: '', graduationYear: '2026',
  resumeText: RESUME, consent: true, ...over,
});

async function apply(over, options) {
  const result = await call('POST', '/applications', { body: applicant(over), ...options });
  await Promise.all(pending);
  return result;
}

const workspace = async cookie => (await call('GET', '/admin/workspace', { cookie })).data;

async function addSlots(cookie, hoursFromNow, over = {}) {
  const times = hoursFromNow.map(h => ({
    startsAt: new Date(Date.now() + h * HOUR).toISOString(),
    endsAt: new Date(Date.now() + (h + 0.5) * HOUR).toISOString(),
  }));
  return call('POST', '/admin/slots', {
    cookie, body: { interviewer: 'Sam', meetingUrl: 'https://meet.example.com/x', jobId: null, times, ...over },
  });
}

async function invited(cookie, email) {
  await apply({ email, name: 'Same Name' }, { ip: email });
  const { applications } = await workspace(cookie);
  const { id } = applications.find(a => a.email === email);
  const { data } = await call('POST', `/admin/applications/${id}/invite`, { cookie });
  return { id, invite: data.token };
}

test('the public site never exposes scoring criteria', async () => {
  const { data } = await call('GET', '/site');
  assert.equal(data.jobs.length, 3);
  assert.equal(JSON.stringify(data).includes('criteria'), false);
});

test('public database roles cannot run functions or read tables', async () => {
  for (const role of ['anon', 'authenticated']) {
    await pg.exec(`set role ${role}`);
    try {
      await assert.rejects(pg.query("select public.hiring_workspace('{}')"), /permission denied/);
      await assert.rejects(pg.query('select * from hiring.admins'), /permission denied/);
    } finally {
      await pg.exec('reset role');
    }
  }
});

test('every admin route rejects visitors without a session', async () => {
  const id = jobs[0].id;
  for (const [method, path] of [
    ['GET', '/admin/me'], ['GET', '/admin/workspace'], ['GET', '/admin/audit'], ['PUT', '/admin/settings'],
    ['PATCH', `/admin/applications/${id}`], ['DELETE', `/admin/applications/${id}`],
    ['POST', `/admin/applications/${id}/invite`], ['POST', `/admin/applications/${id}/screen`],
    ['POST', '/admin/jobs'], ['POST', '/admin/jobs/test'], ['POST', '/admin/slots'], ['POST', '/admin/slots/delete'],
    ['PUT', `/admin/slots/${id}`], ['POST', `/admin/slots/${id}/release`],
  ]) {
    assert.equal((await call(method, path)).status, 401, `${method} ${path}`);
    assert.equal((await call(method, path, { cookie: '__Host-session=forged' })).status, 401);
  }
});

test('sign-in sets a locked-down cookie and sign-out ends the session', async () => {
  const result = await call('POST', '/login', { body: ADMIN });
  const setCookie = result.headers.get('set-cookie');
  for (const flag of ['__Host-', 'HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(setCookie.includes(flag));
  assert.equal(JSON.stringify(result.data).includes('assword'), false);
  const cookie = setCookie.split(';')[0];
  assert.equal((await call('GET', '/admin/me', { cookie })).status, 200);
  await call('POST', '/logout', { cookie });
  assert.equal((await call('GET', '/admin/me', { cookie })).status, 401);
});

test('repeated wrong passwords are locked out on the server', async () => {
  const wrong = { ...ADMIN, password: 'nope' };
  for (let i = 0; i < 6; i++) assert.equal((await call('POST', '/login', { body: wrong })).status, 401);
  assert.equal((await call('POST', '/login', { body: ADMIN })).status, 429);
});

test('writes from another website are blocked', async () => {
  const result = await call('POST', '/login', { body: ADMIN, headers: { origin: 'https://evil.test' } });
  assert.equal(result.status, 403);
});

test('an application is screened, then its resume text is erased', async () => {
  let seen;
  screener = async args => { seen = args; return { score: 70, screening: { summary: 'ok' } }; };
  assert.equal((await apply({ resumeText: `Priya Kumar priya@example.com ${RESUME}` })).status, 200);
  assert.equal(/priya/i.test(seen.resumeText), false);
  const { rows } = await pg.query('select resume_text, score, screening_status from hiring.applications');
  assert.deepEqual(rows, [{ resume_text: null, score: 70, screening_status: 'complete' }]);
});

test('a failed screening gives no score, and can be retried', async () => {
  const cookie = await signIn();
  screener = async () => { throw new Error('down'); };
  await apply();
  let [candidate] = (await workspace(cookie)).applications;
  assert.equal(candidate.screeningStatus, 'failed');
  assert.equal(candidate.score, null);
  assert.equal(candidate.canRetry, true);
  screener = async () => ({ score: 55, screening: { summary: 'ok' } });
  assert.equal((await call('POST', `/admin/applications/${candidate.id}/screen`, { cookie })).status, 200);
  [candidate] = (await workspace(cookie)).applications;
  assert.equal(candidate.score, 55);
  assert.equal(candidate.status, 'new', 'AI never changes a status');
});

test('bad input, bots, repeats and floods are handled', async () => {
  const cookie = await signIn();
  const bad = await apply({ email: 'nope', consent: false, profileUrl: 'javascript:alert(1)' });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys(bad.data.fields).sort(), ['consent', 'email', 'profileUrl']);
  assert.equal((await apply({ website: 'spam' })).status, 200);
  assert.equal((await workspace(cookie)).applications.length, 0);
  await apply();
  assert.equal((await apply()).status, 200);
  assert.equal((await workspace(cookie)).applications.length, 1);
  for (let i = 0; i < 3; i++) await apply({ email: `p${i}@example.com` });
  assert.equal((await apply({ email: 'last@example.com' })).status, 429);
});

test('the daily AI limit stops spending', async () => {
  let calls = 0;
  screener = async () => { calls++; return { score: 1, screening: {} }; };
  for (let i = 0; i < 7; i++) await apply({ email: `p${i}@example.com` }, { ip: `${i}` });
  assert.equal(calls, 5);
});

test('only one of two candidates can win a slot', async () => {
  const cookie = await signIn();
  const a = await invited(cookie, 'a@example.com');
  const b = await invited(cookie, 'b@example.com');
  await addSlots(cookie, [24, 48]);
  const { slots } = (await call('GET', '/interview', { invite: a.invite })).data;
  assert.equal(slots.length, 2);
  assert.equal(JSON.stringify(slots).includes('meet.example.com'), false, 'link stays private until booked');

  const book = (who, i) => call('POST', '/interview/book', { invite: who.invite, body: { slotId: slots[i].id } });
  const won = await book(a, 0);
  assert.equal(won.data.booking.meetingUrl, 'https://meet.example.com/x');
  assert.equal((await book(b, 1)).status, 200);

  const lost = await book(b, 0);
  assert.equal(lost.status, 409);
  const still = (await call('GET', '/interview', { invite: b.invite })).data;
  assert.equal(still.booking.id, slots[1].id, 'a failed reschedule keeps the old booking');
  assert.equal(still.name, 'Same Name');

  await call('POST', '/interview/cancel', { invite: a.invite });
  assert.equal((await book(b, 0)).data.booking.id, slots[0].id);
  const booked = (await workspace(cookie)).slots.filter(s => s.applicationId);
  assert.equal(booked.length, 1, 'rescheduling frees the old slot');
});

test('invites stop working when replaced, invalid, or the candidate is rejected', async () => {
  const cookie = await signIn();
  const a = await invited(cookie, 'a@example.com');
  await addSlots(cookie, [24]);
  assert.equal((await call('GET', '/interview', { invite: 'guess' })).status, 401);
  assert.equal((await call('GET', '/interview')).status, 401);
  const second = (await call('POST', `/admin/applications/${a.id}/invite`, { cookie })).data.token;
  assert.equal((await call('GET', '/interview', { invite: a.invite })).status, 401);
  const { slots } = (await call('GET', '/interview', { invite: second })).data;
  await call('POST', '/interview/book', { invite: second, body: { slotId: slots[0].id } });
  await call('PATCH', `/admin/applications/${a.id}`, { cookie, body: { status: 'rejected' } });
  assert.equal((await call('GET', '/interview', { invite: second })).status, 401);
  assert.equal((await workspace(cookie)).slots[0].applicationId, null);
});

test('an interviewer cannot be double-booked, and nothing is half-saved', async () => {
  const cookie = await signIn();
  assert.equal((await addSlots(cookie, [24])).status, 200);
  assert.equal((await addSlots(cookie, [30, 24.25], { interviewer: 'SAM' })).status, 409);
  assert.equal((await workspace(cookie)).slots.length, 1);
  assert.equal((await addSlots(cookie, [24], { interviewer: 'Lee' })).status, 200);
});

test('booked slots survive a bulk delete', async () => {
  const cookie = await signIn();
  const a = await invited(cookie, 'a@example.com');
  await addSlots(cookie, [24, 48]);
  const ids = (await workspace(cookie)).slots.map(s => s.id);
  await call('POST', '/interview/book', { invite: a.invite, body: { slotId: ids[0] } });
  const result = await call('POST', '/admin/slots/delete', { cookie, body: { ids } });
  assert.equal(result.data.count, 1);
});

test('jobs can be created and closed, and closed jobs refuse applications', async () => {
  const cookie = await signIn();
  const job = {
    title: 'Data Engineer', type: 'Full-time', location: 'Remote', description: 'Build and run our data pipelines.',
    skills: ['SQL'], criteria: [{ name: 'SQL', weight: 3, guide: 'Used SQL at work.' }], isOpen: true,
  };
  const { data } = await call('POST', '/admin/jobs', { cookie, body: job });
  assert.equal(data.slug, 'data-engineer');
  assert.equal((await call('POST', '/admin/jobs', { cookie, body: job })).status, 409);
  await call('POST', '/admin/jobs', { cookie, body: { ...job, id: data.id, isOpen: false } });
  assert.equal((await apply({ jobId: data.id })).status, 409);
  await pg.query("delete from hiring.jobs where slug = 'data-engineer'");
});

test('deleting a candidate removes them and leaves no name in the activity log', async () => {
  const cookie = await signIn();
  await apply();
  const [{ id }] = (await workspace(cookie)).applications;
  await call('PATCH', `/admin/applications/${id}`, { cookie, body: { status: 'shortlisted' } });
  assert.equal((await call('DELETE', `/admin/applications/${id}`, { cookie })).status, 200);
  assert.equal((await workspace(cookie)).applications.length, 0);
  const log = (await call('GET', '/admin/audit', { cookie })).data;
  assert.equal(log[0].action, 'candidate.deleted');
  assert.equal(JSON.stringify(log).includes('Priya'), false);
});

test('trying out criteria redacts, screens, and saves nothing', async () => {
  const cookie = await signIn();
  let seen;
  screener = async args => { seen = args; return { score: 42, screening: {} }; };
  const criteria = [{ name: 'Python', weight: 2, guide: 'Real projects.' }];
  const { data } = await call('POST', '/admin/jobs/test', { cookie, body: { title: 'Dev', criteria, resumeText: `me@mail.com ${RESUME}` } });
  assert.equal(data.score, 42);
  assert.equal(seen.resumeText.includes('me@mail.com'), false);
  assert.equal((await workspace(cookie)).applications.length, 0);
});

test('unexpected errors do not leak details', async t => {
  t.mock.method(console, 'error', () => {});
  const broken = createApp({ db: async () => { throw new Error('secret table name'); } });
  const response = await broken(new Request(`${ORIGIN}/api/site`));
  assert.equal(response.status, 500);
  assert.equal((await response.text()).includes('secret'), false);
});
