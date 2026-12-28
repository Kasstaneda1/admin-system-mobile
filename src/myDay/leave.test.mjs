// node --test: leaving a visit the office took and opening another (leave.js), on the app's own
// StackRouter: what is really on the stack after a press.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { StackRouter, CommonActions, StackActions } from '@react-navigation/routers';
import { okLeaves, openVisit } from './leave.js';
import { NOTE_KEPT, notSaved } from './notesPhotos.js';

function app() {
  const router = StackRouter({ initialRouteName: 'MyDay' });
  const options = { routeNames: ['MyDay', 'Visit', 'Bill', 'BillPreview', 'Notifications'], routeParamList: {}, routeGetIdList: {} };
  let state = router.getInitialState(options);
  const top = () => state.routes[state.index];
  const run = (action) => { state = router.getStateForAction(state, action, options) || state; };
  const ref = {
    getCurrentRoute: top,
    dispatch: run,
    navigate: (name, params) => run(CommonActions.navigate(name, params)),
  };
  return {
    ref,
    // the navigation prop of the screen shown now, kept by it after it was left (as in the app)
    screen() {
      const { key } = top();
      return {
        isFocused: () => top().key === key,
        goBack: () => run({ ...CommonActions.goBack(), source: key }),
        popToTop: () => run({ ...StackActions.popToTop(), source: key }),
      };
    },
    get stack() { return state.routes.map((r) => (r.params?.id ? `${r.name} ${r.params.id}` : r.name)); },
  };
}
const press = (buttons) => { assert.equal(buttons.length, 1); assert.equal(buttons[0].text, 'OK'); buttons[0].onPress(); };

test('the office took the visit on the screen: OK goes back to the day', () => {
  const a = app();
  a.ref.navigate('Visit', { id: 21 });
  const visit = a.screen();
  let stayed = 0;
  press(okLeaves(visit, () => visit.goBack(), () => { stayed += 1; }));
  assert.deepEqual(a.stack, ['MyDay']);
  assert.equal(stayed, 0);
});

test('Save, Close, My day, another visit, and the office took the first: the other one stays', () => {
  const a = app();
  a.ref.navigate('Visit', { id: 21 });
  const first = a.screen();
  first.goBack();
  a.ref.navigate('Visit', { id: 31 });
  press(okLeaves(first, () => first.goBack()));
  assert.deepEqual(a.stack, ['MyDay', 'Visit 31']);
  // what it did before: the screen on top goes, whoever asks
  first.goBack();
  assert.deepEqual(a.stack, ['MyDay']);
});

test('the bill was left the same way: the other visit and its bill stay', () => {
  const a = app();
  a.ref.navigate('Visit', { id: 21 });
  a.ref.navigate('Bill', { id: 21 });
  const bill = a.screen();
  bill.popToTop();
  a.ref.navigate('Visit', { id: 31 });
  a.ref.navigate('Bill', { id: 31 });
  press(okLeaves(bill, () => bill.popToTop()));
  assert.deepEqual(a.stack, ['MyDay', 'Visit 31', 'Bill 31']);
});

test('the bill on the screen: OK goes to the day, past its visit', () => {
  const a = app();
  a.ref.navigate('Visit', { id: 21 });
  a.ref.navigate('Bill', { id: 21 });
  const bill = a.screen();
  press(okLeaves(bill, () => bill.popToTop()));
  assert.deepEqual(a.stack, ['MyDay']);
});

test('the visit is under its bill: nothing closes, and the visit asks the server again on return', () => {
  const a = app();
  a.ref.navigate('Visit', { id: 21 });
  const visit = a.screen();
  a.ref.navigate('Bill', { id: 21 });
  let stayed = 0;
  press(okLeaves(visit, () => visit.goBack(), () => { stayed += 1; }));
  assert.deepEqual(a.stack, ['MyDay', 'Visit 21', 'Bill 21']);
  assert.equal(stayed, 1);
});

test('a push about another visit opens over the one on the screen: its text stays its own', () => {
  const a = app();
  openVisit(a.ref, 21);
  const first = a.screen();
  openVisit(a.ref, 31);
  assert.deepEqual(a.stack, ['MyDay', 'Visit 21', 'Visit 31']);
  press(okLeaves(first, () => first.goBack()));
  assert.deepEqual(a.stack, ['MyDay', 'Visit 21', 'Visit 31']);
  a.screen().goBack();
  assert.deepEqual(a.stack, ['MyDay', 'Visit 21']);
});

test('a push about the visit on the screen opens nothing over it, whatever the type of the id', () => {
  const a = app();
  openVisit(a.ref, 21);
  openVisit(a.ref, '21');
  assert.deepEqual(a.stack, ['MyDay', 'Visit 21']);
});

test('every window whose OK leaves a screen asks first whether that screen is shown', () => {
  const dir = new URL('../screens/', import.meta.url);
  for (const file of fs.readdirSync(dir)) {
    const text = fs.readFileSync(new URL(file, dir), 'utf8');
    assert.doesNotMatch(text, /text: 'OK', onPress: \(\) => navigation\.(goBack|popToTop)/, file);
  }
  // the visit and the bill read again when the window came while they were not shown
  for (const file of ['VisitScreen.js', 'BillScreen.js']) {
    assert.match(fs.readFileSync(new URL(file, dir), 'utf8'), /okLeaves\(navigation, .*, \(\) => \{ gone\.current = false; \}\)/, file);
  }
});

test('«not saved» says whose it is: the technician may be on another visit by then', () => {
  assert.equal(notSaved('Note', { client_name: ' Lena Haddad ' }), 'Note for Lena Haddad not saved');
  assert.equal(notSaved('Diagnosis', { client_name: 'Lena Haddad' }), 'Diagnosis for Lena Haddad not saved');
  assert.equal(notSaved('Note', { client_name: ' ' }), 'Note not saved');
  assert.equal(notSaved('Note', null), 'Note not saved');
  assert.match(NOTE_KEPT, /Your text is kept/);
});
