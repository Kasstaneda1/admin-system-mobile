// The money screens and a visit that is not on the screen, or not the technician's, any more.
// Navigation and windows only: no request, no amount (the words are gone.js).
import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';
import { backToOwn, okCloses } from '../myDay/leave';
import { GONE_TITLE, clientOf, goneText } from './gone';

// gone(money): the server said 404. One window, whoever asks — again only with news of the money
export function useGone(navigation, id, visit) {
  const said = useRef(null);                             // { money } of the window shown
  const whose = useRef(visit);                           // the screens' reads hang on gone(): it stays the same
  whose.current = visit;
  return useCallback((money = null) => {
    if (said.current && (!money || said.current.money === money)) return;
    said.current = { money };
    Alert.alert(GONE_TITLE, goneText(whose.current, money), okCloses(navigation, id, () => { said.current = null; }));
  }, [navigation, id]);
}

// toPay({ bill, recorded }): the money is recorded, back to Pay with its green line — also when the
// technician pressed Back meanwhile. Another visit is shown (a push opens over it): a window says it
// is recorded, that visit stays, and Pay waits under it
export function useToPay(navigation, id, visit) {
  return useCallback((result) => {
    const params = { id, visit, ...result };
    if (navigation.isFocused()) { navigation.popTo('Pay', params); return; }
    if (!backToOwn(navigation, id, 'Pay', params)) Alert.alert(result.recorded.line, clientOf(visit) || undefined);
  }, [navigation, id, visit]);
}
