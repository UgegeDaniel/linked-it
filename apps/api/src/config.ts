import { z } from 'zod';

const schema = z.object({
  APP_NAME: z.string().default('linkedIt'),
  APP_URL: z.string().url().default('http://localhost:5173'),
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** The Google Sheet that holds all app data (the id from its URL). */
  SHEET_ID: z.string().min(1),
  /** Service account key: a file path for local use, or the JSON itself (e.g. a hosting secret). One is needed. */
  GOOGLE_SERVICE_ACCOUNT_FILE: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_JSON: z.string().optional(),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_REDIRECT_URI: z.string().url(),
  WEB_DIST: z.string().optional(),
  /** Gmail address and app password for sending email (parent approval). Without them, emails are printed in development. */
  SMTP_USER: z.string().email().optional(),
  SMTP_PASS: z.string().min(1).optional(),
  /** 'on' sends the Saturday report and reminders every 5 minutes (the live server only). Off, an admin can still send what's due from the admin page. */
  SCHEDULED_EMAILS: z.enum(['on', 'off']).default('off'),
  /**
   * Lets an outside scheduler (cron-job.org) call POST /api/cron/emails with 'Authorization: Bearer <secret>'. That keeps a
   * free host awake and sends what's due after a restart. Unset, the route doesn't exist.
   */
  CRON_SECRET: z.string().min(32, 'CRON_SECRET must be at least 32 characters').optional(),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = schema.parse(env);
  if (config.NODE_ENV !== 'test' && !config.GOOGLE_SERVICE_ACCOUNT_FILE && !config.GOOGLE_SERVICE_ACCOUNT_JSON) {
    throw new Error('Set GOOGLE_SERVICE_ACCOUNT_FILE or GOOGLE_SERVICE_ACCOUNT_JSON so the server can open the sheet');
  }
  return config;
}
