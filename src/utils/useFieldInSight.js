// A sheet with a long-text field, the keyboard up: what is over the buttons scrolls, and the field
// stays in sight while it grows — with a large font of the iPhone too. list — the props of the
// ScrollView, field — onLayout of its field (a direct child of the list). Sizes: longField.js
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Keyboard } from 'react-native';
import { offsetToField } from './longField';

// The sheet still rides up when the keyboard says it is there: a scroll then stops short of the
// field, so it is asked again once the sheet stands
const SETTLE_MS = [0, 120, 300];

export default function useFieldInSight() {
  const ref = useRef(null);
  const at = useRef({ field: null, view: 0, offset: 0, hand: false });
  const later = useRef([]);
  const stop = useCallback(() => { later.current.forEach(clearTimeout); later.current = []; }, []);
  const place = useCallback(() => {
    const { field, view, offset, hand } = at.current;
    if (hand || !ref.current || !field || !view || !Keyboard.isVisible()) return;
    const y = offsetToField(field, view, offset);
    if (Math.abs(y - offset) > 0.5) ref.current.scrollTo({ y, animated: false });
  }, []);
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      stop();
      later.current = SETTLE_MS.map((ms) => setTimeout(place, ms));
    });
    return () => { stop(); sub.remove(); };
  }, [place, stop]);
  return useMemo(() => ({
    list: {
      // the sheet opens again: its list stands at the top, whatever it was scrolled to before
      ref: (node) => { ref.current = node; if (node) { at.current.offset = 0; at.current.hand = false; } },
      style: { flexGrow: 0, flexShrink: 1 },
      keyboardShouldPersistTaps: 'handled',
      scrollEventThrottle: 16,
      // the finger on the list: it leads, the field waits
      onScrollBeginDrag: () => { at.current.hand = true; stop(); },
      onScrollEndDrag: () => { at.current.hand = false; },
      onScroll: (e) => { at.current.offset = e.nativeEvent.contentOffset.y; },
      onLayout: (e) => { at.current.view = e.nativeEvent.layout.height; place(); },
      onContentSizeChange: place,
    },
    field: (e) => { const { y, height } = e.nativeEvent.layout; at.current.field = { y, height }; place(); },
  }), [place, stop]);
}
