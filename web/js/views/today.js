// TODAY: 「今日何をやるべきか」を最上部に置く。
import { el, num, signed, statusPillClass, trendMark, daysAgoLabel } from '../util.js';

export function renderToday(ctx) {
  const { analysis } = ctx;
  const root = el('div');
  if (!analysis) {
    root.appendChild(el('div', { class: 'card', text: '解析中です…' }));
    return root;
  }

  const { plan, summary, muscles, signals } = analysis;

  // --- 週サマリ -------------------------------------------------------
  root.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'card__head' }, [
      el('div', { class: 'card__title', text: '過去7日間' }),
      el('div', { class: 'pill', text: `${summary.weekSessions} セッション` }),
    ]),
    el('div', { class: 'grid-3' }, [
      statTile('ハードセット', num(summary.weekHardSets), 'RIR0〜3'),
      statTile('準ハードセット', num(summary.weekSubSets), 'RIR4以上'),
      statTile('総ボリューム', `${num(summary.weekTonnage)}`, 'kg×レップ'),
    ]),
    el('div', { class: 'hint', text: `目標範囲内の筋群 ${summary.musclesInRange} / 不足 ${summary.musclesUnder} / 上限超え ${summary.musclesOver}` }),
  ]));

  // --- 今日の処方 -----------------------------------------------------
  const todayCard = el('div', { class: 'card' });
  todayCard.appendChild(el('div', { class: 'card__head' }, [
    el('div', { class: 'card__title', text: 'TODAY — 今日やるべきこと' }),
    el('div', { class: 'pill pill--info', text: plan.restSuggested ? '軽い日/休養も選択肢' : `${plan.items.length} 種目` }),
  ]));

  if (plan.focus.length) {
    todayCard.appendChild(el('div', { class: 'row wrap', style: 'margin-bottom:6px' },
      plan.focus.map((f) => el('span', { class: 'pill pill--ok', text: `${f.label}` }))));
    plan.focus.forEach((f) => {
      todayCard.appendChild(el('div', { class: 'tiny muted', text: `${f.label}: ${f.reason}` }));
    });
  }

  if (plan.items.length === 0) {
    todayCard.appendChild(el('div', { class: 'note', style: 'margin-top:8px', text: '提案できる種目がありません。設定から種目を追加してください。' }));
  }

  plan.items.forEach((item) => {
    todayCard.appendChild(prescriptionCard(item, ctx));
  });

  plan.notes.forEach((note) => todayCard.appendChild(el('div', { class: 'note', style: 'margin-top:8px', text: note })));
  root.appendChild(todayCard);

  // --- 筋群の週間ハードセット -----------------------------------------
  root.appendChild(el('h2', { class: 'section', text: '筋群別 週間ハードセット' }));
  muscles
    .slice()
    .sort((a, b) => b.week.hardSets - a.week.hardSets)
    .forEach((m) => root.appendChild(muscleRow(m, ctx)));

  // --- シグナル -------------------------------------------------------
  root.appendChild(el('h2', { class: 'section', text: '記録から読み取れること' }));
  const signalBox = el('div', { class: 'card' });
  if (signals.length === 0) {
    signalBox.appendChild(el('div', { class: 'muted small', text: '特筆すべき変化はありません。' }));
  }
  signals.slice(0, 8).forEach((s) => {
    signalBox.appendChild(el('div', { class: `signal signal--${s.level}` }, [el('span', { text: s.message })]));
  });
  signalBox.appendChild(el('div', { class: 'hint', text: '※ 医学的な診断ではありません。記録された数値の変化を説明しているだけです。' }));
  root.appendChild(signalBox);

  return root;
}

function statTile(title, value, sub) {
  return el('div', { class: 'card card--flat', style: 'margin:0;padding:10px' }, [
    el('div', { class: 'tiny muted', text: title }),
    el('div', { class: 'big-num', text: value }),
    el('div', { class: 'tiny muted', text: sub }),
  ]);
}

function prescriptionCard(item, ctx) {
  const card = el('div', { class: 'card card--flat rx', style: 'margin-top:10px' });
  card.appendChild(el('div', { class: 'row row--between' }, [
    el('div', {}, [
      el('div', { class: 'rx__name', text: item.name }),
      el('div', { class: 'tiny muted', text: item.muscleLabel }),
    ]),
    el('span', { class: 'pill', text: item.decisionLabel }),
  ]));

  const isNew = item.decisionCode === 'start';
  card.appendChild(el('div', { class: 'rx__numbers' }, [
    rxNum(isNew && !item.weight ? '—' : `${num(item.weight)}`, 'kg'),
    rxNum(`${num(item.repMin)}〜${num(item.repMax)}`, 'reps'),
    rxNum(`${item.sets}`, 'sets'),
    rxNum(`${num(item.rirMin)}〜${num(item.rirMax)}`, 'RIR'),
  ]));

  card.appendChild(el('div', { class: 'tiny muted', text: item.reason }));
  if (item.lastSession) {
    card.appendChild(el('div', { class: 'tiny muted', style: 'margin-top:4px',
      text: `前回(${daysAgoLabel(item.lastSession.daysAgo)}): ${item.lastSession.setLines.join(' / ')}` }));
  }
  if (item.alternative) {
    card.appendChild(el('div', { class: 'note', style: 'margin-top:8px',
      text: `別案: ${item.alternative.label} — ${item.alternative.reason}` }));
  }
  card.appendChild(el('button', {
    class: 'btn btn--primary btn--block', style: 'margin-top:10px',
    onclick: () => ctx.navigate('log', { exerciseId: item.exerciseId }),
    text: 'この種目を記録する',
  }));
  return card;
}

function rxNum(value, label) {
  return el('div', { class: 'rx__num' }, [el('b', { text: value }), el('span', { text: label })]);
}

function muscleRow(m, ctx) {
  const target = m.target;
  const max = Math.max(target.max * 1.4, m.week.hardSets * 1.1, 1);
  const pct = (v) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  const fillClass = { under: 'is-under', over: 'is-over', in_range: '' }[m.status.level] || '';

  return el('button', {
    class: 'mrow',
    onclick: () => ctx.navigate('muscles', { focus: m.key }),
  }, [
    el('div', { class: 'mrow__top' }, [
      el('div', { class: 'row' }, [
        el('span', { class: 'mrow__name', text: m.label }),
        m.priority !== 'normal' ? el('span', { class: 'pill tiny', text: m.priorityLabel }) : null,
      ]),
      el('div', { class: 'row' }, [
        el('span', { class: 'mono', text: `${num(m.week.hardSets)} セット` }),
        el('span', { class: `pill ${statusPillClass(m.status.level)}`, text: m.status.label }),
      ]),
    ]),
    el('div', { class: 'vbar' }, [
      el('div', { class: 'vbar__range', style: `left:${pct(target.min)};width:${pct(target.max - target.min)}` }),
      el('div', { class: `vbar__fill ${fillClass}`, style: `width:${pct(m.week.hardSets)}` }),
    ]),
    el('div', { class: 'mrow__stats' }, [
      el('span', { text: `目標 ${num(target.min)}〜${num(target.max)}` }),
      el('span', { text: `前週比 ${signed(m.deltaHardSets)}` }),
      el('span', { text: `4週平均 ${num(m.avg4w.hardSets)}` }),
      el('span', { text: `${trendMark(m.trend.direction)} ${m.trend.label}` }),
      el('span', { text: `前回 ${daysAgoLabel(m.daysSinceLast)}` }),
    ]),
  ]);
}
