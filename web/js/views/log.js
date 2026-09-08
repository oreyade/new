// 記録画面。ジムでの片手操作を最優先にした入力UI。
// 重量 → レップ → RIR を、タップだけで完了できるようにしている。
import { el, num, toast, daysAgoLabel } from '../util.js';
import * as store from '../store.js';

const RIR_CHOICES = [
  { value: 0, hint: '限界' },
  { value: 1, hint: '' },
  { value: 2, hint: '' },
  { value: 3, hint: '' },
  { value: 4, hint: '余裕' },
  { value: 5, hint: '5+' },
];

export function renderLog(ctx) {
  const state = store.getState();
  const root = el('div');

  if (state.exercises.length === 0) {
    root.appendChild(el('div', { class: 'card' }, [
      el('div', { text: '種目が登録されていません。' }),
      el('button', {
        class: 'btn btn--primary btn--block', style: 'margin-top:10px',
        text: '設定で種目を追加する', onclick: () => ctx.navigate('settings'),
      }),
    ]));
    return root;
  }

  const log = ctx.logState;
  if (!log.exerciseId || !state.exercises.some((ex) => ex.id === log.exerciseId)) {
    selectExercise(ctx, (ctx.analysis?.plan.items[0]?.exerciseId) || state.exercises[0].id);
  }
  const exercise = store.exerciseById(log.exerciseId);
  const evaluation = ctx.analysis?.exercises.find((item) => item.id === log.exerciseId) || null;

  // --- 日付 ------------------------------------------------------------
  root.appendChild(el('div', { class: 'row row--between', style: 'margin-bottom:10px' }, [
    el('span', { class: 'card__title', text: '記録する日' }),
    el('input', {
      type: 'date', value: log.date, style: 'width:auto',
      onchange: (e) => { log.date = e.target.value || store.todayISO(); ctx.render(); },
    }),
  ]));

  // --- 種目ピッカー ----------------------------------------------------
  const planIds = (ctx.analysis?.plan.items || []).map((item) => item.exerciseId);
  const ordered = [
    ...state.exercises.filter((ex) => planIds.includes(ex.id)),
    ...state.exercises.filter((ex) => !planIds.includes(ex.id)),
  ];
  root.appendChild(el('div', { class: 'picker' }, ordered.map((ex) => el('button', {
    class: `picker__item ${ex.id === log.exerciseId ? 'is-active' : ''}`,
    text: (planIds.includes(ex.id) ? '◎ ' : '') + ex.name,
    onclick: () => { selectExercise(ctx, ex.id); ctx.render(); },
  }))));

  // --- 今回の目標 ------------------------------------------------------
  const plan = evaluation?.next;
  const targetCard = el('div', { class: 'card card--flat' });
  targetCard.appendChild(el('div', { class: 'row row--between' }, [
    el('div', { class: 'rx__name', text: exercise.name }),
    evaluation ? el('span', { class: 'pill', text: evaluation.decision.label }) : null,
  ]));
  if (plan) {
    targetCard.appendChild(el('div', { class: 'rx__numbers' }, [
      tile(plan.weight ? num(plan.weight) : '—', 'kg'), tile(`${num(plan.repMin)}〜${num(plan.repMax)}`, 'reps'),
      tile(String(plan.sets), 'sets'), tile(`${num(plan.rirMin)}〜${num(plan.rirMax)}`, 'RIR'),
    ]));
    targetCard.appendChild(el('div', { class: 'tiny muted', text: evaluation.decision.reason }));
  }
  if (evaluation?.lastSession) {
    targetCard.appendChild(el('div', { class: 'tiny muted', style: 'margin-top:4px',
      text: `前回(${daysAgoLabel(evaluation.lastSession.daysAgo)}): ${evaluation.lastSession.setLines.join(' / ')}` }));
  }
  root.appendChild(targetCard);

  // --- 入力: 重量 / レップ / RIR ---------------------------------------
  const input = el('div', { class: 'card stack' });
  const step = Number(exercise.weightStep || 2.5);

  input.appendChild(stepper({
    label: 'WEIGHT (kg)', value: log.weight, step,
    onChange: (v) => { log.weight = Math.max(0, round2(v)); ctx.render(); },
  }));
  input.appendChild(stepper({
    label: 'REPS', value: log.reps, step: 1,
    onChange: (v) => { log.reps = Math.max(1, Math.round(v)); ctx.render(); },
  }));

  input.appendChild(el('div', {}, [
    el('div', { class: 'tiny muted', style: 'margin-bottom:4px', text: 'RIR（あと何回できたか）' }),
    el('div', { class: 'rir-row' }, RIR_CHOICES.map((choice) => el('button', {
      class: `rir ${choice.value >= 4 ? 'is-sub' : ''} ${log.rir === choice.value ? 'is-active' : ''}`,
      onclick: () => { log.rir = choice.value; ctx.render(); },
    }, [
      el('span', { text: choice.value === 5 ? '5+' : String(choice.value) }),
      choice.hint ? el('small', { text: choice.hint }) : null,
    ]))),
    el('div', { class: 'row row--between', style: 'margin-top:8px;gap:10px' }, [
      el('button', {
        class: `btn btn--sm ${log.formBreakdown ? 'btn--danger' : 'btn--ghost'}`,
        style: 'white-space:nowrap',
        text: log.formBreakdown ? '☑ フォーム破綻' : '☐ フォーム破綻',
        onclick: () => { log.formBreakdown = !log.formBreakdown; ctx.render(); },
      }),
      el('span', { class: 'hint', style: 'margin:0;text-align:right',
        text: 'RIR0〜3をハードセットとして集計。RIR4以上は別集計。' }),
    ]),
  ]));
  root.appendChild(input);

  // --- 記録ボタン ------------------------------------------------------
  root.appendChild(el('div', { class: 'sticky-actions' }, [
    el('button', {
      class: 'btn', text: '前回セットをコピー',
      onclick: () => {
        const last = store.lastSetOf(log.exerciseId);
        if (!last) return toast('この種目の記録がまだありません');
        log.weight = last.weight; log.reps = last.reps; log.rir = last.rir;
        log.formBreakdown = !!last.formBreakdown;
        ctx.render();
        return undefined;
      },
    }),
    el('button', {
      class: 'btn btn--primary', text: 'セットを記録',
      onclick: () => {
        store.addSet(log.date, {
          exerciseId: log.exerciseId,
          weight: Number(log.weight),
          reps: Number(log.reps),
          rir: Number(log.rir),
          formBreakdown: !!log.formBreakdown,
        });
        const ex = store.exerciseById(log.exerciseId);
        if (ex) { ex.currentWeight = Number(log.weight); store.save(); }
        toast(`記録: ${num(log.weight)}kg × ${num(log.reps)} RIR${num(log.rir)}`);
        ctx.refresh();
      },
    }),
  ]));

  // --- 今日のセット ----------------------------------------------------
  const session = store.sessionFor(log.date);
  const doneForExercise = (session?.sets || []).filter((s) => s.exerciseId === log.exerciseId).length;
  root.appendChild(el('h2', { class: 'section', text: `${log.date} のセット` }));
  const listCard = el('div', { class: 'card' });
  if (plan) {
    listCard.appendChild(el('div', { class: 'row row--between', style: 'margin-bottom:8px' }, [
      el('span', { class: 'small muted', text: `${exercise.name}: 目標 ${plan.sets} セット` }),
      el('span', { class: `pill ${doneForExercise >= plan.sets ? 'pill--ok' : 'pill--muted'}`,
        text: `${doneForExercise} / ${plan.sets} セット完了` }),
    ]));
  }
  const sets = session?.sets || [];
  if (sets.length === 0) {
    listCard.appendChild(el('div', { class: 'muted small', text: 'まだ記録がありません。' }));
  }
  sets.forEach((set, index) => {
    const ex = store.exerciseById(set.exerciseId);
    const category = categoryOf(set.rir, ctx);
    listCard.appendChild(el('div', { class: `setline setline--${category}` }, [
      el('span', { class: 'setline__idx', text: String(index + 1) }),
      el('div', { class: 'setline__main' }, [
        el('div', { text: `${ex ? ex.name : '(削除済み種目)'}` }),
        el('div', { class: 'tiny muted', text:
          `${num(set.weight)}kg × ${num(set.reps)}回 · RIR${num(set.rir)} · ${categoryLabel(category)}`
          + (set.formBreakdown ? ' · フォーム破綻' : '') }),
      ]),
      el('button', { class: 'btn btn--sm btn--ghost btn--danger', text: '削除',
        onclick: () => { store.removeSet(log.date, index); ctx.refresh(); } }),
    ]));
  });
  root.appendChild(listCard);

  return root;
}

function tile(value, label) {
  return el('div', { class: 'rx__num' }, [el('b', { text: value }), el('span', { text: label })]);
}

function stepper({ label, value, step, onChange }) {
  return el('div', { class: 'stepper' }, [
    el('button', { class: 'stepper__btn', text: '−', onclick: () => onChange(Number(value) - step) }),
    el('div', { class: 'stepper__value' }, [
      el('input', {
        type: 'number', inputmode: 'decimal', value: String(value), step: String(step),
        onchange: (e) => onChange(Number(e.target.value)),
      }),
      el('span', { text: label }),
    ]),
    el('button', { class: 'stepper__btn', text: '＋', onclick: () => onChange(Number(value) + step) }),
  ]);
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

export function selectExercise(ctx, exerciseId) {
  const log = ctx.logState;
  log.exerciseId = exerciseId;
  const evaluation = ctx.analysis?.exercises.find((item) => item.id === exerciseId);
  const last = store.lastSetOf(exerciseId);
  const exercise = store.exerciseById(exerciseId);
  const plan = evaluation?.next;
  log.weight = plan?.weight || last?.weight || exercise?.currentWeight || 20;
  log.reps = Math.round(plan?.repMax ?? last?.reps ?? 10);
  const rirTarget = plan ? Math.round((plan.rirMin + plan.rirMax) / 2) : 2;
  log.rir = Math.min(5, Math.max(0, rirTarget));
  log.formBreakdown = false;
  if (!log.date) log.date = store.todayISO();
}

function categoryOf(rir, ctx) {
  const rules = ctx.analysis?.rules;
  const hardMax = rules?.hardSetRirMax ?? 3;
  const warmMin = rules?.warmupRirMin ?? 6;
  if (rir <= hardMax) return 'hard';
  if (rir >= warmMin) return 'prep';
  return 'sub';
}

function categoryLabel(category) {
  return { hard: 'ハードセット', sub: '準ハードセット(別集計)', prep: '準備セット' }[category];
}
