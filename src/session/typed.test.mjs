import test from 'node:test';
import assert from 'node:assert/strict';
import { createTyped } from './typed.js';
import { NOTICE, endNotice } from './model.js';

test('the session ends: the words of the open fields come back once, to the same person', () => {
  const typed = createTyped();
  typed.watch('note:26', () => ({ text: 'The vent hose is torn' }));
  typed.watch('note:27', () => null);
  assert.equal(typed.keep(2), true);
  typed.forUser('2');
  assert.equal(typed.take('note:27'), null);
  assert.deepEqual(typed.take('note:26'), { text: 'The vent hose is torn' });
  assert.equal(typed.take('note:26'), null);
});

test('nothing was being written: nothing to come back to', () => {
  const typed = createTyped();
  typed.watch('note:26', () => null);
  assert.equal(typed.keep(2), false);
});

test('another person signs in, or Sign out: the words are gone', () => {
  const typed = createTyped();
  typed.watch('note:26', () => ({ text: 'Mine' }));
  typed.keep(2);
  typed.forUser(3);
  assert.equal(typed.take('note:26'), null);
  typed.keep(2);
  typed.drop();
  assert.equal(typed.take('note:26'), null);
});

test('another person’s session ends: only their own words are kept', () => {
  const typed = createTyped();
  const stop = typed.watch('note:26', () => ({ text: 'Mine' }));
  typed.keep(2);
  stop();
  typed.watch('note:30', () => ({ text: 'Theirs' }));
  typed.keep(3);
  assert.equal(typed.take('note:26'), null);
  assert.deepEqual(typed.take('note:30'), { text: 'Theirs' });
});

test('a second end before the words were taken: they still wait', () => {
  const typed = createTyped();
  const stop = typed.watch('note:26', () => ({ text: 'Mine' }));
  typed.keep(2);
  stop();
  typed.forUser(2);
  assert.equal(typed.keep(2), true);
  assert.deepEqual(typed.take('note:26'), { text: 'Mine' });
});

test('a field gone from the screen is not read; the one that took its name stays', () => {
  const typed = createTyped();
  const first = typed.watch('note:26', () => ({ text: 'Old screen' }));
  typed.watch('note:26', () => ({ text: 'New screen' }));
  first();
  typed.keep(2);
  assert.deepEqual(typed.take('note:26'), { text: 'New screen' });
});

test('one field on two screens: the upper one’s words; when it goes or is empty, the lower one’s', () => {
  const typed = createTyped();
  let upper = { text: 'On the bill' };
  typed.watch('diagnosis:26', () => ({ text: 'On the visit' }));
  const stop = typed.watch('diagnosis:26', () => upper);
  typed.keep(2);
  assert.deepEqual(typed.take('diagnosis:26'), { text: 'On the bill' });
  upper = null;
  typed.keep(2);
  assert.deepEqual(typed.take('diagnosis:26'), { text: 'On the visit' });
  stop();
  typed.keep(2);
  assert.deepEqual(typed.take('diagnosis:26'), { text: 'On the visit' });
});

test('put: a send that failed after its sheet was closed', () => {
  const typed = createTyped();
  typed.forUser(2);
  typed.put('tell:a', { own: 'I can go first' });
  assert.deepEqual(typed.take('tell:a'), { own: 'I can go first' });
});

test('the words of the sign-in screen: the reason, and that the text is kept', () => {
  assert.equal(endNotice('expired', false), NOTICE.expired);
  assert.match(endNotice('expired', true), /^Your session has ended\. Please sign in again\. .*not saved.*kept/);
  assert.equal(endNotice('blocked', true), NOTICE.blocked);
  assert.equal(endNotice('something new', true), null);
});
