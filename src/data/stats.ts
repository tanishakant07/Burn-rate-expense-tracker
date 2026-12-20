import { CATEGORY_MAP, type CategoryId } from '@/lib/categories';
import { dailyBudget, monthlyPool } from '@/lib/budget';
import { dayKey, daysInMonth } from '@/lib/format';
import { txnsBetween, type Txn } from './db';
import type { Settings } from './settings';

export const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export const startOfMonth = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), 1).getTime();
export const startOfNextMonth = (d = new Date()) => new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();

/** Debits that count against the daily budget. */
export const counts = (t: Txn) => t.type === 'debit' && !t.excluded;

export const sum = (xs: Txn[]) => xs.reduce((a, t) => a + t.amount, 0);

export type CatTotal = { id: CategoryId; label: string; emoji: string; color: string; total: number; count: number };

export function byCategory(txns: Txn[]): CatTotal[] {
  const m = new Map<CategoryId, CatTotal>();
  for (const t of txns) {
    if (t.type !== 'debit') continue;
    const c = CATEGORY_MAP[t.category] ?? CATEGORY_MAP.other;
    const cur = m.get(c.id) ?? { ...c, total: 0, count: 0 };
    cur.total += t.amount;
    cur.count += 1;
    m.set(c.id, cur);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

export function byMerchant(txns: Txn[], limit = 6) {
  const m = new Map<string, { name: string; total: number; count: number; category: CategoryId }>();
  for (const t of txns) {
    if (t.type !== 'debit') continue;
    const k = t.merchant.toLowerCase();
    const cur = m.get(k) ?? { name: t.merchant, total: 0, count: 0, category: t.category };
    cur.total += t.amount;
    cur.count += 1;
    m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => b.total - a.total).slice(0, limit);
}

export type TodayStats = {
  budget: number;
  spent: number;
  left: number;
  txns: Txn[];
  topCategory?: CatTotal;
  monthSpent: number;
  monthPool: number;
  monthIncome: number;
  daysLeft: number;
};

export function todayStats(s: Settings, now = new Date()): TodayStats {
  const from = startOfDay(now);
  const txns = txnsBetween(from, from + 86400000);
  const month = txnsBetween(startOfMonth(now), startOfNextMonth(now));
  const spent = sum(txns.filter(counts));
  const budget = dailyBudget(s, now);
  return {
    budget,
    spent,
    left: budget - spent,
    txns,
    topCategory: byCategory(txns.filter(counts))[0],
    monthSpent: sum(month.filter(counts)),
    monthPool: monthlyPool(s),
    monthIncome: sum(month.filter((t) => t.type === 'credit')),
    daysLeft: daysInMonth(now) - now.getDate() + 1,
  };
}

export type DayBar = { key: string; day: number; spent: number; future: boolean };

export function monthStats(s: Settings, monthStart: Date, now = new Date()) {
  const txns = txnsBetween(startOfMonth(monthStart), startOfNextMonth(monthStart));
  const counted = txns.filter(counts);
  const dim = daysInMonth(monthStart);
  const perDay = new Map<string, number>();
  for (const t of counted) perDay.set(dayKey(t.ts), (perDay.get(dayKey(t.ts)) ?? 0) + t.amount);
  const days: DayBar[] = [];
  for (let d = 1; d <= dim; d++) {
    const date = new Date(monthStart.getFullYear(), monthStart.getMonth(), d);
    const key = dayKey(date);
    days.push({ key, day: d, spent: perDay.get(key) ?? 0, future: date.getTime() > now.getTime() });
  }
  const pastDays = days.filter((d) => !d.future);
  const budget = dailyBudget(s, monthStart);
  return {
    txns,
    days,
    budget,
    spent: sum(counted),
    allDebits: sum(txns.filter((t) => t.type === 'debit')),
    excluded: sum(txns.filter((t) => t.type === 'debit' && t.excluded)),
    income: sum(txns.filter((t) => t.type === 'credit')),
    categories: byCategory(counted),
    merchants: byMerchant(counted),
    overDays: pastDays.filter((d) => d.spent > budget).length,
    underDays: pastDays.filter((d) => d.spent <= budget).length,
    subscriptions: counted.filter((t) => t.category === 'subscriptions'),
    randomUpi: sum(counted.filter((t) => t.category === 'upi')),
    pool: monthlyPool(s),
  };
}
