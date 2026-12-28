import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ALL_APPS, cleanSavedApps, describe, saves, setMode, setSaved } from './savedApps';

test('every app is saved until it is switched off', () => {
  assert.equal(saves(ALL_APPS, 'com.jira'), true);
  const off = setSaved(ALL_APPS, 'com.jira', false);
  assert.equal(saves(off, 'com.jira'), false);
  assert.equal(saves(off, 'com.new.app'), true);
  assert.equal(describe(off), 'All apps except 1');
  assert.deepEqual(setSaved(off, 'com.jira', true), ALL_APPS);
});

test('choosing apps saves only those, starting with the suggested ones', () => {
  const chosen = setMode(setSaved(ALL_APPS, 'com.snap', false), 'chosen', ['com.whatsapp', 'com.snap']);
  assert.deepEqual(chosen.chosen, ['com.whatsapp']);
  assert.equal(saves(chosen, 'com.new.app'), false);
  assert.equal(saves(setSaved(chosen, 'com.jira', true), 'com.jira'), true);
  assert.equal(describe(chosen), 'Only 1 app you chose');
  assert.equal(describe(setSaved(chosen, 'com.whatsapp', false)), 'No app chosen yet: nothing is saved');
});

test('each way of choosing remembers its own list', () => {
  const chosen = setSaved(setMode(ALL_APPS, 'chosen', ['a']), 'b', true);
  const back = setMode(setMode(chosen, 'all', []), 'chosen', ['z']);
  assert.deepEqual(back.chosen, ['a', 'b']);
});

test('a broken choice in a backup is ignored', () => {
  assert.equal(cleanSavedApps(null), null);
  assert.equal(cleanSavedApps({ mode: 'none' }), null);
  assert.deepEqual(cleanSavedApps({ mode: 'chosen', chosen: ['a', 'a', 3, ''] }), { mode: 'chosen', off: [], chosen: ['a'] });
});
