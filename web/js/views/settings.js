// 設定: プロフィール / 筋群の優先度と目標 / 種目 / 判定ルール / データ管理。
import { el, num, toast } from '../util.js';
import * as store from '../store.js';
import * as api from '../api.js';

export function renderSettings(ctx) {
  const state = store.getState();
  const master = store.getMaster();
  const root = el('div');

  // --- プロフィール ----------------------------------------------------
  const profile = state.profile;
  root.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card__title', text: 'プロフィール' }),
    el('div', { class: 'grid-2' }, [
      numberField('体重 (kg)', profile.bodyweightKg, (v) => setProfile(ctx, 'bodyweightKg', v)),
      numberField('トレーニング歴 (年)', profile.trainingYears, (v) => setProfile(ctx, 'trainingYears', v)),
      numberField('週あたりのトレーニング日数', profile.daysPerWeek, (v) => setProfile(ctx, 'daysPerWeek', v)),
      el('label', { class: 'field' }, [
        el('span', { text: '目標' }),
        el('select', { onchange: (e) => setProfile(ctx, 'goal', e.target.value) }, [
          el('option', { value: 'hypertrophy', text: '筋肥大', selected: profile.goal === 'hypertrophy' }),
          el('option', { value: 'hypertrophy_strength', text: '筋肥大（筋力も維持）', selected: profile.goal === 'hypertrophy_strength' }),
        ]),
      ]),
    ]),
    el('div', { class: 'hint', text: '週あたりの日数は「今日どの筋群をやるか」の提案（1日に扱う筋群の数）に使われます。' }),
  ]));

  // --- 筋群 -------------------------------------------------------------
  const muscleCard = el('div', { class: 'card' });
  muscleCard.appendChild(el('div', { class: 'card__title', text: '筋群の優先度と週間目標セット数' }));
  muscleCard.appendChild(el('div', { class: 'hint', style: 'margin-bottom:8px', text:
    '初期値は入力を省くためのものです。「週◯セットが最適」という固定値ではありません。' }));
  (master?.muscles || []).forEach((m) => {
    const config = state.muscles[m.key] || {};
    muscleCard.appendChild(el('div', { class: 'setline', style: 'gap:6px' }, [
      el('div', { style: 'flex:1;min-width:70px' }, [el('strong', { text: m.label })]),
      el('select', {
        style: 'width:auto;min-width:92px',
        onchange: (e) => updateMuscle(ctx, m.key, { priority: e.target.value }),
      }, (master.priorities || []).map((p) => el('option', {
        value: p.key, text: p.label, selected: (config.priority || 'normal') === p.key,
      }))),
      el('input', {
        type: 'number', inputmode: 'numeric', style: 'width:62px', value: String(config.targetMin ?? ''),
        onchange: (e) => updateMuscle(ctx, m.key, { targetMin: Number(e.target.value) }),
      }),
      el('span', { class: 'tiny muted', text: '〜' }),
      el('input', {
        type: 'number', inputmode: 'numeric', style: 'width:62px', value: String(config.targetMax ?? ''),
        onchange: (e) => updateMuscle(ctx, m.key, { targetMax: Number(e.target.value) }),
      }),
    ]));
  });
  root.appendChild(muscleCard);

  // --- 種目 -------------------------------------------------------------
  root.appendChild(el('h2', { class: 'section', text: '種目' }));
  root.appendChild(addExerciseCard(ctx));
  state.exercises.forEach((ex) => root.appendChild(exerciseCard(ex, ctx)));

  // --- 判定ルール --------------------------------------------------------
  const rules = { ...(master?.defaultRules || {}), ...(state.settings.rules || {}) };
  root.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card__title', text: '判定ルール（変更できます）' }),
    el('div', { class: 'grid-2' }, [
      numberField('ハードセットとみなすRIR上限', rules.hardSetRirMax, (v) => setRule(ctx, 'hardSetRirMax', v), 1),
      numberField('補助筋への換算率', rules.secondaryDefaultFraction, (v) => setRule(ctx, 'secondaryDefaultFraction', v), 0.1),
      numberField('RIR4の換算セット数', rules.partialCredit['4'], (v) => setPartial(ctx, '4', v), 0.05),
      numberField('RIR5の換算セット数', rules.partialCredit['5'], (v) => setPartial(ctx, '5', v), 0.05),
      numberField('停滞判定に使うセッション数', rules.stallSessions, (v) => setRule(ctx, 'stallSessions', v), 1),
      numberField('デロード時の重量比', rules.deloadRatio, (v) => setRule(ctx, 'deloadRatio', v), 0.01),
    ]),
    el('div', { class: 'hint', text:
      'RIR0〜3をハードセットとして扱うのは既定値です。RIR4以上は0でも1でもなく、部分的な換算値として別に集計します。' }),
  ]));

  // --- データ -----------------------------------------------------------
  root.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card__title', text: 'データ' }),
    el('div', { class: 'hint', style: 'margin-bottom:8px', text:
      `記録はこの端末のブラウザ(localStorage)に保存されています。セット数: ${countSets(state)}` }),
    el('div', { class: 'grid-2' }, [
      el('button', { class: 'btn', text: 'JSONで書き出す', onclick: () => exportJSON(state) }),
      el('button', { class: 'btn', text: 'JSONを読み込む', onclick: () => importJSON(ctx) }),
      el('button', { class: 'btn', text: 'デモデータを読み込む', onclick: () => loadDemo(ctx) }),
      el('button', { class: 'btn btn--danger', text: 'すべて削除', onclick: () => {
        if (confirm('保存されている記録をすべて削除します。よろしいですか？')) {
          store.reset(); ctx.refresh(); toast('削除しました');
        }
      } }),
    ]),
  ]));

  return root;
}

// --- 種目カード ----------------------------------------------------------

function addExerciseCard(ctx) {
  const master = store.getMaster();
  const library = master?.exerciseLibrary || [];
  const state = store.getState();
  const existing = new Set(state.exercises.map((ex) => ex.name));
  const options = library.filter((item) => !existing.has(item.name));

  const select = el('select', {}, [
    el('option', { value: '', text: '種目を選択…' }),
    ...options.map((item) => el('option', { value: item.name, text: item.name })),
  ]);

  const customName = el('input', { type: 'text', placeholder: '自作種目の名前' });
  const customMuscle = el('select', {}, (master?.muscles || []).map((m) => el('option', { value: m.key, text: m.label })));

  return el('div', { class: 'card' }, [
    el('div', { class: 'card__title', text: '種目を追加' }),
    el('label', { class: 'field' }, [el('span', { text: 'テンプレートから' }), select]),
    el('button', {
      class: 'btn btn--block', text: '追加', onclick: () => {
        const template = library.find((item) => item.name === select.value);
        if (!template) return toast('種目を選んでください');
        store.addExercise({ name: template.name, muscles: template.muscles, lower: template.lower });
        ctx.refresh(); toast(`${template.name} を追加しました`);
        return undefined;
      },
    }),
    el('div', { class: 'divider' }),
    el('div', { class: 'grid-2' }, [
      el('label', { class: 'field' }, [el('span', { text: '自作種目' }), customName]),
      el('label', { class: 'field' }, [el('span', { text: '対象筋群（主働）' }), customMuscle]),
    ]),
    el('button', {
      class: 'btn btn--block', text: '自作種目を追加', onclick: () => {
        if (!customName.value.trim()) return toast('種目名を入力してください');
        store.addExercise({
          name: customName.value.trim(),
          muscles: [{ muscle: customMuscle.value, fraction: 1.0 }],
          lower: ['quads', 'hamstrings', 'glutes', 'calves'].includes(customMuscle.value),
        });
        customName.value = '';
        ctx.refresh(); toast('追加しました');
        return undefined;
      },
    }),
  ]);
}

function exerciseCard(exercise, ctx) {
  const labels = (store.getMaster()?.muscles || []).reduce((acc, m) => ({ ...acc, [m.key]: m.label }), {});
  const targets = (exercise.muscles || [])
    .map((m) => `${labels[m.muscle] || m.muscle}${m.fraction < 1 ? `(${m.fraction})` : ''}`)
    .join(' / ');

  return el('div', { class: 'card card--flat' }, [
    el('div', { class: 'row row--between' }, [
      el('div', {}, [
        el('strong', { text: exercise.name }),
        el('div', { class: 'tiny muted', text: targets }),
      ]),
      el('button', { class: 'btn btn--sm btn--ghost btn--danger', text: '削除', onclick: () => {
        if (confirm(`${exercise.name} と、その記録を削除します。よろしいですか？`)) {
          store.removeExercise(exercise.id); ctx.refresh();
        }
      } }),
    ]),
    el('div', { class: 'grid-3', style: 'margin-top:8px' }, [
      numberField('目標レップ下限', exercise.targetRepMin, (v) => setExercise(ctx, exercise.id, 'targetRepMin', v), 1),
      numberField('目標レップ上限', exercise.targetRepMax, (v) => setExercise(ctx, exercise.id, 'targetRepMax', v), 1),
      numberField('目標セット数', exercise.targetSets, (v) => setExercise(ctx, exercise.id, 'targetSets', v), 1),
      numberField('目標RIR下限', exercise.targetRirMin, (v) => setExercise(ctx, exercise.id, 'targetRirMin', v), 1),
      numberField('目標RIR上限', exercise.targetRirMax, (v) => setExercise(ctx, exercise.id, 'targetRirMax', v), 1),
      numberField('増量ステップ(kg)', exercise.weightStep, (v) => setExercise(ctx, exercise.id, 'weightStep', v), 0.5),
    ]),
    el('div', { class: 'hint', text: `現在の重量: ${num(exercise.currentWeight)}kg（記録すると自動更新されます）` }),
  ]);
}

// --- 更新ヘルパ ----------------------------------------------------------

function setProfile(ctx, key, value) {
  store.update((s) => { s.profile[key] = typeof value === 'string' ? value : Number(value); });
  ctx.refresh();
}

function updateMuscle(ctx, key, patch) {
  store.update((s) => { s.muscles[key] = { ...s.muscles[key], ...patch }; });
  ctx.refresh();
}

function setRule(ctx, key, value) {
  store.update((s) => { s.settings.rules = { ...s.settings.rules, [key]: Number(value) }; });
  ctx.refresh();
}

function setPartial(ctx, key, value) {
  store.update((s) => {
    const current = s.settings.rules.partialCredit || {};
    s.settings.rules = { ...s.settings.rules, partialCredit: { ...current, [key]: Number(value) } };
  });
  ctx.refresh();
}

function setExercise(ctx, id, key, value) {
  store.update((s) => {
    const exercise = s.exercises.find((ex) => ex.id === id);
    if (exercise) exercise[key] = Number(value);
  });
  ctx.refresh();
}

function numberField(label, value, onChange, step = 0.5) {
  return el('label', { class: 'field' }, [
    el('span', { text: label }),
    el('input', {
      type: 'number', inputmode: 'decimal', step: String(step), value: value ?? '',
      onchange: (e) => onChange(e.target.value),
    }),
  ]);
}

function countSets(state) {
  return state.sessions.reduce((total, session) => total + session.sets.length, 0);
}

async function exportJSON(state) {
  const json = JSON.stringify(state, null, 2);
  const filename = `hypertrophy-log-${new Date().toISOString().slice(0, 10)}.json`;

  // claude.ai の Artifact として開かれている場合、ファイル保存は downloads 機能を通す
  if (typeof window.claude?.use === 'function') {
    const downloads = await window.claude.use('downloads');
    if (!downloads) return toast('この環境ではファイルの書き出しができません');
    try {
      await downloads.save({ filename, data: json });
      toast('書き出しました');
    } catch (err) {
      toast(err?.code === 'declined' ? '書き出しをキャンセルしました' : `書き出しできませんでした: ${err?.message || err}`);
    }
    return undefined;
  }

  // ローカルサーバ版 / ファイルを直接開いた場合は通常のダウンロード
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return undefined;
}

function importJSON(ctx) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.exercises || !data.sessions) throw new Error('形式が違います');
      store.replaceState({ ...store.defaultState(), ...data, onboarded: true });
      ctx.refresh();
      toast('読み込みました');
    } catch (err) {
      toast(`読み込みに失敗しました: ${err.message}`);
    }
  };
  input.click();
}

async function loadDemo(ctx) {
  if (!confirm('現在の記録をデモデータで置き換えます。よろしいですか？')) return;
  try {
    const demo = await api.demoState(store.todayISO());
    store.replaceState({ ...demo, onboarded: true });
    ctx.refresh();
    toast('デモデータを読み込みました');
  } catch (err) {
    toast(`失敗しました: ${err.message}`);
  }
}

export { loadDemo };
