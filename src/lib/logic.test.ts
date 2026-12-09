import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractCode } from './otp';
import { matchRule, parseKeywords, validateRule } from './rules';
import type { PulseRule } from './rules';

test('finds codes in common verification messages', () => {
  assert.equal(extractCode('Google', 'G-482913 is your Google verification code.'), '482913');
  assert.equal(extractCode('HBL', 'Your OTP for login is 7391. Do not share it.'), '7391');
  assert.equal(extractCode('WhatsApp', 'Your WhatsApp code: 123-456'), '123456');
  assert.equal(extractCode('Bank', 'Use 55 019 284 as PIN'), null);
});

test('ignores messages that are not about codes', () => {
  assert.equal(extractCode('Ali', 'Meet at 1830 near gate 4'), null);
  assert.equal(extractCode('Order', 'Order 12345678901 shipped. Track with code below'), null);
  assert.equal(extractCode('Daraz', 'Deliver to pin code 54000 tomorrow'), null);
  assert.equal(extractCode('Security', 'Login from new device at 2215'), null);
  assert.equal(extractCode('Code Club', 'See you at 1730 in room 4412'), null);
});

test('picks the code, not an amount or a year, when a message has several numbers', () => {
  assert.equal(extractCode('Bank', 'Your OTP for IBFT of Rs.25000 is 839201. Valid for 5 minutes.'), '839201');
  assert.equal(extractCode('Bank', 'Amount 45000 debited. Verification code 7720'), '7720');
  assert.equal(extractCode('Portal', 'Your 2026 code is 4410'), '4410');
  assert.equal(extractCode('Portal', 'Your verification code is 2019'), '2019');
  assert.equal(extractCode('Your OTP', 'Use 551902 to continue'), '551902');
});

const rule = (over: Partial<PulseRule>): PulseRule => ({ id: 'r', name: 'R', enabled: true, apps: [], keywords: [], action: 'mute', ...over });

test('rules match on app and keyword, first match wins', () => {
  const rules = [
    rule({ id: 'a', apps: ['com.whatsapp'], keywords: ['urgent'], action: 'alert' }),
    rule({ id: 'b', apps: ['com.whatsapp'], action: 'digest' }),
    rule({ id: 'c', keywords: ['sale', 'offer'], action: 'mute' }),
  ];
  assert.equal(matchRule(rules, 'com.whatsapp', 'Mom', 'URGENT call me')?.id, 'a');
  assert.equal(matchRule(rules, 'com.whatsapp', 'Group', 'lunch?')?.id, 'b');
  assert.equal(matchRule(rules, 'com.daraz', 'Mega Sale', '50% off')?.id, 'c');
  assert.equal(matchRule(rules, 'com.daraz', 'Delivered', 'Your parcel'), null);
  assert.equal(matchRule([rule({ enabled: false })], 'x', 'y', 'z'), null);
});

test('keywords are trimmed and de-duplicated; empty rules are rejected', () => {
  assert.deepEqual(parseKeywords(' sale, offer ,,sale '), ['sale', 'offer']);
  assert.match(validateRule(rule({})) ?? '', /at least one app, sender or keyword/);
  assert.equal(validateRule(rule({ keywords: ['x'] })), null);
});

test('rules can match a sender, skip exceptions and only apply during set hours', () => {
  const r = (over: Partial<PulseRule>): PulseRule => ({ id: 'x', name: 'x', enabled: true, apps: [], keywords: [], action: 'mute', ...over });
  const family = r({ apps: ['com.whatsapp'], from: ['Family Group'] });
  assert.equal(matchRule([family], 'com.whatsapp', 'Family Group', 'good morning')?.id, 'x');
  assert.equal(matchRule([family], 'com.whatsapp', 'Ali', 'good morning'), null);
  const sales = r({ keywords: ['sale'], except: ['order', 'delivered'] });
  assert.equal(matchRule([sales], 'com.daraz', 'Mega sale', 'big discounts')?.id, 'x');
  assert.equal(matchRule([sales], 'com.daraz', 'Mega sale', 'your order is on the way'), null);
  const night = r({ keywords: ['ping'], hours: { start: 22 * 60, end: 7 * 60 } });
  assert.equal(matchRule([night], 'a', 'ping', '', new Date(2026, 11, 9, 23, 30))?.id, 'x');
  assert.equal(matchRule([night], 'a', 'ping', '', new Date(2026, 11, 9, 12, 0)), null);
  assert.match(validateRule(r({ keywords: ['a'], hours: { start: 60, end: 60 } })) ?? '', /same/);
  assert.equal(validateRule(r({ from: ['Boss'] })), null);
});
