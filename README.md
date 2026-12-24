<p align="center"><img src="public/favicon.svg" width="64" alt=""></p>
<h1 align="center">AI Hiring Platform</h1>
<p align="center"><b>Open source applicant tracking system (ATS) with AI resume screening, a careers page and interview scheduling.</b></p>
<p align="center">
  <a href="https://github.com/Mukkandi-Sridhar/ai-hiring-platform/actions/workflows/check.yml"><img src="https://github.com/Mukkandi-Sridhar/ai-hiring-platform/actions/workflows/check.yml/badge.svg" alt="Checks"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-17614a" alt="MIT license"></a>
</p>

![AI resume screening with a quote from the resume under each criterion](docs/screening.png)

A self-hosted hiring platform for small teams. Take applications, screen resumes with AI and book interviews in one app.

Most AI screeners hand you a number and ask you to trust it. Here the AI must back each rating with a quote, and the server checks that the quote is really in the resume. If it isn't, it doesn't count.

## Try it in a minute

You need [Node.js](https://nodejs.org) 22 or later. No accounts, no keys, no Docker. It starts its own local Postgres with made-up candidates.

```bash
git clone https://github.com/Mukkandi-Sridhar/ai-hiring-platform.git
cd ai-hiring-platform
npm install
npm run dev
```

| Page | Address |
| --- | --- |
| Careers page | http://localhost:5173 |
| Hiring team | http://localhost:5173/admin with `admin@example.com` and `local-development` |
| A candidate's booking page | http://localhost:5173/interview#local-invite |

That sign-in only exists in the local sample data.

## What you get

- **Careers page** with open roles and a short application form
- **AI resume screening** against criteria and weights you write for each role
- **A test bench** to try your criteria on a sample resume before using them
- **Candidate pipeline** with search, stages, ratings, notes, bulk moves and CSV export
- **Interview scheduling** where candidates pick, change or cancel their own time from a private link
- **Message drafts** for invites, reminders and rejections, opened in your own email app
- **Insights and an activity log**, dark mode, phone layouts and a ⌘K search

| Candidates | Booking |
| --- | --- |
| ![Candidate pipeline with stages and scores](docs/candidates.png) | ![Interview booking page](docs/booking.png) |

## How screening works

1. The resume (PDF or DOCX) is read in the applicant's browser. The file is never uploaded, only its text.
2. The applicant's name, emails, phone numbers and most links are removed.
3. The AI rates each criterion from 0 to 4 and quotes the resume as evidence.
4. The server checks every quote. A rating without a real quote drops to 1 at most.
5. The server works out the score from the ratings and your weights. The AI never picks the number.
6. The resume text is erased. The summary and short quotes stay until you delete the candidate.

Text that tries to instruct the AI ("ignore previous instructions") is flagged for a person to check. A failed screening shows as "Not screened", never as a zero. AI never moves, rejects or contacts anyone.

If screening never succeeds, the text is erased after 7 days, the next time an admin opens the workspace.

## What it costs

The code is free. It is built to fit the free tiers of Supabase and Groq, but check their current limits, and check that your Vercel plan allows your kind of use. On paid Groq usage, one screening with the default `openai/gpt-oss-20b` model should cost well under one US cent. `AI_DAILY_LIMIT` caps how many run per day (200 by default). Without a Groq key, everything except screening still works.

## Deploy your own

1. **Database.** Create a [Supabase](https://supabase.com) project and run [the migration](supabase/migrations/20261224000000_hiring.sql) once in its SQL editor.
2. **Admin.** Copy `.env.example` to `.env.local`, fill it in, then run `npm run admin:create -- you@company.com "Your Name"`.
3. **App.** Import your fork into [Vercel](https://vercel.com/new) and add the same variables there.
4. **Set up.** Sign in at `/admin`, fill in Settings and edit the starter roles.

## How it is built

```mermaid
flowchart LR
  A[Browser<br>React, no keys] --> B[API<br>one Vercel function]
  B --> C[(Postgres<br>private schema)]
  B --> D[Groq<br>screening]
```

- The browser holds no keys. Only the server can call the database functions.
- Admins get an HttpOnly session cookie. Repeated wrong passwords are blocked on the server.
- Candidates have no password. They get a private link that lasts 14 days, stored only as a hash.
- The database itself prevents two people from booking the same time.

React 19, Vite, Tailwind CSS 4, Supabase Postgres, Zod and Node's built-in test runner. Tests run against a real Postgres through [PGlite](https://pglite.dev).

| Path | Contents |
| --- | --- |
| `src/pages` | Candidate pages |
| `src/admin` | Hiring team workspace |
| `server` | API routes, sign-in, validation and [screening](server/screening.js) |
| `supabase` | Database schema and functions |
| `tests` | API, screening and helper tests |

| Command | What it does |
| --- | --- |
| `npm run check` | Lint, tests and build, the same as CI |
| `npm run preview` | Built app with production security headers. Stop `dev` first. |

## Before you use it for real hiring

This is an early release (0.1) and has not had an independent security review. Removing names reduces bias but does not remove it, and redaction can miss things. Many places regulate AI in hiring, so check the rules where you hire, tell applicants, and have a person read the resume behind any decision.

## FAQ

**Can it reject people automatically?** No, and that is on purpose.

**Can I use another AI provider?** The call is one function in [`server/screening.js`](server/screening.js). Any provider with an OpenAI-style API and strict JSON output should need only small changes.

**Does it send email?** No. It writes drafts that open in your email app.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems privately, as described in [SECURITY.md](SECURITY.md).

[MIT license](LICENSE)
