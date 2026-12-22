import { parseSms, type ParseOptions, type ParsedTxn } from '@/lib/parser';
import { dayKey } from '@/lib/format';
import { insertTxn, getTxn, type Source, type Txn } from '@/data/db';

export type IngestResult =
  | { status: 'added'; txn: Txn }
  | { status: 'duplicate'; parsed: ParsedTxn }
  | { status: 'ignored' };

/** Parse one bank SMS and store it. Safe to call repeatedly with the same message. */
export function ingestSms(body: string, sender: string, ts: number, source: Source, opts: ParseOptions = {}): IngestResult {
  const parsed = parseSms(body, sender, dayKey(ts), opts);
  if (!parsed) return { status: 'ignored' };
  const id = insertTxn({
    amount: parsed.amount,
    type: parsed.type,
    merchant: parsed.merchant,
    category: parsed.category,
    account: parsed.account,
    bank: parsed.bank,
    source,
    raw: body,
    hash: parsed.hash,
    ts,
  });
  if (id == null) return { status: 'duplicate', parsed };
  return { status: 'added', txn: getTxn(id)! };
}

/** Pasted text may hold several SMS separated by blank lines. */
export function ingestMany(text: string, source: Source): { added: Txn[]; duplicates: number; ignored: number } {
  const chunks = text
    .split(/\n\s*\n/)
    .map((c) => c.trim())
    .filter(Boolean);
  const out = { added: [] as Txn[], duplicates: 0, ignored: 0 };
  const now = Date.now();
  for (const c of chunks) {
    const r = ingestSms(c, '', now, source, { from: 'paste' });
    if (r.status === 'added') out.added.push(r.txn);
    else if (r.status === 'duplicate') out.duplicates++;
    else out.ignored++;
  }
  return out;
}
