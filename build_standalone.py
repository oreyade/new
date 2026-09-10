#!/usr/bin/env python3
"""web/ 以下を1つのHTMLファイルにまとめる（サーバ不要の配布用ビルド）。

  python3 build_standalone.py [出力先.html]

通常版は Python サーバが解析を担当するが、このビルドでは
web/js/engine.js（Python版エンジンの移植）をブラウザ内で直接呼ぶ。
UIのコードは通常版とまったく同じものを使う（api だけ差し替える）。
移植の一致は tests/parity_check.mjs で検証している。
"""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"

# (ファイル, 名前空間, 外側スコープへ展開する名前) を依存順に並べたもの
MODULES = [
    ("js/engine.js", "engineMod", []),
    ("js/util.js", "util", ["el", "clear", "num", "signed", "statusPillClass",
                            "trendMark", "toast", "formatDate", "daysAgoLabel"]),
    ("js/store.js", "store", []),
    (None, "api", []),  # サーバ呼び出しの代わりにブラウザ内エンジンを使う差し替え
    ("js/charts.js", "charts", ["barChart", "lineChart"]),
    ("js/views/today.js", "viewToday", ["renderToday"]),
    ("js/views/log.js", "viewLog", ["renderLog", "selectExercise"]),
    ("js/views/muscles.js", "viewMuscles", ["renderMuscles"]),
    ("js/views/progress.js", "viewProgress", ["renderProgress"]),
    ("js/views/settings.js", "viewSettings", ["renderSettings", "loadDemo"]),
    ("js/views/onboarding.js", "viewOnboarding", ["renderOnboarding"]),
]

API_SHIM = """// api.js の差し替え: HTTP ではなく、同じページ内のエンジンを直接呼ぶ。
export async function bootstrap() {
  return engineMod.bootstrapPayload();
}
export async function analyze(state, today) {
  return engineMod.analyze(state, today);
}
export async function demoState(today) {
  return engineMod.buildDemoState(today);
}
"""

IMPORT_RE = re.compile(r"^import\s.*?;\s*$", re.MULTILINE)
EXPORT_BRACE_RE = re.compile(r"^export\s*\{([^}]*)\}\s*;\s*$", re.MULTILINE)
EXPORT_DECL_RE = re.compile(r"^export\s+(async\s+)?(function|const|let|var|class)\s+([A-Za-z0-9_$]+)",
                            re.MULTILINE)


def transform(source: str) -> tuple[str, list[str]]:
    """ES module を IIFE に変換し、エクスポート名を返す。"""
    names = []
    for match in EXPORT_DECL_RE.finditer(source):
        names.append(match.group(3))
    for match in EXPORT_BRACE_RE.finditer(source):
        names.extend(part.strip() for part in match.group(1).split(",") if part.strip())

    body = IMPORT_RE.sub("", source)
    body = EXPORT_BRACE_RE.sub("", body)
    body = re.sub(r"^export\s+", "", body, flags=re.MULTILINE)

    if re.search(r"^import\s", body, re.MULTILINE):
        raise SystemExit("import 文を除去できませんでした（複数行の import は未対応）")

    unique = sorted(set(names))
    return body.strip(), unique


def build() -> str:
    html = (WEB / "index.html").read_text(encoding="utf-8")
    css = (WEB / "style.css").read_text(encoding="utf-8")

    # <body> の中身だけを取り出し、外側の枠（doctype/html/head/body）は Artifact 側に任せる
    body = re.search(r"<body>(.*)</body>", html, re.S).group(1)
    body = re.sub(r"<script[^>]*></script>", "", body).strip()

    chunks = []
    for path, namespace, hoisted in MODULES:
        source = API_SHIM if path is None else (WEB / path).read_text(encoding="utf-8")
        code, names = transform(source)
        label = path or "js/api.js (standalone shim)"
        chunks.append(
            f"// ===== {label} " + "=" * max(0, 60 - len(label)) + "\n"
            f"const {namespace} = (() => {{\n{code}\n"
            f"return {{ {', '.join(names)} }};\n}})();\n"
            + (f"const {{ {', '.join(hoisted)} }} = {namespace};\n" if hoisted else "")
        )

    app_code, _ = transform((WEB / "js/app.js").read_text(encoding="utf-8"))
    chunks.append("// ===== js/app.js " + "=" * 44 + f"\n{app_code}\n")

    return "\n".join([
        "<title>Hypertrophy Log</title>",
        f"<style>\n{css}\n</style>",
        body,
        '<script type="module">',
        "\n".join(chunks),
        "</script>",
        "",
    ])


def main():
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist" / "standalone.html"
    target.parent.mkdir(parents=True, exist_ok=True)
    output = build()
    target.write_text(output, encoding="utf-8")
    print(f"{target} ({len(output.encode('utf-8')) / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
