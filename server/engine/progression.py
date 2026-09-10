"""漸進的過負荷の判定。

「重量が増えたか」だけを進歩とは扱わない。
レップ・RIR・推定1RM・セット数・総ボリューム・フォームを合わせて見る。
"""

from __future__ import annotations

from datetime import date, timedelta

from .constants import DEFAULT_RULES
from .sets import exercise_muscles

DECISION_LABELS = {
    "start": "初回・記録待ち",
    "increase_load": "重量を上げる",
    "technical_hold": "同重量で技術的成功を狙う",
    "add_reps": "レップを伸ばす",
    "hold": "重量維持",
    "add_set": "セット数を増やす",
    "deload": "重量を下げて立て直す",
}


def exercise_defaults(exercise: dict, rules: dict) -> dict:
    """種目の目標設定（未設定項目は既定値）。"""
    is_lower = bool(exercise.get("lower"))
    step_default = rules["loadStepLowerKg"] if is_lower else rules["loadStepUpperKg"]
    return {
        "repMin": float(exercise.get("targetRepMin", 8)),
        "repMax": float(exercise.get("targetRepMax", 12)),
        "sets": int(exercise.get("targetSets", 3)),
        "rirMin": float(exercise.get("targetRirMin", 1)),
        "rirMax": float(exercise.get("targetRirMax", 3)),
        "step": float(exercise.get("weightStep", step_default)),
    }


def round_to_step(weight: float, step: float) -> float:
    if step <= 0:
        return round(weight, 1)
    return round(round(weight / step) * step, 2)


def sessions_for_exercise(records: list[dict], exercise_id: str) -> list[dict]:
    """種目のセッション単位の要約（古い順）。"""
    grouped: dict[tuple, list[dict]] = {}
    for rec in records:
        if rec["exerciseId"] != exercise_id or rec["category"] == "prep":
            continue
        grouped.setdefault((rec["date"], rec["sessionId"]), []).append(rec)

    summaries = []
    for (session_date, session_id), items in sorted(grouped.items(), key=lambda kv: kv[0][0]):
        weights = [item["weight"] for item in items]
        working_weight = max(set(weights), key=lambda w: (weights.count(w), w)) if weights else 0.0
        working = [item for item in items if item["weight"] == working_weight] or items
        summaries.append(
            {
                "date": session_date,
                "sessionId": session_id,
                "sets": items,
                "workingWeight": working_weight,
                "workingSets": working,
                "hardSets": sum(1 for item in items if item["category"] == "hard"),
                "subSets": sum(1 for item in items if item["category"] == "sub"),
                "totalReps": sum(item["reps"] for item in items),
                "tonnage": sum(item["tonnage"] for item in items),
                "bestE1rm": max((item["e1rm"] for item in items), default=0.0),
                "formBreakdown": any(item["formBreakdown"] for item in items),
            }
        )
    return summaries


def _describe_sets(items: list[dict]) -> list[str]:
    return [
        f"{item['weight']:g}kg × {item['reps']:g}回 RIR{item['rir']:g}"
        + ("（フォーム破綻）" if item["formBreakdown"] else "")
        for item in items
    ]


def detect_stall(summaries: list[dict], rules: dict) -> dict:
    """停滞シグナル: 直近 N セッションで推定1RMも総ボリュームも伸びていない。"""
    window = rules["stallSessions"]
    if len(summaries) < window:
        return {"stalled": False, "reason": "判定に必要なセッション数が不足しています"}

    recent = summaries[-window:]
    best_first = recent[0]["bestE1rm"]
    best_last = max(item["bestE1rm"] for item in recent)
    tonnage_first = recent[0]["tonnage"]
    tonnage_last = max(item["tonnage"] for item in recent)

    e1rm_flat = best_last <= best_first * 1.005
    tonnage_flat = tonnage_last <= tonnage_first * 1.02
    if e1rm_flat and tonnage_flat:
        return {
            "stalled": True,
            "reason": f"直近{window}セッションで推定1RM・総ボリュームがいずれも伸びていません",
            "options": [
                "同重量でセット数を1つ増やす（ボリュームでの進歩）",
                "レップ範囲を少し高い側にずらす",
                "1〜2セッション重量を10%ほど下げて技術と回復を整える",
                "その筋群の週間セット数と回復日数を確認する",
            ],
        }
    return {"stalled": False, "reason": "推定1RMまたは総ボリュームが伸びています"}


def evaluate_exercise(
    exercise: dict,
    records: list[dict],
    today: date,
    rules: dict,
    muscle_status: dict | None = None,
) -> dict:
    """1種目の次回目標を決める。"""
    config = exercise_defaults(exercise, rules)
    summaries = sessions_for_exercise(records, exercise["id"])
    targets = exercise_muscles(exercise, rules)
    primary = next((t["muscle"] for t in targets if t["fraction"] >= 1.0), None)
    if primary is None and targets:
        primary = targets[0]["muscle"]

    base = {
        "id": exercise["id"],
        "name": exercise.get("name", ""),
        "muscles": targets,
        "primaryMuscle": primary,
        "target": {
            "repMin": config["repMin"],
            "repMax": config["repMax"],
            "sets": config["sets"],
            "rirMin": config["rirMin"],
            "rirMax": config["rirMax"],
            "step": config["step"],
        },
        "history": [
            {
                "date": item["date"].isoformat(),
                "workingWeight": item["workingWeight"],
                "hardSets": item["hardSets"],
                "tonnage": round(item["tonnage"]),
                "bestE1rm": item["bestE1rm"],
            }
            for item in summaries[-8:]
        ],
    }

    if not summaries:
        start_weight = float(exercise.get("currentWeight") or 0)
        base.update(
            {
                "lastSession": None,
                "decision": {
                    "code": "start",
                    "label": DECISION_LABELS["start"],
                    "reason": "この種目の記録がまだありません。まず1回記録してください",
                    "notes": [],
                },
                "next": {
                    "weight": start_weight,
                    "repMin": config["repMin"],
                    "repMax": config["repMax"],
                    "sets": config["sets"],
                    "rirMin": config["rirMin"],
                    "rirMax": config["rirMax"],
                },
                "alternative": None,
                "stall": {"stalled": False, "reason": "記録なし"},
                "bestE1rm": 0.0,
            }
        )
        return base

    last = summaries[-1]
    working = last["workingSets"]
    weight = last["workingWeight"]
    reps = [item["reps"] for item in working]
    min_reps = min(reps)
    mean_reps = sum(reps) / len(reps)
    achieved_top = all(r >= config["repMax"] for r in reps)
    below_rir_floor = any(item["rir"] < config["rirMin"] for item in working)
    form_breakdown = any(item["formBreakdown"] for item in working)
    dropoff = reps[0] - reps[-1] if len(reps) > 1 else 0
    hard_count = sum(1 for item in working if item["category"] == "hard")
    all_soft = all(item["category"] != "hard" for item in working)

    notes: list[str] = []
    if all_soft:
        notes.append("前回はRIR4以上のセットのみでした（ハードセットとしては数えていません）")
    if len(working) < config["sets"]:
        notes.append(f"前回のセット数({len(working)})が目標({config['sets']})より少ない状態です")
    if dropoff >= 4:
        notes.append(f"セット間のレップ低下が大きめです（{reps[0]:g}→{reps[-1]:g}）")

    # --- 判定 ---------------------------------------------------------
    if achieved_top and not form_breakdown and not below_rir_floor and not all_soft:
        new_weight = round_to_step(weight + config["step"], config["step"])
        decision = {
            "code": "increase_load",
            "label": DECISION_LABELS["increase_load"],
            "reason": (
                f"前回 {weight:g}kg で全セット目標上限({config['repMax']:g}回)を達成し、"
                f"RIRも目標下限({config['rirMin']:g})を下回っていません"
            ),
            "notes": notes,
        }
        next_plan = {
            "weight": new_weight,
            "repMin": config["repMin"],
            "repMax": config["repMax"],
            "sets": config["sets"],
            "rirMin": config["rirMin"],
            "rirMax": config["rirMax"],
        }
    elif achieved_top and (form_breakdown or below_rir_floor):
        cause = []
        if below_rir_floor:
            cause.append(f"RIRが目標下限({config['rirMin']:g})を下回った")
        if form_breakdown:
            cause.append("フォーム破綻の記録がある")
        decision = {
            "code": "technical_hold",
            "label": DECISION_LABELS["technical_hold"],
            "reason": (
                f"レップ目標は達成していますが、{'・'.join(cause)}ため、"
                "単純な成功とは扱いません。同重量で技術的に成立させることを次回の目標にします"
            ),
            "notes": notes + ["重量の進歩より、同じ重量をRIR管理内で扱えるかを優先します"],
        }
        next_plan = {
            "weight": weight,
            "repMin": config["repMin"],
            "repMax": config["repMax"],
            "sets": config["sets"],
            "rirMin": max(config["rirMin"], 1),
            "rirMax": config["rirMax"],
        }
    elif min_reps >= config["repMin"]:
        decision = {
            "code": "add_reps",
            "label": DECISION_LABELS["add_reps"],
            "reason": (
                f"前回は {weight:g}kg で {min_reps:g}〜{max(reps):g}回。"
                f"目標範囲内なので重量は維持し、各セット+1回を狙います"
            ),
            "notes": notes,
        }
        next_plan = {
            "weight": weight,
            "repMin": min(config["repMax"], min_reps + 1),
            "repMax": config["repMax"],
            "sets": config["sets"],
            "rirMin": config["rirMin"],
            "rirMax": config["rirMax"],
        }
    else:
        previous_failed = (
            len(summaries) >= 2
            and summaries[-2]["workingWeight"] >= weight
            and min(item["reps"] for item in summaries[-2]["workingSets"]) < config["repMin"]
        )
        if previous_failed:
            new_weight = round_to_step(weight * rules["deloadRatio"], config["step"])
            decision = {
                "code": "deload",
                "label": DECISION_LABELS["deload"],
                "reason": (
                    f"2セッション連続で目標下限({config['repMin']:g}回)に届いていません。"
                    f"重量を {new_weight:g}kg に調整して再度積み上げます"
                ),
                "notes": notes + ["低下が疲労由来か、単発の不調かは回復状況も併せて確認してください"],
            }
            next_plan = {
                "weight": new_weight,
                "repMin": config["repMin"],
                "repMax": config["repMax"],
                "sets": config["sets"],
                "rirMin": config["rirMin"],
                "rirMax": config["rirMax"],
            }
        else:
            decision = {
                "code": "hold",
                "label": DECISION_LABELS["hold"],
                "reason": (
                    f"前回は {weight:g}kg で最少 {min_reps:g}回。"
                    f"目標下限({config['repMin']:g}回)に届いていないため重量は据え置きます"
                ),
                "notes": notes,
            }
            next_plan = {
                "weight": weight,
                "repMin": config["repMin"],
                "repMax": config["repMax"],
                "sets": config["sets"],
                "rirMin": config["rirMin"],
                "rirMax": config["rirMax"],
            }

    stall = detect_stall(summaries, rules)

    # ボリュームでの進歩オプション（重量以外の進歩の道筋を必ず提示する）
    alternative = None
    status_level = (muscle_status or {}).get("level")
    if decision["code"] in ("add_reps", "hold", "technical_hold") and status_level == "under":
        alternative = {
            "code": "add_set",
            "label": DECISION_LABELS["add_set"],
            "reason": (
                f"対象筋群の週間ハードセットが目標範囲を下回っています。"
                f"重量ではなくセット数({config['sets']}→{config['sets'] + 1})で進歩させる選択肢もあります"
            ),
        }
    elif stall["stalled"] and status_level != "over":
        alternative = {
            "code": "add_set",
            "label": DECISION_LABELS["add_set"],
            "reason": "停滞シグナルが出ています。1セット追加してボリュームを変えるのも選択肢です",
        }

    base.update(
        {
            "lastSession": {
                "date": last["date"].isoformat(),
                "daysAgo": (today - last["date"]).days,
                "workingWeight": weight,
                "setLines": _describe_sets(last["sets"]),
                "hardSets": last["hardSets"],
                "subSets": last["subSets"],
                "tonnage": round(last["tonnage"]),
                "bestE1rm": last["bestE1rm"],
                "minReps": min_reps,
                "meanReps": round(mean_reps, 1),
                "achievedTop": achieved_top,
                "belowRirFloor": below_rir_floor,
                "formBreakdown": form_breakdown,
                "hardCount": hard_count,
            },
            "decision": decision,
            "next": next_plan,
            "alternative": alternative,
            "stall": stall,
            "bestE1rm": max(item["bestE1rm"] for item in summaries),
        }
    )
    return base


def evaluate_all(
    state: dict,
    records: list[dict],
    today: date,
    rules: dict | None = None,
    muscle_statuses: dict | None = None,
) -> list[dict]:
    rules = rules or DEFAULT_RULES
    return [
        evaluate_exercise(
            exercise,
            records,
            today,
            rules,
            (muscle_statuses or {}).get(
                next(
                    (
                        t["muscle"]
                        for t in exercise_muscles(exercise, rules)
                        if t["fraction"] >= 1.0
                    ),
                    None,
                )
            ),
        )
        for exercise in state.get("exercises", [])
        if exercise.get("id")
    ]
