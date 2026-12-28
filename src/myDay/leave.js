// Leaving a visit the office took, and opening another one — without React Native
// (leave.test.mjs runs both on the app's own StackRouter).
// goBack() and popToTop() take away the screen on top, whoever calls them. A save may be answered
// after its screen was left («Close», «‹ My day», another visit): «OK» of that window must not
// close the other visit, with what is being typed there.

// The «OK» of a window that leaves its own screen: go() only while that screen is the one shown.
// Else stay(): the screen may still be under the one shown, and asks the server again on return.
export function okLeaves(navigation, go, stay = () => {}) {
  return [{ text: 'OK', onPress: () => { if (navigation.isFocused()) go(); else stay(); } }];
}

// The screens of one visit: their id is the visit's (Estimate's id is the estimate's)
const OF_VISIT = new Set(['Visit', 'Bill', 'BillLine', 'BillPreview', 'BillSend', 'Approve', 'Ack',
  'Pay', 'PayTip', 'PayCard', 'PayCardEntry', 'PayOnline', 'CashTip', 'Deposit']);
const ofVisit = (route, id) => !!route && OF_VISIT.has(route.name) && String(route.params?.id) === String(id);

// Closes the visit with all its screens, down to the first that is not its own: another visit under
// them (a push opens over it) stays. Another visit is shown: nothing closes, false.
export function leaveVisit(navigation, id) {
  const { routes, index } = navigation.getState();
  let own = 0;
  while (own < index && ofVisit(routes[index - own], id)) own += 1;
  if (!own) return false;
  navigation.pop(own);
  return true;
}
// Back to a screen of the visit (Pay) from one the technician may have left already. Only the visit's
// own screens above it: popTo, true. Another visit above them (a push): it stays, the visit's own
// screens in between go, and the screen under it gets the params; false. Not there at all: false.
export function backToOwn(navigation, id, name, params) {
  const state = navigation.getState();
  const { routes, index } = state;
  let at = index;
  while (at > 0 && !(routes[at].name === name && ofVisit(routes[at], id))) at -= 1;
  if (at === 0) return false;
  let up = at + 1;
  while (up <= index && ofVisit(routes[up], id)) up += 1;
  if (up > index) { navigation.popTo(name, params); return true; }
  const left = [...routes.slice(0, at), { ...routes[at], params }, ...routes.slice(up)];
  navigation.dispatch({ type: 'RESET', target: state.key, payload: { ...state, routes: left, index: left.length - 1 } }); // CommonActions.reset
  return false;
}
// The step after an answer that may come late (the bill is final → Send). route: the screen that
// asked. It is still open: the next one takes its place, also under another visit (replace() takes
// the place of the screen on top, whoever's it is). It was closed: the next one opens over the
// visit's own Bill or Visit; anything else shown stays as it is.
export function openNext(navigation, route, name, params) {
  const state = navigation.getState();
  if (state.routes.some((r) => r.key === route.key)) {
    navigation.dispatch({ type: 'REPLACE', source: route.key, target: state.key, payload: { name, params } }); // StackActions.replace
    return;
  }
  const top = state.routes[state.index];
  if ((top.name === 'Bill' || top.name === 'Visit') && ofVisit(top, route.params?.id)) navigation.navigate(name, { ...params, back: top.name });
}
// The «OK» of a window that closes the whole visit
export function okCloses(navigation, id, stay = () => {}) {
  return [{ text: 'OK', onPress: () => { if (!leaveVisit(navigation, id)) stay(); } }];
}

// A tap on a push. navigate() with another visit on the screen would only change that screen's
// id: its sheets, with the text typed for the first customer, would then save to the second.
// So another visit opens over it, and «back» returns to the first.
export function openVisit(navigation, id) {
  const now = navigation.getCurrentRoute();
  if (now && now.name === 'Visit' && String(now.params?.id) !== String(id)) {
    navigation.dispatch({ type: 'PUSH', payload: { name: 'Visit', params: { id } } }); // StackActions.push
  } else navigation.navigate('Visit', { id });
}
