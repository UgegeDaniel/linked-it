import { readFileSync } from 'node:fs';
import { GoogleAuth, JWT } from 'google-auth-library';

/** The few spreadsheet operations the store needs. Rows are arrays of cell strings; row 1 is the header. */
export interface SheetClient {
  /** Every tab's title. */
  tabs(): Promise<string[]>;
  addTab(title: string, header: string[]): Promise<void>;
  /** All rows, header first. Missing trailing cells are ''. */
  read(tab: string): Promise<string[][]>;
  /**
   * Writes each block of rows starting at its row (counted from 1, the header), in one request that
   * succeeds or fails as a whole. Nothing is cleared: to blank a row, write empty cells over it.
   */
  write(tab: string, blocks: RowBlock[]): Promise<void>;
}

export interface RowBlock {
  row: number;
  rows: string[][];
}

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

function a1(tab: string, range = '') {
  return `'${tab.replace(/'/g, "''")}'${range ? `!${range}` : ''}`;
}

/** Talks to the Google Sheets API as a service account the sheet is shared with. */
export class GoogleSheetClient implements SheetClient {
  private auth: JWT | GoogleAuth;

  constructor(
    private readonly spreadsheetId: string,
    credentials: { keyFile?: string; json?: string },
  ) {
    // A JWT client from the service account key: google-auth-library deprecates GoogleAuth's keyFile and credentials options.
    const json = credentials.json ?? (credentials.keyFile ? readFileSync(credentials.keyFile, 'utf8') : undefined);
    if (json) {
      const key = JSON.parse(json) as { client_email: string; private_key: string };
      this.auth = new JWT({ email: key.client_email, key: key.private_key, scopes: [SCOPE] });
    } else {
      this.auth = new GoogleAuth({ scopes: [SCOPE] });
    }
  }

  private async call<T>(method: 'GET' | 'POST' | 'PUT', path: string, data?: unknown, params?: Record<string, string>): Promise<T> {
    const res = await this.auth.request<T>({ url: `${BASE}/${this.spreadsheetId}${path}`, method, data, params });
    return res.data;
  }

  async tabs() {
    const r = await this.call<{ sheets: { properties: { title: string } }[] }>('GET', '', undefined, { fields: 'sheets.properties.title' });
    return r.sheets.map((s) => s.properties.title);
  }

  async addTab(title: string, header: string[]) {
    await this.call('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } }] });
    await this.write(title, [{ row: 1, rows: [header] }]);
  }

  async read(tab: string) {
    const r = await this.call<{ values?: string[][] }>('GET', `/values/${encodeURIComponent(a1(tab))}`, undefined, {
      valueRenderOption: 'FORMATTED_VALUE',
    });
    const rows = r.values ?? [];
    const width = rows[0]?.length ?? 0;
    return rows.map((row) => Array.from({ length: Math.max(width, row.length) }, (_, i) => row[i] ?? ''));
  }

  async write(tab: string, blocks: RowBlock[]) {
    if (!blocks.length) return;
    await this.call('POST', '/values:batchUpdate', {
      valueInputOption: 'RAW',
      data: blocks.map((b) => ({ range: a1(tab, `A${b.row}`), values: b.rows })),
    });
  }

  /** Adds rows after the last row of a tab, growing the tab as needed. Used by one-off imports, not the store. */
  async append(tab: string, rows: string[][]) {
    if (!rows.length) return;
    await this.call('POST', `/values/${encodeURIComponent(a1(tab, 'A1'))}:append`, { values: rows }, { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' });
  }
}

/** A spreadsheet held in memory, for tests and for running without Google. */
export class MemorySheetClient implements SheetClient {
  readonly data = new Map<string, string[][]>();
  writes = 0;
  failNext = 0;

  constructor(initial: Record<string, string[][]> = {}) {
    for (const [tab, rows] of Object.entries(initial)) this.data.set(tab, rows.map((r) => [...r]));
  }

  private maybeFail() {
    this.writes += 1;
    if (this.failNext > 0) {
      this.failNext -= 1;
      throw new Error('simulated Google error');
    }
  }

  async tabs() {
    return [...this.data.keys()];
  }
  async addTab(title: string, header: string[]) {
    this.maybeFail();
    this.data.set(title, [[...header]]);
  }
  async read(tab: string) {
    const rows = this.data.get(tab);
    if (!rows) throw new Error(`No tab named ${tab}`);
    return rows.map((r) => [...r]);
  }
  async write(tab: string, blocks: RowBlock[]) {
    this.maybeFail();
    const t = this.data.get(tab)!;
    for (const b of blocks) {
      b.rows.forEach((r, k) => {
        while (t.length < b.row - 1 + k) t.push([]);
        t[b.row - 1 + k] = [...r];
      });
    }
  }
}
