// server/engine/*.py のブラウザ向け移植。
// Python版が参照実装で、こちらは同じ判定を単体HTML(サーバなし)で動かすための移植。
// 判定ルール・しきい値・メッセージはPython版と一対一で対応させている。
// 対応テスト: tests/test_engine.py（Python） / tests/test_engine.mjs（この移植）

// =====================================================================
// constants.py
// =====================================================================

export const MUSCLES = [
  { key: 'chest', label: '胸' },
  { key: 'back', label: '背中' },
  { key: 'shoulders', label: '肩' },
  { key: 'biceps', label: '上腕二頭筋' },
  { key: 'triceps', label: '上腕三頭筋' },
  { key: 'quads', label: '大腿四頭筋' },
  { key: 'hamstrings', label: 'ハムストリング' },
  { key: 'glutes', label: '臀部' },
  { key: 'calves', label: 'ふくらはぎ' },
];
export const MUSCLE_KEYS = MUSCLES.map((m) => m.key);
export const MUSCLE_LABELS = Object.fromEntries(MUSCLES.map((m) => [m.key, m.label]));

export const PRIORITIES = {
  high: { label: '最優先', weight: 1.25 },
  normal: { label: '通常', weight: 1.0 },
  low: { label: '低優先', weight: 0.75 },
};

export const DEFAULT_RULES = {
  hardSetRirMax: 3,
  partialCredit: { 4: 0.5, 5: 0.25 },
  warmupRirMin: 6,
  minHypertrophyReps: 5,
  maxHypertrophyReps: 30,
  secondaryDefaultFraction: 0.5,
  volumeSpikeRatio: 1.3,
  performanceDropRatio: 0.95,
  recoveryHintDays: 2,
  loadStepUpperKg: 2.5,
  loadStepLowerKg: 5.0,
  deloadRatio: 0.9,
  stallSessions: 3,
};

export const DEFAULT_TARGETS = {
  chest: { min: 10, max: 16 },
  back: { min: 12, max: 18 },
  shoulders: { min: 8, max: 14 },
  biceps: { min: 6, max: 12 },
  triceps: { min: 6, max: 12 },
  quads: { min: 8, max: 16 },
  hamstrings: { min: 6, max: 14 },
  glutes: { min: 6, max: 14 },
  calves: { min: 6, max: 12 },
};

const M = (muscle, fraction) => ({ muscle, fraction });

export const EXERCISE_LIBRARY = [
  { name: 'ベンチプレス', muscles: [M('chest', 1), M('triceps', 0.5), M('shoulders', 0.5)], lower: false },
  { name: 'インクラインダンベルプレス', muscles: [M('chest', 1), M('shoulders', 0.5), M('triceps', 0.5)], lower: false },
  { name: 'ケーブルフライ', muscles: [M('chest', 1)], lower: false },
  { name: 'ラットプルダウン', muscles: [M('back', 1), M('biceps', 0.5)], lower: false },
  { name: 'バーベルロウ', muscles: [M('back', 1), M('biceps', 0.5)], lower: false },
  { name: 'チンニング', muscles: [M('back', 1), M('biceps', 0.5)], lower: false },
  { name: 'ショルダープレス', muscles: [M('shoulders', 1), M('triceps', 0.5)], lower: false },
  { name: 'サイドレイズ', muscles: [M('shoulders', 1)], lower: false },
  { name: 'リアデルトフライ', muscles: [M('shoulders', 1), M('back', 0.5)], lower: false },
  { name: 'バーベルカール', muscles: [M('biceps', 1)], lower: false },
  { name: 'インクラインダンベルカール', muscles: [M('biceps', 1)], lower: false },
  { name: 'ケーブルプレスダウン', muscles: [M('triceps', 1)], lower: false },
  { name: 'スカルクラッシャー', muscles: [M('triceps', 1)], lower: false },
  { name: 'バックスクワット', muscles: [M('quads', 1), M('glutes', 0.5)], lower: true },
  { name: 'レッグプレス', muscles: [M('quads', 1), M('glutes', 0.5)], lower: true },
  { name: 'レッグエクステンション', muscles: [M('quads', 1)], lower: true },
  { name: 'ルーマニアンデッドリフト', muscles: [M('hamstrings', 1), M('glutes', 1), M('back', 0.5)], lower: true },
  { name: 'レッグカール', muscles: [M('hamstrings', 1)], lower: true },
  { name: 'ヒップスラスト', muscles: [M('glutes', 1), M('hamstrings', 0.5)], lower: true },
  { name: 'カーフレイズ', muscles: [M('calves', 1)], lower: true },
];

// =====================================================================
// 小道具（日付・数値整形）
// =====================================================================

const DAY_MS = 86400000;

/** 'YYYY-MM-DD' → 通日（UTC基準の整数）。タイムゾーンの影響を受けない比較用。 */
export function toDay(iso) {
  if (iso === null || iso === undefined) return null;
  const text = String(iso).slice(0, 10);
  const parts = text.split('-');
  if (parts.length !== 3) return null;
  const [y, m, d] = parts.map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function fromDay(day) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** Python の書式 :g 相当（12.0 → "12", 12.5 → "12.5"）。 */
function g(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(6)));
}

/**
 * Pythonの round() と同じ丸め。参照実装(server/engine)と出力を一致させるために必要。
 * Pythonは「doubleが表す厳密な10進値」を丸め、ちょうど半分のときだけ偶数側に寄せる。
 * value*10^digits で判定すると乗算誤差で「ちょうど半分」を誤判定するため、
 * toFixed で厳密な10進展開を取り出してから桁を見る。
 */
function roundHalfEven(value, digits = 0) {
  if (!Number.isFinite(value) || Math.abs(value) >= 1e21) return value;
  const sign = value < 0 ? -1 : 1;
  const text = Math.abs(value).toFixed(Math.min(100, digits + 30));
  const dot = text.indexOf('.');
  const intPart = text.slice(0, dot);
  const frac = text.slice(dot + 1);
  const keep = frac.slice(0, digits);
  const rest = frac.slice(digits);

  let roundUp;
  if (rest[0] > '5') roundUp = true;
  else if (rest[0] < '5') roundUp = false;
  else if (/[1-9]/.test(rest.slice(1))) roundUp = true;
  else roundUp = Number((intPart + keep).slice(-1)) % 2 === 1;  // ちょうど半分 → 偶数側へ

  const truncated = Number(digits > 0 ? `${intPart}.${keep}` : intPart);
  const result = roundUp ? Number((truncated + 10 ** -digits).toFixed(digits)) : truncated;
  return sign * result;
}

const r0 = (v) => roundHalfEven(v, 0);
const r1 = (v) => roundHalfEven(v, 1);
const r2 = (v) => roundHalfEven(v, 2);
const r3 = (v) => roundHalfEven(v, 3);

// =====================================================================
// sets.py — 1セットの評価
// =====================================================================

export function mergeRules(rules) {
  const merged = { ...DEFAULT_RULES, partialCredit: { ...DEFAULT_RULES.partialCredit } };
  if (rules) {
    Object.entries(rules).forEach(([key, value]) => {
      if (key === 'partialCredit' && value && typeof value === 'object') {
        Object.entries(value).forEach(([k, v]) => { merged.partialCredit[String(k)] = Number(v); });
      } else if (key in merged) {
        merged[key] = value;
      }
    });
  }
  return merged;
}

export function estimated1rm(weight, reps, rir) {
  if (weight <= 0 || reps <= 0) return 0.0;
  const effective = reps + Math.max(0, rir);
  return r1(weight * (1 + effective / 30));
}

export function e1rmReliability(reps, rir) {
  const effective = reps + Math.max(0, rir);
  if (effective <= 10) return 'high';
  if (effective <= 15) return 'medium';
  return 'low';
}

export function classifySet(rawSet, rules) {
  const reps = Number(rawSet.reps || 0);
  const weight = Number(rawSet.weight || 0);
  let rir = rawSet.rir === null || rawSet.rir === undefined ? 0 : Number(rawSet.rir);
  if (rir < 0) rir = 0;
  const formBreakdown = !!rawSet.formBreakdown;

  const hardMax = Number(rules.hardSetRirMax);
  const warmupMin = Number(rules.warmupRirMin);

  let category;
  let credit;
  if (reps <= 0) {
    category = 'prep'; credit = 0.0;
  } else if (rir <= hardMax) {
    category = 'hard'; credit = 1.0;
  } else if (rir >= warmupMin) {
    category = 'prep'; credit = 0.0;
  } else {
    category = 'sub';
    const partial = rules.partialCredit[String(Math.trunc(rir))];
    credit = partial === undefined ? 0.25 : Number(partial);
  }

  const notes = [];
  if (category === 'hard' && reps < rules.minHypertrophyReps) notes.push('低レップ（高強度寄り）のセットです');
  if (category === 'hard' && reps > rules.maxHypertrophyReps) notes.push('高レップのセットです');
  if (formBreakdown) notes.push('フォーム破綻の記録あり');
  if (rir <= 0 && formBreakdown) notes.push('限界到達かつフォーム破綻。刺激より疲労コストが大きい可能性');

  const proximity = Math.max(0, Math.min(1, 1 - rir / (hardMax + 1)));
  let cost = rir <= 0 ? 1.0 : Math.max(0.2, 1 - 0.2 * rir);
  if (formBreakdown) cost += 0.3;

  return {
    category,
    credit,
    reps,
    weight,
    rir,
    formBreakdown,
    proximity: r3(proximity),
    fatigueCost: r3(cost),
    e1rm: estimated1rm(weight, reps, rir),
    tonnage: weight * reps,
    notes,
  };
}

export function exerciseMuscles(exercise, rules) {
  const result = [];
  (exercise.muscles || []).forEach((entry) => {
    if (typeof entry === 'string') {
      result.push({ muscle: entry, fraction: 1.0 });
    } else if (entry && entry.muscle) {
      const fraction = entry.fraction === null || entry.fraction === undefined
        ? rules.secondaryDefaultFraction : Number(entry.fraction);
      result.push({ muscle: entry.muscle, fraction });
    }
  });
  return result;
}

export function flattenSets(state, rules) {
  const exercises = new Map();
  (state.exercises || []).forEach((ex) => { if (ex && ex.id) exercises.set(ex.id, ex); });
  const records = [];

  (state.sessions || []).forEach((session) => {
    const day = toDay(session.date);
    if (day === null) return;
    (session.sets || []).forEach((rawSet, index) => {
      const exercise = exercises.get(rawSet.exerciseId);
      if (!exercise) return;
      const evaluated = classifySet(rawSet, rules);
      const targets = exerciseMuscles(exercise, rules);
      const contributions = {};
      const muscleFractions = {};
      targets.forEach((t) => {
        contributions[t.muscle] = evaluated.credit * t.fraction;
        muscleFractions[t.muscle] = t.fraction;
      });
      records.push({
        day,
        date: fromDay(day),
        sessionId: session.id || '',
        exerciseId: exercise.id,
        exerciseName: exercise.name || '',
        index,
        contributions,
        muscleFractions,
        ...evaluated,
      });
    });
  });

  records.sort((a, b) => a.day - b.day
    || String(a.sessionId).localeCompare(String(b.sessionId))
    || a.index - b.index);
  return records;
}

// =====================================================================
// volume.py — 週間ボリュームと目標範囲
// =====================================================================

export function windowMetrics(records, muscle, startDay, endDay) {
  let hard = 0; let partial = 0; let effective = 0; let tonnage = 0; let fatigueCost = 0;
  const sessions = new Set();

  records.forEach((rec) => {
    if (rec.day < startDay || rec.day > endDay) return;
    const share = rec.contributions[muscle];
    if (share === undefined) return;
    const fraction = rec.muscleFractions[muscle] ?? 1.0;
    if (rec.category === 'hard') hard += fraction;
    else if (rec.category === 'sub') partial += fraction;
    if (share > 0) {
      effective += share;
      tonnage += rec.tonnage * fraction;
      fatigueCost += rec.fatigueCost * fraction;
      sessions.add(`${rec.day}:${rec.sessionId}`);
    }
  });

  return {
    hardSets: r1(hard),
    partialSets: r1(partial),
    effectiveSets: r1(effective),
    tonnage: r0(tonnage),
    sessions: sessions.size,
    fatigueCost: r1(fatigueCost),
  };
}

export function averageMetrics(records, muscle, today, weeks = 4) {
  const totals = { hardSets: 0, partialSets: 0, effectiveSets: 0, tonnage: 0 };
  for (let index = 0; index < weeks; index += 1) {
    const end = today - 7 * index;
    const metrics = windowMetrics(records, muscle, end - 6, end);
    totals.hardSets += metrics.hardSets;
    totals.partialSets += metrics.partialSets;
    totals.effectiveSets += metrics.effectiveSets;
    totals.tonnage += metrics.tonnage;
  }
  return {
    hardSets: r1(totals.hardSets / weeks),
    partialSets: r1(totals.partialSets / weeks),
    effectiveSets: r1(totals.effectiveSets / weeks),
    tonnage: r0(totals.tonnage / weeks),
    weeks,
  };
}

export function targetFor(state, muscle) {
  const config = (state.muscles || {})[muscle] || {};
  const fallback = DEFAULT_TARGETS[muscle] || { min: 8, max: 14 };
  return {
    min: Number(config.targetMin ?? fallback.min),
    max: Number(config.targetMax ?? fallback.max),
  };
}

export function volumeStatus(hardSets, target) {
  const low = target.min;
  const high = target.max;
  if (hardSets < low) {
    const gap = r1(low - hardSets);
    return {
      level: 'under',
      label: '不足',
      message: `目標範囲(${g(low)}〜${g(high)})に対して約${g(gap)}セット少ない状態です`,
    };
  }
  if (hardSets > high) {
    const over = r1(hardSets - high);
    return {
      level: 'over',
      label: '多すぎる可能性',
      message: `目標範囲(${g(low)}〜${g(high)})を約${g(over)}セット上回っています。回復とパフォーマンス推移を確認してください`,
    };
  }
  return {
    level: 'in_range',
    label: '適正',
    message: `設定した目標範囲(${g(low)}〜${g(high)})の中に入っています`,
  };
}

export function daysSinceLast(records, muscle, today) {
  let last = null;
  records.forEach((rec) => {
    if ((rec.contributions[muscle] || 0) > 0 && rec.day <= today) {
      if (last === null || rec.day > last) last = rec.day;
    }
  });
  return last === null ? null : today - last;
}

export function performanceTrend(records, muscle, today, rules) {
  const recentStart = today - 13;
  const baseStart = recentStart - 28;
  const baseEnd = recentStart - 1;
  const recent = new Map();
  const baseline = new Map();

  records.forEach((rec) => {
    if ((rec.muscleFractions[muscle] || 0) < 1.0) return;
    if (rec.category === 'prep' || rec.e1rm <= 0) return;
    if (rec.day >= recentStart && rec.day <= today) {
      if (!recent.has(rec.exerciseId)) recent.set(rec.exerciseId, []);
      recent.get(rec.exerciseId).push(rec.e1rm);
    } else if (rec.day >= baseStart && rec.day <= baseEnd) {
      if (!baseline.has(rec.exerciseId)) baseline.set(rec.exerciseId, []);
      baseline.get(rec.exerciseId).push(rec.e1rm);
    }
  });

  const ratios = [];
  recent.forEach((values, exerciseId) => {
    const baseValues = baseline.get(exerciseId);
    if (!baseValues || baseValues.length === 0) return;
    const mean = baseValues.reduce((a, b) => a + b, 0) / baseValues.length;
    ratios.push(Math.max(...values) / mean);
  });

  if (ratios.length === 0) {
    return { direction: 'unknown', label: 'データ不足', changePct: null, detail: '比較できる過去データがまだありません' };
  }

  const ratio = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  const change = r1((ratio - 1) * 100);
  if (ratio >= 1.02) {
    return { direction: 'up', label: 'パフォーマンス上昇', changePct: change, detail: `直近の推定1RMが基準比 +${g(change)}%` };
  }
  if (ratio <= rules.performanceDropRatio) {
    return { direction: 'down', label: 'パフォーマンス低下', changePct: change, detail: `直近の推定1RMが基準比 ${g(change)}%` };
  }
  return {
    direction: 'flat',
    label: '横ばい',
    changePct: change,
    detail: `直近の推定1RMは基準比 ${change > 0 ? '+' : ''}${g(change)}%`,
  };
}

export function muscleReport(state, records, muscle, today, rules) {
  const week = windowMetrics(records, muscle, today - 6, today);
  const prev = windowMetrics(records, muscle, today - 13, today - 7);
  const avg4 = averageMetrics(records, muscle, today, 4);
  const target = targetFor(state, muscle);
  const config = (state.muscles || {})[muscle] || {};
  let priority = config.priority || 'normal';
  if (!PRIORITIES[priority]) priority = 'normal';

  return {
    key: muscle,
    label: MUSCLE_LABELS[muscle] || muscle,
    priority,
    priorityLabel: PRIORITIES[priority].label,
    target,
    week,
    prevWeek: prev,
    avg4w: avg4,
    deltaHardSets: r1(week.hardSets - prev.hardSets),
    status: volumeStatus(week.hardSets, target),
    daysSinceLast: daysSinceLast(records, muscle, today),
    trend: performanceTrend(records, muscle, today, rules),
  };
}

export function allMuscleReports(state, records, today, rules) {
  return MUSCLE_KEYS.map((key) => muscleReport(state, records, key, today, rules));
}

export function weeklySeries(records, muscle, today, weeks = 8) {
  const series = [];
  for (let index = weeks - 1; index >= 0; index -= 1) {
    const end = today - 7 * index;
    const start = end - 6;
    const metrics = windowMetrics(records, muscle, start, end);
    series.push({
      weekStart: fromDay(start),
      weekEnd: fromDay(end),
      hardSets: metrics.hardSets,
      effectiveSets: metrics.effectiveSets,
      tonnage: metrics.tonnage,
    });
  }
  return series;
}

export function e1rmSeries(records, muscle, today, days = 84) {
  const start = today - days;
  const grouped = new Map();
  records.forEach((rec) => {
    if ((rec.muscleFractions[muscle] || 0) < 1.0) return;
    if (rec.category === 'prep' || rec.e1rm <= 0 || rec.day < start || rec.day > today) return;
    const key = `${rec.day}:${rec.exerciseId}`;
    const current = grouped.get(key);
    if (!current || rec.e1rm > current.e1rm) {
      grouped.set(key, {
        date: rec.date,
        exerciseId: rec.exerciseId,
        exerciseName: rec.exerciseName,
        e1rm: rec.e1rm,
        weight: rec.weight,
        reps: rec.reps,
        rir: rec.rir,
      });
    }
  });
  return [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function topRepsSeries(records, exerciseId, today, days = 84) {
  const start = today - days;
  const grouped = new Map();
  records.forEach((rec) => {
    if (rec.exerciseId !== exerciseId || rec.category === 'prep') return;
    if (rec.day < start || rec.day > today) return;
    const key = `${rec.day}:${rec.weight}`;
    const current = grouped.get(key);
    if (!current || rec.reps > current.reps) {
      grouped.set(key, { date: rec.date, weight: rec.weight, reps: rec.reps, rir: rec.rir, e1rm: rec.e1rm });
    }
  });
  return [...grouped.values()].sort((a, b) => a.date.localeCompare(b.date) || a.weight - b.weight);
}

// =====================================================================
// progression.py — 漸進的過負荷
// =====================================================================

export const DECISION_LABELS = {
  start: '初回・記録待ち',
  increase_load: '重量を上げる',
  technical_hold: '同重量で技術的成功を狙う',
  add_reps: 'レップを伸ばす',
  hold: '重量維持',
  add_set: 'セット数を増やす',
  deload: '重量を下げて立て直す',
};

export function exerciseDefaults(exercise, rules) {
  const isLower = !!exercise.lower;
  const stepDefault = isLower ? rules.loadStepLowerKg : rules.loadStepUpperKg;
  return {
    repMin: Number(exercise.targetRepMin ?? 8),
    repMax: Number(exercise.targetRepMax ?? 12),
    sets: Math.trunc(Number(exercise.targetSets ?? 3)),
    rirMin: Number(exercise.targetRirMin ?? 1),
    rirMax: Number(exercise.targetRirMax ?? 3),
    step: Number(exercise.weightStep ?? stepDefault),
  };
}

export function roundToStep(weight, step) {
  if (step <= 0) return r1(weight);
  return r2(Math.round(weight / step) * step);
}

export function sessionsForExercise(records, exerciseId) {
  const grouped = new Map();
  records.forEach((rec) => {
    if (rec.exerciseId !== exerciseId || rec.category === 'prep') return;
    const key = `${rec.day}:${rec.sessionId}`;
    if (!grouped.has(key)) grouped.set(key, { day: rec.day, sessionId: rec.sessionId, items: [] });
    grouped.get(key).items.push(rec);
  });

  return [...grouped.values()]
    .sort((a, b) => a.day - b.day)
    .map(({ day, sessionId, items }) => {
      const weights = items.map((item) => item.weight);
      // 最も多く使われた重量（同数なら重い方）をワーキングウェイトとする
      let workingWeight = 0;
      let bestCount = -1;
      [...new Set(weights)].forEach((w) => {
        const count = weights.filter((x) => x === w).length;
        if (count > bestCount || (count === bestCount && w > workingWeight)) {
          bestCount = count; workingWeight = w;
        }
      });
      const working = items.filter((item) => item.weight === workingWeight);
      return {
        day,
        date: fromDay(day),
        sessionId,
        sets: items,
        workingWeight,
        workingSets: working.length ? working : items,
        hardSets: items.filter((item) => item.category === 'hard').length,
        subSets: items.filter((item) => item.category === 'sub').length,
        totalReps: items.reduce((sum, item) => sum + item.reps, 0),
        tonnage: items.reduce((sum, item) => sum + item.tonnage, 0),
        bestE1rm: items.reduce((best, item) => Math.max(best, item.e1rm), 0),
        formBreakdown: items.some((item) => item.formBreakdown),
      };
    });
}

function describeSets(items) {
  return items.map((item) => `${g(item.weight)}kg × ${g(item.reps)}回 RIR${g(item.rir)}`
    + (item.formBreakdown ? '（フォーム破綻）' : ''));
}

export function detectStall(summaries, rules) {
  const window = rules.stallSessions;
  if (summaries.length < window) {
    return { stalled: false, reason: '判定に必要なセッション数が不足しています' };
  }
  const recent = summaries.slice(-window);
  const bestFirst = recent[0].bestE1rm;
  const bestLast = Math.max(...recent.map((item) => item.bestE1rm));
  const tonnageFirst = recent[0].tonnage;
  const tonnageLast = Math.max(...recent.map((item) => item.tonnage));

  if (bestLast <= bestFirst * 1.005 && tonnageLast <= tonnageFirst * 1.02) {
    return {
      stalled: true,
      reason: `直近${window}セッションで推定1RM・総ボリュームがいずれも伸びていません`,
      options: [
        '同重量でセット数を1つ増やす（ボリュームでの進歩）',
        'レップ範囲を少し高い側にずらす',
        '1〜2セッション重量を10%ほど下げて技術と回復を整える',
        'その筋群の週間セット数と回復日数を確認する',
      ],
    };
  }
  return { stalled: false, reason: '推定1RMまたは総ボリュームが伸びています' };
}

export function evaluateExercise(exercise, records, today, rules, muscleStatus = null) {
  const config = exerciseDefaults(exercise, rules);
  const summaries = sessionsForExercise(records, exercise.id);
  const targets = exerciseMuscles(exercise, rules);
  let primary = (targets.find((t) => t.fraction >= 1.0) || {}).muscle;
  if (primary === undefined && targets.length) primary = targets[0].muscle;

  const base = {
    id: exercise.id,
    name: exercise.name || '',
    muscles: targets,
    primaryMuscle: primary ?? null,
    target: {
      repMin: config.repMin,
      repMax: config.repMax,
      sets: config.sets,
      rirMin: config.rirMin,
      rirMax: config.rirMax,
      step: config.step,
    },
    history: summaries.slice(-8).map((item) => ({
      date: item.date,
      workingWeight: item.workingWeight,
      hardSets: item.hardSets,
      tonnage: r0(item.tonnage),
      bestE1rm: item.bestE1rm,
    })),
  };

  if (summaries.length === 0) {
    return {
      ...base,
      lastSession: null,
      decision: {
        code: 'start',
        label: DECISION_LABELS.start,
        reason: 'この種目の記録がまだありません。まず1回記録してください',
        notes: [],
      },
      next: {
        weight: Number(exercise.currentWeight || 0),
        repMin: config.repMin,
        repMax: config.repMax,
        sets: config.sets,
        rirMin: config.rirMin,
        rirMax: config.rirMax,
      },
      alternative: null,
      stall: { stalled: false, reason: '記録なし' },
      bestE1rm: 0.0,
    };
  }

  const last = summaries[summaries.length - 1];
  const working = last.workingSets;
  const weight = last.workingWeight;
  const reps = working.map((item) => item.reps);
  const minReps = Math.min(...reps);
  const meanReps = reps.reduce((a, b) => a + b, 0) / reps.length;
  const achievedTop = reps.every((r) => r >= config.repMax);
  const belowRirFloor = working.some((item) => item.rir < config.rirMin);
  const formBreakdown = working.some((item) => item.formBreakdown);
  const dropoff = reps.length > 1 ? reps[0] - reps[reps.length - 1] : 0;
  const hardCount = working.filter((item) => item.category === 'hard').length;
  const allSoft = working.every((item) => item.category !== 'hard');

  const notes = [];
  if (allSoft) notes.push('前回はRIR4以上のセットのみでした（ハードセットとしては数えていません）');
  if (working.length < config.sets) notes.push(`前回のセット数(${working.length})が目標(${config.sets})より少ない状態です`);
  if (dropoff >= 4) notes.push(`セット間のレップ低下が大きめです（${g(reps[0])}→${g(reps[reps.length - 1])}）`);

  let decision;
  let nextPlan;

  if (achievedTop && !formBreakdown && !belowRirFloor && !allSoft) {
    const newWeight = roundToStep(weight + config.step, config.step);
    decision = {
      code: 'increase_load',
      label: DECISION_LABELS.increase_load,
      reason: `前回 ${g(weight)}kg で全セット目標上限(${g(config.repMax)}回)を達成し、RIRも目標下限(${g(config.rirMin)})を下回っていません`,
      notes,
    };
    nextPlan = {
      weight: newWeight,
      repMin: config.repMin,
      repMax: config.repMax,
      sets: config.sets,
      rirMin: config.rirMin,
      rirMax: config.rirMax,
    };
  } else if (achievedTop && (formBreakdown || belowRirFloor)) {
    const cause = [];
    if (belowRirFloor) cause.push(`RIRが目標下限(${g(config.rirMin)})を下回った`);
    if (formBreakdown) cause.push('フォーム破綻の記録がある');
    decision = {
      code: 'technical_hold',
      label: DECISION_LABELS.technical_hold,
      reason: `レップ目標は達成していますが、${cause.join('・')}ため、単純な成功とは扱いません。同重量で技術的に成立させることを次回の目標にします`,
      notes: [...notes, '重量の進歩より、同じ重量をRIR管理内で扱えるかを優先します'],
    };
    nextPlan = {
      weight,
      repMin: config.repMin,
      repMax: config.repMax,
      sets: config.sets,
      rirMin: Math.max(config.rirMin, 1),
      rirMax: config.rirMax,
    };
  } else if (minReps >= config.repMin) {
    decision = {
      code: 'add_reps',
      label: DECISION_LABELS.add_reps,
      reason: `前回は ${g(weight)}kg で ${g(minReps)}〜${g(Math.max(...reps))}回。目標範囲内なので重量は維持し、各セット+1回を狙います`,
      notes,
    };
    nextPlan = {
      weight,
      repMin: Math.min(config.repMax, minReps + 1),
      repMax: config.repMax,
      sets: config.sets,
      rirMin: config.rirMin,
      rirMax: config.rirMax,
    };
  } else {
    const previous = summaries.length >= 2 ? summaries[summaries.length - 2] : null;
    const previousFailed = !!previous
      && previous.workingWeight >= weight
      && Math.min(...previous.workingSets.map((item) => item.reps)) < config.repMin;
    if (previousFailed) {
      const newWeight = roundToStep(weight * rules.deloadRatio, config.step);
      decision = {
        code: 'deload',
        label: DECISION_LABELS.deload,
        reason: `2セッション連続で目標下限(${g(config.repMin)}回)に届いていません。重量を ${g(newWeight)}kg に調整して再度積み上げます`,
        notes: [...notes, '低下が疲労由来か、単発の不調かは回復状況も併せて確認してください'],
      };
      nextPlan = {
        weight: newWeight,
        repMin: config.repMin,
        repMax: config.repMax,
        sets: config.sets,
        rirMin: config.rirMin,
        rirMax: config.rirMax,
      };
    } else {
      decision = {
        code: 'hold',
        label: DECISION_LABELS.hold,
        reason: `前回は ${g(weight)}kg で最少 ${g(minReps)}回。目標下限(${g(config.repMin)}回)に届いていないため重量は据え置きます`,
        notes,
      };
      nextPlan = {
        weight,
        repMin: config.repMin,
        repMax: config.repMax,
        sets: config.sets,
        rirMin: config.rirMin,
        rirMax: config.rirMax,
      };
    }
  }

  const stall = detectStall(summaries, rules);

  // 重量以外の進歩（ボリュームでの進歩）を必ず選択肢として出す
  let alternative = null;
  const statusLevel = (muscleStatus || {}).level;
  if (['add_reps', 'hold', 'technical_hold'].includes(decision.code) && statusLevel === 'under') {
    alternative = {
      code: 'add_set',
      label: DECISION_LABELS.add_set,
      reason: `対象筋群の週間ハードセットが目標範囲を下回っています。重量ではなくセット数(${config.sets}→${config.sets + 1})で進歩させる選択肢もあります`,
    };
  } else if (stall.stalled && statusLevel !== 'over') {
    alternative = {
      code: 'add_set',
      label: DECISION_LABELS.add_set,
      reason: '停滞シグナルが出ています。1セット追加してボリュームを変えるのも選択肢です',
    };
  }

  return {
    ...base,
    lastSession: {
      date: last.date,
      daysAgo: today - last.day,
      workingWeight: weight,
      setLines: describeSets(last.sets),
      hardSets: last.hardSets,
      subSets: last.subSets,
      tonnage: r0(last.tonnage),
      bestE1rm: last.bestE1rm,
      minReps,
      meanReps: r1(meanReps),
      achievedTop,
      belowRirFloor,
      formBreakdown,
      hardCount,
    },
    decision,
    next: nextPlan,
    alternative,
    stall,
    bestE1rm: summaries.reduce((best, item) => Math.max(best, item.bestE1rm), 0),
  };
}

export function evaluateAll(state, records, today, rules, muscleStatuses = {}) {
  return (state.exercises || [])
    .filter((exercise) => exercise && exercise.id)
    .map((exercise) => {
      const targets = exerciseMuscles(exercise, rules);
      const primary = (targets.find((t) => t.fraction >= 1.0) || {}).muscle;
      return evaluateExercise(exercise, records, today, rules, muscleStatuses[primary] || null);
    });
}

// =====================================================================
// fatigue.py — 疲労管理シグナル（断定しない）
// =====================================================================

const signal = (level, code, message, muscle = null) => ({ level, code, message, muscle });

export function volumeSignals(muscleReports, rules) {
  const signals = [];
  muscleReports.forEach((report) => {
    const week = report.week.hardSets;
    const prev = report.prevWeek.hardSets;
    const avg = report.avg4w.hardSets;
    const label = report.label;

    if (prev > 0 && week >= prev * rules.volumeSpikeRatio) {
      const increase = r0((week / prev - 1) * 100);
      signals.push(signal('watch', 'volume_increase',
        `${label}: 週間ハードセットが前週比 +${increase}%（${g(prev)} → ${g(week)}）と増加しています`, report.key));
    }
    if (avg > 0 && week <= avg * 0.6 && week > 0) {
      signals.push(signal('info', 'volume_drop',
        `${label}: 今週のハードセットが4週平均(${g(avg)})を下回っています（${g(week)}）`, report.key));
    }
    if (report.status.level === 'over' && prev > report.target.max) {
      signals.push(signal('watch', 'volume_over_streak',
        `${label}: 2週続けて目標範囲の上限を超えています。回復状況を確認してください`, report.key));
    }
  });
  return signals;
}

export function performanceSignals(muscleReports) {
  const signals = [];
  muscleReports.forEach((report) => {
    const trend = report.trend;
    if (trend.direction === 'down') {
      signals.push(signal('watch', 'performance_down',
        `${report.label}: 直近のパフォーマンスが基準比 ${g(trend.changePct)}% です`, report.key));
    } else if (trend.direction === 'up') {
      signals.push(signal('info', 'performance_up',
        `${report.label}: 直近のパフォーマンスが基準比 +${g(trend.changePct)}% です`, report.key));
    }
  });
  return signals;
}

export function intensitySignals(records, today) {
  const start = today - 6;
  let totalZero = 0;
  let totalHard = 0;
  let formBreaks = 0;

  records.forEach((rec) => {
    if (rec.day < start || rec.day > today || rec.category === 'prep') return;
    totalHard += 1;
    if (rec.formBreakdown) formBreaks += 1;
    if (rec.rir <= 0) totalZero += 1;
  });

  const signals = [];
  if (totalHard >= 6 && totalZero / totalHard >= 0.5) {
    signals.push(signal('watch', 'high_intensity_streak',
      `過去7日のセットのうち ${totalZero}/${totalHard} が RIR0 でした。限界セットが連続しています`));
  }
  if (formBreaks >= 3) {
    signals.push(signal('watch', 'form_breakdown_streak',
      `過去7日でフォーム破綻の記録が ${formBreaks} セットあります`));
  }
  return signals;
}

export function frequencySignals(muscleReports, rules) {
  const signals = [];
  muscleReports.forEach((report) => {
    const days = report.daysSinceLast;
    if (days === null) {
      if (report.priority === 'high') {
        signals.push(signal('info', 'never_trained', `${report.label}（最優先設定）はまだ記録がありません`, report.key));
      }
      return;
    }
    if (days >= 10 && report.target.min > 0) {
      signals.push(signal('info', 'long_gap', `${report.label}: 前回トレーニングから ${days} 日経過しています`, report.key));
    } else if (days < rules.recoveryHintDays && report.week.hardSets > 0) {
      signals.push(signal('info', 'short_gap', `${report.label}: 前回から ${days} 日です（回復状況と相談してください）`, report.key));
    }
  });
  return signals;
}

export function collectSignals(records, muscleReports, today, rules) {
  const signals = [
    ...volumeSignals(muscleReports, rules),
    ...performanceSignals(muscleReports),
    ...intensitySignals(records, today),
    ...frequencySignals(muscleReports, rules),
  ];
  const order = { watch: 0, info: 1 };
  return signals
    .map((item, index) => ({ item, index }))
    .sort((a, b) => (order[a.item.level] ?? 2) - (order[b.item.level] ?? 2) || a.index - b.index)
    .map(({ item }) => item);
}

// =====================================================================
// planner.py — 今日やるべきこと
// =====================================================================

function readinessFactor(days) {
  if (days === null || days === undefined) return [1.2, 'まだ記録がありません'];
  if (days <= 0) return [0.15, '今日すでに実施済みです'];
  if (days === 1) return [0.6, '前回から1日です'];
  if (days === 2) return [1.0, '前回から2日です'];
  if (days <= 4) return [1.15, `前回から${days}日です`];
  return [1.25, `前回から${days}日空いています`];
}

function focusCount(daysPerWeek) {
  if (daysPerWeek >= 5) return 2;
  if (daysPerWeek >= 3) return 3;
  return 4;
}

export function rankMuscles(muscleReports) {
  const ranked = [];
  muscleReports.forEach((report) => {
    const target = report.target;
    if (target.max <= 0) return;
    const midpoint = (target.min + target.max) / 2;
    const done = report.week.hardSets;
    const deficit = midpoint - done;
    const priorityWeight = PRIORITIES[report.priority].weight;
    const [readiness, readinessNote] = readinessFactor(report.daysSinceLast);
    let score = deficit * priorityWeight * readiness;
    if (report.status.level === 'over') score -= 2.0;
    if (report.trend.direction === 'down') score -= 1.0;
    ranked.push({
      key: report.key,
      label: report.label,
      score: r2(score),
      deficitToMid: r1(deficit),
      deficitToMin: r1(Math.max(0, target.min - done)),
      roomToMax: r1(target.max - done),
      priority: report.priority,
      daysSinceLast: report.daysSinceLast,
      readinessNote,
      status: report.status,
      trend: report.trend,
      week: report.week,
      target,
    });
  });
  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

function exerciseSortKey(evaluation) {
  const last = evaluation.lastSession;
  return [last ? 0 : 1, last ? -last.daysAgo : -999, evaluation.name];
}

function sessionsThisWeek(records, today) {
  const start = today - 6;
  return new Set(records.filter((rec) => rec.day >= start && rec.day <= today).map((rec) => rec.day)).size;
}

export function buildPlan(state, muscleReports, evaluations, records, today, signals) {
  const profile = state.profile || {};
  const daysPerWeek = Math.trunc(Number(profile.daysPerWeek || 4));
  const sessionsLeft = Math.max(1, daysPerWeek - sessionsThisWeek(records, today));

  const ranked = rankMuscles(muscleReports);
  const slots = focusCount(daysPerWeek);
  const candidates = ranked.filter((item) => item.score > 0);
  let focus = candidates.slice(0, slots);

  const notes = [];
  let restSuggested = false;
  if (focus.length === 0) {
    restSuggested = true;
    notes.push('すべての筋群が目標範囲に達しているか、直近で刺激済みです。軽い日・休養日にする選択肢があります');
    focus = ranked.slice(0, 1);
  }

  const doneToday = new Set(records.filter((rec) => rec.day === today && rec.category !== 'prep')
    .map((rec) => rec.exerciseId));

  const items = [];
  const projected = {};

  focus.forEach((muscle) => {
    const options = evaluations.filter((item) => item.primaryMuscle === muscle.key && !doneToday.has(item.id));
    if (options.length === 0) {
      notes.push(`${muscle.label}: 対象種目が登録されていません（設定から追加できます）`);
      return;
    }
    options.sort((a, b) => {
      const ka = exerciseSortKey(a);
      const kb = exerciseSortKey(b);
      return ka[0] - kb[0] || ka[1] - kb[1] || String(ka[2]).localeCompare(String(kb[2]));
    });

    const maxExercises = muscle.priority === 'high' ? 3 : 2;
    const need = muscle.deficitToMid;
    const count = Math.max(1, Math.min(maxExercises, Math.ceil(Math.max(need, 1) / 3)));
    const chosen = options.slice(0, count);

    let plannedSets = 0;
    chosen.forEach((evaluation) => {
      const plan = { ...evaluation.next };
      const room = muscle.roomToMax - plannedSets;
      if (room < plan.sets) {
        plan.sets = room >= 1 ? Math.max(1, Math.trunc(room)) : 1;
        notes.push(`${muscle.label}: 目標範囲の上限に近いため、セット数を控えめに提案しています`);
      }
      plannedSets += plan.sets;
      items.push({
        exerciseId: evaluation.id,
        name: evaluation.name,
        muscle: muscle.key,
        muscleLabel: muscle.label,
        ...plan,
        decisionCode: evaluation.decision.code,
        decisionLabel: evaluation.decision.label,
        reason: evaluation.decision.reason,
        alternative: evaluation.alternative || null,
        lastSession: evaluation.lastSession || null,
      });
    });

    projected[muscle.key] = {
      label: muscle.label,
      before: muscle.week.hardSets,
      after: r1(muscle.week.hardSets + plannedSets),
      target: muscle.target,
    };
  });

  const watch = signals.filter((s) => s.level === 'watch');
  if (watch.length) {
    notes.push('注意して見たいシグナルがあります: ' + watch.slice(0, 2).map((s) => s.message).join(' / '));
  }

  return {
    date: fromDay(today),
    restSuggested,
    sessionsLeftThisWeek: sessionsLeft,
    focus: focus.map((item) => ({
      muscle: item.key,
      label: item.label,
      priority: item.priority,
      reason: `週間ハードセット ${g(item.week.hardSets)} / 目標 ${g(item.target.min)}〜${g(item.target.max)}・${item.readinessNote}`,
    })),
    items,
    projected,
    notes,
    ranking: ranked,
  };
}

// =====================================================================
// analyze.py — 入口
// =====================================================================

export function analyze(state, todayValue = null) {
  const rules = mergeRules((state.settings || {}).rules);
  const today = toDay(todayValue) ?? toDay(new Date().toISOString().slice(0, 10));

  const records = flattenSets(state, rules);
  const muscleReports = allMuscleReports(state, records, today, rules);
  const statuses = Object.fromEntries(muscleReports.map((report) => [report.key, report.status]));
  const evaluations = evaluateAll(state, records, today, rules, statuses);
  const signals = collectSignals(records, muscleReports, today, rules);
  const plan = buildPlan(state, muscleReports, evaluations, records, today, signals);

  return {
    today: fromDay(today),
    rules,
    summary: buildSummary(records, muscleReports, today),
    muscles: muscleReports,
    exercises: evaluations,
    signals,
    plan,
    charts: buildCharts(records, evaluations, today),
  };
}

function buildSummary(records, muscleReports, today) {
  const weekStart = today - 6;
  const weekRecords = records.filter((rec) => rec.day >= weekStart && rec.day <= today);
  const proximity = weekRecords.filter((rec) => rec.category !== 'prep').map((rec) => rec.proximity);

  return {
    weekSessions: new Set(weekRecords.map((rec) => rec.day)).size,
    weekHardSets: weekRecords.filter((rec) => rec.category === 'hard').length,
    weekSubSets: weekRecords.filter((rec) => rec.category === 'sub').length,
    weekPrepSets: weekRecords.filter((rec) => rec.category === 'prep').length,
    weekTonnage: r0(weekRecords.reduce((sum, rec) => sum + rec.tonnage, 0)),
    avgProximity: proximity.length ? r2(proximity.reduce((a, b) => a + b, 0) / proximity.length) : null,
    musclesInRange: muscleReports.filter((m) => m.status.level === 'in_range').length,
    musclesUnder: muscleReports.filter((m) => m.status.level === 'under').length,
    musclesOver: muscleReports.filter((m) => m.status.level === 'over').length,
    totalSetsLogged: records.length,
    trainedToday: records.some((rec) => rec.day === today),
  };
}

function buildCharts(records, evaluations, today) {
  const weeklyByMuscle = {};
  const e1rmByMuscle = {};
  MUSCLE_KEYS.forEach((key) => {
    weeklyByMuscle[key] = weeklySeries(records, key, today, 8);
    e1rmByMuscle[key] = e1rmSeries(records, key, today);
  });
  const topRepsByExercise = {};
  evaluations.forEach((item) => { topRepsByExercise[item.id] = topRepsSeries(records, item.id, today); });
  return { weeklyByMuscle, e1rmByMuscle, topRepsByExercise };
}

export function bootstrapPayload() {
  return {
    muscles: MUSCLES,
    priorities: Object.entries(PRIORITIES).map(([key, value]) => ({ key, label: value.label })),
    defaultTargets: DEFAULT_TARGETS,
    defaultRules: DEFAULT_RULES,
    exerciseLibrary: EXERCISE_LIBRARY,
  };
}

// =====================================================================
// demo.py — デモデータ（動作確認用。実データではない）
// =====================================================================

const DEMO_PLAN = {
  upper_a: ['ベンチプレス', 'ラットプルダウン', 'ショルダープレス', 'バーベルカール', 'ケーブルプレスダウン'],
  lower_a: ['バックスクワット', 'ルーマニアンデッドリフト', 'レッグカール', 'カーフレイズ'],
  upper_b: ['インクラインダンベルプレス', 'バーベルロウ', 'サイドレイズ', 'インクラインダンベルカール', 'スカルクラッシャー'],
  lower_b: ['レッグプレス', 'ヒップスラスト', 'レッグエクステンション', 'カーフレイズ'],
};

const DEMO_START_WEIGHT = {
  'ベンチプレス': 75, 'インクラインダンベルプレス': 26, 'ラットプルダウン': 60, 'バーベルロウ': 60,
  'ショルダープレス': 40, 'サイドレイズ': 10, 'バーベルカール': 30, 'インクラインダンベルカール': 12,
  'ケーブルプレスダウン': 30, 'スカルクラッシャー': 25, 'バックスクワット': 95, 'レッグプレス': 150,
  'レッグエクステンション': 50, 'ルーマニアンデッドリフト': 90, 'レッグカール': 45,
  'ヒップスラスト': 100, 'カーフレイズ': 60,
};

/** 再現性のある簡易乱数（線形合同法）。 */
function makeRng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

export function buildDemoState(todayISO, weeks = 6) {
  const today = toDay(todayISO) ?? toDay(new Date().toISOString().slice(0, 10));
  const rng = makeRng(20260908);
  const pick = (list) => list[Math.floor(rng() * list.length)];

  const library = Object.fromEntries(EXERCISE_LIBRARY.map((item) => [item.name, item]));
  const usedNames = [...new Set(Object.values(DEMO_PLAN).flat())].sort();

  const exercises = usedNames.map((name, index) => {
    const template = library[name];
    return {
      id: `ex${index + 1}`,
      name,
      muscles: template.muscles,
      lower: template.lower,
      targetRepMin: 8,
      targetRepMax: 12,
      targetSets: 3,
      targetRirMin: 1,
      targetRirMax: 3,
      weightStep: template.lower ? 5 : 2.5,
      currentWeight: DEMO_START_WEIGHT[name],
    };
  });
  const ids = Object.fromEntries(exercises.map((ex) => [ex.name, ex.id]));

  const weights = { ...DEMO_START_WEIGHT };
  const sessions = [];
  const dayCycle = ['upper_a', 'lower_a', 'upper_b', 'lower_b'];
  const offsets = [0, 1, 3, 5];

  for (let weekIndex = weeks - 1; weekIndex >= 0; weekIndex -= 1) {
    const weekEnd = today - 7 * weekIndex;
    const weekStart = weekEnd - 6;
    offsets.forEach((offset, slot) => {
      const sessionDay = weekStart + offset;
      if (sessionDay > today) return;
      const dayKey = dayCycle[slot % dayCycle.length];
      const sets = [];
      DEMO_PLAN[dayKey].forEach((name) => {
        const weight = weights[name];
        const baseReps = pick([12, 11, 10, 12]);
        for (let setIndex = 0; setIndex < 3; setIndex += 1) {
          const reps = Math.max(5, baseReps - setIndex - pick([0, 0, 1]));
          const rir = Math.max(0, Math.min(4, 3 - setIndex - pick([0, 1])));
          sets.push({
            exerciseId: ids[name],
            weight,
            reps,
            rir,
            formBreakdown: rir === 0 && rng() < 0.12,
          });
        }
        if (baseReps >= 12 && rng() < 0.55) {
          weights[name] = r1(weight + (library[name].lower ? 5 : 2.5));
        }
      });
      sessions.push({ id: `s-${fromDay(sessionDay)}-${slot}`, date: fromDay(sessionDay), sets });
    });
  }

  exercises.forEach((exercise) => { exercise.currentWeight = weights[exercise.name]; });

  const priorities = { chest: 'high', back: 'high', shoulders: 'normal', calves: 'low' };
  const muscles = {};
  MUSCLE_KEYS.forEach((key) => {
    muscles[key] = {
      priority: priorities[key] || 'normal',
      targetMin: DEFAULT_TARGETS[key].min,
      targetMax: DEFAULT_TARGETS[key].max,
    };
  });

  return {
    version: 1,
    profile: { bodyweightKg: 74, trainingYears: 4, daysPerWeek: 4, goal: 'hypertrophy', unit: 'kg' },
    muscles,
    exercises,
    sessions,
    settings: { rules: {} },
  };
}
