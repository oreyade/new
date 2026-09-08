"""疲労管理シグナル。

「オーバートレーニングです」のような断定・診断は行わない。
記録データから読み取れる事実だけを、そのまま言葉にする。
"""

from __future__ import annotations

from datetime import date, timedelta


def _signal(level: str, code: str, message: str, muscle: str | None = None) -> dict:
    return {"level": level, "code": code, "message": message, "muscle": muscle}


def volume_signals(muscle_reports: list[dict], rules: dict) -> list[dict]:
    """週間ボリュームの増減に関するシグナル。"""
    signals = []
    for report in muscle_reports:
        week = report["week"]["hardSets"]
        prev = report["prevWeek"]["hardSets"]
        avg = report["avg4w"]["hardSets"]
        label = report["label"]

        if prev > 0 and week >= prev * rules["volumeSpikeRatio"]:
            increase = round((week / prev - 1) * 100)
            signals.append(
                _signal(
                    "watch",
                    "volume_increase",
                    f"{label}: 週間ハードセットが前週比 +{increase}%（{prev:g} → {week:g}）と増加しています",
                    report["key"],
                )
            )
        if avg > 0 and week <= avg * 0.6 and week > 0:
            signals.append(
                _signal(
                    "info",
                    "volume_drop",
                    f"{label}: 今週のハードセットが4週平均({avg:g})を下回っています（{week:g}）",
                    report["key"],
                )
            )
        if report["status"]["level"] == "over" and prev > report["target"]["max"]:
            signals.append(
                _signal(
                    "watch",
                    "volume_over_streak",
                    f"{label}: 2週続けて目標範囲の上限を超えています。回復状況を確認してください",
                    report["key"],
                )
            )
    return signals


def performance_signals(muscle_reports: list[dict]) -> list[dict]:
    signals = []
    for report in muscle_reports:
        trend = report["trend"]
        if trend["direction"] == "down":
            signals.append(
                _signal(
                    "watch",
                    "performance_down",
                    f"{report['label']}: 直近のパフォーマンスが基準比 {trend['changePct']:g}% です",
                    report["key"],
                )
            )
        elif trend["direction"] == "up":
            signals.append(
                _signal(
                    "info",
                    "performance_up",
                    f"{report['label']}: 直近のパフォーマンスが基準比 +{trend['changePct']:g}% です",
                    report["key"],
                )
            )
    return signals


def intensity_signals(records: list[dict], today: date, rules: dict) -> list[dict]:
    """高強度セット（RIR 0）の連続に関するシグナル。"""
    start = today - timedelta(days=6)
    per_muscle: dict[str, int] = {}
    total_zero = 0
    total_hard = 0
    form_breaks = 0

    for rec in records:
        if not (start <= rec["date"] <= today) or rec["category"] == "prep":
            continue
        total_hard += 1
        if rec["formBreakdown"]:
            form_breaks += 1
        if rec["rir"] <= 0:
            total_zero += 1
            for muscle, share in rec["contributions"].items():
                if share >= 1.0:
                    per_muscle[muscle] = per_muscle.get(muscle, 0) + 1

    signals = []
    if total_hard >= 6 and total_zero / total_hard >= 0.5:
        signals.append(
            _signal(
                "watch",
                "high_intensity_streak",
                f"過去7日のセットのうち {total_zero}/{total_hard} が RIR0 でした。"
                "限界セットが連続しています",
            )
        )
    if form_breaks >= 3:
        signals.append(
            _signal(
                "watch",
                "form_breakdown_streak",
                f"過去7日でフォーム破綻の記録が {form_breaks} セットあります",
            )
        )
    return signals


def frequency_signals(muscle_reports: list[dict], rules: dict) -> list[dict]:
    signals = []
    for report in muscle_reports:
        days = report["daysSinceLast"]
        if days is None:
            if report["priority"] == "high":
                signals.append(
                    _signal(
                        "info",
                        "never_trained",
                        f"{report['label']}（最優先設定）はまだ記録がありません",
                        report["key"],
                    )
                )
            continue
        if days >= 10 and report["target"]["min"] > 0:
            signals.append(
                _signal(
                    "info",
                    "long_gap",
                    f"{report['label']}: 前回トレーニングから {days} 日経過しています",
                    report["key"],
                )
            )
        elif days < rules["recoveryHintDays"] and report["week"]["hardSets"] > 0:
            signals.append(
                _signal(
                    "info",
                    "short_gap",
                    f"{report['label']}: 前回から {days} 日です（回復状況と相談してください）",
                    report["key"],
                )
            )
    return signals


def collect_signals(records: list[dict], muscle_reports: list[dict], today: date, rules: dict) -> list[dict]:
    signals = (
        volume_signals(muscle_reports, rules)
        + performance_signals(muscle_reports)
        + intensity_signals(records, today, rules)
        + frequency_signals(muscle_reports, rules)
    )
    order = {"watch": 0, "info": 1}
    signals.sort(key=lambda s: order.get(s["level"], 2))
    return signals
