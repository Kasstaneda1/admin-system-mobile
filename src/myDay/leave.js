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

// A tap on a push. navigate() with another visit on the screen would only change that screen's
// id: its sheets, with the text typed for the first customer, would then save to the second.
// So another visit opens over it, and «back» returns to the first.
export function openVisit(navigation, id) {
  const now = navigation.getCurrentRoute();
  if (now && now.name === 'Visit' && String(now.params?.id) !== String(id)) {
    navigation.dispatch({ type: 'PUSH', payload: { name: 'Visit', params: { id } } }); // StackActions.push
  } else navigation.navigate('Visit', { id });
}
