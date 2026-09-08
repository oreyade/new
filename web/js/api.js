// Python 側の解析エンジンを呼ぶだけの薄いラッパ。

async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.error || `${path} が失敗しました (${res.status})`);
  }
  return res.json();
}

export async function bootstrap() {
  const res = await fetch('/api/bootstrap');
  if (!res.ok) throw new Error('初期データの取得に失敗しました');
  return res.json();
}

export function analyze(state, today) {
  return post('/api/analyze', { state, today });
}

export async function demoState(today) {
  const payload = await post('/api/demo', { today });
  return payload.state;
}
