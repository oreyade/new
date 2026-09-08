"""解析のエントリポイント。

クライアント(localStorage)が持つ状態をまるごと受け取り、
ダッシュボードに必要な評価結果を1回で返す（サーバは状態を保持しない）。
"""

from __future__ import annotations

from datetime import date, timedelta

from . import fatigue, planner, progression, volume
from .constants import MUSCLE_KEYS
from .sets import flatten_sets, merge_rules, parse_date


def analyze(state: dict, today_value=None) -> dict:
    rules = merge_rules((state.get("settings") or {}).get("rules"))
    today = parse_date(today_value) or date.today()

    records = flatten_sets(state, rules)
    muscle_reports = volume.all_muscle_reports(state, records, today, rules)
    statuses = {report["key"]: report["status"] for report in muscle_reports}
    evaluations = progression.evaluate_all(state, records, today, rules, statuses)
    signals = fatigue.collect_signals(records, muscle_reports, today, rules)
    plan = planner.build_plan(state, muscle_reports, evaluations, records, today, signals)

    return {
        "today": today.isoformat(),
        "rules": rules,
        "summary": _summary(records, muscle_reports, today),
        "muscles": muscle_reports,
        "exercises": evaluations,
        "signals": signals,
        "plan": plan,
        "charts": _charts(records, muscle_reports, evaluations, today),
    }


def _summary(records: list[dict], muscle_reports: list[dict], today: date) -> dict:
    week_start = today - timedelta(days=6)
    week_records = [r for r in records if week_start <= r["date"] <= today]
    hard = sum(1 for r in week_records if r["category"] == "hard")
    sub = sum(1 for r in week_records if r["category"] == "sub")
    prep = sum(1 for r in week_records if r["category"] == "prep")
    tonnage = sum(r["tonnage"] for r in week_records)
    sessions = len({r["date"] for r in week_records})
    proximity = [r["proximity"] for r in week_records if r["category"] != "prep"]

    in_range = sum(1 for m in muscle_reports if m["status"]["level"] == "in_range")
    under = sum(1 for m in muscle_reports if m["status"]["level"] == "under")
    over = sum(1 for m in muscle_reports if m["status"]["level"] == "over")

    return {
        "weekSessions": sessions,
        "weekHardSets": hard,
        "weekSubSets": sub,
        "weekPrepSets": prep,
        "weekTonnage": round(tonnage),
        "avgProximity": round(sum(proximity) / len(proximity), 2) if proximity else None,
        "musclesInRange": in_range,
        "musclesUnder": under,
        "musclesOver": over,
        "totalSetsLogged": len(records),
        "trainedToday": any(r["date"] == today for r in records),
    }


def _charts(records: list[dict], muscle_reports: list[dict], evaluations: list[dict], today: date) -> dict:
    weekly = {key: volume.weekly_series(records, key, today, weeks=8) for key in MUSCLE_KEYS}
    e1rm = {key: volume.e1rm_series(records, key, today) for key in MUSCLE_KEYS}
    reps = {
        item["id"]: volume.top_reps_series(records, item["id"], today)
        for item in evaluations
    }
    return {"weeklyByMuscle": weekly, "e1rmByMuscle": e1rm, "topRepsByExercise": reps}
