import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockLength, dayLabel, isWhatsApp, messageBody } from './messages';

test('voice note lengths read like a clock', () => {
  assert.equal(clockLength(0), '0:00');
  assert.equal(clockLength(12_300), '0:12');
  assert.equal(clockLength(72_000), '1:12');
  assert.equal(clockLength(-5), '0:00');
});

test('the sender is shown once, not again inside the message', () => {
  assert.equal(messageBody('Sara: see you: at 5', 'Sara'), 'see you: at 5');
  assert.equal(messageBody('Sara: hi', null), 'Sara: hi');
  assert.equal(messageBody('hello', 'Sara'), 'hello');
});

test('days are named the way people say them', () => {
  const now = new Date(2026, 11, 25, 0, 30);
  assert.equal(dayLabel(new Date(2026, 11, 25, 0, 5).getTime(), now), 'Today');
  assert.equal(dayLabel(new Date(2026, 11, 24, 23, 59).getTime(), now), 'Yesterday');
  assert.notEqual(dayLabel(new Date(2026, 11, 18).getTime(), now), 'Yesterday');
});

test('both WhatsApp apps are known', () => {
  assert.equal(isWhatsApp('com.whatsapp.w4b'), true);
  assert.equal(isWhatsApp('org.telegram.messenger'), false);
});
