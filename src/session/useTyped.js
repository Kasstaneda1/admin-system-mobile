// A field whose words outlive the end of the session (typed.js): name — the field and what it is
// about ('note:26'); read — what to keep now, or null when there is nothing worth it
import { useEffect, useRef } from 'react';
import { keptWords } from './typed';

export default function useTyped(name, read) {
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => keptWords.watch(name, () => latest.current()), [name]);
}
