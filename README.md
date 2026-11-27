<p align="center">
  <img src="docs/images/banner.svg" alt="Lumora Health Server" width="100%" />
</p>

<h1 align="center">Lumora Health Server</h1>

<p align="center">
  The REST API behind Lumora Health: sign-in, doctors, appointment booking, reminders and the admin dashboard.
</p>

<p align="center">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white" />
  <img alt="Express" src="https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white" />
  <img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white" />
  <img alt="Better Auth" src="https://img.shields.io/badge/Auth-Better%20Auth-5B21B6" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-Vitest-6E9F18?logo=vitest&logoColor=white" />
</p>

<p align="center">
  <a href="https://github.com/lamiakajal/lumora-health-client">Web app repository</a> ·
  <a href="docs/setup.md">Setup guide</a> ·
  <a href="docs/booking.md">How booking works</a> ·
  <a href="docs/manual-testing.md">Manual test checklist</a>
</p>

---

## Overview

Lumora Health is a multi-specialty clinic site where patients find a doctor, book a visit and manage
their appointments. The project is split into two repositories:

| Repository                                                                   | Role                                                                    |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [`lumora-health-client`](https://github.com/lamiakajal/lumora-health-client) | The Next.js web app patients, doctors and admins use.                   |
| **`lumora-health-server`** (this one)                                        | The API: authentication, bookings, availability, email and admin tools. |

The web app forwards every `/api` request to this server, so the browser only ever talks to one
address. Cookies stay first-party and no cross-site setup is needed.

```mermaid
flowchart LR
  Browser["Browser"] -->|"/ and /api"| Web["Next.js web app"]
  Web -->|"/api/* forwarded"| API["Express API"]
  API --> DB[("MongoDB")]
  API -->|"booking emails"| Resend["Resend"]
  Cron["Vercel Cron, daily"] -->|"/api/cron/reminders"| API
```

## Features

- **Accounts and roles.** Email and password sign-in with Better Auth. Three roles, `patient`,
  `doctor` and `admin`, and nobody can pick their own role.
- **Booking that cannot double-book.** Open slots are worked out again on the server for every
  request, and a unique database index stops two patients taking the same time.
- **Real time zones.** Each doctor works in their own zone, including daylight saving changes.
- **Doctor tools.** Weekly hours with several windows per day, breaks, time off, and confirming,
  completing or cancelling visits.
- **Admin tools.** Totals by status, weekly revenue, every booking, and doctor management.
- **Email.** Requested, confirmed, cancelled, rescheduled and day-before reminder messages through
  Resend. A failed email never breaks a booking.
- **Secure by default.** Strict input validation, security headers, rate limits and origin checks.

## Tech stack

| Area       | Tools                                                      |
| ---------- | ---------------------------------------------------------- |
| Runtime    | Node.js 22, Express 5, TypeScript                          |
| Database   | MongoDB with Mongoose                                      |
| Auth       | Better Auth, cookie sessions                               |
| Validation | Zod                                                        |
| Security   | Helmet, CORS allow-list, express-rate-limit, origin checks |
| Email      | Resend (HTTP API)                                          |
| Logging    | Pino, with credentials redacted                            |
| Tests      | Vitest and Supertest                                       |
| Hosting    | Vercel (function plus a daily cron job)                    |

## Getting started

You need Node.js 22 or newer and a MongoDB database (a free Atlas cluster works).

```bash
git clone https://github.com/lamiakajal/lumora-health-server.git
cd lumora-health-server
npm install
cp .env.example .env     # then fill it in, see the table below
npm run dev
```

The API listens on <http://localhost:4000>. Check <http://localhost:4000/api/health>, then start the
[web app](https://github.com/lamiakajal/lumora-health-client) to use the whole site.
[docs/setup.md](docs/setup.md) walks through the database, email and roles step by step.

### Environment variables

| Variable             | Required | Purpose                                                                 |
| -------------------- | -------- | ----------------------------------------------------------------------- |
| `MONGODB_URI`        | yes      | MongoDB connection string, including the database name.                 |
| `BETTER_AUTH_SECRET` | yes      | 32+ random characters used to sign sessions.                            |
| `BETTER_AUTH_URL`    | yes      | The address the browser uses to sign in. This is the web app's address. |
| `CLIENT_URL`         | yes      | The web app's address. Only this origin may call the API.               |
| `PORT`               | no       | Defaults to `4000`.                                                     |
| `RESEND_API_KEY`     | no       | Without it, emails are only written to the log.                         |
| `EMAIL_FROM`         | no       | The sender shown on emails.                                             |
| `CRON_SECRET`        | no       | 16+ characters. Needed for the daily reminder job.                      |

The server refuses to start when something is missing or malformed, and says exactly what.

### Scripts

| Command                                                       | What it does                                          |
| ------------------------------------------------------------- | ----------------------------------------------------- |
| `npm run dev`                                                 | Start the API with automatic restarts.                |
| `npm run build`                                               | Compile TypeScript to `dist/`.                        |
| `npm start`                                                   | Run the compiled server.                              |
| `npm test`                                                    | Run the unit and route tests.                         |
| `npm run smoke`                                               | Build, start the real server and check `/api/health`. |
| `npm run lint` / `npm run typecheck`                          | ESLint and the TypeScript compiler.                   |
| `node --env-file=.env scripts/set-role.mjs <email> <role>`    | Give an account a role.                               |
| `node --env-file=.env scripts/link-doctor.mjs <email> <slug>` | Link an account to a doctor.                          |

## API

All answers are JSON. Errors look like `{ "error": "message" }`, and form problems add a `fields`
object. Every `/api` response is sent with `Cache-Control: no-store`.

| Method and path                               | Who           | What it does                                          |
| --------------------------------------------- | ------------- | ----------------------------------------------------- |
| `GET /api/health`                             | anyone        | Liveness check.                                       |
| `GET /api/availability?doctor=<slug>&days=14` | anyone        | Open slots for a doctor.                              |
| `* /api/auth/*`                               | anyone        | Sign up, sign in, sign out and session (Better Auth). |
| `GET /api/bookings`                           | signed in     | The caller's appointments.                            |
| `POST /api/bookings`                          | signed in     | Book a slot. `409` if it was just taken.              |
| `PATCH /api/bookings/:id`                     | signed in     | Cancel your own booking.                              |
| `POST /api/bookings/:id/reschedule`           | signed in     | Move a booking to another slot.                       |
| `GET /api/provider/dashboard`                 | doctor        | Profile, bookings and weekly hours.                   |
| `PUT /api/provider/availability`              | doctor, admin | Save weekly hours and time off.                       |
| `PATCH /api/provider/bookings/:id`            | doctor, admin | Confirm, complete or cancel a visit.                  |
| `GET /api/admin/overview`                     | admin         | Totals, revenue, bookings and doctors.                |
| `PATCH /api/admin/doctors/:slug`              | admin         | Switch a doctor on or off.                            |
| `POST /api/admin/doctors/:slug`               | admin         | Link a doctor's account by email.                     |
| `GET /api/cron/reminders`                     | scheduler     | Send tomorrow's reminders (needs `CRON_SECRET`).      |

Example, the open slots for a doctor:

```bash
curl "http://localhost:4000/api/availability?doctor=amelia-hart&days=7"
```

```json
{
  "timezone": "America/Los_Angeles",
  "timezoneLabel": "PST",
  "durationMinutes": 30,
  "days": [{ "date": "2026-12-01", "slots": ["2026-12-01T17:00:00.000Z"] }]
}
```

Routes a caller has no role for answer `404`, so staff endpoints are not advertised to patients.

## Security

- **Input.** Every body is validated with Zod. Objects such as `{"$ne": null}` are rejected where
  text is expected, ids are checked before they reach a query, and bodies over 100 KB are refused.
- **Sessions.** Better Auth sessions in `HttpOnly`, `SameSite=Lax` cookies, `Secure` in production.
- **Brute force.** Sign in and sign up allow five attempts a minute and other auth routes sixty (session checks are exempt).
  Counters live in the database, so the limit holds across serverless instances.
- **Cross-site requests.** CORS only allows the web app, and data-changing requests from any other
  origin are refused with `403`.
- **Headers.** Helmet sets the standard set, and `x-powered-by` is removed.
- **Secrets.** Required settings are checked at start-up, the logger redacts cookies and
  authorization headers, and the cron secret is compared in constant time.
- **Errors.** Unexpected failures answer with a generic message. Stack traces never leave the server.

## Project structure

```
src/
├─ app.ts, server.ts       Express app and entry point
├─ config/                 Environment validation and brand details
├─ auth/                   Better Auth setup and roles
├─ booking/                Slots, time zones, policy, creating and changing bookings
├─ admin/                  Admin queries, revenue and doctor management
├─ catalog/                Specialties and the doctor roster
├─ db/                     Mongo client and Mongoose models
├─ email/                  Templates, sending and notifications
├─ middleware/             Auth guards, origin check, errors, no-store
├─ routes/                 One router per area, each with tests
├─ validation/             Zod schemas for request bodies
└─ lib/                    Logger, HTTP errors, background work
api/index.ts               Vercel function entry point
scripts/                   Set a role, link a doctor, smoke test
docs/                      Setup, booking rules and the manual test checklist
```

## Testing

```bash
npm test          # unit and route tests, with the database mocked
npm run smoke     # builds and boots the real server
```

The route tests cover authentication, roles, validation, error answers and injection attempts for
every endpoint. They mock the database, so [docs/manual-testing.md](docs/manual-testing.md) lists
what to check once against a real one.

## Deployment

The API runs as a single Vercel function (`api/index.ts`), and `vercel.json` schedules the daily
reminder job. [docs/setup.md](docs/setup.md#8-deploy-to-vercel) lists the steps and environment
variables.

## Author

Designed and developed by **[Lamia Kajal](https://lamiakajal.com)** ·
[GitHub](https://github.com/lamiakajal) · [LinkedIn](https://www.linkedin.com/in/lamiakajal)

© 2026 Lamia Kajal. All rights reserved.
