// The visit's screens as they are, run on node for their navigation (gone.test.mjs, windows.test.mjs): the app's own
// StackRouter, a small React (state, refs, effects; children are not drawn), stand-ins for every
// package and for services/api, the rest of src for real. Buttons are found by their text.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import babel from '@babel/core';
import { StackRouter, CommonActions, StackActions } from '@react-navigation/routers';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
// a screen's polling must not keep the test running
const quietly = (f, ms) => { const t = setInterval(f, ms); t.unref(); return t; };
const settle = async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => { setImmediate(r); }); };

// a file is compiled once for all the stands of a run; each stand still runs its own copy
const compiled = new Map();
const compile = (file) => {
  if (!compiled.has(file)) {
    const { code } = babel.transformFileSync(file, {
      babelrc: false, configFile: false,
      plugins: [['@babel/plugin-transform-react-jsx', { runtime: 'automatic' }], '@babel/plugin-transform-modules-commonjs'],
    });
    compiled.set(file, new Function('require', 'module', 'exports', 'setInterval', 'requestAnimationFrame', code)); // eslint-disable-line no-new-func
  }
  return compiled.get(file);
};

export function makeStand() {
  let cur = null;
  const alerts = [];
  const api = {};                                        // 'billAPI.get' → answer
  const slot = (make) => { const h = cur; const i = h.at; h.at += 1; if (!h.slots[i]) h.slots[i] = make(); return h.slots[i]; };
  const effect = (f, deps, focus) => {
    const h = cur;
    const s = slot(() => ({ effect: true }));
    s.focus = focus;
    if (deps && same(s.deps, deps)) return;
    s.deps = deps;
    s.f = f;
    h.todo.push(s);
  };
  const runEffect = (s) => { if (s.off) s.off(); s.off = s.f() || null; };
  const React = {
    useState(init) {
      const h = cur;
      const s = slot(() => ({ v: typeof init === 'function' ? init() : init }));
      s.set ||= (x) => { const v = typeof x === 'function' ? x(s.v) : x; if (h.alive && !Object.is(v, s.v)) { s.v = v; h.stale = true; } };
      return [s.v, s.set];
    },
    useReducer(f, init) { const [v, set] = React.useState(init); return [v, () => set((x) => f(x))]; },
    useRef: (v) => slot(() => ({ current: v })),
    useMemo(f, deps) { const s = slot(() => ({})); if (!same(s.deps, deps)) { s.v = f(); s.deps = deps; } return s.v; },
    useCallback: (f, deps) => React.useMemo(() => f, deps),
    useEffect: (f, deps) => effect(f, deps, false),
    forwardRef: (f) => f,
    memo: (f) => f,
    createContext: () => ({}),
    useContext: () => ({}),
  };
  const element = (type, props) => ({ type, props: props || {} });
  const anything = (name) => new Proxy(function stub() {}, {
    get: (_, key) => (key === '__esModule' ? true : key === Symbol.toPrimitive ? () => name : key === 'prototype' ? {} : anything(`${name}.${String(key)}`)),
    apply: () => undefined,
  });
  const packages = {
    react: { __esModule: true, default: React, ...React },
    'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
    'react-native': new Proxy({
      Alert: { alert: (title, text, buttons) => alerts.push({ title, text, buttons: (buttons || [{ text: 'OK' }]).map((b) => b.text), press: (name) => { const b = buttons && (name ? buttons.find((x) => x.text === name) : buttons[0]); return b && b.onPress ? b.onPress() : undefined; } }) },
      StyleSheet: { create: (s) => s, hairlineWidth: 1, absoluteFillObject: {} },
      Platform: { OS: 'ios', select: (o) => o.ios },
      useWindowDimensions: () => ({ width: 390, height: 844 }),
      AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      Keyboard: { addListener: () => ({ remove() {} }), dismiss() {} },
      Dimensions: { get: () => ({ width: 390, height: 844 }) },
    }, { get: (t, key) => (key in t ? t[key] : anything(String(key))) }),
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView', useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    '@react-navigation/native': { useFocusEffect: (f) => effect(f, [f], true), useIsFocused: () => true },
  };
  const modules = new Map();
  const stripe = { current: null };
  const stand = {
    'services/api.js': new Proxy({}, { get: (_, group) => (group === '__esModule' ? true : new Proxy({}, {
      get: (__, name) => async (...args) => { const f = api[`${group}.${name}`]; if (!f) throw new Error(`no answer for ${group}.${name}`); return f(...args); },
    })) }),
    'utils/logError.js': { logError() {} },
    'pay/stripeSdk.js': { stripeSdk: () => stripe.current, cardSdkReady: () => !!stripe.current, RETURN_URL: 'x' },
    'pay/useShowFailure.js': { __esModule: true, default: () => null, useShowFailure: () => null },
  };
  const load = (file) => {
    if (modules.has(file)) return modules.get(file).exports;
    const name = path.relative(SRC, file);
    if (stand[name]) return stand[name];
    const module = { exports: {} };
    modules.set(file, module);
    const need = (what) => {
      if (!what.startsWith('.')) return packages[what] || anything(what);
      const to = path.resolve(path.dirname(file), what);
      if (/\.(png|jpg|json)$/.test(to)) return {};
      return load(fs.existsSync(to) && to.endsWith('.js') ? to : `${to}.js`);
    };
    compile(file)(need, module, module.exports, quietly, () => {});
    return module.exports;
  };

  // ---------- the stack ----------
  const names = ['MyDay', 'Visit', 'Bill', 'BillLine', 'BillPreview', 'BillSend', 'Approve', 'Ack', 'Pay', 'PayTip', 'PayCard', 'PayCardEntry', 'PayOnline', 'CashTip', 'Deposit'];
  const router = StackRouter({ initialRouteName: 'MyDay' });
  const options = { routeNames: names, routeParamList: {}, routeGetIdList: {} };
  let state = router.getInitialState(options);
  const live = new Map();                                // route key → the screen drawn for it
  const top = () => state.routes[state.index];
  let focused = top().key;
  const refocus = () => {
    for (const [key, h] of live) {
      if (!state.routes.some((r) => r.key === key)) { h.alive = false; h.slots.forEach((s) => { if (s.effect && s.off) s.off(); }); live.delete(key); }
    }
    if (focused === top().key) return;
    const [was, now] = [live.get(focused), live.get(top().key)];
    // the screen is drawn with its new params first, then it hears the focus (as in the app)
    if (now && top().params !== now.params) draw(now); // eslint-disable-line no-use-before-define
    focused = top().key;
    if (was) was.slots.forEach((s) => { if (s.focus && s.off) { s.off(); s.off = null; } });
    if (now) now.slots.forEach((s) => { if (s.focus) runEffect(s); });
  };
  const run = (action) => { state = router.getStateForAction(state, action, options) || state; refocus(); };
  const propOf = (key) => {
    const go = (a) => run({ source: key, ...a });
    return {
      navigate: (name, params) => go(CommonActions.navigate(name, params)),
      goBack: () => go(CommonActions.goBack()),
      dispatch: go,
      pop: (n) => go(StackActions.pop(n)),
      popTo: (name, params) => go(StackActions.popTo(name, params)),
      replace: (name, params) => go(StackActions.replace(name, params)),
      setParams: (params) => go(CommonActions.setParams(params)),
      isFocused: () => top().key === key,
      getState: () => state,
    };
  };
  const draw = (h) => {
    const route = state.routes.find((r) => r.key === h.key);
    if (!route) return;
    h.at = 0;
    h.stale = false;
    cur = h;
    try { h.tree = h.Screen({ route, navigation: h.navigation }); } finally { cur = null; }
    h.params = route.params;
    const todo = h.todo.splice(0);
    todo.forEach((s) => { if (!s.focus || focused === h.key) runEffect(s); });
  };
  const rest = async () => {
    for (let i = 0; i < 12; i += 1) {
      await settle();
      const again = [...live.values()].filter((h) => h.stale || (state.routes.find((r) => r.key === h.key) || {}).params !== h.params);
      if (!again.length) return;
      again.forEach(draw);
    }
  };
  const all = (node, found = []) => {
    if (Array.isArray(node)) node.forEach((n) => all(n, found));
    else if (node && node.props) { found.push(node); Object.values(node.props).forEach((v) => { if (v && typeof v === 'object') all(v, found); }); }
    return found;
  };

  return {
    alerts,
    api,
    stripe,
    load: (name) => load(path.join(SRC, name)),
    // opens a screen of src/screens over the one shown; a screen without a file is only a route
    async open(name, params, { over = false, real = name !== 'Visit' && name !== 'PayTip' && name !== 'MyDay' } = {}) {
      run(over ? StackActions.push(name, params) : CommonActions.navigate(name, params));
      const file = path.join(SRC, `screens/${name}Screen.js`);
      const { key } = top();
      if (!real) return null;
      const h = { key, Screen: load(file).default, navigation: propOf(key), slots: [], todo: [], alive: true };
      live.set(key, h);
      draw(h);
      await rest();
      const find = (test) => { const n = all(h.tree).find((x) => test(x.props)); if (!n) throw new Error(`not on ${name}`); return n.props; };
      return {
        find,
        has: (words) => all(h.tree).some((n) => [n.props.text, n.props.title].some((t) => typeof t === 'string' && t.includes(words))),
        // starts the press; its request may wait for the test's answer
        press: async (words) => { find((p) => typeof p.text === 'string' && p.text.includes(words) && p.onPress && !p.off).onPress(); await rest(); },
        set: async (test, handler, value) => { find(test)[handler](value); await rest(); },
      };
    },
    back: async () => { run({ ...CommonActions.goBack(), source: top().key }); await rest(); },
    ok: async (button) => { const a = alerts[alerts.length - 1]; a.press(button); await rest(); },
    rest,
    get stack() { return state.routes.map((r) => (r.params && r.params.id ? `${r.name} ${r.params.id}` : r.name)); },
    paramsOf: (name, id) => state.routes.find((r) => r.name === name && (id === undefined || r.params.id === id)).params,
  };
}

// An answer the test gives when it wants
export function later() {
  let yes;
  let no;
  const promise = new Promise((resolve, reject) => { yes = resolve; no = reject; });
  return { call: () => promise, yes, no };
}
export const refuse = (status, data = {}) => Object.assign(new Error(`HTTP ${status}`), { response: { status, data } });
export const lost = () => new Error('Network Error');
