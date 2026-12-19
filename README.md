# linkedIt

Learn by doing: a short daily quiz, a hands-on weekly project, and finished work you can show on GitHub and LinkedIn.

## Layout

| Folder | What it is |
| --- | --- |
| `apps/web` | React app (Vite), installable, with the Install button |
| `apps/api` | Node server (Fastify): Google sign-in, API, serves the built web app |
| `packages/core` | Learning rules with no database or web code (age bands, smart repeats) |
| `packages/db` | Postgres schema and migrations (Drizzle) |
| `docs` | Build plan by phase, and the screen designs it follows |

## Run it locally

You need Node 22+, pnpm (`corepack enable`) and PostgreSQL 16 running on your machine.

```sh
cp .env.example .env          # then fill in GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and SESSION_SECRET
pnpm install
pnpm db:migrate               # after a schema change, run pnpm db:generate first
pnpm db:seed                  # adds the starter subjects, study notes and questions (safe to re-run)
pnpm dev                      # web on http://localhost:5173, API on http://localhost:3000
```

Before the first `pnpm db:migrate`, create the database login once (it asks for your `postgres` password): `psql -U postgres -h localhost -c "CREATE ROLE linkedit LOGIN PASSWORD 'linkedit' CREATEDB;" -c "CREATE DATABASE linkedit OWNER linkedit;"`

Never commit `.env` or the Google `client_secret_*.json` file; both are in `.gitignore`.

## Checks

```sh
pnpm typecheck
pnpm test
# API tests against a real, throwaway database (its tables are wiped):
TEST_DATABASE_URL=postgres://linkedit:linkedit@localhost:5432/linkedit_test pnpm --filter @linkedit/api test
pnpm build && pnpm start      # production: the API on PORT also serves the built web app (set WEB_DIST in .env)
```
