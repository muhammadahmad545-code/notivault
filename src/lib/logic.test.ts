import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractCode } from './otp';
import { chatRule, conversationName, hasWord, matchRule, moveUp, parseKeywords, setChatRule, validateRule, withoutDigests } from './rules';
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
    rule({ id: 'b', apps: ['com.whatsapp'] }),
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

// The same cases run against the Kotlin copy in MatchingTest.kt.
test('keywords and senders match whole words only', () => {
  assert.equal(hasWord('mega sale today', 'sale'), true);
  assert.equal(hasWord('winter sales!', 'sale'), true);
  assert.equal(hasWord('get 50% off', '% off'), true);
  assert.equal(hasWord('paid rs500', '500'), true);
  assert.equal(hasWord('آج سیل ہے', 'سیل'), true);
  assert.equal(hasWord('saleem: hello', 'sale'), false);
  assert.equal(hasWord('an ideal day', 'deal'), false);
  assert.equal(hasWord('khalid', 'ali'), false);
  assert.equal(hasWord('anything', ''), false);
});

test('the message count is not part of a chat name', () => {
  assert.equal(conversationName('Family Group (3 messages)'), 'Family Group');
  assert.equal(conversationName('Family Group (2 new messages): Ali'), 'Family Group');
  assert.equal(conversationName('Class (2019)'), 'Class (2019)');
});

test('rules can be moved up', () => {
  const list = [rule({ id: 'a' }), rule({ id: 'b' }), rule({ id: 'c' })];
  assert.deepEqual(moveUp(list, 'c').map((r) => r.id), ['a', 'c', 'b']);
  assert.deepEqual(moveUp(list, 'a').map((r) => r.id), ['a', 'b', 'c']);
});

test('quieting one chat with a tap leaves other chats alone, and can be undone', () => {
  const quiet = setChatRule([rule({ id: 'old', apps: ['w'] })], 'new', 'w', 'Ali', 'mute');
  assert.deepEqual(quiet.map((r) => r.id), ['new', 'old']);
  assert.equal(matchRule(quiet, 'w', 'Ali (2 messages)', 'hi')?.id, 'new');
  assert.equal(matchRule([quiet[0]], 'w', 'Ali Khan', 'hi'), null);
  assert.equal(matchRule([quiet[0]], 'other', 'Ali', 'hi'), null);
  assert.equal(chatRule(quiet, 'w', 'Ali')?.action, 'mute');
  assert.deepEqual(setChatRule(quiet, 'x', 'w', 'Ali', null).map((r) => r.id), ['old']);
  assert.equal(setChatRule(quiet, 'x', 'w', 'Ali', 'alert').length, 2);
});

test('digest rules from before 2.0 become quiet rules', () => {
  const old = [rule({ id: 'd', action: 'digest' as never }), rule({ id: 'a', action: 'alert' })];
  assert.deepEqual(withoutDigests(old).map((r) => r.action), ['mute', 'alert']);
});
