// Made-up sample data for local development. Nothing here runs in production.
import { hashPassword, sha256 } from '../server/auth.js';

export const LOCAL_ADMIN = { email: 'admin@example.com', password: 'local-development', name: 'Local Admin' };
export const LOCAL_INVITE = 'local-invite';

// Role, stage, rating, level per criterion, graduation year
const PEOPLE = [
  ['Maya Lindqvist', 'gen-ai-intern', 'shortlisted', 5, [4, 3, 3, 3], 2026],
  ['Tomas Okafor', 'gen-ai-intern', 'reviewing', 4, [3, 3, 2, 2], 2025],
  ['Ines Carvalho', 'full-stack-engineer', 'new', null, [3, 4, 3, 2], null],
  ['Daniel Osei', 'ai-research-intern', 'new', null, [2, 3, 1, 2], 2027],
  ['Yuki Tanabe', 'full-stack-engineer', 'shortlisted', 4, [4, 3, 4, 3], null],
  ['Leah Brandt', 'gen-ai-intern', 'new', null, [1, 2, 1, 1], 2026],
  ['Omar Haddad', 'full-stack-engineer', 'rejected', 2, [1, 1, 0, 1], 2024],
  ['Sofia Petrov', 'ai-research-intern', 'hired', 5, [4, 4, 3, 4], 2025],
  ['Ravi Menon', 'gen-ai-intern', 'new', null, null, 2026],
];
const EVIDENCE = [
  'built a support chatbot that answers 300 questions a week',
  'moved the data pipeline from notebooks to scheduled Python jobs',
  'released version 2 to 1,200 users in March',
  'compared three approaches and chose the simplest one that met the target',
];
const REASONS = ['No evidence in the resume.', 'Mentioned without detail.', 'A project with little detail.',
  'Hands-on work, described clearly.', 'Substantial work with real users and results.'];

export async function seed(db, pg) {
  await db('admin_save', { ...LOCAL_ADMIN, passwordHash: await hashPassword(LOCAL_ADMIN.password) });
  await db('settings_save', {
    companyName: 'Northwind Labs', tagline: 'Small team. Hard problems. Work you can point to.',
    contactEmail: 'careers@example.com', interviewer: 'Alex Morgan', meetingUrl: 'https://meet.example.com/interview',
    slotMinutes: 30, actor: LOCAL_ADMIN.email,
  });

  const { jobs } = await db('workspace');
  const ids = [];
  for (const [i, [name, slug, status, rating, levels, graduationYear]] of PEOPLE.entries()) {
    const job = jobs.find(j => j.slug === slug);
    const { id } = await db('apply', {
      jobId: job.id, name, email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
      profileUrl: 'https://example.com/portfolio', graduationYear, resumeText: `Sample resume text. ${EVIDENCE.join('. ')}.`,
    });
    ids.push(id);
    if (levels) {
      const possible = job.criteria.reduce((sum, c) => sum + c.weight * 4, 0);
      const earned = job.criteria.reduce((sum, c, n) => sum + c.weight * levels[n], 0);
      await db('screening_finish', {
        id, score: Math.round((earned / possible) * 100),
        screening: {
          summary: 'Has shipped a small product to real users and describes the choices behind it. How much of the work was done alone is not clear.',
          questions: ['Which part of the chatbot did you build yourself?', 'What broke first once people used it?'],
          criteria: job.criteria.map((c, n) => ({
            name: c.name, weight: c.weight, level: levels[n],
            evidence: levels[n] > 1 ? EVIDENCE[n] : '', reason: REASONS[levels[n]],
          })),
          flags: i === 6 ? ['manipulation'] : [], model: 'sample data',
        },
      });
    } else {
      await db('screening_finish', { id });
    }
    await db('application_update', { id, status, rating, actor: LOCAL_ADMIN.email });
    await pg.query('update hiring.applications set created_at = now() - make_interval(hours => $1) where id = $2', [i * 19 + 2, id]);
  }

  const start = new Date();
  start.setDate(start.getDate() + 2);
  start.setHours(10, 0, 0, 0);
  const times = [0, 1, 2, 3, 24, 25, 26].map(h => ({
    startsAt: new Date(+start + h * 3600_000).toISOString(),
    endsAt: new Date(+start + (h + 0.5) * 3600_000).toISOString(),
  }));
  await db('slots_create', {
    times, interviewer: 'Alex Morgan', meetingUrl: 'https://meet.example.com/interview', jobId: null, actor: LOCAL_ADMIN.email,
  });
  await db('invite', { id: ids[0], tokenHash: sha256(LOCAL_INVITE), actor: LOCAL_ADMIN.email });
  const second = sha256('local-invite-2');
  await db('invite', { id: ids[4], tokenHash: second, actor: LOCAL_ADMIN.email });
  const { slots } = await db('interview', { tokenHash: second });
  await db('book', { tokenHash: second, slotId: slots[1].id });
}
