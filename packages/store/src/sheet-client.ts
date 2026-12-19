import { GoogleAuth } from 'google-auth-library';

/** The few spreadsheet operations the store needs. Rows are arrays of cell strings; row 1 is the header. */
export interface SheetClient {
  /** Every tab's title. */
  tabs(): Promise<string[]>;
  addTab(title: string, header: string[]): Promise<void>;
  /** All rows, header first. Missing trailing cells are ''. */
  read(tab: string): Promise<string[][]>;
  append(tab: string, rows: string[][]): Promise<void>;
  /** Overwrites one row; `row` counts from 1 (the header). */
  update(tab: string, row: number, values: string[]): Promise<void>;
  /** Replaces everything below the header. */
  replaceBody(tab: string, rows: string[][]): Promise<void>;
}

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

function a1(tab: string, range = '') {
  return `'${tab.replace(/'/g, "''")}'${range ? `!${range}` : ''}`;
}

/** Talks to the Google Sheets API as a service account the sheet is shared with. */
export class GoogleSheetClient implements SheetClient {
  private auth: GoogleAuth;

  constructor(
    private readonly spreadsheetId: string,
    credentials: { keyFile?: string; json?: string },
  ) {
    this.auth = new GoogleAuth({
      scopes: [SCOPE],
      ...(credentials.json ? { credentials: JSON.parse(credentials.json) } : { keyFile: credentials.keyFile }),
    });
  }

  private async call<T>(method: 'GET' | 'POST' | 'PUT', path: string, data?: unknown, params?: Record<string, string>): Promise<T> {
    const client = await this.auth.getClient();
    const res = await client.request<T>({ url: `${BASE}/${this.spreadsheetId}${path}`, method, data, params });
    return res.data;
  }

  async tabs() {
    const r = await this.call<{ sheets: { properties: { title: string } }[] }>('GET', '', undefined, { fields: 'sheets.properties.title' });
    return r.sheets.map((s) => s.properties.title);
  }

  async addTab(title: string, header: string[]) {
    await this.call('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } }] });
    await this.update(title, 1, header);
  }

  async read(tab: string) {
    const r = await this.call<{ values?: string[][] }>('GET', `/values/${encodeURIComponent(a1(tab))}`, undefined, {
      valueRenderOption: 'FORMATTED_VALUE',
    });
    const rows = r.values ?? [];
    const width = rows[0]?.length ?? 0;
    return rows.map((row) => Array.from({ length: Math.max(width, row.length) }, (_, i) => row[i] ?? ''));
  }

  async append(tab: string, rows: string[][]) {
    await this.call('POST', `/values/${encodeURIComponent(a1(tab, 'A1'))}:append`, { values: rows }, {
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
    });
  }

  async update(tab: string, row: number, values: string[]) {
    await this.call('PUT', `/values/${encodeURIComponent(a1(tab, `A${row}`))}`, { values: [values] }, { valueInputOption: 'RAW' });
  }

  async replaceBody(tab: string, rows: string[][]) {
    await this.call('POST', `/values/${encodeURIComponent(a1(tab, 'A2:ZZ'))}:clear`, {});
    if (rows.length) {
      await this.call('PUT', `/values/${encodeURIComponent(a1(tab, 'A2'))}`, { values: rows }, { valueInputOption: 'RAW' });
    }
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
  async append(tab: string, rows: string[][]) {
    this.maybeFail();
    this.data.get(tab)!.push(...rows.map((r) => [...r]));
  }
  async update(tab: string, row: number, values: string[]) {
    this.maybeFail();
    this.data.get(tab)![row - 1] = [...values];
  }
  async replaceBody(tab: string, rows: string[][]) {
    this.maybeFail();
    const t = this.data.get(tab)!;
    this.data.set(tab, [t[0]!, ...rows.map((r) => [...r])]);
  }
}
