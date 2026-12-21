import nodemailer from 'nodemailer';
import type { Config } from './config.js';

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/** Sends through Gmail with an app password (SMTP_USER and SMTP_PASS). */
function gmail(user: string, pass: string, fromName: string): Mailer {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });
  return {
    async send(email) {
      await transport.sendMail({
        from: { name: fromName, address: user },
        to: email.to,
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
    },
  };
}

/** Development without Gmail set up: prints the email, links included, so the flow can be tried by hand. */
function console_(log: (msg: string) => void): Mailer {
  return {
    async send(email) {
      log(`Email (not sent; set SMTP_USER and SMTP_PASS to send)\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.text}`);
    },
  };
}

/** Kept in memory, for tests. */
export class MemoryMailer implements Mailer {
  readonly sent: Email[] = [];
  failNext = false;
  async send(email: Email) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('simulated mail failure');
    }
    this.sent.push(email);
  }
}

/** Gmail when configured; otherwise the console in development and nothing (null) in production. */
export function mailerFor(config: Config, log: (msg: string) => void): Mailer | null {
  if (config.SMTP_USER && config.SMTP_PASS) return gmail(config.SMTP_USER, config.SMTP_PASS, config.APP_NAME);
  return config.NODE_ENV === 'production' ? null : console_(log);
}
