"""筋群ごとのボリューム集計と、目標範囲に対する状態判定。

「週◯セットが最適」という固定値は持たない。
ユーザーが設定した目標範囲と、実際の記録を比べるだけ。
"""

from __future__ import annotations

from datetime import date, timedelta

from .constants import DEFAULT_TARGETS, MUSCLE_KEYS, MUSCLE_LABELS, PRIORITIES


def window_metrics(records: list[dict], muscle: str, start: date, end: date) -> dict:
    """[start, end] の期間における筋群指標。end を含む。"""
    hard = 0.0
    partial = 0.0
    effective = 0.0
    tonnage = 0.0
    session_ids = set()
    fatigue_cost = 0.0

    for rec in records:
        if not (start <= rec["date"] <= end):
            continue
        share = rec["contributions"].get(muscle)
        if share is None:
            continue
        fraction = rec["muscleFractions"].get(muscle, 1.0)
        if rec["category"] == "hard":
            hard += fraction
        elif rec["category"] == "sub":
            partial += fraction
        if share > 0:
            effective += share
            tonnage += rec["tonnage"] * fraction
            fatigue_cost += rec["fatigueCost"] * fraction
            session_ids.add((rec["date"], rec["sessionId"]))

    return {
        "hardSets": round(hard, 1),
        "partialSets": round(partial, 1),
        "effectiveSets": round(effective, 1),
        "tonnage": round(tonnage),
        "sessions": len(session_ids),
        "fatigueCost": round(fatigue_cost, 1),
    }


def average_metrics(records: list[dict], muscle: str, today: date, weeks: int = 4) -> dict:
    """直近 N 週（7日単位）の1週あたり平均。"""
    totals = {"hardSets": 0.0, "partialSets": 0.0, "effectiveSets": 0.0, "tonnage": 0.0}
    for index in range(weeks):
        end = today - timedelta(days=7 * index)
        start = end - timedelta(days=6)
        metrics = window_metrics(records, muscle, start, end)
        for key in totals:
            totals[key] += metrics[key]
    return {
        "hardSets": round(totals["hardSets"] / weeks, 1),
        "partialSets": round(totals["partialSets"] / weeks, 1),
        "effectiveSets": round(totals["effectiveSets"] / weeks, 1),
        "tonnage": round(totals["tonnage"] / weeks),
        "weeks": weeks,
    }


def target_for(state: dict, muscle: str) -> dict:
    """ユーザー設定の週間目標セット数（未設定なら初期値）。"""
    config = (state.get("muscles") or {}).get(muscle) or {}
    default = DEFAULT_TARGETS.get(muscle, {"min": 8, "max": 14})
    return {
        "min": float(config.get("targetMin", default["min"])),
        "max": float(config.get("targetMax", default["max"])),
    }


def volume_status(hard_sets: float, target: dict) -> dict:
    """目標範囲に対する状態。断定ではなく、範囲との位置関係の説明。"""
    low, high = target["min"], target["max"]
    if hard_sets < low:
        gap = round(low - hard_sets, 1)
        return {
            "level": "under",
            "label": "不足",
            "message": f"目標範囲({low:g}〜{high:g})に対して約{gap:g}セット少ない状態です",
        }
    if hard_sets > high:
        over = round(hard_sets - high, 1)
        return {
            "level": "over",
            "label": "多すぎる可能性",
            "message": (
                f"目標範囲({low:g}〜{high:g})を約{over:g}セット上回っています。"
                "回復とパフォーマンス推移を確認してください"
            ),
        }
    return {
        "level": "in_range",
        "label": "適正",
        "message": f"設定した目標範囲({low:g}〜{high:g})の中に入っています",
    }


def days_since_last(records: list[dict], muscle: str, today: date) -> int | None:
    """その筋群を最後に刺激した日からの経過日数（ハード/準ハードのみ）。"""
    last: date | None = None
    for rec in records:
        if rec["contributions"].get(muscle, 0) > 0 and rec["date"] <= today:
            if last is None or rec["date"] > last:
                last = rec["date"]
    if last is None:
        return None
    return (today - last).days


def performance_trend(records: list[dict], muscle: str, today: date, rules: dict) -> dict:
    """筋群のパフォーマンス推移（推定1RMベースの相対変化）。

    直近14日のセッション最高推定1RM と、その前の28日間の平均を比較する。
    筋肥大そのものではなく「筋肥大を支持する指標」として扱う。
    """
    recent_start = today - timedelta(days=13)
    base_start = recent_start - timedelta(days=28)
    base_end = recent_start - timedelta(days=1)

    recent: dict[str, list[float]] = {}
    baseline: dict[str, list[float]] = {}

    for rec in records:
        if rec["muscleFractions"].get(muscle, 0) < 1.0:
            continue  # 主働筋の種目のみで評価する
        if rec["category"] == "prep" or rec["e1rm"] <= 0:
            continue
        if recent_start <= rec["date"] <= today:
            recent.setdefault(rec["exerciseId"], []).append(rec["e1rm"])
        elif base_start <= rec["date"] <= base_end:
            baseline.setdefault(rec["exerciseId"], []).append(rec["e1rm"])

    ratios = []
    for exercise_id, values in recent.items():
        base_values = baseline.get(exercise_id)
        if not base_values:
            continue
        ratios.append(max(values) / (sum(base_values) / len(base_values)))

    if not ratios:
        return {
            "direction": "unknown",
            "label": "データ不足",
            "changePct": None,
            "detail": "比較できる過去データがまだありません",
        }

    ratio = sum(ratios) / len(ratios)
    change = round((ratio - 1.0) * 100, 1)
    if ratio >= 1.02:
        return {
            "direction": "up",
            "label": "パフォーマンス上昇",
            "changePct": change,
            "detail": f"直近の推定1RMが基準比 +{change:g}%",
        }
    if ratio <= rules["performanceDropRatio"]:
        return {
            "direction": "down",
            "label": "パフォーマンス低下",
            "changePct": change,
            "detail": f"直近の推定1RMが基準比 {change:g}%",
        }
    return {
        "direction": "flat",
        "label": "横ばい",
        "changePct": change,
        "detail": f"直近の推定1RMは基準比 {change:+g}%",
    }


def muscle_report(state: dict, records: list[dict], muscle: str, today: date, rules: dict) -> dict:
    """筋群1つ分のダッシュボード用レポート。"""
    week = window_metrics(records, muscle, today - timedelta(days=6), today)
    prev = window_metrics(records, muscle, today - timedelta(days=13), today - timedelta(days=7))
    avg4 = average_metrics(records, muscle, today, weeks=4)
    target = target_for(state, muscle)
    config = (state.get("muscles") or {}).get(muscle) or {}
    priority = config.get("priority", "normal")
    if priority not in PRIORITIES:
        priority = "normal"

    delta = round(week["hardSets"] - prev["hardSets"], 1)
    return {
        "key": muscle,
        "label": MUSCLE_LABELS.get(muscle, muscle),
        "priority": priority,
        "priorityLabel": PRIORITIES[priority]["label"],
        "target": target,
        "week": week,
        "prevWeek": prev,
        "avg4w": avg4,
        "deltaHardSets": delta,
        "status": volume_status(week["hardSets"], target),
        "daysSinceLast": days_since_last(records, muscle, today),
        "trend": performance_trend(records, muscle, today, rules),
    }


def all_muscle_reports(state: dict, records: list[dict], today: date, rules: dict) -> list[dict]:
    return [muscle_report(state, records, key, today, rules) for key in MUSCLE_KEYS]


def weekly_series(records: list[dict], muscle: str, today: date, weeks: int = 8) -> list[dict]:
    """グラフ用の週次系列（古い順）。"""
    series = []
    for index in range(weeks - 1, -1, -1):
        end = today - timedelta(days=7 * index)
        start = end - timedelta(days=6)
        metrics = window_metrics(records, muscle, start, end)
        series.append(
            {
                "weekStart": start.isoformat(),
                "weekEnd": end.isoformat(),
                "hardSets": metrics["hardSets"],
                "effectiveSets": metrics["effectiveSets"],
                "tonnage": metrics["tonnage"],
            }
        )
    return series


def e1rm_series(records: list[dict], muscle: str, today: date, days: int = 84) -> list[dict]:
    """筋群の主働種目における、セッションごとの最高推定1RM系列。"""
    start = today - timedelta(days=days)
    grouped: dict[tuple, dict] = {}
    for rec in records:
        if rec["muscleFractions"].get(muscle, 0) < 1.0:
            continue
        if rec["category"] == "prep" or rec["e1rm"] <= 0 or not (start <= rec["date"] <= today):
            continue
        key = (rec["date"], rec["exerciseId"])
        current = grouped.get(key)
        if current is None or rec["e1rm"] > current["e1rm"]:
            grouped[key] = {
                "date": rec["date"].isoformat(),
                "exerciseId": rec["exerciseId"],
                "exerciseName": rec["exerciseName"],
                "e1rm": rec["e1rm"],
                "weight": rec["weight"],
                "reps": rec["reps"],
                "rir": rec["rir"],
            }
    return sorted(grouped.values(), key=lambda item: item["date"])


def top_reps_series(records: list[dict], exercise_id: str, today: date, days: int = 84) -> list[dict]:
    """同一重量での最大レップ推移（種目単位）。"""
    start = today - timedelta(days=days)
    grouped: dict[tuple, dict] = {}
    for rec in records:
        if rec["exerciseId"] != exercise_id or rec["category"] == "prep":
            continue
        if not (start <= rec["date"] <= today):
            continue
        key = (rec["date"], rec["weight"])
        current = grouped.get(key)
        if current is None or rec["reps"] > current["reps"]:
            grouped[key] = {
                "date": rec["date"].isoformat(),
                "weight": rec["weight"],
                "reps": rec["reps"],
                "rir": rec["rir"],
                "e1rm": rec["e1rm"],
            }
    return sorted(grouped.values(), key=lambda item: (item["date"], item["weight"]))
