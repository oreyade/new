"""「今日は何をやるべきか」を決めるルールベースのプランナー。

不足しているボリューム・優先度・前回からの日数・疲労シグナルを合わせて、
今日刺激する筋群と、その種目の具体的な処方（重量/レップ/セット/RIR）を出す。
"""

from __future__ import annotations

import math
from datetime import date

from .constants import PRIORITIES


def _readiness_factor(days_since_last: int | None) -> tuple[float, str]:
    if days_since_last is None:
        return 1.2, "まだ記録がありません"
    if days_since_last <= 0:
        return 0.15, "今日すでに実施済みです"
    if days_since_last == 1:
        return 0.6, "前回から1日です"
    if days_since_last == 2:
        return 1.0, "前回から2日です"
    if days_since_last <= 4:
        return 1.15, f"前回から{days_since_last}日です"
    return 1.25, f"前回から{days_since_last}日空いています"


def _focus_count(days_per_week: int) -> int:
    if days_per_week >= 5:
        return 2
    if days_per_week >= 3:
        return 3
    return 4


def rank_muscles(muscle_reports: list[dict]) -> list[dict]:
    """筋群の「今日やるべき度」を算出する。"""
    ranked = []
    for report in muscle_reports:
        target = report["target"]
        if target["max"] <= 0:
            continue
        midpoint = (target["min"] + target["max"]) / 2
        done = report["week"]["hardSets"]
        deficit = midpoint - done
        priority_weight = PRIORITIES[report["priority"]]["weight"]
        readiness, readiness_note = _readiness_factor(report["daysSinceLast"])
        score = deficit * priority_weight * readiness
        if report["status"]["level"] == "over":
            score -= 2.0
        if report["trend"]["direction"] == "down":
            score -= 1.0
        ranked.append(
            {
                "key": report["key"],
                "label": report["label"],
                "score": round(score, 2),
                "deficitToMid": round(deficit, 1),
                "deficitToMin": round(max(0.0, target["min"] - done), 1),
                "roomToMax": round(target["max"] - done, 1),
                "priority": report["priority"],
                "daysSinceLast": report["daysSinceLast"],
                "readinessNote": readiness_note,
                "status": report["status"],
                "trend": report["trend"],
                "week": report["week"],
                "target": target,
            }
        )
    ranked.sort(key=lambda item: item["score"], reverse=True)
    return ranked


def build_plan(
    state: dict,
    muscle_reports: list[dict],
    evaluations: list[dict],
    records: list[dict],
    today: date,
    signals: list[dict],
) -> dict:
    profile = state.get("profile") or {}
    days_per_week = int(profile.get("daysPerWeek") or 4)
    sessions_left = max(1, days_per_week - _sessions_this_week(records, today))

    ranked = rank_muscles(muscle_reports)
    focus_slots = _focus_count(days_per_week)
    candidates = [item for item in ranked if item["score"] > 0]
    focus = candidates[:focus_slots]

    notes: list[str] = []
    rest_suggested = False
    if not focus:
        rest_suggested = True
        notes.append(
            "すべての筋群が目標範囲に達しているか、直近で刺激済みです。"
            "軽い日・休養日にする選択肢があります"
        )
        focus = ranked[:1]

    evaluation_by_id = {item["id"]: item for item in evaluations}
    done_today = {
        rec["exerciseId"]
        for rec in records
        if rec["date"] == today and rec["category"] != "prep"
    }

    items: list[dict] = []
    projected: dict[str, dict] = {}

    for muscle in focus:
        muscle_key = muscle["key"]
        options = [
            item
            for item in evaluations
            if item["primaryMuscle"] == muscle_key and item["id"] not in done_today
        ]
        if not options:
            notes.append(f"{muscle['label']}: 対象種目が登録されていません（設定から追加できます）")
            continue

        options.sort(key=_exercise_sort_key)
        max_exercises = 3 if muscle["priority"] == "high" else 2
        need = muscle["deficitToMid"]
        chosen = options[: max(1, min(max_exercises, math.ceil(max(need, 1) / 3)))]

        planned_sets = 0
        for evaluation in chosen:
            plan = dict(evaluation["next"])
            room = muscle["roomToMax"] - planned_sets
            if room < plan["sets"]:
                plan["sets"] = max(1, int(room)) if room >= 1 else 1
                notes.append(
                    f"{muscle['label']}: 目標範囲の上限に近いため、セット数を控えめに提案しています"
                )
            planned_sets += plan["sets"]
            items.append(
                {
                    "exerciseId": evaluation["id"],
                    "name": evaluation["name"],
                    "muscle": muscle_key,
                    "muscleLabel": muscle["label"],
                    **plan,
                    "decisionCode": evaluation["decision"]["code"],
                    "decisionLabel": evaluation["decision"]["label"],
                    "reason": evaluation["decision"]["reason"],
                    "alternative": evaluation.get("alternative"),
                    "lastSession": evaluation.get("lastSession"),
                }
            )

        projected[muscle_key] = {
            "label": muscle["label"],
            "before": muscle["week"]["hardSets"],
            "after": round(muscle["week"]["hardSets"] + planned_sets, 1),
            "target": muscle["target"],
        }

    watch = [s for s in signals if s["level"] == "watch"]
    if watch:
        notes.append(
            "注意して見たいシグナルがあります: " + " / ".join(s["message"] for s in watch[:2])
        )

    return {
        "date": today.isoformat(),
        "restSuggested": rest_suggested,
        "sessionsLeftThisWeek": sessions_left,
        "focus": [
            {
                "muscle": item["key"],
                "label": item["label"],
                "priority": item["priority"],
                "reason": (
                    f"週間ハードセット {item['week']['hardSets']:g} / 目標 "
                    f"{item['target']['min']:g}〜{item['target']['max']:g}・{item['readinessNote']}"
                ),
            }
            for item in focus
        ],
        "items": items,
        "projected": projected,
        "notes": notes,
        "ranking": ranked,
    }


def _exercise_sort_key(evaluation: dict):
    """種目の並び順: 記録があり、重量が確定しているものを先に。"""
    last = evaluation.get("lastSession")
    has_history = 0 if last else 1
    days_ago = last["daysAgo"] if last else 999
    return (has_history, -days_ago, evaluation["name"])


def _sessions_this_week(records: list[dict], today: date) -> int:
    from datetime import timedelta

    start = today - timedelta(days=6)
    return len({rec["date"] for rec in records if start <= rec["date"] <= today})
