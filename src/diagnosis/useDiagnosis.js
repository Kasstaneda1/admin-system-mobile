// Writing the diagnosis from a screen (the visit, the bill): the sheet's state and the
// requests, one at a time. What a request is and how a failure reads is model.js.
//   id — the visit; current — diagnosisOf() of what the screen shows now (or null);
//   visit — whose diagnosis it is, for the «not saved» window;
//   onAnswer({ visit, diagnosis }, mark) — the server's visit and diagnosis after a save, a
//     conflict or a refusal (raw, either may be null): the screen shows and keeps them;
//   onGone(mark) — 404: not the technician's visit any more;
//   begin() — taken before each request and handed back (VisitScreen: myDayMark(), so an
//     answer after sign out is not kept).
// The text typed stays while the screen is open: a sheet closed by mistake, or a save without
// an answer, loses nothing; Try again sends the same request (the same id).
import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { myDayAPI } from '../services/api';
import { logError } from '../utils/logError';
import { notSaved } from '../myDay/notesPhotos';
import { keptWords } from '../session/typed';
import useTyped, { useShown } from '../session/useTyped';
import { conflictOf, diagnosisBack, diagnosisBody, diagnosisError, diagnosisKept, diagnosisRequest, diagnosisToSend } from './model';

const KEPT = 'Your text is kept. Open the diagnosis to try again.';
const CHANGED_BEFORE = 'Someone changed the diagnosis before you. Open it to see both texts.';

export function useDiagnosis({ id, current, visit = null, onAnswer, onGone, begin = () => null, nowMs = () => Date.now() }) {
  const [mode, setMode] = useState(null);                 // the open sheet: 'write' | 'edit' | 'add'
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState(null);
  const [theirs, setTheirs] = useState(null);             // «Someone changed it before you»
  const [mine, setMine] = useState(null);                 // the own text after «Keep their text», not saved
  const held = useRef(null);                              // { mode, text } not sent when the sheet closed
  const base = useRef(0);                                 // the version the text is written on
  const last = useRef(null);                              // the last request, for Try again
  const busy = useRef(false);
  const shown = useShown(!!mode);                         // the sheet is open now
  const unsaved = useRef(null);                           // mine, for a save on its way
  unsaved.current = mine;

  const open = useCallback((next) => {
    if (!current || !next) return;
    // closed while it was saving: the same sheet, still saving
    if (busy.current) { setMode(next); return; }
    const kind = next === 'add' ? 'add' : 'edit';
    const back = keptWords.take(`diagnosis:${id}`);
    if (back) {
      const from = diagnosisBack(kind, back, current);
      setText(from.text);
      setMine(from.mine);
      base.current = from.base;
      last.current = from.last;
      setFailure(null);
      setTheirs(from.theirs);
      setMode(next);
      return;
    }
    const kept = held.current && (held.current.mode === 'add' ? 'add' : 'edit') === kind ? held.current.text : null;
    setText(kept !== null ? kept : kind === 'add' ? '' : current.text || '');
    if (kept === null) base.current = current.version;
    setFailure(null);
    setTheirs(null);
    setMine(null);
    setMode(next);
  }, [id, current]);
  useTyped(`diagnosis:${id}`, () => diagnosisKept(mode ? { mode, text, mine, theirs, base: base.current, last: last.current }
    : { ...held.current, base: base.current, last: last.current }, current));

  // While it saves too: the save goes on, a failure of it is an alert (run)
  const close = useCallback(() => {
    held.current = mode ? { mode, text } : held.current;
    setMode(null);
    setTheirs(null);
  }, [mode, text]);

  // One save: { ok } or { ok: false, kind, text } (offline, failed, conflict, locked, gone,
  // refused). sheet: the sheet is open and shows what happened (the Finish sheet shows it itself)
  const run = useCallback(async (kind, typed, { sheet = true } = {}) => {
    if (busy.current) return { ok: false, kind: 'busy' };
    busy.current = true;
    const mark = begin();
    const request = diagnosisRequest(last.current, { mode: kind, text: typed, baseVersion: base.current }, nowMs());
    last.current = request;
    // the sheet, or its whole screen, may be closed before the answer: the words wait (typed.js)
    const sent = { mode: kind, text: typed, mine: unsaved.current, base: base.current, last: request };
    const words = sheet ? keptWords.sending(`diagnosis:${id}`, sent) : null;
    // the save failed: is there a closed sheet to tell about?
    const missed = (now) => {
      if (!words) return false;
      if (!shown.current) return words.waits(now);
      words.settled();
      return false;
    };
    setSending(true);
    setFailure(null);
    try {
      const body = diagnosisBody(request);
      const data = kind === 'add' ? await myDayAPI.addToDiagnosis(id, body) : await myDayAPI.diagnosis(id, body);
      if (words) words.settled();
      last.current = null;
      held.current = null;
      if (sheet) { setMode(null); setTheirs(null); setMine(null); setText(''); }
      await onAnswer({ visit: data && data.visit ? data.visit : null, diagnosis: data && data.diagnosis ? data.diagnosis : null }, mark);
      return { ok: true };
    } catch (error) {
      const failed = diagnosisError(error);
      if (failed.kind === 'gone') {
        if (words) words.settled();
        if (sheet) setMode(null);
        onGone(mark);
      } else if (failed.kind === 'conflict') {
        // their text to choose from; the visit as it is now under the sheet
        last.current = null;
        setTheirs(failed.theirs);
        if (missed({ ...sent, last: null, theirs: failed.theirs })) Alert.alert(notSaved('Diagnosis', visit), CHANGED_BEFORE);
        await onAnswer({ visit: failed.visit, diagnosis: failed.diagnosis }, mark);
      } else if (failed.kind === 'locked') {
        // the bill went out meanwhile: the same text, now as an addition
        last.current = null;
        held.current = { mode: 'add', text: typed };
        if (sheet && shown.current) { setMode('add'); setFailure(failed.text); }
        if (missed({ ...sent, mode: 'add', mine: null, last: null })) Alert.alert(notSaved('Diagnosis', visit), failed.text);
        await onAnswer({ visit: failed.visit, diagnosis: failed.diagnosis }, mark);
      } else if (failed.kind === 'refused') {
        if (words) words.settled();
        last.current = null;
        if (failed.visit || failed.diagnosis) await onAnswer({ visit: failed.visit, diagnosis: failed.diagnosis }, mark);
        if (sheet && failed.visit) setMode(null);
        Alert.alert(failed.text);
      } else {
        if (failed.kind === 'failed') logError('Error saving the diagnosis:', error);
        if (sheet) setFailure(failed.text);
        if (missed(sent)) Alert.alert(notSaved('Diagnosis', visit), KEPT);
      }
      return { ok: false, kind: failed.kind, text: failed.text };
    } finally {
      busy.current = false;
      setSending(false);
    }
  }, [id, visit, onAnswer, onGone, begin, nowMs]);

  const save = useCallback(() => run(mode === 'add' ? 'add' : 'edit', text), [run, mode, text]);
  // «Keep their text» (the main button: theirs is mostly the office's edit — the Designer on
  // #53): nothing sent; the field takes their text, on their version, and this text stays under
  // it, «not saved», to be added below theirs and saved, or dropped with Cancel
  const keepTheirs = useCallback(() => {
    if (!theirs) return;
    last.current = null;
    base.current = theirs.version;
    setMine(diagnosisToSend(text) || null);
    setText(theirs.text || '');
    setTheirs(null);
  }, [theirs, text]);
  // «Add it below theirs»: the own text after theirs in the field (still to be saved)
  const addMine = useCallback(() => {
    if (!mine) return;
    setText((t) => [diagnosisToSend(t), mine].filter(Boolean).join('\n'));
    setMine(null);
  }, [mine]);
  // «Save mine instead»: this text written on their version
  const saveMine = useCallback(() => {
    if (!theirs) return Promise.resolve({ ok: false });
    base.current = theirs.version;
    setTheirs(null);
    setMine(null);
    return run('edit', text);
  }, [run, theirs, text]);

  // The Finish sheet saves its field before the finish: the text written on the version the
  // sheet opened with (startFinish), its failure shown by the sheet. A conflict opens this
  // sheet with the text and theirs (openConflict).
  const startFinish = useCallback((version = null) => {
    if (version !== null) base.current = version;
    else if (current) base.current = current.version;
    last.current = null;
  }, [current]);
  const writtenOn = useCallback(() => base.current, []);
  const saveForFinish = useCallback((typed) => run('edit', typed, { sheet: false }), [run]);
  // After a conflict in the Finish sheet, once that sheet has gone (iOS shows one sheet at a
  // time): this sheet with the typed text and theirs
  const openConflict = useCallback((typed) => {
    held.current = null;
    setMine(null);
    setText(typed);
    setFailure(null);
    setMode('edit');
  }, []);

  return {
    sheet: { visible: !!mode, mode, text, sending, failure, conflict: conflictOf(theirs), mine, current: current ? current.text : null },
    open, close, save, setText, keepTheirs, addMine, saveMine, startFinish, writtenOn, saveForFinish, openConflict,
  };
}
