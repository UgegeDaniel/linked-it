# linkedIt

Learn by doing: a short daily quiz, a hands-on weekly project, and finished work you can show on GitHub and LinkedIn.

## Layout

| Folder | What it is |
| --- | --- |
| `apps/web` | React app (Vite), installable, with the Install button |
| `apps/api` | Node server (Fastify): Google sign-in, API, serves the built web app |
| `packages/core` | Learning rules with no database or web code (age bands, smart repeats) |
| `packages/store` | Keeps app data in the Google Sheet: reads questions, writes accounts and quizzes |
| `docs` | Build plan by phase, and the screen designs it follows |

## Run it locally

You need Node 22+, pnpm (`corepack enable`), and a Google service account that can edit the
"Daily Assessments" sheet:

1. In Google Cloud Console, turn on the **Google Sheets API** for your project.
2. Create a **service account**, download a JSON key, and save it as `service-account.json` in this folder.
3. Share the sheet with the service account's email (`…@…iam.gserviceaccount.com`) as **Editor**.

On first start the server adds the `App Users`, `App Settings`, `App Quizzes`, `App Answers` and
`App Waitlist` tabs. Questions come from the `Repo` tab (rows with Status `Active`) and notes from
`Study Notes`; the server re-reads them every 5 minutes. It never changes your other tabs.

```sh
cp .env.example .env          # then fill in GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and SESSION_SECRET
pnpm install
pnpm dev                      # web on http://localhost:5173, API on http://localhost:3000
```

Run only **one** server against the sheet at a time: it keeps the data in memory and writes changes through in order. Its memory is the master copy of the `App …` tabs, so don't edit those tabs by hand while it runs: it will write over the edits. If a write fails, it keeps trying every 30 seconds.

Never commit `.env`, `service-account.json` or the Google `client_secret_*.json` file; all are in `.gitignore`.

## Checks

```sh
pnpm typecheck
pnpm test
pnpm build && pnpm start      # production: the API on PORT also serves the built web app (set WEB_DIST in .env)
```
