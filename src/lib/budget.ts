import { daysInMonth, inr } from './format.ts';

export type BudgetSettings = {
  income: number; // monthly take-home
  fixed: number; // rent, EMIs, SIPs – money that is already spoken for
  savings: number; // what you want left over
};

/** Money you can "freely" spend this month. */
export function monthlyPool(s: BudgetSettings): number {
  return Math.max(0, s.income - s.fixed - s.savings);
}

/** The famous 1,00,000 / 30 = 3,333 number. */
export function dailyBudget(s: BudgetSettings, date = new Date()): number {
  return monthlyPool(s) / daysInMonth(date);
}

/**
 * What you can spend per day for the rest of the month if you want to land on budget,
 * given what is already gone (including today).
 */
export function catchUpDaily(s: BudgetSettings, spentThisMonthBeforeToday: number, date = new Date()): number {
  const left = monthlyPool(s) - spentThisMonthBeforeToday;
  const daysLeft = daysInMonth(date) - date.getDate() + 1;
  return Math.max(0, left / daysLeft);
}

export type Verdict = { emoji: string; title: string; line: string; mood: 'great' | 'ok' | 'close' | 'over' | 'disaster' };

export function verdict(spent: number, budget: number, topCategory?: string): Verdict {
  const diff = spent - budget;
  const top = topCategory ? ` Most of it went to ${topCategory}.` : '';
  if (budget <= 0) return { emoji: '🤷', title: 'No budget set', line: 'Set your monthly income to get a daily budget.', mood: 'ok' };
  if (spent === 0)
    return { emoji: '🧘', title: 'Zero spent', line: 'Not a single rupee. Who are you and what have you done with the real you?', mood: 'great' };
  const r = spent / budget;
  if (r < 0.5)
    return { emoji: '🏆', title: `${inr(budget - spent)} saved`, line: `Under half your budget. Your bank account just sent a thank-you note.${top}`, mood: 'great' };
  if (r < 0.9)
    return { emoji: '😌', title: `${inr(budget - spent)} left`, line: `Solid day. Your future self might actually retire.${top}`, mood: 'ok' };
  if (r <= 1)
    return { emoji: '😅', title: `${inr(budget - spent)} left`, line: `Cutting it close, but you survived.${top}`, mood: 'close' };
  if (r < 1.4)
    return { emoji: '🫠', title: `Over by ${inr(diff)}`, line: `Bro, you're literally working to fund your own bad decisions.${top}`, mood: 'over' };
  if (r < 2)
    return { emoji: '🔥', title: `Over by ${inr(diff)}`, line: `Swiggy's quarterly results thank you for your service.${top}`, mood: 'disaster' };
  return {
    emoji: '🚨',
    title: `${r.toFixed(1)}× your budget`,
    line: `You spent ${inr(spent)} against ${inr(budget)}. Even the Blinkit delivery guy is worried about you.${top}`,
    mood: 'disaster',
  };
}

export function morningMessage(budget: number): { title: string; body: string } {
  return {
    title: `☀️ Good morning! Today's budget: ${inr(budget)}`,
    body: 'Every coffee, Blinkit and Swiggy order comes out of this. Spend like you mean it.',
  };
}

export function nightMessage(spent: number, budget: number, topCategory?: string): { title: string; body: string } {
  const v = verdict(spent, budget, topCategory);
  return {
    title: `${v.emoji} Budget ${inr(budget)} · Spent ${inr(spent)}`,
    body: v.line,
  };
}
