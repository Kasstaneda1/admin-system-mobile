// What the technician was writing when the session ended by itself (typed.test.mjs): the screens
// go with the session, the words do not. In memory only — a customer's name never stays on the
// phone after a session (session/store.js clear) — and only for the same person: another sign in
// or Sign out drops them.
//   watch(name, read) — a field on the screen: read() gives what is worth keeping, or null;
//   keep(userId) — the session ended: takes it all; true when there is something to come back to;
//   put(name, value) — a sheet closed while it was sending, and the send failed;
//   take(name) — the sheet opens again: its words once, or null.
export function createTyped() {
  const fields = new Set();
  let kept = new Map();
  let owner = null;
  const drop = () => { kept = new Map(); owner = null; };
  const forUser = (userId) => {
    if (owner !== null && owner !== String(userId)) drop();
    owner = String(userId);
  };
  return {
    watch(name, read) {
      const field = { name, read };
      fields.add(field);
      return () => { fields.delete(field); };
    },
    keep(userId) {
      forUser(userId);
      // two screens with one field (the visit under its bill): the upper one's words, if any
      for (const { name, read } of fields) {
        const value = read();
        if (value) kept.set(name, value);
      }
      return kept.size > 0;
    },
    put(name, value) { kept.set(name, value); },
    take(name) {
      const value = kept.get(name) || null;
      kept.delete(name);
      return value;
    },
    forUser,
    drop,
  };
}

export const keptWords = createTyped();
