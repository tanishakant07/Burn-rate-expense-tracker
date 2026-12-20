export type CategoryId =
  | 'food'
  | 'groceries'
  | 'shopping'
  | 'subscriptions'
  | 'transport'
  | 'bills'
  | 'entertainment'
  | 'health'
  | 'rent'
  | 'upi'
  | 'cash'
  | 'invest'
  | 'income'
  | 'other';

export type Category = { id: CategoryId; label: string; emoji: string; color: string };

export const CATEGORIES: Category[] = [
  { id: 'food', label: 'Food & Cafés', emoji: '🍔', color: '#FF8A3D' },
  { id: 'groceries', label: 'Quick commerce', emoji: '🛒', color: '#C6F432' },
  { id: 'shopping', label: 'Shopping', emoji: '🛍️', color: '#FF5DA2' },
  { id: 'subscriptions', label: 'Subscriptions', emoji: '📺', color: '#9B7BFF' },
  { id: 'transport', label: 'Travel & Fuel', emoji: '🛺', color: '#3DD6FF' },
  { id: 'bills', label: 'Bills & Recharge', emoji: '💡', color: '#FFD23D' },
  { id: 'entertainment', label: 'Fun', emoji: '🎬', color: '#FF5D5D' },
  { id: 'health', label: 'Health', emoji: '💊', color: '#4DE3A1' },
  { id: 'rent', label: 'Rent & EMI', emoji: '🏠', color: '#B0B6C3' },
  { id: 'upi', label: 'Random UPI', emoji: '📲', color: '#6E8BFF' },
  { id: 'cash', label: 'ATM / Cash', emoji: '🏧', color: '#A3A3A3' },
  { id: 'invest', label: 'Investments', emoji: '📈', color: '#2EC4B6' },
  { id: 'income', label: 'Money in', emoji: '💰', color: '#C6F432' },
  { id: 'other', label: 'Other', emoji: '🧾', color: '#7C8291' },
];

export const CATEGORY_MAP: Record<CategoryId, Category> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<CategoryId, Category>;

// Keywords are matched against a lower-cased "merchant + sms body" string.
const RULES: [CategoryId, string[]][] = [
  ['groceries', ['blinkit', 'zepto', 'instamart', 'bigbasket', 'bbnow', 'dmart', 'grofers', 'jiomart', 'dunzo', 'swiggy instamart', 'more retail', 'reliance fresh', 'spencer', 'natures basket', 'milkbasket', 'country delight', 'licious', 'freshtohome']],
  ['food', ['swiggy', 'zomato', 'starbucks', 'coffee', 'cafe', 'café', 'chai', 'third wave', 'blue tokai', 'mcdonald', 'kfc', 'domino', 'pizza', 'burger', 'subway', 'haldiram', 'restaurant', 'eatclub', 'box8', 'faasos', 'behrouz', 'chaayos', 'barista', 'dunkin', 'baskin', 'bakery', 'eats', 'kitchen', 'dhaba', 'biryani', 'magicpin']],
  ['subscriptions', ['netflix', 'spotify', 'hotstar', 'jiohotstar', 'jiocinema', 'prime video', 'primevideo', 'amazon prime', 'youtube', 'google play', 'googleplay', 'apple.com', 'itunes', 'apple services', 'sonyliv', 'zee5', 'audible', 'chatgpt', 'openai', 'anthropic', 'claude', 'notion', 'linkedin premium', 'icloud', 'adobe', 'canva', 'microsoft', 'cult.fit', 'cultfit', 'zomato gold', 'swiggy one']],
  ['shopping', ['amazon', 'amzn', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'tata cliq', 'tatacliq', 'decathlon', 'ikea', 'croma', 'reliance digital', 'lenskart', 'h&m', 'zara', 'uniqlo', 'westside', 'lifestyle', 'pantaloons', 'snitch', 'bewakoof', 'boat', 'firstcry', 'pepperfry', 'urban ladder', 'shoppers stop']],
  ['transport', ['uber', 'ola', 'rapido', 'irctc', 'redbus', 'makemytrip', 'goibibo', 'indigo', 'air india', 'akasa', 'spicejet', 'vistara', 'metro', 'fastag', 'petrol', 'fuel', 'hpcl', 'bpcl', 'iocl', 'indian oil', 'shell', 'parking', 'namma yatri', 'blu smart', 'blusmart', 'cleartrip', 'ixigo', 'yulu']],
  ['bills', ['airtel', 'jio', 'vodafone', ' vi ', 'vi postpaid', 'bsnl', 'electricity', 'bescom', 'tata power', 'adani electricity', 'msedcl', 'bses', 'tneb', 'water bill', 'gas bill', 'indane', 'bharat gas', 'hp gas', 'broadband', 'act fibernet', 'hathway', 'recharge', 'dth', 'tata play', 'billdesk', 'bill payment', 'credit card bill', 'cred club', 'cred ']],
  ['entertainment', ['bookmyshow', 'pvr', 'inox', 'cinepolis', 'district', 'paytm insider', 'steam', 'playstation', 'xbox', 'dream11', 'mpl', 'smaaash', 'timezone']],
  ['health', ['apollo', 'pharmeasy', 'netmeds', 'tata 1mg', '1mg', 'medplus', 'practo', 'hospital', 'clinic', 'pharmacy', 'chemist', 'diagnostic', 'lab', 'healthians', 'cure.fit', 'gym']],
  ['rent', [' emi', 'emi ', 'loan', 'rent', 'nach', 'ach d', 'bajaj fin', 'home credit', 'nobroker', 'housing.com', 'maintenance']],
  ['invest', ['zerodha', 'groww', 'upstox', 'kuvera', 'coin by', 'mutual fund', ' sip', 'sip ', 'indmoney', 'smallcase', 'nps', 'ppf', 'angel one', 'dhan', 'etmoney', 'paytm money', 'icclzerodha', 'bse ltd', 'nse clearing']],
  ['cash', ['atm', 'cash withdrawal', 'withdrawn at', 'cash wdl', 'nfs']],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whole-word matching so "ola" doesn't fire on "Kolkata" and "rent" not on "current".
const COMPILED: [CategoryId, RegExp][] = RULES.map(([id, words]) => [
  id,
  new RegExp(`(?<![a-z0-9])(?:${words.map((w) => escape(w.trim())).join('|')})(?![a-z])`, 'i'),
]);

// Bank SMS bodies often say things like "convert to EMI" or "loan offer", so the
// whole-body fallback skips categories that are too easy to trigger by accident.
const BODY_SKIP: CategoryId[] = ['rent', 'bills', 'invest', 'health'];

export function categorize(merchant: string, body = '', isPersonTransfer = false): CategoryId {
  for (const [id, re] of COMPILED) {
    if (re.test(merchant)) return id;
  }
  if (isPersonTransfer) return 'upi';
  for (const [id, re] of COMPILED) {
    if (!BODY_SKIP.includes(id) && re.test(body)) return id;
  }
  if (isPersonTransfer) return 'upi';
  if (/\bupi\b|vpa|@\w+/i.test(body)) return 'upi';
  return 'other';
}
