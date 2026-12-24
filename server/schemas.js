import { z } from 'zod';

const text = (max, min = 1) => z.string().trim().min(min).max(max);
const id = z.uuid();
const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'));
const webUrl = z.string().trim().max(500)
  .pipe(z.url({ protocol: /^https?$/, error: 'Enter a full link starting with https://' }));
const optional = schema => z.union([z.literal('').transform(() => null), z.null(), schema]).default(null);
const time = z.iso.datetime({ offset: true });

export const MAX_RESUME_CHARS = 20_000;

export const login = z.object({ email, password: z.string().min(1).max(200) });

export const application = z.object({
  jobId: id,
  name: text(100, 2),
  email,
  profileUrl: optional(webUrl),
  graduationYear: optional(z.coerce.number().int().min(1970).max(2040)),
  resumeText: text(MAX_RESUME_CHARS, 200),
  consent: z.literal(true, { error: 'Please agree before sending.' }),
  website: z.string().max(500).default(''), // honeypot: people never see or fill this in
});

export const booking = z.object({ slotId: id });

export const applicationUpdate = z.object({
  status: z.enum(['new', 'reviewing', 'shortlisted', 'hired', 'rejected']).optional(),
  rating: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().max(5000).optional(),
}).strict();

const criteria = z.array(z.object({
  name: text(80),
  weight: z.number().int().min(1).max(5),
  guide: text(300),
})).min(1).max(8);

export const job = z.object({
  id: id.optional(),
  title: text(100, 2),
  type: text(40),
  location: text(80),
  description: text(2000, 20),
  skills: z.array(text(40)).max(12),
  criteria,
  isOpen: z.boolean(),
});

export const screenTest = z.object({ title: text(100), criteria, resumeText: text(MAX_RESUME_CHARS, 200) });

const span = z.object({ startsAt: time, endsAt: time })
  .refine(s => new Date(s.endsAt) > new Date(s.startsAt), 'The end time must be after the start time.');
const slotDetails = { interviewer: text(100), meetingUrl: webUrl, jobId: id.nullable() };

export const slots = z.object({ ...slotDetails, times: z.array(span).min(1).max(100) });
export const slot = z.object({ ...slotDetails, startsAt: time, endsAt: time })
  .refine(s => new Date(s.endsAt) > new Date(s.startsAt), 'The end time must be after the start time.');
export const slotIds = z.object({ ids: z.array(id).min(1).max(500) });

export const settings = z.object({
  companyName: text(100),
  tagline: text(160),
  contactEmail: z.union([z.literal(''), email]),
  interviewer: z.string().trim().max(100),
  meetingUrl: z.union([z.literal(''), webUrl]),
  slotMinutes: z.number().int().min(10).max(240),
});
