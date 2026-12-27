// One estimate of this technician and the messages with the office (TECH_APP_ESTIMATE_SCREEN_SPEC.md,
// design-mockups/app-estimate). Opens from Parts (a card), later from the bell (M1, E1, T7) and
// a visit: route params { id, estimate? (the row the list had, shown while the screen loads),
// from? (the back word: 'Parts', 'Notifications', 'Visit'), focus? 'messages', commentId?,
// highlight? 'arrived' } (estimate/model.js landingOf).
//   Top (design-mockups/parts-status, variant A): the customer, the appliance, «Messages · N»; the
//   status card — where the part is, since when, what to do, what comes next, «All 7 steps» with
//   their dates (parts/place.js); then Part; From the office; Customer pays; Messages, the newest
//   at the bottom.
//   The field at the bottom writes to the office; nothing else of the estimate changes here.
//   Messages: re-read every 20 s while the screen is open, on return to the app and on a pull.
//   A new message of others while the technician reads above: «1 new message ↓», no jump.
//   Read (mark-viewed) only once the newest message of others has been on the screen.
//   A message shows at once with «Sending…»; no answer — «Not sent · Tap to retry»; it waits
//   on the phone and goes later, never twice (estimate/outbox.js).
//   «@» (estimate/mentions.js): typed in the field, a list of the people the server allows on
//   this estimate shows over the field, narrowed by the first letters of a first or last name;
//   a tap puts «@Full Name » in. Without a connection — the list saved on the phone
//   (estimate/peopleStore.js), or one quiet line «No connection — type the name». Mentions are
//   marked in the messages, the reader's own name stronger; «Notified: …» under my own.
//   Not here yet, no data on the server: Diagnosis, Visits.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, Image, Keyboard, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text,
  TextInput, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../constants/colors';
import useLongField from '../utils/useLongField';
import { keptWords } from '../session/typed';
import useTyped from '../session/useTyped';
import { useAuth } from '../session/AuthContext';
import Icon from '../myDay/Icon';
import { nowWall } from '../myDay/model';
import { Box, PlainButton, SectionHead, TopBar, billStyles } from '../bill/parts';
import { estimateAPI } from '../services/api';
import { outbox } from '../estimate/outboxStore';
import { refreshUnread } from '../estimate/unread';
import { newRequestId } from '../myDay/actions';
import { SEEN_REST_MS, onScreen } from '../myDay/officeSeen';
import {
  EMPTY_MESSAGES, MESSAGE_HINT, NOT_SENT, POLL_MS, SENDING, entriesOf, estimateError, estimateOf, followsEnd, headOf, landingOf, nearEnd,
  lastCommentId, lastOtherKey, messageReady, messagesOf, newMessagesText, newSince, unsentOf,
} from '../estimate/model';
import { mentionsIn, insertMention, notNotifiedLine, peopleOf, pickerOf, queryAt, roleLine } from '../estimate/mentions';
import { peopleMark, savePeople, savedPeople } from '../estimate/peopleStore';
import { formatAuthorTime } from '../utils/dateUtils';
import { logError } from '../utils/logError';

const OFFLINE_TEXT = 'No connection. Your message goes out when you are back online.';
const HIGHLIGHT_MS = 2000;
const PIN_MS = 500; // longer than the keyboard's way up (iOS: 250–400 ms)
const LARGE_FONT = 1.4; // the iPhone's font from here on: two texts of a row go one under another
const CHAT_ART = {
  fill: require('../../assets/art/chat-fill.png'),
  line: require('../../assets/art/chat-line.png'),
  route: require('../../assets/art/chat-route.png'),
};

const noNbsp = (text) => String(text || '').replace(/ /g, ' ');
// the author's own time with the zone, as every comment on the site and in the app (mobile #7)
const formatTime = (c) => noNbsp(formatAuthorTime(c.created_at_utc, c.author_tz, c.created_at));
const offlineError = (error) => !(error && error.response);

export default function EstimateScreen({ route, navigation }) {
  const params = route.params || {};
  const id = params.id !== undefined ? params.id : params.estimate && params.estimate.id;
  const back = params.from || 'Parts';
  const landing = useMemo(() => landingOf(params), [params]);
  const { user } = useAuth();
  const me = user?.fullName || null;
  const meId = user && user.id !== undefined && user.id !== null ? String(user.id) : null;
  const insets = useSafeAreaInsets();
  const field = useLongField({ lines: 3, around: 24 });

  const [estimate, setEstimate] = useState(estimateOf(params.estimate) || null);
  const [problem, setProblem] = useState(null);           // the estimate could not load
  const [gone, setGone] = useState(false);                // 404: no longer this technician's
  const [comments, setComments] = useState(null);         // the server's, null until loaded
  const [pending, setPending] = useState([]);             // this phone's, not yet on the server
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [text, setText] = useState('');
  // written, or just sent, when the session ended: back in the field (session/typed.js)
  useTyped(`estimate:${id}`, () => unsentOf(text, pending, picked));
  useEffect(() => {
    const back = keptWords.take(`estimate:${id}`);
    if (back) { setText(back.text); setPicked(back.picked); }
  }, [id]);
  const [focused, setFocused] = useState(false);          // the field takes three lines while written in
  const [fresh, setFresh] = useState(0);                  // «N new messages ↓»
  const [lit, setLit] = useState(null);                   // a message key, or 'arrived'
  const [keyboard, setKeyboard] = useState(false);        // the field sits on the keyboard, no home-bar gap
  const [compH, setCompH] = useState(60);                 // the field's bar: the pill sits above it
  const [sel, setSel] = useState({ start: 0, end: 0 });   // the caret in the field
  const [forcedSel, setForcedSel] = useState(null);       // the caret after a name is put in
  const [picked, setPicked] = useState([]);               // people picked from the «@» list
  const [people, setPeople] = useState(null);             // who may be mentioned here, or null
  const [peopleState, setPeopleState] = useState('idle'); // 'loading' | 'ok' | 'offline' | 'failed' | 'none'
  const [missed, setMissed] = useState({});               // comment key → «Not notified: …»

  const scroll = useRef(null);
  const view = useRef({ top: 0, height: 0, content: 0 });
  const where = useRef({ thread: null, list: 0, rows: {} }); // px in the scroll's content
  const landed = useRef(false);
  const shownKeys = useRef(null);                         // the keys the list had last time
  const keyboardUp = useRef(false);                       // the keyboard, before the list is laid out again
  const writing = useRef(false);                          // the caret is in the field
  const pin = useRef({ until: 0, frame: null });          // the list is held at its end
  const hand = useRef(null);                              // the finger on the list: 'moves', 'moved' (model.js followsEnd)
  const stickToEnd = useRef(false);                       // scroll to the end after the next layout
  const marked = useRef(null);                            // the last other message marked read
  const markBusy = useRef(false);
  const restTimer = useRef(null);
  const litTimer = useRef(null);
  const loadSeq = useRef(0);
  const peopleBusy = useRef(false);
  const peopleTriedAt = useRef(null);                     // the «@» the last failed load was for

  const today = nowWall(Date.now()).date;
  const head = useMemo(() => (estimate ? headOf(estimate, { me, today }) : null), [estimate, me, today]);
  const messages = useMemo(() => (comments ? messagesOf(comments, { meId, pending, formatTime }) : []), [comments, pending, meId]);
  const sentCount = messages.filter((m) => m.state === 'sent').length;

  // ---------- loading ----------
  const readPending = useCallback(async () => {
    const box = await outbox.list();
    setPending(entriesOf(box, id, meId));
  }, [id, meId]);

  const loadComments = useCallback(async () => {
    try {
      const list = await estimateAPI.comments(id);
      const rows = Array.isArray(list) ? list : [];
      await outbox.settleWith(id, meId, rows);
      setComments(rows);
      setOffline(false);
      await readPending();
      // a message the app was closed on goes now (never twice: outbox.retry checks first)
      const waiting = entriesOf(await outbox.list(), id, meId).filter((p) => p.state === 'sending');
      for (const p of waiting) outbox.retry(p.key, { auto: true }).then(readPending, readPending);
    } catch (error) {
      if (error && error.response && error.response.status === 404) { setGone(true); return; }
      if (offlineError(error)) setOffline(true);
      else logError('Error loading estimate messages:', error);
      await readPending();
    }
  }, [id, meId, readPending]);

  const load = useCallback(async ({ pull = false } = {}) => {
    const n = ++loadSeq.current;
    if (pull) setRefreshing(true);
    try {
      const answer = await estimateAPI.get(id);
      if (n !== loadSeq.current) return;
      const e = estimateOf(answer);
      if (e) { setEstimate(e); setProblem(null); setGone(false); }
    } catch (error) {
      if (n !== loadSeq.current) return;
      const failed = estimateError(error);
      if (failed.kind === 'gone') setGone(true);
      else {
        if (failed.kind === 'failed') logError('Error loading estimate:', error);
        if (failed.kind === 'offline') setOffline(true);
        setProblem(failed);
      }
    }
    await loadComments();
    if (n === loadSeq.current) setRefreshing(false);
  }, [id, loadComments]);

  // «@»: the people of this estimate — the saved list at once, then the server's
  const loadPeople = useCallback(async () => {
    if (peopleBusy.current || id === undefined || id === null) return;
    peopleBusy.current = true;
    const mark = peopleMark();
    try {
      const saved = await savedPeople(id);
      if (saved) setPeople((p) => p || saved);
      setPeopleState('loading');
      try {
        const list = peopleOf(await estimateAPI.people(id));
        setPeople(list);
        setPeopleState('ok');
        savePeople(id, list, mark);
      } catch (error) {
        const status = error && error.response ? error.response.status : 0;
        if (status === 404) { setPeople(null); setPeopleState('none'); }
        else if (!status) setPeopleState('offline');
        else { setPeopleState('failed'); logError('Error loading people to mention:', error); }
      }
    } finally {
      peopleBusy.current = false;
    }
  }, [id]);
  useEffect(() => { loadPeople(); }, [loadPeople]);

  // open: everything; every 20 s: the messages; back from the background: everything
  useFocusEffect(useCallback(() => {
    load();
    const timer = setInterval(() => { loadComments(); }, POLL_MS);
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') load(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [load, loadComments]));

  useEffect(() => () => { clearTimeout(restTimer.current); clearTimeout(litTimer.current); cancelAnimationFrame(pin.current.frame); }, []);

  // The keyboard: the field sits on it, without the home-bar gap
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => { keyboardUp.current = true; setKeyboard(true); });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => { keyboardUp.current = false; setKeyboard(false); });
    return () => { show.remove(); hide.remove(); };
  }, []);

  // ---------- where the list is ----------
  const atBottom = () => nearEnd(view.current);
  const toEnd = (animated = true) => scroll.current && scroll.current.scrollToEnd({ animated });
  // Held at the end while the list gets shorter: iOS takes it up with the keyboard frame by frame,
  // and one jump to the end, counted from a frame on the way, stopped above the newest message
  const unpin = () => { cancelAnimationFrame(pin.current.frame); pin.current = { until: 0, frame: null }; };
  const handMoves = () => { hand.current = 'moves'; unpin(); };
  // (the end of a scroll of ours, «Messages», comes here too: it is not the finger)
  const handLeft = (e) => { onScroll(e); if (hand.current) hand.current = 'moved'; };
  const pinEnd = () => {
    cancelAnimationFrame(pin.current.frame);
    const until = Date.now() + PIN_MS;
    const step = () => {
      toEnd(false);
      pin.current = { until, frame: Date.now() < until ? requestAnimationFrame(step) : null };
    };
    pin.current = { until, frame: requestAnimationFrame(step) };
  };
  const rowTop = (key) => {
    const w = where.current;
    const r = w.rows[key];
    return w.thread === null || !r ? null : w.thread + w.list + r.y;
  };

  // Read: the newest message of the others on the screen, the scroll at rest
  const markIfShown = useCallback(async () => {
    const key = lastOtherKey(messages);
    if (!key || key === marked.current || markBusy.current || gone) return;
    const top = rowTop(key);
    const r = where.current.rows[key];
    if (top === null || !r) return;
    const shown = onScreen([{ id: 1, top, height: r.h }], { top: view.current.top, height: view.current.height });
    if (!shown.length) return;
    markBusy.current = true;
    try {
      await estimateAPI.viewed(id);
      marked.current = key;
      setEstimate((e) => (e ? { ...e, has_unread_comments: false } : e));
      refreshUnread(me, { force: true });
    } catch (error) {
      if (!offlineError(error) && !(error.response && error.response.status === 404)) logError('Error marking estimate viewed:', error);
    } finally {
      markBusy.current = false;
    }
  }, [messages, id, gone, me]);
  const markSoon = useCallback(() => {
    clearTimeout(restTimer.current);
    restTimer.current = setTimeout(() => { markIfShown(); }, SEEN_REST_MS);
  }, [markIfShown]);

  // New messages: at the bottom — follow them; above — «N new messages ↓»
  useEffect(() => {
    if (!comments) return;
    const keys = messages.map((m) => m.key);
    if (shownKeys.current) {
      const n = newSince(shownKeys.current, messages);
      const mineNew = messages.some((m) => m.mine && !shownKeys.current.includes(m.key));
      if (mineNew || (n && atBottom())) stickToEnd.current = true;
      else if (n) setFresh((f) => f + n);
    }
    shownKeys.current = keys;
    markSoon();
  }, [comments, messages, markSoon]);

  // Where the screen opens (spec §2), once the list has its place
  const land = () => {
    if (landed.current || !comments || where.current.thread === null) return;
    if (landing.commentId) {
      const key = `c${landing.commentId}`;
      const top = rowTop(key);
      // the comment is in the list but not measured yet: the next layout lands
      if (top === null && messages.some((m) => m.key === key)) return;
      landed.current = true;
      if (top !== null) {
        scroll.current && scroll.current.scrollTo({ y: Math.max(0, top - 60), animated: false });
        setLit(key);
        litTimer.current = setTimeout(() => setLit(null), HIGHLIGHT_MS);
        return;
      }
    }
    landed.current = true;
    if (landing.messages) { toEnd(false); return; }
    if (landing.highlight === 'arrived') {
      setLit('arrived');
      litTimer.current = setTimeout(() => setLit(null), HIGHLIGHT_MS);
    }
  };

  const onContentSize = (w, h) => {
    view.current.content = h;
    if (stickToEnd.current) { stickToEnd.current = false; toEnd(); }
    land();
    markSoon();
  };
  // The list gets shorter (the keyboard, the «No connection» strip, the inset at the top of the
  // phone just after the screen opens): reading the newest messages, they stay in sight
  const onViewLayout = (e) => {
    const height = e.nativeEvent.layout.height;
    const last = messages.length ? rowTop(messages[messages.length - 1].key) : null;
    const follow = height < view.current.height && (pin.current.until > Date.now()
      || followsEnd(view.current, height, { keyboard: keyboardUp.current || writing.current, messages: landing.messages, last, hand: hand.current }));
    view.current.height = height;
    if (follow) pinEnd();
  };
  const onScroll = (e) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    view.current = { top: contentOffset.y, height: layoutMeasurement.height, content: contentSize.height };
    if (fresh && atBottom()) setFresh(0);
    markSoon();
  };

  // ---------- sending ----------
  const send = async () => {
    if (!messageReady(text) || !estimate) return;
    const key = newRequestId();
    const body = text;
    const mentions = mentionsIn(body, picked);
    setText('');
    setPicked([]);
    setPending((p) => [...p, { key, estimateId: String(id), userId: meId, text: body.trim(), mentions, at: Date.now(), state: 'sending' }]);
    stickToEnd.current = true;
    const r = await outbox.send({ key, estimateId: id, userId: meId, text: body, mentions, afterId: comments ? (lastCommentId(comments) ?? 0) : null });
    if (r.result === 'sent') {
      noteMissed(r);
      if (r.comment) setComments((c) => [...(c || []), r.comment]);
      setOffline(false);
    } else if (r.result === 'failed') setOffline(true);
    else if (r.result === 'gone') setGone(true);
    await readPending();
  };
  // People the server would not take (no longer on the estimate): the message went without
  // them; a line under it says so, and the list is asked again
  const noteMissed = (r) => {
    const line = notNotifiedLine(r.notNotified);
    if (!line) return;
    if (r.comment && r.comment.id !== undefined) setMissed((m) => ({ ...m, [`c${r.comment.id}`]: line }));
    loadPeople();
  };
  const retry = async (key) => {
    setPending((p) => p.map((x) => (x.key === key ? { ...x, state: 'sending' } : x)));
    const r = await outbox.retry(key);
    if (r.result === 'sent') { noteMissed(r); setOffline(false); await loadComments(); return; }
    if (r.result === 'failed') setOffline(true);
    if (r.result === 'gone') setGone(true);
    await readPending();
  };

  // ---------- «@» ----------
  const query = sel.start === sel.end ? queryAt(text, sel.end) : null;
  const picker = pickerOf({ query, picked, people, state: peopleState });
  // A new «@» after a failed load tries the server again (not on every letter)
  useEffect(() => {
    if (!query || people || peopleState === 'none' || peopleState === 'loading') return;
    if (peopleTriedAt.current === query.at) return;
    peopleTriedAt.current = query.at;
    loadPeople();
  }, [query && query.at, people, peopleState, loadPeople]);
  const pick = (person) => {
    if (!query) return;
    const next = insertMention(text, query.at, sel.end, person.name);
    setText(next.text);
    setSel({ start: next.caret, end: next.caret });
    setForcedSel({ start: next.caret, end: next.caret });
    setPicked((p) => (p.some((x) => x.user_id === person.user_id) ? p : [...p, { user_id: person.user_id, name: person.name }]));
  };
  const onSelection = (e) => {
    setSel(e.nativeEvent.selection);
    if (forcedSel) setForcedSel(null);
  };

  // ---------- drawing ----------
  const top = <TopBar back={back} title={head ? head.number : (estimate && estimate.number) || 'Estimate'} onBack={() => navigation.goBack()} />;

  if (gone) {
    return (
      <SafeAreaView edges={['top']} style={billStyles.screen}>
        <StatusBar style="dark" />
        {top}
        <View style={styles.gone}>
          <View style={styles.goneCircle}><Icon name="lock" size={24} color={colors.fgSecondary} /></View>
          <Text style={styles.goneText} accessibilityRole="header">{estimateError({ response: { status: 404 } }).title}</Text>
          <TouchableOpacity style={styles.goneBack} onPress={() => navigation.goBack()} accessibilityRole="button">
            <Text style={styles.goneBackText}>Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={billStyles.screen}>
      <StatusBar style="dark" />
      {top}
      {offline ? (
        <View style={styles.off} accessibilityRole="alert">
          <Icon name="wifioff" size={18} color={colors.warningFg} />
          <Text style={styles.offText}>{OFFLINE_TEXT}</Text>
        </View>
      ) : null}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {!head ? (
          <View style={billStyles.noData}>
            {problem ? (
              <>
                <Text style={billStyles.noDataTitle}>{problem.title}</Text>
                {problem.text ? <Text style={styles.noDataText}>{problem.text}</Text> : null}
                <View style={styles.stretch}><PlainButton text="Try again" icon="refresh" onPress={() => load()} /></View>
              </>
            ) : <ActivityIndicator color={colors.brand} />}
          </View>
        ) : (
          <View style={styles.flex}>
            <ScrollView ref={scroll} style={styles.page} contentContainerStyle={styles.content}
              onScroll={onScroll} onScrollBeginDrag={handMoves} onScrollEndDrag={handLeft}
              onMomentumScrollBegin={handMoves} onMomentumScrollEnd={handLeft} scrollEventThrottle={32} onContentSizeChange={onContentSize}
              onLayout={onViewLayout} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ pull: true })} tintColor={colors.brand} />}>
              <Head head={head} count={comments ? sentCount : null}
                onJump={() => { const y = where.current.thread; if (y !== null && scroll.current) scroll.current.scrollTo({ y: Math.max(0, y - 8), animated: true }); }} />

              <StatusCard place={head.place} steps={head.steps} lit={lit === 'arrived'} />

              <View style={billStyles.section}>
                <SectionHead label="Part" />
                {head.noPart ? <Text style={billStyles.quiet}>No part yet</Text> : (
                  <View style={styles.parts}>
                    {head.parts.lines.map((p) => (
                      <View key={p.key} accessible accessibilityLabel={[p.name, p.number ? `Part number ${p.number}` : null].filter(Boolean).join(', ')}>
                        <Text style={styles.partName}>{p.name}</Text>
                        {p.number ? <Text style={styles.partNumber}>{`Part # ${p.number}`}</Text> : null}
                      </View>
                    ))}
                    {head.parts.number ? <Text style={[styles.partNumber, styles.partNumberAll]} accessibilityLabel={`Part number ${head.parts.number}`}>{`Part # ${head.parts.number}`}</Text> : null}
                  </View>
                )}
              </View>

              {head.note ? (
                <View style={billStyles.section}>
                  <SectionHead label="From the office" />
                  <View style={styles.note}><Box kind="info" icon="message" text={head.note} /></View>
                </View>
              ) : null}

              {head.total ? (
                <View style={billStyles.section}>
                  <SectionHead label="Customer pays" />
                  <View style={styles.total} accessible accessibilityLabel={`Estimate total ${head.total}`}>
                    <Text style={styles.totalLabel}>Estimate total</Text>
                    <Text style={styles.totalValue}>{head.total}</Text>
                  </View>
                </View>
              ) : null}

              <View style={[billStyles.section, styles.thread]} onLayout={(e) => { where.current.thread = e.nativeEvent.layout.y; land(); }}>
                <SectionHead label={comments ? `Messages · ${sentCount}` : 'Messages'} />
                {!comments ? (
                  <View style={styles.threadWait}><ActivityIndicator color={colors.brand} /></View>
                ) : messages.length ? (
                  <View style={styles.list} onLayout={(e) => { where.current.list = e.nativeEvent.layout.y; land(); }}>
                    {messages.map((m) => (
                      <Message key={m.key} m={m} lit={lit === m.key} onRetry={retry} missed={missed[m.key]}
                        onLayout={(e) => { where.current.rows[m.key] = { y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height }; land(); }} />
                    ))}
                  </View>
                ) : <EmptyThread />}
              </View>
            </ScrollView>

            {fresh && !picker ? (
              <TouchableOpacity style={[styles.pill, { bottom: compH + 12 }]} onPress={() => { setFresh(0); toEnd(); }} accessibilityRole="button" accessibilityLabel={newMessagesText(fresh)}>
                <Text style={styles.pillText}>{newMessagesText(fresh).replace(' ↓', '')}</Text>
                <Icon name="down" size={16} color={colors.fgOnFill} />
              </TouchableOpacity>
            ) : null}

            {picker ? <Picker picker={picker} onPick={pick} /> : null}

            <View style={[styles.comp, { paddingBottom: keyboard ? 8 : Math.max(insets.bottom, 8) }]} onLayout={(e) => setCompH(e.nativeEvent.layout.height)}>
              <TextInput style={[styles.input, field, !focused && styles.inputRest, text ? styles.inputOn : null]} value={text} onChangeText={setText} multiline
                onFocus={() => { writing.current = true; hand.current = null; setFocused(true); }} onBlur={() => { writing.current = false; setFocused(false); }}
                onSelectionChange={onSelection} selection={forcedSel || undefined}
                placeholder={MESSAGE_HINT} placeholderTextColor={colors.fgMutedField} accessibilityLabel="Message the office" />
              <TouchableOpacity style={[styles.send, !messageReady(text) && styles.sendOff]} onPress={send} disabled={!messageReady(text)}
                accessibilityRole="button" accessibilityLabel="Send" accessibilityState={{ disabled: !messageReady(text) }}>
                <Icon name="send" size={20} color={messageReady(text) ? colors.fgOnFill : colors.fgDisabled} />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// The customer, «Messages · N», the appliance with its model. With a large font of the iPhone
// «Messages» goes under the name: beside it the name broke into pieces of five letters
function Head({ head, count, onJump }) {
  const large = useWindowDimensions().fontScale > LARGE_FONT;
  return (
    <View style={styles.head}>
      <View style={large ? null : styles.headRow}>
        <Text style={[styles.client, large && styles.clientLarge]} accessibilityRole="header">{head.client}</Text>
        {count !== null ? (
          <TouchableOpacity style={[styles.jump, large && styles.jumpLarge]} onPress={onJump} accessibilityRole="button" accessibilityLabel={`Messages, ${count}`}>
            <Icon name="message" size={18} color={colors.brandPressed} />
            <Text style={styles.jumpText}>{`Messages · ${count}`}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {head.sub ? <Text style={styles.headSub}>{head.sub}</Text> : null}
    </View>
  );
}

// Where the part is, since when; what to do and what comes next; all the steps under a tap. The
// orange bar — only when the technician has to act
function StatusCard({ place, steps, lit }) {
  const [open, setOpen] = useState(false);
  const large = useWindowDimensions().fontScale > LARGE_FONT;
  const { next } = place;
  return (
    <View style={[styles.status, lit && styles.statusLit]}>
      {place.need ? <View style={styles.needBar} /> : null}
      <View style={styles.now} accessible accessibilityLabel={['Status', place.word, place.where, place.since].filter(Boolean).join(', ')}>
        <Icon name={place.icon} size={34} color={colors.brand} />
        <View style={styles.flex}>
          <Text style={styles.nowWord}>{place.word}</Text>
          {place.where ? <Text style={styles.nowWhere}>{place.where}</Text> : null}
          {place.since ? <Text style={styles.nowSince}>{place.since}</Text> : null}
        </View>
      </View>
      {place.act || next ? (
        <View style={styles.todo} accessible>
          {place.act ? <Text style={[styles.act, place.need && styles.actNeed]}>{place.act}</Text> : null}
          {next ? (
            <Text style={styles.next}>
              {'Next: '}
              <Text style={styles.nextWord}>{next.word}</Text>
              {next.text ? ` — ${next.text}` : ''}
            </Text>
          ) : null}
        </View>
      ) : null}
      {steps.length ? (
        <TouchableOpacity style={styles.all} onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
          <Text style={styles.allText}>{`All ${steps.length} steps`}</Text>
          <Icon name="chevd" size={20} color={colors.brandPressed} style={open ? styles.up : null} />
        </TouchableOpacity>
      ) : null}
      {open && steps.length ? (
        <View style={styles.steps}>
          {steps.map((s) => (
            <View key={s.key} style={styles.step} accessible accessibilityLabel={[s.word, s.state === 'todo' ? 'not yet' : s.state === 'now' ? 'now' : 'done', s.date].filter(Boolean).join(', ')}>
              <Icon name={s.icon} size={22} color={s.state === 'todo' ? colors.fgSecondary : colors.brand} />
              <View style={[styles.stepText, large && styles.stepTextLarge]}>
                <Text style={[styles.stepWord, large && styles.stepWordLarge, s.state !== 'todo' && styles.stepPassed, s.state === 'now' && styles.stepNow]}>{s.word}</Text>
                {s.date ? <Text style={[styles.stepDate, s.state === 'now' && styles.stepNow]}>{s.date}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

// A message: others on the left with name and role, mine on the right; the author's time, or
// «Sending…», or «Not sent · Tap to retry»
function Message({ m, lit, onRetry, onLayout, missed }) {
  const label = [m.mine ? 'You' : [m.author, m.role].filter(Boolean).join(', '), m.text,
    m.state === 'sending' ? SENDING : m.state === 'failed' ? NOT_SENT : m.time, m.notified, missed].filter(Boolean).join('. ');
  return (
    <View style={[styles.msg, m.mine && styles.msgMine]} onLayout={onLayout}>
      <View accessible accessibilityLabel={label} style={[styles.msgBody, m.mine && styles.msgMine]}>
        {m.mine ? null : (
          <View style={styles.from}>
            <Text style={styles.fromName}>{m.author}</Text>
            {m.role ? <Text style={styles.fromRole}>{m.role}</Text> : null}
          </View>
        )}
        <View style={[styles.bub, m.mine && styles.bubMine, lit && styles.bubLit]}>
          <Text style={styles.bubText} selectable>
            {(m.parts && m.parts.length ? m.parts : [{ text: m.text }]).map((part, i) => (part.mention
              ? <Text key={i} style={part.me ? styles.mentionMe : styles.mention}>{part.text}</Text>
              : part.text))}
          </Text>
        </View>
        {m.state === 'sent' ? <Text style={styles.time}>{m.time}</Text> : null}
        {m.state === 'sent' && m.notified ? <Text style={styles.notified}>{m.notified}</Text> : null}
        {missed ? <Text style={styles.missed}>{missed}</Text> : null}
        {m.state === 'sending' ? (
          <View style={styles.timeRow}>
            <Icon name="clock" size={13} color={colors.fgMutedField} />
            <Text style={styles.time}>{SENDING}</Text>
          </View>
        ) : null}
      </View>
      {m.state === 'failed' ? (
        <TouchableOpacity style={styles.failRow} onPress={() => onRetry(m.pendingKey)} accessibilityRole="button" accessibilityLabel={NOT_SENT}>
          <Icon name="retry" size={13} color={colors.dangerFg} />
          <Text style={styles.failText}>{NOT_SENT}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// The «@» list over the field: the people who fit, or one quiet line
function Picker({ picker, onPick }) {
  if (picker.line) {
    return (
      <View style={styles.pick} accessibilityLiveRegion="polite">
        <Text style={styles.pickLine}>{picker.line}</Text>
      </View>
    );
  }
  return (
    <View style={styles.pick}>
      <ScrollView style={styles.pickList} keyboardShouldPersistTaps="always" accessibilityLabel="People to notify">
        {picker.rows.map((p, i) => {
          const role = roleLine(p);
          return (
            <TouchableOpacity key={p.user_id} style={[styles.pickRow, i === picker.rows.length - 1 && styles.pickLast]} onPress={() => onPick(p)}
              accessibilityRole="button" accessibilityLabel={[p.name, role].filter(Boolean).join(', ')}>
              <Text style={styles.pickName} numberOfLines={1}>{p.name}</Text>
              {role ? <Text style={styles.pickRole} numberOfLines={1}>{role}</Text> : null}
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

// «No messages yet» with the «chat» drawing of the empty states (design est-empty), in tokens
function EmptyThread() {
  const [title, ...rest] = EMPTY_MESSAGES.split('. ');
  return (
    <View style={styles.empty} accessible accessibilityLabel={EMPTY_MESSAGES}>
      <View style={styles.art}>
        <View style={styles.artCircle} />
        <Image source={CHAT_ART.route} style={[styles.artLayer, styles.artRoute]} />
        <Image source={CHAT_ART.fill} style={[styles.artLayer, { tintColor: colors.bgCard }]} />
        <Image source={CHAT_ART.line} style={[styles.artLayer, { tintColor: colors.brand }]} />
        <View style={styles.artDot} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{rest.join('. ')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: colors.bgPage },
  content: { paddingBottom: 16 },
  stretch: { alignSelf: 'stretch' },
  noDataText: { fontSize: 16, lineHeight: 22, color: colors.fgSecondary, textAlign: 'center' },

  // offline: dark amber words and icon, no fill (as My day's NoticeBar)
  off: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.borderDefault },
  offText: { flex: 1, fontSize: 14, lineHeight: 18, color: colors.warningFg },

  head: { paddingHorizontal: 16, paddingTop: 2, paddingBottom: 14 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  client: { flex: 1, paddingTop: 11, fontSize: 18, lineHeight: 23, fontWeight: '700', color: colors.fgDefault },
  clientLarge: { flex: 0 },
  headSub: { fontSize: 15, lineHeight: 20, color: colors.fgSecondary },
  jump: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingLeft: 4 },
  jumpLarge: { alignSelf: 'flex-start', paddingLeft: 0 },
  jumpText: { fontSize: 15, fontWeight: '700', color: colors.brandPressed },

  status: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.borderSubtle, backgroundColor: colors.bgCard },
  // a few seconds after a push: a thin orange frame, the one attention colour — no fill
  statusLit: { borderColor: colors.warningSolid },
  needBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.warningSolid },
  now: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 18, paddingHorizontal: 16, paddingBottom: 16 },
  nowWord: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.3, color: colors.fgDefault },
  nowWhere: { fontSize: 18, lineHeight: 25, color: colors.fgDefault },
  nowSince: { marginTop: 2, fontSize: 16, lineHeight: 22, color: colors.fgSecondary },
  todo: { gap: 2, marginHorizontal: 16, paddingTop: 14, paddingBottom: 12, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  act: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.fgDefault },
  actNeed: { color: colors.warningFg },
  next: { fontSize: 16, lineHeight: 22, color: colors.fgSecondary },
  nextWord: { fontWeight: '700', color: colors.fgDefault },
  all: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, marginHorizontal: 16, borderTopWidth: 1, borderTopColor: colors.borderSubtle },
  allText: { fontSize: 16, fontWeight: '600', color: colors.brandPressed },
  up: { transform: [{ rotate: '180deg' }] },
  steps: { paddingHorizontal: 16, paddingBottom: 8 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  stepText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepTextLarge: { flexDirection: 'column', alignItems: 'flex-start', gap: 0, paddingVertical: 4 },
  stepWordLarge: { flex: 0 },
  stepWord: { flex: 1, fontSize: 16, color: colors.fgSecondary },
  stepPassed: { color: colors.fgDefault },
  stepNow: { fontWeight: '700', color: colors.fgDefault },
  stepDate: { fontSize: 15, color: colors.fgSecondary },

  parts: { paddingHorizontal: 16, paddingBottom: 16 },
  partName: { fontSize: 17, lineHeight: 23, fontWeight: '600', color: colors.fgDefault },
  partNumber: { marginTop: 2, marginBottom: 8, fontSize: 15, lineHeight: 20, color: colors.fgSecondary, fontVariant: ['tabular-nums'] },
  // one number for all the names: apart from the last name, or it reads as its own
  partNumberAll: { marginTop: 8, marginBottom: 4 },

  note: { paddingHorizontal: 16, paddingBottom: 12 },
  total: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, minHeight: 36, paddingHorizontal: 16, paddingBottom: 4 },
  totalLabel: { fontSize: 16, color: colors.fgSecondary },
  totalValue: { fontSize: 17, fontWeight: '700', color: colors.fgDefault, fontVariant: ['tabular-nums'] },

  thread: { paddingBottom: 8 },
  threadWait: { paddingVertical: 24, alignItems: 'center' },
  list: { gap: 12, paddingTop: 4, paddingHorizontal: 16, paddingBottom: 8 },
  msg: { alignItems: 'flex-start', maxWidth: '86%' },
  msgMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  msgBody: { alignItems: 'flex-start', gap: 3 },
  from: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  fromName: { fontSize: 14, fontWeight: '700', color: colors.fgDefault },
  fromRole: { fontSize: 13, color: colors.fgSecondary },
  bub: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 14, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgCard },
  // mine: white with a thin green frame (no green fill); lit after a push: a thin orange frame
  bubMine: { borderBottomLeftRadius: 14, borderBottomRightRadius: 4, borderColor: colors.brand },
  bubLit: { borderColor: colors.warningSolid },
  bubText: { fontSize: 16, lineHeight: 22, color: colors.fgDefault },
  mention: { fontWeight: '600', color: colors.fgDefault },
  mentionMe: { fontWeight: '700', color: colors.warningFg },
  notified: { fontSize: 13, color: colors.fgSecondary },
  missed: { fontSize: 13, color: colors.warningFg },
  time: { fontSize: 12, color: colors.fgMutedField },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  failRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, marginTop: 3 },
  failText: { fontSize: 12, fontWeight: '700', color: colors.dangerFg },

  empty: { alignItems: 'center', gap: 6, paddingTop: 16, paddingHorizontal: 24, paddingBottom: 24 },
  art: { width: 96, height: 96 },
  artCircle: { position: 'absolute', left: 13, top: 14.6, width: 70.4, height: 70.4, borderRadius: 35.2, backgroundColor: colors.bgSunken },
  artLayer: { position: 'absolute', left: 0, top: 0, width: 96, height: 96 },
  artRoute: { tintColor: colors.brand, opacity: 0.55 },
  artDot: { position: 'absolute', left: 79.2, top: 10.4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  emptyTitle: { marginTop: 4, fontSize: 17, fontWeight: '700', color: colors.fgDefault, textAlign: 'center' },
  emptyText: { fontSize: 15, lineHeight: 20, color: colors.fgSecondary, textAlign: 'center' },

  pill: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: colors.brandPressed, shadowColor: colors.shadow, shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  pillText: { fontSize: 15, fontWeight: '700', color: colors.fgOnFill },

  pick: { flexShrink: 1, backgroundColor: colors.bgCard, borderTopWidth: 1, borderTopColor: colors.borderDefault },
  pickList: { flexShrink: 1, maxHeight: 4 * 52 },
  pickRow: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.borderDefault },
  pickLast: { borderBottomWidth: 0 },
  pickName: { fontSize: 16, fontWeight: '600', color: colors.fgDefault },
  pickRole: { fontSize: 13, color: colors.fgSecondary },
  pickLine: { fontSize: 13, color: colors.fgSecondary, paddingHorizontal: 16, paddingVertical: 12 },
  comp: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 8, paddingHorizontal: 12, backgroundColor: colors.bgCard, borderTopWidth: 1, borderTopColor: colors.borderDefault },
  // not written in: one line, or as many as the text has — the estimate keeps the screen
  inputRest: { minHeight: 44 },
  input: { flex: 1, paddingTop: 11, paddingBottom: 11, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.borderControl, color: colors.fgDefault },
  inputOn: { borderColor: colors.brandPressed },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandPressed },
  sendOff: { backgroundColor: colors.bgSunken },

  gone: { flex: 1, alignItems: 'center', gap: 12, paddingTop: 80, paddingHorizontal: 32, backgroundColor: colors.bgPage },
  goneCircle: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgSunken },
  goneText: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: colors.fgDefault, textAlign: 'center' },
  goneBack: { minHeight: 52, minWidth: 160, paddingHorizontal: 24, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brand },
  goneBackText: { fontSize: 17, fontWeight: '700', color: colors.fgOnFill },
});
