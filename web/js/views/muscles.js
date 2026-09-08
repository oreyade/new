// 筋群ごとの状態。週間ハードセット / 4週平均 / パフォーマンス / 前回からの日数。
import { el, num, signed, statusPillClass, trendMark, daysAgoLabel } from '../util.js';
import * as store from '../store.js';

export function renderMuscles(ctx) {
  const root = el('div');
  const analysis = ctx.analysis;
  if (!analysis) return el('div', { class: 'card', text: '解析中です…' });

  root.appendChild(el('div', { class: 'note', text:
    '目標セット数はあなたが設定した値です。固定の「最適セット数」は存在しないという前提で、'
    + '設定範囲と実績、そしてパフォーマンス推移を並べて表示しています。' }));

  const focus = ctx.params.focus;
  const ordered = [...analysis.muscles].sort((a, b) => {
    if (a.key === focus) return -1;
    if (b.key === focus) return 1;
    return 0;
  });

  ordered.forEach((m) => root.appendChild(muscleCard(m, ctx, m.key === focus)));
  return root;
}

function muscleCard(m, ctx, expanded) {
  const state = store.getState();
  const config = state.muscles[m.key] || {};
  const card = el('div', { class: 'card' });

  card.appendChild(el('div', { class: 'row row--between' }, [
    el('div', { class: 'row' }, [
      el('strong', { text: m.label }),
      el('span', { class: 'pill', text: m.priorityLabel }),
    ]),
    el('span', { class: `pill ${statusPillClass(m.status.level)}`, text: m.status.label }),
  ]));

  card.appendChild(el('div', { class: 'grid-3', style: 'margin-top:10px' }, [
    stat(num(m.week.hardSets), '今週ハードセット'),
    stat(num(m.prevWeek.hardSets), '前週'),
    stat(num(m.avg4w.hardSets), '4週平均'),
  ]));

  card.appendChild(el('div', { class: 'mrow__stats', style: 'margin-top:8px' }, [
    el('span', { text: `前週比 ${signed(m.deltaHardSets)}` }),
    el('span', { text: `準ハードセット ${num(m.week.partialSets)}` }),
    el('span', { text: `換算セット ${num(m.week.effectiveSets)}` }),
    el('span', { text: `総ボリューム ${num(m.week.tonnage)}kg` }),
    el('span', { text: `前回から ${daysAgoLabel(m.daysSinceLast)}` }),
  ]));

  card.appendChild(el('div', { class: 'note', style: 'margin-top:8px', text: m.status.message }));
  card.appendChild(el('div', { class: 'note', style: 'margin-top:6px',
    text: `${trendMark(m.trend.direction)} ${m.trend.label} — ${m.trend.detail}` }));

  // 目標範囲と優先度の編集
  const editor = el('div', { style: `margin-top:10px; ${expanded ? '' : ''}` });
  editor.appendChild(el('div', { class: 'card__title', text: '週間目標セット数（自分で設定する）' }));
  editor.appendChild(el('div', { class: 'grid-3' }, [
    field('下限', config.targetMin ?? m.target.min, (v) => {
      store.update((s) => { s.muscles[m.key] = { ...s.muscles[m.key], targetMin: v }; });
      ctx.refresh();
    }),
    field('上限', config.targetMax ?? m.target.max, (v) => {
      store.update((s) => { s.muscles[m.key] = { ...s.muscles[m.key], targetMax: v }; });
      ctx.refresh();
    }),
    el('label', { class: 'field' }, [
      el('span', { text: '優先度' }),
      el('select', {
        onchange: (e) => {
          store.update((s) => { s.muscles[m.key] = { ...s.muscles[m.key], priority: e.target.value }; });
          ctx.refresh();
        },
      }, (store.getMaster()?.priorities || []).map((p) => el('option', {
        value: p.key, text: p.label, selected: (config.priority || 'normal') === p.key,
      }))),
    ]),
  ]));
  card.appendChild(editor);

  // この筋群の種目と次回目標
  const exercises = (ctx.analysis.exercises || []).filter((item) => item.primaryMuscle === m.key);
  if (exercises.length) {
    card.appendChild(el('div', { class: 'divider' }));
    card.appendChild(el('div', { class: 'card__title', text: '種目と次回の目標' }));
    exercises.forEach((item) => {
      card.appendChild(el('div', { class: 'setline', style: 'align-items:flex-start' }, [
        el('div', { class: 'setline__main' }, [
          el('div', {}, [
            el('strong', { text: item.name }),
            el('span', { class: 'pill tiny', style: 'margin-left:6px', text: item.decision.label }),
          ]),
          el('div', { class: 'tiny muted', text:
            `次回: ${num(item.next.weight)}kg × ${num(item.next.repMin)}〜${num(item.next.repMax)} × ${item.next.sets}セット / RIR ${num(item.next.rirMin)}〜${num(item.next.rirMax)}` }),
          item.stall.stalled ? el('div', { class: 'tiny', style: 'color:var(--warn)', text: `停滞シグナル: ${item.stall.reason}` }) : null,
        ]),
        el('button', { class: 'btn btn--sm', text: '記録',
          onclick: () => ctx.navigate('log', { exerciseId: item.id }) }),
      ]));
    });
  }

  return card;
}

function stat(value, label) {
  return el('div', { class: 'card card--flat', style: 'margin:0;padding:8px;text-align:center' }, [
    el('div', { class: 'big-num', style: 'font-size:22px', text: value }),
    el('div', { class: 'tiny muted', text: label }),
  ]);
}

function field(label, value, onChange) {
  return el('label', { class: 'field' }, [
    el('span', { text: label }),
    el('input', {
      type: 'number', inputmode: 'numeric', min: '0', value: String(value),
      onchange: (e) => onChange(Number(e.target.value)),
    }),
  ]);
}
