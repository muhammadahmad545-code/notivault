import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultReminder, localDate, localDateTime, stepValue } from './time';

test('the minute stepper goes round 55 -> 00 and back, and the hour 23 -> 00', () => {
  assert.equal(stepValue(55, 5, 0, 55, true), 0);
  assert.equal(stepValue(0, -5, 0, 55, true), 55);
  assert.equal(stepValue(10, 5, 0, 55, true), 15);
  assert.equal(stepValue(23, 1, 0, 23, true), 0);
  assert.equal(stepValue(0, -1, 0, 23, true), 23);
});

test('a value off the 5-minute grid steps onto it', () => {
  assert.equal(stepValue(4, 5, 0, 55, true), 5);
  assert.equal(stepValue(4, -5, 0, 55, true), 0);
  assert.equal(stepValue(59, 5, 0, 55, true), 0);
});

test('dates in exports are local', () => {
  assert.equal(localDate(new Date(2026, 11, 1, 0, 30)), '2026-12-01');
  assert.equal(localDateTime(new Date(2026, 0, 5, 9, 4, 7)), '2026-01-05 09:04:07');
});

test('the suggested reminder is an hour away, also across midnight', () => {
  assert.deepEqual(defaultReminder(new Date(2026, 11, 9, 14, 2)), { day: 0, minute: 15 * 60 + 5 });
  assert.deepEqual(defaultReminder(new Date(2026, 11, 9, 22, 58)), { day: 1, minute: 0 });
  assert.deepEqual(defaultReminder(new Date(2026, 11, 9, 23, 20)), { day: 1, minute: 20 });
});
