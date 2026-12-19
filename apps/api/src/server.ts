import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { GoogleSheetClient, Store } from '@linkedit/store';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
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
await store.open();
const app = buildApp(config, store);
app.log.info(`Sheet loaded: ${store.content.questions.length} active questions, ${store.users.rows.length} accounts`);

const shutdown = async () => {
  await app.close();
  await store.close(); // waits for pending sheet writes
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

await app.listen({ port: config.PORT, host: '0.0.0.0' });
