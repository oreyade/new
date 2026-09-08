// 進捗: 筋肥大「そのもの」ではなく、それを支持するトレーニング指標の推移。
import { el, num, formatDate } from '../util.js';
import { barChart, lineChart } from '../charts.js';

export function renderProgress(ctx) {
  const analysis = ctx.analysis;
  if (!analysis) return el('div', { class: 'card', text: '解析中です…' });

  const root = el('div');
  const muscleKey = ctx.params.muscle || analysis.muscles[0].key;
  const muscle = analysis.muscles.find((m) => m.key === muscleKey) || analysis.muscles[0];

  root.appendChild(el('div', { class: 'picker' }, analysis.muscles.map((m) => el('button', {
    class: `picker__item ${m.key === muscle.key ? 'is-active' : ''}`,
    text: m.label,
    onclick: () => ctx.navigate('progress', { muscle: m.key, exerciseId: ctx.params.exerciseId }),
  }))));

  const weekly = analysis.charts.weeklyByMuscle[muscle.key] || [];
  const labels = weekly.map((w) => formatDate(w.weekStart));

  root.appendChild(chartCard(
    `${muscle.label}: 週間ハードセット（8週）`,
    barChart(weekly.map((w) => w.hardSets), labels, { band: [muscle.target.min, muscle.target.max] }),
    `帯は設定した目標範囲 ${num(muscle.target.min)}〜${num(muscle.target.max)}。黄=不足 / 緑=範囲内 / 赤=上限超え。`,
  ));

  root.appendChild(chartCard(
    `${muscle.label}: 週間トレーニングボリューム（kg×レップ）`,
    lineChart(weekly.map((w) => w.tonnage), labels, { color: '#a78bfa' }),
    '重量×レップの総和。セット数だけでは見えない負荷の総量を確認できます。',
  ));

  // 推定1RMは種目ごとに水準が違うため、その筋群で最も記録数が多い1種目に絞って描く。
  const e1rmAll = analysis.charts.e1rmByMuscle[muscle.key] || [];
  const e1rm = dominantExerciseSeries(e1rmAll);
  root.appendChild(chartCard(
    `${muscle.label}: 推定1RM推移${e1rm.name ? `（${e1rm.name}）` : ''}`,
    lineChart(e1rm.points.map((p) => p.e1rm), e1rm.points.map((p) => formatDate(p.date)), { color: '#60a5fa' }),
    '推定1RM = 重量 ×(1+(レップ+RIR)/30)。実測値ではなく推定であり、筋肥大量そのものではありません。',
  ));

  // 種目単位: 同一重量での最大レップ
  const exercises = analysis.exercises.filter((item) => item.primaryMuscle === muscle.key);
  if (exercises.length) {
    const exerciseId = exercises.some((e) => e.id === ctx.params.exerciseId)
      ? ctx.params.exerciseId : exercises[0].id;
    const exercise = exercises.find((e) => e.id === exerciseId);
    root.appendChild(el('h2', { class: 'section', text: '種目別' }));
    root.appendChild(el('div', { class: 'picker' }, exercises.map((item) => el('button', {
      class: `picker__item ${item.id === exerciseId ? 'is-active' : ''}`,
      text: item.name,
      onclick: () => ctx.navigate('progress', { muscle: muscle.key, exerciseId: item.id }),
    }))));

    const reps = analysis.charts.topRepsByExercise[exerciseId] || [];
    const heaviest = topWeightSeries(reps);
    root.appendChild(chartCard(
      `${exercise.name}: 最も多く使った重量(${num(heaviest.weight)}kg)での最大レップ`,
      lineChart(heaviest.points.map((p) => p.reps), heaviest.points.map((p) => formatDate(p.date)), { color: '#4ade80' }),
      '同じ重量でレップが伸びているかどうかは、重量が変わらない期間の進歩を示します。',
    ));

    const history = exercise.history || [];
    root.appendChild(chartCard(
      `${exercise.name}: セッション別 総ボリューム`,
      barChart(history.map((h) => h.tonnage), history.map((h) => formatDate(h.date)), { color: '#38bdf8', showValues: false }),
      `ハードセット数の推移: ${history.map((h) => h.hardSets).join(' → ') || '—'}`,
    ));
  }

  root.appendChild(el('div', { class: 'note', text:
    'これらの指標は「筋肥大を支持するトレーニングパフォーマンス」の記録です。'
    + '筋肥大そのものを測定・推定しているわけではありません。' }));
  return root;
}

function dominantExerciseSeries(points) {
  const counts = new Map();
  points.forEach((p) => counts.set(p.exerciseId, (counts.get(p.exerciseId) || 0) + 1));
  let id = null; let best = -1;
  counts.forEach((count, key) => { if (count > best) { best = count; id = key; } });
  const filtered = points.filter((p) => p.exerciseId === id);
  return { name: filtered[0]?.exerciseName || '', points: filtered };
}

function topWeightSeries(points) {
  const counts = new Map();
  points.forEach((p) => counts.set(p.weight, (counts.get(p.weight) || 0) + 1));
  let weight = 0; let best = -1;
  counts.forEach((count, w) => {
    if (count > best || (count === best && w > weight)) { best = count; weight = w; }
  });
  return { weight, points: points.filter((p) => p.weight === weight) };
}

function chartCard(title, svg, caption) {
  return el('div', { class: 'card' }, [
    el('div', { class: 'card__title', style: 'margin-bottom:6px', text: title }),
    svg,
    el('div', { class: 'hint', text: caption }),
  ]);
}
