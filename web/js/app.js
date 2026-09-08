// 画面の切り替えと、解析エンジン呼び出しの取りまとめ。
import * as store from './store.js';
import * as api from './api.js';
import { clear, el, toast } from './util.js';
import { renderToday } from './views/today.js';
import { renderLog, selectExercise } from './views/log.js';
import { renderMuscles } from './views/muscles.js';
import { renderProgress } from './views/progress.js';
import { renderSettings } from './views/settings.js';
import { renderOnboarding } from './views/onboarding.js';

const TITLES = {
  today: 'TODAY', log: '記録', muscles: '筋群', progress: '進捗', settings: '設定',
};

const ctx = {
  view: 'today',
  params: {},
  analysis: null,
  error: null,
  logState: { exerciseId: null, date: store.todayISO(), weight: 20, reps: 10, rir: 2, formBreakdown: false },
  navigate,
  render,
  refresh,
};

const viewRoot = document.getElementById('view');

function navigate(view, params = {}) {
  ctx.view = view;
  ctx.params = params;
  if (view === 'log' && params.exerciseId) selectExercise(ctx, params.exerciseId);
  window.scrollTo({ top: 0 });
  render();
}

function render() {
  const state = store.getState();
  document.getElementById('headerTitle').textContent = TITLES[ctx.view] || '';
  document.getElementById('headerDate').textContent =
    new Date().toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric', weekday: 'short' });
  updateHeaderStatus();
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('is-active', tab.dataset.view === ctx.view);
  });

  clear(viewRoot);
  if (ctx.error) {
    viewRoot.appendChild(el('div', { class: 'card' }, [
      el('strong', { text: '解析サーバに接続できません' }),
      el('div', { class: 'small muted', text: ctx.error }),
      el('div', { class: 'hint', text: '記録データは端末に残っています。python3 run.py が動いているか確認してください。' }),
      el('button', { class: 'btn btn--block', style: 'margin-top:10px', text: '再試行', onclick: () => refresh() }),
    ]));
  }

  if (!state.onboarded) {
    viewRoot.appendChild(renderOnboarding(ctx));
    return;
  }

  const views = {
    today: renderToday, log: renderLog, muscles: renderMuscles,
    progress: renderProgress, settings: renderSettings,
  };
  viewRoot.appendChild((views[ctx.view] || renderToday)(ctx));
}

function updateHeaderStatus() {
  const node = document.getElementById('headerStatus');
  const analysis = ctx.analysis;
  if (!analysis) {
    node.textContent = '…';
    node.className = 'pill pill--muted';
    return;
  }
  const under = analysis.summary.musclesUnder;
  const over = analysis.summary.musclesOver;
  node.textContent = `今週 ${analysis.summary.weekHardSets} ハードセット`;
  node.className = `pill ${over > 0 ? 'pill--over' : under > 3 ? 'pill--warn' : 'pill--ok'}`;
}

let pending = null;
async function refresh() {
  clearTimeout(pending);
  pending = setTimeout(async () => {
    try {
      ctx.analysis = await api.analyze(store.getState(), store.todayISO());
      ctx.error = null;
    } catch (err) {
      ctx.error = err.message;
    }
    render();
  }, 60);
}

async function boot() {
  try {
    store.setMaster(await api.bootstrap());
  } catch (err) {
    toast('初期データの取得に失敗しました');
  }
  const state = store.load();
  if (!state.muscles || Object.keys(state.muscles).length === 0) store.reset();
  document.getElementById('tabbar').addEventListener('click', (event) => {
    const tab = event.target.closest('.tab');
    if (tab) navigate(tab.dataset.view);
  });
  render();
  await refresh();
}

boot();
