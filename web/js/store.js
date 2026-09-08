// localStorage に保存する状態の管理。
// サーバは状態を持たないので、ここが唯一の永続層（MVPではDB不要）。

const KEY = 'hypertrophy-mvp-state-v1';

let state = null;
let master = null;           // /api/bootstrap のマスタデータ
const listeners = new Set();

export function setMaster(payload) {
  master = payload;
}
export function getMaster() {
  return master;
}

export function defaultState() {
  const muscles = {};
  (master?.muscles || []).forEach((m) => {
    const target = master.defaultTargets[m.key] || { min: 8, max: 14 };
    muscles[m.key] = { priority: 'normal', targetMin: target.min, targetMax: target.max };
  });
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    profile: {
      bodyweightKg: 70,
      trainingYears: 1,
      daysPerWeek: 4,
      goal: 'hypertrophy',
      unit: 'kg',
    },
    muscles,
    exercises: [],
    sessions: [],
    settings: { rules: {} },
    onboarded: false,
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = JSON.parse(raw);
  } catch (err) {
    console.warn('保存データの読み込みに失敗しました', err);
  }
  if (!state) state = defaultState();
  if (!state.muscles || Object.keys(state.muscles).length === 0) {
    state.muscles = defaultState().muscles;
  }
  return state;
}

export function getState() {
  return state || load();
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('保存に失敗しました', err);
  }
  listeners.forEach((fn) => fn(state));
}

export function update(mutator) {
  mutator(getState());
  save();
}

export function replaceState(next) {
  state = next;
  save();
}

export function reset() {
  state = defaultState();
  save();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// --- 記録操作 ---------------------------------------------------------

export function todayISO() {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d - tz).toISOString().slice(0, 10);
}

export function sessionFor(dateISO, create = false) {
  const s = getState();
  let session = s.sessions.find((item) => item.date === dateISO);
  if (!session && create) {
    session = { id: `s-${dateISO}-${Math.random().toString(36).slice(2, 7)}`, date: dateISO, sets: [] };
    s.sessions.push(session);
  }
  return session;
}

export function addSet(dateISO, entry) {
  const session = sessionFor(dateISO, true);
  session.sets.push({ ...entry, ts: Date.now() });
  save();
}

export function removeSet(dateISO, index) {
  const session = sessionFor(dateISO);
  if (!session) return;
  session.sets.splice(index, 1);
  if (session.sets.length === 0) {
    const s = getState();
    s.sessions = s.sessions.filter((item) => item.id !== session.id);
  }
  save();
}

export function lastSetOf(exerciseId) {
  const s = getState();
  const sessions = [...s.sessions].sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const session of sessions) {
    for (let i = session.sets.length - 1; i >= 0; i -= 1) {
      if (session.sets[i].exerciseId === exerciseId) return { ...session.sets[i], date: session.date };
    }
  }
  return null;
}

export function exerciseById(id) {
  return getState().exercises.find((ex) => ex.id === id) || null;
}

export function addExercise(exercise) {
  const s = getState();
  const id = `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  s.exercises.push({
    id,
    targetRepMin: 8,
    targetRepMax: 12,
    targetSets: 3,
    targetRirMin: 1,
    targetRirMax: 3,
    weightStep: exercise.lower ? 5 : 2.5,
    currentWeight: 0,
    ...exercise,
  });
  save();
  return id;
}

export function removeExercise(id) {
  const s = getState();
  s.exercises = s.exercises.filter((ex) => ex.id !== id);
  s.sessions.forEach((session) => {
    session.sets = session.sets.filter((set) => set.exerciseId !== id);
  });
  s.sessions = s.sessions.filter((session) => session.sets.length > 0);
  save();
}
