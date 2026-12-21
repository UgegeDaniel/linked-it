import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { GoogleSheetClient, Store } from '@linkedit/store';
import { buildApp } from './app.js';
import { ZodError } from 'zod';
import { loadConfig, type Config } from './config.js';
import { mailerFor } from './mailer.js';
import { startScheduler } from './scheduler.js';

/** Stops with one plain line saying what is wrong, never printing a setting's value. */
function fail(message: string): never {
  console.error(`linkedIt can't start: ${message}`);
  process.exit(1);
}

let config: Config;
try {
  config = loadConfig();
} catch (err) {
  if (err instanceof ZodError) {
    fail(`fix these settings: ${err.issues.map((i) => `${i.path.join('.')} (${i.message})`).join(', ')}`);
  }
  fail((err as Error).message);
}
if (config.GOOGLE_SERVICE_ACCOUNT_JSON) {
  try {
    JSON.parse(config.GOOGLE_SERVICE_ACCOUNT_JSON);
  } catch {
    fail('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON: paste the whole key file, from { to }.');
  }
}
if (!config.GOOGLE_SERVICE_ACCOUNT_JSON && config.GOOGLE_SERVICE_ACCOUNT_FILE && !existsSync(config.GOOGLE_SERVICE_ACCOUNT_FILE)) {
  console.error(
    `No service account key at ${resolve(config.GOOGLE_SERVICE_ACCOUNT_FILE)}.\n` +
      'Create one in Google Cloud Console, save it there, and share the sheet with its email as Editor (see the README).',
  );
  process.exit(1);
}
const sheet = new GoogleSheetClient(config.SHEET_ID, {
  keyFile: config.GOOGLE_SERVICE_ACCOUNT_FILE,
  json: config.GOOGLE_SERVICE_ACCOUNT_JSON,
});
const store = new Store(sheet, { contentRefreshMs: 5 * 60 * 1000 });
await store.open().catch((err: Error) =>
  fail(`could not open the Google Sheet ${config.SHEET_ID}: ${err.message}. Check the sheet is shared with the service account as Editor.`),
);
const app = buildApp(config, store);
// The Saturday report and reminders go out on their own only where SCHEDULED_EMAILS=on (the live server), and only through real Gmail.
const stopScheduler =
  config.SCHEDULED_EMAILS === 'on' && config.SMTP_USER && config.SMTP_PASS
    ? startScheduler({ store, config, mailer: mailerFor(config, (msg) => app.log.info(msg))!, log: (msg) => app.log.info(msg) })
    : () => {};
app.log.info(`Sheet loaded: ${store.content.questions.length} active questions, ${store.users.rows.length} accounts`);

const shutdown = async () => {
  stopScheduler();
  await app.close();
  await store.close(); // waits for pending sheet writes
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

await app.listen({ port: config.PORT, host: '0.0.0.0' });
