/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSms } from './parser.ts';

type Case = [string, string, Partial<{ amount: number; type: string; merchant: RegExp; category: string; account: string; bank: string }> | null];

const cases: Case[] = [
  [
    'VM-HDFCBK',
    'Sent Rs.250.00\nFrom HDFC Bank A/C *1234\nTo STARBUCKS COFFEE\nOn 20/12/26\nRef 634512345678\nNot You?\nCall 18002586161/SMS BLOCK UPI to 7308080808',
    { amount: 250, type: 'debit', merchant: /starbucks/i, category: 'food', account: '1234', bank: 'HDFC' },
  ],
  [
    'AD-ICICIT',
    'ICICI Bank Acct XX123 debited for Rs 600.00 on 20-Dec-26; BLINKIT credited. UPI:634512345678. Call 18002662 for dispute. SMS BLOCK 123 to 9215676766.',
    { amount: 600, type: 'debit', merchant: /blinkit/i, category: 'groceries', bank: 'ICICI' },
  ],
  [
    'JD-SBIUPI',
    'Dear UPI user A/C X4321 debited by 500.0 on date 20Dec26 trf to SWIGGY Refno 634512345678. If not u? call 1800111109. -SBI',
    { amount: 500, type: 'debit', merchant: /^swiggy$/i, category: 'food', account: '4321', bank: 'SBI' },
  ],
  [
    'AX-AXISBK',
    'INR 400.00 debited\nA/c no. XX5678\n20-12-26, 10:12:11\nUPI/P2M/634512345678/ZEPTO MARKETPLACE\nNot you? SMS BLOCKUPI Cust ID to 919951860002\nAxis Bank',
    { amount: 400, type: 'debit', merchant: /zepto/i, category: 'groceries', bank: 'Axis' },
  ],
  [
    'VK-HDFCBK',
    'Rs.1,299.00 spent on HDFC Bank Card x9876 at AMAZON PAY INDIA on 2026-12-20:14:02:11 Avl bal: Rs.45,000.00 Not you? Call 18002586161',
    { amount: 1299, type: 'debit', merchant: /amazon/i, category: 'shopping', account: '9876' },
  ],
  [
    'BZ-ICICIB',
    'INR 649.00 spent using ICICI Bank Card XX4455 on 20-Dec-26 on NETFLIX. Avl Limit: INR 1,23,456.00. If not you, call 1800 2662/SMS BLOCK 4455 to 9215676766',
    { amount: 649, type: 'debit', merchant: /netflix/i, category: 'subscriptions' },
  ],
  [
    'VM-KOTAKB',
    'Sent Rs.150.00 from Kotak Bank AC X1111 to rahul.sharma@okaxis on 20-12-26.UPI Ref 634512345678. Not you, https://kotak.com/KBANKT/Fraud',
    { amount: 150, type: 'debit', category: 'upi', bank: 'Kotak' },
  ],
  [
    'VM-HDFCBK',
    'Rs. 1,00,000.00 credited to HDFC Bank A/c XX1234 on 01-12-26 by NEFT-SALARY ACME TECH PVT LTD-DEC26 (Avl Bal: Rs 1,25,000.00)',
    { amount: 100000, type: 'credit', category: 'income' },
  ],
  [
    'JM-SBIINB',
    'Your A/C XXXXX4321 has a debit by transfer of Rs 20,000.00 on 05/12/26. Avl Bal Rs 80,000.00.-SBI',
    { amount: 20000, type: 'debit' },
  ],
  [
    'AX-SBIATM',
    'Dear Customer, Rs.2000 withdrawn at SBI ATM S1BW000123 from A/c X4321 on 20Dec26 Txn#1234 Avl Bal Rs.78000.00 -SBI',
    { amount: 2000, type: 'debit', category: 'cash' },
  ],
  ['VM-HDFCBK', 'Your OTP for transaction of Rs 500 at AMAZON is 123456. Do not share.', null],
  ['VM-HDFCBK', 'Rs 5,000 will be debited from your account on 05-01-27 towards SIP mandate.', null],
  ['AD-ICICIB', 'Your ICICI Credit Card XX1234 statement: Total due Rs 12,345, Minimum due Rs 620 by 05-Jan.', null],
  ['VM-PAYTMB', 'Rahul has requested Rs 300 from you on Paytm. Pay now: https://p.paytm.me/xyz', null],
  ['+919876543210', 'Bro sent Rs 500 to you for dinner', null],
  ['VK-AIRTEL', 'Congratulations! You are pre-approved for a loan of up to Rs 5,00,000. Apply now.', null],
];

for (const [sender, body, want] of cases) {
  test(`${sender}: ${body.slice(0, 50)}`, () => {
    const got = parseSms(body, sender, '2026-12-20');
    if (want === null) {
      assert.equal(got, null, `expected ignore, got ${JSON.stringify(got)}`);
      return;
    }
    if (!got) return assert.fail("expected a transaction");
    if (want.amount !== undefined) assert.equal(got.amount, want.amount);
    if (want.type) assert.equal(got.type, want.type);
    if (want.merchant) assert.match(got.merchant, want.merchant);
    if (want.category) assert.equal(got.category, want.category, `merchant=${got.merchant}`);
    if (want.account) assert.equal(got.account, want.account);
    if (want.bank) assert.equal(got.bank, want.bank);
  });
}

test('same body on the same day hashes the same, different day differs', () => {
  const b = 'Sent Rs.250.00 From HDFC Bank A/C *1234 To BLINKIT On 20/12/26 Ref 1';
  assert.equal(parseSms(b, 'VM-HDFCBK', 'd1')!.hash, parseSms(b, 'VM-HDFCBK', 'd1')!.hash);
  assert.notEqual(parseSms(b, 'VM-HDFCBK', 'd1')!.hash, parseSms(b, 'VM-HDFCBK', 'd2')!.hash);
});

// Notifications from UPI apps (PhonePe, Google Pay, Paytm…) – title and text joined with ". "
type NCase = [string, string, Partial<{ amount: number; type: string; merchant: RegExp; category: string }> | null];
const upiNotifs: NCase[] = [
  ['PhonePe', 'Payment Successful. ₹250 paid to Starbucks Coffee', { amount: 250, type: 'debit', merchant: /starbucks/i, category: 'food' }],
  ['PhonePe', 'Paid ₹600 to Blinkit successfully', { amount: 600, type: 'debit', merchant: /^blinkit$/i, category: 'groceries' }],
  ['Google Pay', 'You paid ₹120.00 to Chai Point', { amount: 120, type: 'debit', merchant: /chai point/i }],
  ['Google Pay', 'Rahul Sharma paid you ₹500. Received ₹500 from Rahul Sharma', { amount: 500, type: 'credit' }],
  ['Paytm', 'Sent ₹1,499 to Myntra Designs', { amount: 1499, type: 'debit', category: 'shopping' }],
  ['PhonePe', 'Rahul has requested ₹200 from you. Pay now', null],
  ['PhonePe', 'Get ₹50 cashback on your next recharge! Use code FLAT50', null],
];
for (const [app, text, want] of upiNotifs) {
  test(`notification ${app}: ${text.slice(0, 40)}`, () => {
    const got = parseSms(text, app, '2026-12-20');
    if (want === null) return assert.equal(got, null, JSON.stringify(got));
    if (!got) return assert.fail('expected a transaction');
    if (want.amount !== undefined) assert.equal(got.amount, want.amount);
    if (want.type) assert.equal(got.type, want.type);
    if (want.merchant) assert.match(got.merchant, want.merchant);
    if (want.category) assert.equal(got.category, want.category, `merchant=${got.merchant}`);
  });
}

test('chat-app notifications need a bank signal', () => {
  const opts = { requireBankSignal: true };
  // A friend texting about money in Google Messages: ignored.
  assert.equal(parseSms('Bro I sent Rs 500 to you for dinner yesterday', 'Rahul', 'd', opts), null);
  // An RCS bank alert shown by Google Messages: kept.
  const rcs = parseSms('Sent Rs.250.00 From HDFC Bank A/C *1234 To STARBUCKS On 20/12/26 Ref 634512345678', 'HDFC Bank', 'd', opts);
  assert.equal(rcs?.amount, 250);
  const icici = parseSms('INR 600.00 spent using ICICI Bank Card XX4455 on 20-Dec-26 on BLINKIT.', 'ICICI Bank', 'd', opts);
  assert.equal(icici?.amount, 600);
});
