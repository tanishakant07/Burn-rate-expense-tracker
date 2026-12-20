/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyBudget, verdict, catchUpDaily } from './budget.ts';
import { inr, inrShort } from './format.ts';

test('1 lakh in a 30-day month is ₹3,333 a day', () => {
  const d = dailyBudget({ income: 100000, fixed: 0, savings: 0 }, new Date(2026, 10, 15)); // November
  assert.equal(Math.round(d), 3333);
});

test('fixed costs and savings come off the top', () => {
  const d = dailyBudget({ income: 100000, fixed: 25000, savings: 15000 }, new Date(2026, 10, 1));
  assert.equal(Math.round(d), 2000);
});

test('catch-up budget spreads what is left over remaining days', () => {
  // 30-day month, 15th: 16 days left incl. today, 60,000 spent of 1,00,000
  const d = catchUpDaily({ income: 100000, fixed: 0, savings: 0 }, 60000, new Date(2026, 10, 15));
  assert.equal(Math.round(d), 2500);
});

test('indian number formatting', () => {
  assert.equal(inr(100000), '₹1,00,000');
  assert.equal(inr(3333.33), '₹3,333');
  assert.equal(inr(1234567), '₹12,34,567');
  assert.equal(inr(999), '₹999');
  assert.equal(inr(-250), '−₹250');
  assert.equal(inrShort(125000), '₹1.3L');
  assert.equal(inrShort(4200), '₹4.2k');
});

test('the 4,200 vs 3,333 night roast', () => {
  const v = verdict(4200, 3333);
  assert.equal(v.mood, 'over');
  assert.match(v.title, /Over by ₹867/);
  assert.match(v.line, /bad decisions/);
});
