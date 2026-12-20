import { categorize, type CategoryId } from './categories.ts';

export type TxnType = 'debit' | 'credit';

export type ParsedTxn = {
  amount: number;
  type: TxnType;
  merchant: string;
  category: CategoryId;
  account: string | null;
  bank: string | null;
  hash: string;
};

// Messages that mention money but are not a completed transaction.
const IGNORE = [
  /\botp\b/i,
  /one[\s-]?time[\s-]?password/i,
  /verification code/i,
  /\bwill be (?:debited|deducted|charged)/i,
  /\bis due\b|\bdue (?:date|on|by)\b|minimum (?:amount )?due|total (?:amount )?due/i,
  /has requested (?:money|rs|inr|₹)|requested (?:rs|inr|₹)|collect request/i,
  /\b(?:failed|declined|unsuccessful|reversed? due|could not be processed)\b/i,
  /pre-?approved|eligible for (?:a )?(?:loan|credit)|apply now|get (?:a )?loan|loan of up to|cashback offer|use code/i,
  /\bmandate\b.*\b(?:created|registered|set up)\b/i,
  /\bstatement\b.*\bgenerated\b/i,
  /\bamount .* blocked\b/i,
];

const DEBIT_WORDS =
  /\b(debited|debit(?:ed)? (?:of|for|by)|spent|sent|paid|payment of|withdrawn|withdrawal|purchase|purchased|deducted|txn of|transaction of|used (?:at|for|on)|transferred|dr\b)/i;
const CREDIT_WORDS = /\b(credited|received|deposited|refund(?:ed)?|reversal|cr\b|added to)/i;

const AMOUNT_RE = /(?:rs\.?|inr|₹|rupees)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;

const BANKS: [RegExp, string][] = [
  [/hdfc/i, 'HDFC'],
  [/icici/i, 'ICICI'],
  [/\bsbi|sbiinb|sbiupi|sbicrd|state bank/i, 'SBI'],
  [/axis/i, 'Axis'],
  [/kotak|kotakb/i, 'Kotak'],
  [/yes ?bank|yesbnk/i, 'Yes Bank'],
  [/idfc/i, 'IDFC First'],
  [/indus/i, 'IndusInd'],
  [/\bpnb|punjab national/i, 'PNB'],
  [/bank of baroda|bobank|\bbob\b/i, 'Bank of Baroda'],
  [/canara|canbnk/i, 'Canara'],
  [/union bank|unionb/i, 'Union Bank'],
  [/federal|fedbnk/i, 'Federal'],
  [/au bank|aubank|au small/i, 'AU'],
  [/rbl/i, 'RBL'],
  [/paytm|pytm/i, 'Paytm'],
  [/jupiter/i, 'Jupiter'],
  [/fi\.money|federal fi|\bfi\b/i, 'Fi'],
  [/slice/i, 'Slice'],
  [/onecard|one card/i, 'OneCard'],
  [/amex|american express/i, 'Amex'],
  [/standard chartered|stanchart|scbank/i, 'StanChart'],
  [/hsbc/i, 'HSBC'],
  [/citi/i, 'Citi'],
  [/indian bank|indbnk/i, 'Indian Bank'],
  [/bank of india|boiind/i, 'Bank of India'],
];

export function hashText(s: string): string {
  // djb2, enough to dedupe SMS bodies; not for security.
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function toNumber(s: string): number {
  return Number(s.replace(/,/g, ''));
}

function findAmount(text: string): number | null {
  // Walk every "Rs 123" and skip the ones that are clearly balances or limits.
  AMOUNT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = AMOUNT_RE.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
    if (/(bal(?:ance)?|avl|available|limit|outstanding|due)[\s:.-]*(?:is|of)?[\s:.-]*$/.test(before)) continue;
    const n = toNumber(m[1]);
    if (n > 0) return n;
  }
  // SBI style: "debited by 250.0" / "credited by 1000"
  const sbi = text.match(/(?:debited|credited)\s+(?:by|for|with)\s+([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (sbi) return toNumber(sbi[1]);
  return null;
}

function detectType(text: string): TxnType | null {
  // "Rahul paid you ₹500" (UPI apps) is money coming in, whatever verb it uses.
  if (/\b(?:paid|sent|transferred) you\b/i.test(text)) return 'credit';
  const d = text.search(DEBIT_WORDS);
  const c = text.search(CREDIT_WORDS);
  if (d === -1 && c === -1) return null;
  if (d === -1) return 'credit';
  if (c === -1) return 'debit';
  // ICICI writes "Acct XX1 debited for Rs 600; BLINKIT credited" – the first verb wins.
  return d < c ? 'debit' : 'credit';
}

const STOP = '(?=\\s+(?:on|via|using|ref|refno|ref no|upi|txn|transaction|avl|available|dated|for|from|at|w\\.e\\.f|is|has|not you|successful|successfully|done|completed|was)\\b|\\s*[.,;(¦]|\\s*$|\\s+\\d{2}[-/])';

const MERCHANT_PATTERNS: RegExp[] = [
  /UPI\/P2[MA]\/\d+\/([^/¦]+?)(?=\s*(?:¦|\/|not you|$))/i, // Axis / BoB: UPI/P2M/123456/ZEPTO
  /UPI[-/](?:\d+[-/])?([A-Za-z][^/¦-]{2,})[-/]/i, // UPI-123-SWIGGY-...
  new RegExp(`;\\s*([A-Za-z0-9 &'._*-]+?)\\s+credited`, 'i'), // ICICI "; BLINKIT credited"
  /trf to\s+([A-Za-z0-9 &'._*-]+?)\s+(?:Ref\w*|on)\b/i, // SBI "trf to STARBUCKS Refno"
  new RegExp(`\\bto\\s+VPA\\s+([\\w.\\-]+@[\\w.]+)`, 'i'),
  new RegExp(`\\bat\\s+([A-Za-z0-9][A-Za-z0-9 &'._*@-]{1,40}?)${STOP}`, 'i'),
  new RegExp(`\\b(?:to|towards|paid to|sent to)\\s+([A-Za-z0-9][A-Za-z0-9 &'._*@-]{1,40}?)${STOP}`, 'i'),
  new RegExp(`\\bon\\s+([A-Z][A-Z0-9 &'._*-]{2,30}?)${STOP}`), // "on AMAZON" (all caps only)
  /\bInfo:?\s*([A-Za-z0-9 *&._/-]{3,40})/i,
  new RegExp(`\\b(?:from|by)\\s+(?:VPA\\s+)?([A-Za-z0-9][A-Za-z0-9 &'._*@-]{1,40}?)${STOP}`, 'i'),
];

const JUNK_PREFIX = /^(?:a\/c|ac|acct|account|card|transfer|rs\b|inr\b|your|debit|credit)/i;
const JUNK_MERCHANT =
  /^(?:your|you|a\/?c|acct|account|card|the|rs|inr|bank|upi|imps|neft|rtgs|ac|xx|\*+|\d+|on|via|beneficiary|self|mobile|net ?banking)$/i;

function cleanMerchant(raw: string): string {
  let s = raw.trim();
  if (s.includes('@')) {
    // VPA: swiggy.stores@axisbank -> swiggy stores ; 9876543210@ybl -> UPI 9876…
    const local = s.split('@')[0];
    if (/^\d{6,}$/.test(local)) return `UPI ${local.slice(0, 4)}…`;
    s = local.replace(/[._-]+/g, ' ').replace(/\d{3,}/g, '');
  }
  s = s
    .replace(/^(?:neft|imps|rtgs|upi|nach|ach)[-/ ]+/i, '')
    .replace(/\b(?:upi|vpa)\b/gi, '')
    .replace(/[-/ ]+[a-z]{3}\d{2}$/i, '')
    .replace(/\b(?:pvt|private|ltd|limited|llp|india|technologies|retail|services|payments?)\b\.?/gi, '')
    .replace(/[*_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!s) return '';
  // Title-case shouty bank text: "BLINKIT COMMERCE" -> "Blinkit Commerce"
  if (s === s.toUpperCase() || s === s.toLowerCase()) s = s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return s.slice(0, 32);
}

function findMerchant(text: string): { name: string; person: boolean } {
  const person = /P2A|\bto\s+(?:mr|mrs|ms)\.?\s/i.test(text);
  for (const re of MERCHANT_PATTERNS) {
    const m = text.match(re);
    if (!m) continue;
    const cand = m[1].trim();
    if (JUNK_MERCHANT.test(cand) || JUNK_PREFIX.test(cand)) continue;
    const name = cleanMerchant(cand);
    if (name.length >= 2 && !JUNK_MERCHANT.test(name)) {
      // Personal VPAs (name@okaxis, 98xxxxxx@ybl) are "random UPI" unless the name is a known merchant,
      // which categorize() checks first anyway.
      const personalVpa = /@(?:ok\w+|ybl|ibl|axl|paytm|upi|apl|naviaxis|fam|jupiteraxis)$/i.test(cand);
      return { name, person: person || personalVpa };
    }
  }
  if (/\batm\b|cash withdrawal|withdrawn/i.test(text)) return { name: 'ATM withdrawal', person: false };
  if (/\bneft\b|\bimps\b|\brtgs\b/i.test(text)) return { name: 'Bank transfer', person: true };
  if (/\bupi\b/i.test(text)) return { name: 'UPI payment', person: true };
  return { name: 'Unknown', person: false };
}

function findAccount(text: string): string | null {
  const m = text.match(
    /(?:a\/c|acct|account|card|a\/c no\.?|ac)\s*(?:no\.?|number)?\s*(?:ending\s*(?:with|in)?)?\s*[:\s]*[xX*]*\s*(\d{3,6})\b/i,
  );
  return m ? m[1].slice(-4) : null;
}

function findBank(text: string, sender: string): string | null {
  for (const [re, name] of BANKS) if (re.test(sender)) return name;
  for (const [re, name] of BANKS) if (re.test(text)) return name;
  return null;
}

/** True when the sender is a phone number (personal SMS), not a bank short code. */
export function isPersonalSender(sender: string): boolean {
  return /^\+?\d{10,13}$/.test(sender.replace(/[\s-]/g, ''));
}

/**
 * Signs that a message really comes from a bank/UPI system and not a person:
 * masked account/card numbers, UPI/UTR references, balances, or a bank name.
 */
const BANK_SIGNAL =
  /\b(?:a\/c|acct|account|card|ending|upi ref|ref ?no|refno|utr|rrn|txn ?id|avl\.? bal|available balance|vpa)\b|\b[x*]{2,}\d{3,}|\bupi\/|\bbank\b/i;

export type ParseOptions = {
  /** For messages read from a chat app's notifications: drop anything without a bank signal. */
  requireBankSignal?: boolean;
};

export function parseSms(body: string, sender = '', dayKey = '', opts: ParseOptions = {}): ParsedTxn | null {
  // Keep line breaks as a visible separator so multi-line bank SMS don't run fields together.
  const text = body.replace(/\s*\n\s*/g, ' ¦ ').replace(/[ \t]+/g, ' ').trim();
  if (text.length < 15) return null;
  if (sender && isPersonalSender(sender)) return null;
  if (IGNORE.some((re) => re.test(text))) return null;
  if (opts.requireBankSignal && !BANK_SIGNAL.test(text) && !BANKS.some(([re]) => re.test(sender))) return null;

  const type = detectType(text);
  if (!type) return null;
  const amount = findAmount(text);
  if (!amount || amount > 1e8) return null;

  const { name, person } = findMerchant(text);
  const category: CategoryId = type === 'credit' ? 'income' : categorize(name, text, person);

  return {
    amount,
    type,
    merchant: name,
    category,
    account: findAccount(text),
    bank: findBank(text, sender),
    hash: hashText(`${text.replace(/[\s¦]+/g, ' ')}|${dayKey}`),
  };
}
