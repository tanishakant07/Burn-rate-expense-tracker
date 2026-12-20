import * as SQLite from 'expo-sqlite';
import type { CategoryId } from '@/lib/categories.ts';
import type { TxnType } from '@/lib/parser.ts';

export type Source = 'sms' | 'notif' | 'manual' | 'shortcut' | 'paste';

export type Txn = {
  id: number;
  amount: number;
  type: TxnType;
  merchant: string;
  category: CategoryId;
  note: string;
  account: string | null;
  bank: string | null;
  source: Source;
  raw: string | null;
  hash: string | null;
  ts: number;
  excluded: number; // 1 = not counted in the daily budget
};

export type NewTxn = Omit<Txn, 'id' | 'excluded' | 'note'> & { note?: string; excluded?: number };

const db = SQLite.openDatabaseSync('paisa.db');

db.execSync(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS txns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  amount REAL NOT NULL,
  type TEXT NOT NULL,
  merchant TEXT NOT NULL,
  category TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  account TEXT,
  bank TEXT,
  source TEXT NOT NULL,
  raw TEXT,
  hash TEXT UNIQUE,
  ts INTEGER NOT NULL,
  excluded INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS txns_ts ON txns(ts);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS merchant_rules (merchant TEXT PRIMARY KEY, category TEXT NOT NULL, excluded INTEGER NOT NULL DEFAULT 0);
`);

// ---------- key/value settings ----------
export function getKV<T>(k: string, fallback: T): T {
  const row = db.getFirstSync<{ v: string }>('SELECT v FROM kv WHERE k = ?', k);
  if (!row) return fallback;
  try {
    return JSON.parse(row.v) as T;
  } catch {
    return fallback;
  }
}

export function setKV(k: string, v: unknown) {
  db.runSync('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, JSON.stringify(v));
}

// ---------- transactions ----------
const norm = (m: string) => m.trim().toLowerCase();

export function ruleFor(merchant: string): { category: CategoryId; excluded: number } | null {
  return db.getFirstSync<{ category: CategoryId; excluded: number }>(
    'SELECT category, excluded FROM merchant_rules WHERE merchant = ?',
    norm(merchant),
  );
}

export function saveRule(merchant: string, category: CategoryId, excluded: number) {
  db.runSync(
    'INSERT INTO merchant_rules (merchant, category, excluded) VALUES (?, ?, ?) ON CONFLICT(merchant) DO UPDATE SET category = excluded.category, excluded = excluded.excluded',
    norm(merchant),
    category,
    excluded,
  );
}

/**
 * Very likely the same payment reported twice: bank SMS + PhonePe/Google Messages notification,
 * or SMS + forwarded copy. Sources name the merchant differently ("STARBUCKS" vs "Starbucks Coffee"),
 * so match on amount and direction within 5 minutes.
 */
function nearDuplicate(t: NewTxn): boolean {
  const row = db.getFirstSync<{ id: number }>(
    `SELECT id FROM txns WHERE source != 'manual' AND amount = ? AND type = ? AND (
       ABS(ts - ?) < 300000
       -- The exact same message text again within 3 days: an SMS and its notification copy stamped with
       -- different clocks, or an old notification re-posted. Bank texts carry a ref/date, so real repeats don't match.
       OR (raw = ? AND ABS(ts - ?) < 259200000)
     ) LIMIT 1`,
    t.amount,
    t.type,
    t.ts,
    t.raw ?? '',
    t.ts,
  );
  return !!row;
}

/** Returns the new id, or null when it was a duplicate. */
export function insertTxn(t: NewTxn): number | null {
  if (t.hash && db.getFirstSync('SELECT id FROM txns WHERE hash = ?', t.hash)) return null;
  if (t.source !== 'manual' && nearDuplicate(t)) return null;
  const rule = ruleFor(t.merchant);
  const category = rule?.category ?? t.category;
  const autoExcluded = t.type === 'debit' && (category === 'rent' || category === 'invest') ? 1 : 0;
  const excluded = t.excluded ?? rule?.excluded ?? autoExcluded;
  const res = db.runSync(
    `INSERT INTO txns (amount, type, merchant, category, note, account, bank, source, raw, hash, ts, excluded)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    t.amount,
    t.type,
    t.merchant,
    category,
    t.note ?? '',
    t.account,
    t.bank,
    t.source,
    t.raw,
    t.hash,
    t.ts,
    excluded,
  );
  return res.lastInsertRowId;
}

export function updateTxn(id: number, patch: Partial<Omit<Txn, 'id'>>) {
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  db.runSync(`UPDATE txns SET ${sets} WHERE id = ?`, ...keys.map((k) => patch[k] as SQLite.SQLiteBindValue), id);
}

export function deleteTxn(id: number) {
  db.runSync('DELETE FROM txns WHERE id = ?', id);
}

export function getTxn(id: number): Txn | null {
  return db.getFirstSync<Txn>('SELECT * FROM txns WHERE id = ?', id);
}

export function txnsBetween(from: number, to: number): Txn[] {
  return db.getAllSync<Txn>('SELECT * FROM txns WHERE ts >= ? AND ts < ? ORDER BY ts DESC', from, to);
}

export function allTxns(): Txn[] {
  return db.getAllSync<Txn>('SELECT * FROM txns ORDER BY ts DESC');
}

export function wipeAll() {
  db.execSync('DELETE FROM txns; DELETE FROM merchant_rules; DELETE FROM kv;');
}
