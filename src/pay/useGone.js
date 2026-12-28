// The money screens and a visit that is not on the screen, or not the technician's, any more.
// Navigation and windows only: no request, no amount (the words are gone.js).
import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { okCloses } from '../myDay/leave';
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

// toPay({ bill, recorded }): the money is recorded, back to Pay with its green line. Left meanwhile
// (Back, or another visit opened over it by a push): popTo would take the other visit away — a
// window says it is recorded, and this screen goes to Pay when it is shown again
export function useToPay(navigation, id, visit) {
  const waits = useRef(null);
  useFocusEffect(useCallback(() => {
    const params = waits.current;
    waits.current = null;
    if (params) navigation.popTo('Pay', params);
  }, [navigation]));
  return useCallback((result) => {
    const params = { id, visit, ...result };
    if (navigation.isFocused()) { navigation.popTo('Pay', params); return; }
    waits.current = params;
    Alert.alert(result.recorded.line, clientOf(visit) || undefined);
  }, [navigation, id, visit]);
}
