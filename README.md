# Maideen monorepo

Two Next.js apps sharing one Supabase project:

| Path | App | Dev URL |
|---|---|---|
| `apps/attendee` | MaideenAttendee: QR attendance | http://localhost:3000 |
| `apps/lms` | Maideen LMS: courses, lessons, assessments, coding, live classes | http://localhost:3001 |
| `supabase/` | **The only place for database migrations**, for both apps | |

The LMS keeps its tables in the `lms` schema and reuses `public.profiles`,
`public.courses` and `public.course_registrations`, so users, courses and
enrollment (including the Excel/CSV course import) are shared without syncing.

## Commands (run from the repo root)

```bash
npm install            # installs both apps (npm workspaces)
npm run dev            # both apps
npm run dev:attendee   # one app
npm run dev:lms
npm run build          # builds both with Turborepo
npm run typecheck
npm run db:test        # apply all migrations to an in-memory Postgres and test RLS (no Docker)
npm run db:push        # apply supabase/migrations to the linked project
npm run db:seed
```

Each app reads its own `.env.local` (`apps/attendee/.env.local`, `apps/lms/.env.local`).
Both use the same Supabase URL and keys.

## Deploying on Vercel

Each app is its own Vercel project pointing at this repo:

1. **Existing MaideenAttendee project:** Settings → Build and Deployment → set
   **Root Directory** to `apps/attendee`. Do this **before** merging the monorepo
   change into `main`, or the production build will fail.
2. **New LMS project:** import the same repo, set Root Directory to `apps/lms`, add
   the Supabase environment variables, and set `LMS_URL`.

## Supabase

In the dashboard, add `lms` under **Project Settings → Data API → Exposed schemas**
(the local `supabase/config.toml` already exposes it). Query LMS tables with
`supabase.schema("lms").from("lessons")`.
