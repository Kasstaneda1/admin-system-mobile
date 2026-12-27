// A field whose words outlive the end of the session (typed.js): name — the field and what it is
// about ('note:26'); read — what to keep now, or null when there is nothing worth it
import { useEffect, useRef } from 'react';
import { keptWords } from './typed';

// Is the sheet on the screen now, for an answer that comes later: false once it is closed, and
// once its whole screen is gone
export function useShown(open) {
  const shown = useRef(open);
  shown.current = open;
  useEffect(() => () => { shown.current = false; }, []);
  return shown;
}

export default function useTyped(name, read) {
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => keptWords.watch(name, () => latest.current()), [name]);
}
