// 初回設定。ここで入力するのは「あなたの前提」だけ。
import { el, toast } from '../util.js';
import * as store from '../store.js';
import { loadDemo } from './settings.js';

const STARTER = [
  'ベンチプレス', 'インクラインダンベルプレス', 'ラットプルダウン', 'バーベルロウ',
  'ショルダープレス', 'サイドレイズ', 'バーベルカール', 'ケーブルプレスダウン',
  'バックスクワット', 'ルーマニアンデッドリフト', 'レッグカール', 'ヒップスラスト', 'カーフレイズ',
];

export function renderOnboarding(ctx) {
  const state = store.getState();
  const master = store.getMaster();
  const root = el('div');

  root.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card__title', text: 'はじめに' }),
    el('p', { class: 'small', text:
      'このアプリの目的は記録を残すことではなく、「次のトレーニングで各筋群にどれだけ刺激を与えるか」を'
      + '判断できるようにすることです。まずあなたの前提を設定してください。' }),
  ]));

  root.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card__title', text: 'プロフィール' }),
    el('div', { class: 'grid-2' }, [
      numberField('体重 (kg)', state.profile.bodyweightKg, (v) => set('bodyweightKg', v)),
      numberField('トレーニング歴 (年)', state.profile.trainingYears, (v) => set('trainingYears', v)),
      numberField('週あたりの日数', state.profile.daysPerWeek, (v) => set('daysPerWeek', v)),
      el('label', { class: 'field' }, [
        el('span', { text: '目標' }),
        el('select', { disabled: true }, [el('option', { text: '筋肥大', selected: true })]),
      ]),
    ]),
  ]));

  const priorityCard = el('div', { class: 'card' });
  priorityCard.appendChild(el('div', { class: 'card__title', text: '筋群の優先度と週間目標セット数' }));
  priorityCard.appendChild(el('div', { class: 'hint', style: 'margin-bottom:8px', text:
    '目標セット数の初期値は入力を省くためのものです。あとからいつでも変更できます。' }));
  (master?.muscles || []).forEach((m) => {
    const config = state.muscles[m.key];
    priorityCard.appendChild(el('div', { class: 'setline', style: 'gap:6px' }, [
      el('div', { style: 'flex:1', text: m.label }),
      el('select', {
        style: 'width:auto;min-width:92px',
        onchange: (e) => store.update((s) => { s.muscles[m.key].priority = e.target.value; }),
      }, master.priorities.map((p) => el('option', {
        value: p.key, text: p.label, selected: config.priority === p.key,
      }))),
      el('input', { type: 'number', style: 'width:60px', value: String(config.targetMin),
        onchange: (e) => store.update((s) => { s.muscles[m.key].targetMin = Number(e.target.value); }) }),
      el('span', { class: 'tiny muted', text: '〜' }),
      el('input', { type: 'number', style: 'width:60px', value: String(config.targetMax),
        onchange: (e) => store.update((s) => { s.muscles[m.key].targetMax = Number(e.target.value); }) }),
    ]));
  });
  root.appendChild(priorityCard);

  root.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card__title', text: '種目' }),
    el('div', { class: 'hint', style: 'margin-bottom:8px',
      text: `登録済み: ${state.exercises.length} 種目（設定画面で追加・編集できます）` }),
    el('button', {
      class: 'btn btn--block', text: '基本種目をまとめて追加', onclick: () => {
        const library = master?.exerciseLibrary || [];
        const existing = new Set(store.getState().exercises.map((ex) => ex.name));
        STARTER.forEach((name) => {
          const template = library.find((item) => item.name === name);
          if (template && !existing.has(name)) {
            store.addExercise({ name: template.name, muscles: template.muscles, lower: template.lower });
          }
        });
        ctx.refresh();
        toast('基本種目を追加しました');
      },
    }),
  ]));

  root.appendChild(el('div', { class: 'sticky-actions' }, [
    el('button', { class: 'btn', text: 'デモデータで試す', onclick: () => loadDemo(ctx) }),
    el('button', {
      class: 'btn btn--primary', text: 'はじめる', onclick: () => {
        if (store.getState().exercises.length === 0) return toast('先に種目を追加してください');
        store.update((s) => { s.onboarded = true; });
        ctx.navigate('today');
        ctx.refresh();
        return undefined;
      },
    }),
  ]));

  function set(key, value) {
    store.update((s) => { s.profile[key] = Number(value); });
  }

  return root;
}

function numberField(label, value, onChange) {
  return el('label', { class: 'field' }, [
    el('span', { text: label }),
    el('input', { type: 'number', inputmode: 'decimal', value: String(value), onchange: (e) => onChange(e.target.value) }),
  ]);
}
