/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeSpam, parseSms } from './parser.ts';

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
    const got = parseSms(text, app, '2026-12-20', { from: 'app' });
    if (want === null) return assert.equal(got, null, JSON.stringify(got));
    if (!got) return assert.fail('expected a transaction');
    if (want.amount !== undefined) assert.equal(got.amount, want.amount);
    if (want.type) assert.equal(got.type, want.type);
    if (want.merchant) assert.match(got.merchant, want.merchant);
    if (want.category) assert.equal(got.category, want.category, `merchant=${got.merchant}`);
  });
}

test('chat-app notifications need a bank signal', () => {
  const opts = { from: 'chat' as const };
  // A friend texting about money in Google Messages: ignored.
  assert.equal(parseSms('Bro I sent Rs 500 to you for dinner yesterday', 'Rahul', 'd', opts), null);
  // An RCS bank alert shown by Google Messages: kept.
  const rcs = parseSms('Sent Rs.250.00 From HDFC Bank A/C *1234 To STARBUCKS On 20/12/26 Ref 634512345678', 'HDFC Bank', 'd', opts);
  assert.equal(rcs?.amount, 250);
  const icici = parseSms('INR 600.00 spent using ICICI Bank Card XX4455 on 20-Dec-26 on BLINKIT.', 'ICICI Bank', 'd', opts);
  assert.equal(icici?.amount, 600);
});

// ---------- spam, ads and points: must never count ----------
const spam: [string, string][] = [
  ['VM-HDFCBK', '500 Reward Points have been debited from your HDFC Bank Credit Card XX1234 towards redemption. Balance points: 1,200'],
  ['AX-AMEXIN', '2,000 Membership Rewards points debited from your account for a voucher worth Rs 500.'],
  ['JD-FLPKRT', '100 SuperCoins credited to your account! Use them on your next purchase.'],
  ['VM-DREAM11', 'Rs 50 bonus credited to your Dream11 wallet. Join a contest now!'],
  ['AD-SWIGGY', 'Payment of Rs 350 received for your order #12345. Enjoy your meal!'],
  ['VK-AIRTEL', 'Recharge of Rs 299 successful for 98XXXXXX10. Txn ID 1234567890. Validity 28 days.'],
  ['VM-MYNTRA-P', 'Rs 500 debited? No! Get Rs 500 off on your first purchase. Use code NEW500'],
  ['BZ-AJIOIN', 'Flat Rs 1000 off! Purchase now, sale ends tonight. T&C apply'],
  ['VM-PAYTMB', 'Congratulations! Rs 100 cashback credited. Shop now and win up to Rs 1000.'],
  ['VM-HDFCBK', 'Your SIP of Rs 5,000 is scheduled to be debited on 05-01-27 from A/c XX1234.'],
  ['AD-ICICIB', 'Reminder: Rs 2,499 will be auto-debited for your Netflix mandate on 25-Dec.'],
  ['VM-JIOPAY', 'Your Jio bill of Rs 399 has been paid successfully. Thank you!'],
];
for (const [sender, body] of spam) {
  test(`spam ignored: ${sender}: ${body.slice(0, 45)}`, () => {
    assert.equal(parseSms(body, sender, 'd'), null);
  });
}

test('a real alert with an offer tail still counts (it has an account number)', () => {
  const t = parseSms('Rs.2,499.00 spent on HDFC Bank Card x9876 at CROMA on 20-12-26. Convert to EMI, T&C apply. Not you? Call 18002586161', 'VM-HDFCBK', 'd');
  assert.equal(t?.amount, 2499);
});

test('earning reward points on a real card spend still counts', () => {
  const t = parseSms('INR 1,000.00 spent on ICICI Bank Card XX4455 at DMART on 20-Dec-26. 20 reward points earned.', 'AD-ICICIB', 'd');
  assert.equal(t?.amount, 1000);
});

test('unknown sender counts only with a masked account number', () => {
  assert.equal(parseSms('Rs 500 debited for your order. Thank you for shopping.', 'AD-SHOPCO', 'd'), null);
  assert.equal(parseSms('Rs 500 debited from A/c XX1234 to SHOPCO on 20-12-26. Ref 1234567890', 'AD-NEWBNK', 'd')?.amount, 500);
});

test('promotional DLT header is ignored even from a bank', () => {
  assert.equal(parseSms('Rs.250.00 debited from A/c XX1234. Enjoy 10% off', 'VM-HDFCBK-P', 'd'), null);
  assert.equal(parseSms('Sent Rs.250.00 From HDFC Bank A/C *1234 To STARBUCKS On 20/12/26', 'VM-HDFCBK-S', 'd')?.amount, 250);
});

test('payment-app promos are ignored, real payments kept', () => {
  assert.equal(parseSms('Get ₹100 cashback on your first bill payment. Pay now!', 'PhonePe', 'd', { from: 'app' }), null);
  assert.equal(parseSms('Deal of the day: purchase at ₹499 only', 'Amazon', 'd', { from: 'app' }), null);
  assert.equal(parseSms('Paid ₹180 to Chaayos', 'PhonePe', 'd', { from: 'app' })?.amount, 180);
});

test('looksLikeSpam: cleans old entries without touching real ones', () => {
  assert.equal(looksLikeSpam('500 Reward Points have been debited from your account'), true);
  assert.equal(looksLikeSpam('Rs 50 bonus credited to your wallet. Join now'), true);
  assert.equal(looksLikeSpam('Sent Rs.250.00\nFrom HDFC Bank A/C *1234\nTo STARBUCKS'), false);
  assert.equal(looksLikeSpam('Rs.2,499 spent on Card x9876 at CROMA. T&C apply'), false);
});
