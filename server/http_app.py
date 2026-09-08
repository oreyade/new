"""標準ライブラリだけで動くアプリサーバ。

役割は2つだけ。
  1. web/ 以下の静的ファイルを配信する
  2. 解析エンジン(server/engine)を JSON API として公開する

サーバは状態を持たない。トレーニング記録はブラウザの localStorage にある。
"""

from __future__ import annotations

import json
import mimetypes
import posixpath
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from .engine import analyze
from .engine.constants import (
    DEFAULT_RULES,
    DEFAULT_TARGETS,
    EXERCISE_LIBRARY,
    MUSCLES,
    PRIORITIES,
)
from .engine.demo import build_demo_state
from .engine.sets import parse_date

WEB_ROOT = Path(__file__).resolve().parent.parent / "web"
MAX_BODY_BYTES = 8 * 1024 * 1024


class AppHandler(BaseHTTPRequestHandler):
    server_version = "HypertrophyMVP/0.1"

    # --- ルーティング ---------------------------------------------------

    def do_GET(self):  # noqa: N802
        path = urlparse(self.path).path
        if path == "/api/bootstrap":
            return self._send_json(200, bootstrap_payload())
        if path == "/api/health":
            return self._send_json(200, {"status": "ok"})
        if path.startswith("/api/"):
            return self._send_json(404, {"error": "unknown endpoint"})
        return self._send_static(path)

    def do_POST(self):  # noqa: N802
        path = urlparse(self.path).path
        try:
            payload = self._read_json()
        except ValueError as exc:
            return self._send_json(400, {"error": str(exc)})

        if path == "/api/analyze":
            state = payload.get("state")
            if not isinstance(state, dict):
                return self._send_json(400, {"error": "state (object) が必要です"})
            try:
                result = analyze(state, payload.get("today"))
            except Exception as exc:  # 解析失敗でもアプリを止めない
                return self._send_json(500, {"error": f"解析に失敗しました: {exc}"})
            return self._send_json(200, result)

        if path == "/api/demo":
            today = parse_date(payload.get("today")) or date.today()
            return self._send_json(200, {"state": build_demo_state(today)})

        return self._send_json(404, {"error": "unknown endpoint"})

    # --- ヘルパ ---------------------------------------------------------

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        if length > MAX_BODY_BYTES:
            raise ValueError("リクエストが大きすぎます")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError(f"JSONの解析に失敗しました: {exc}") from exc
        if not isinstance(data, dict):
            raise ValueError("JSONオブジェクトを送ってください")
        return data

    def _send_json(self, status: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_static(self, path: str):
        if path in ("", "/"):
            path = "/index.html"
        safe = posixpath.normpath(path).lstrip("/")
        target = (WEB_ROOT / safe).resolve()
        if not str(target).startswith(str(WEB_ROOT.resolve())) or not target.is_file():
            self.send_error(404, "Not Found")
            return
        content_type, _ = mimetypes.guess_type(str(target))
        body = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", f"{content_type or 'application/octet-stream'}; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):  # 静かにする
        return


def bootstrap_payload() -> dict:
    """クライアント初期化用のマスタデータ。"""
    return {
        "muscles": MUSCLES,
        "priorities": [
            {"key": key, "label": value["label"]} for key, value in PRIORITIES.items()
        ],
        "defaultTargets": DEFAULT_TARGETS,
        "defaultRules": DEFAULT_RULES,
        "exerciseLibrary": EXERCISE_LIBRARY,
    }


def serve(host: str = "127.0.0.1", port: int = 8000):
    httpd = ThreadingHTTPServer((host, port), AppHandler)
    print(f"筋肥大トレーニング管理アプリ (MVP)")
    print(f"  → http://{host}:{port}/  (Ctrl+C で終了)")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n終了しました")
    finally:
        httpd.server_close()
