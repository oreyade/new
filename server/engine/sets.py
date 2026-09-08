"""1セット単位の評価。

このモジュールが答えるのは「そのセットは何セット分の筋肥大刺激だったか」。
単純なセット数カウントではなく、RIR・レップ数・フォーム破綻を見て
「ハードセット / 準ハードセット / 準備セット」に分類する。
"""

from __future__ import annotations

from datetime import date, datetime

from .constants import DEFAULT_RULES


def merge_rules(rules: dict | None) -> dict:
    """ユーザー設定を既定ルールにマージする（未設定項目は既定値）。"""
    merged = dict(DEFAULT_RULES)
    merged["partialCredit"] = dict(DEFAULT_RULES["partialCredit"])
    if rules:
        for key, value in rules.items():
            if key == "partialCredit" and isinstance(value, dict):
                merged["partialCredit"].update({str(k): float(v) for k, v in value.items()})
            elif key in merged:
                merged[key] = value
    return merged


def parse_date(value) -> date | None:
    """'YYYY-MM-DD' もしくは ISO 文字列を date に変換する。"""
    if isinstance(value, date):
        return value
    if not value:
        return None
    text = str(value)[:10]
    try:
        return datetime.strptime(text, "%Y-%m-%d").date()
    except ValueError:
        return None


def classify_set(raw_set: dict, rules: dict) -> dict:
    """1セットを分類し、換算セット数（credit）と刺激の性質を返す。

    category:
      hard    … RIR 0-3。筋肥大に有効なハードセットとして数える。
      sub     … RIR 4-5。ハードセットとは区別し、部分換算のみ与える。
      prep    … RIR 6 以上。ウォームアップ/準備セット扱い（換算 0）。
    """
    reps = float(raw_set.get("reps") or 0)
    weight = float(raw_set.get("weight") or 0)
    rir_raw = raw_set.get("rir")
    rir = 0.0 if rir_raw is None else float(rir_raw)
    if rir < 0:
        rir = 0.0
    form_breakdown = bool(raw_set.get("formBreakdown"))

    hard_max = float(rules["hardSetRirMax"])
    warmup_min = float(rules["warmupRirMin"])

    if reps <= 0:
        category, credit = "prep", 0.0
    elif rir <= hard_max:
        category, credit = "hard", 1.0
    elif rir >= warmup_min:
        category, credit = "prep", 0.0
    else:
        category = "sub"
        credit = float(rules["partialCredit"].get(str(int(rir)), 0.25))

    notes = []
    if category == "hard" and reps < rules["minHypertrophyReps"]:
        notes.append("低レップ（高強度寄り）のセットです")
    if category == "hard" and reps > rules["maxHypertrophyReps"]:
        notes.append("高レップのセットです")
    if form_breakdown:
        notes.append("フォーム破綻の記録あり")
    if rir <= 0 and form_breakdown:
        notes.append("限界到達かつフォーム破綻。刺激より疲労コストが大きい可能性")

    # 刺激近接度: どれだけ限界に近かったか（0-1）。高いほど良い、という意味ではない。
    proximity = max(0.0, min(1.0, 1.0 - rir / (hard_max + 1.0)))
    # 疲労コスト: RIR 0 付近ほど高い。近接度とセットで見て初めて解釈できる。
    cost = 1.0 if rir <= 0 else max(0.2, 1.0 - 0.2 * rir)
    if form_breakdown:
        cost += 0.3

    return {
        "category": category,
        "credit": credit,
        "reps": reps,
        "weight": weight,
        "rir": rir,
        "formBreakdown": form_breakdown,
        "proximity": round(proximity, 3),
        "fatigueCost": round(cost, 3),
        "e1rm": estimated_1rm(weight, reps, rir),
        "tonnage": weight * reps,
        "notes": notes,
    }


def estimated_1rm(weight: float, reps: float, rir: float) -> float:
    """推定1RM（Epley 式に RIR を加味）。

    あくまで推定値であり、実測1RMではない。
    レップ+RIR が大きいほど誤差が広がるため、UI 側で注記する。
    """
    if weight <= 0 or reps <= 0:
        return 0.0
    effective_reps = reps + max(0.0, rir)
    return round(weight * (1.0 + effective_reps / 30.0), 1)


def e1rm_reliability(reps: float, rir: float) -> str:
    """推定1RMの参考度合い（high/medium/low）。"""
    effective = reps + max(0.0, rir)
    if effective <= 10:
        return "high"
    if effective <= 15:
        return "medium"
    return "low"


def exercise_muscles(exercise: dict, rules: dict) -> list[dict]:
    """種目の対象筋群リストを正規化する。"""
    result = []
    for entry in exercise.get("muscles") or []:
        if isinstance(entry, str):
            result.append({"muscle": entry, "fraction": 1.0})
        elif isinstance(entry, dict) and entry.get("muscle"):
            fraction = entry.get("fraction")
            if fraction is None:
                fraction = rules["secondaryDefaultFraction"]
            result.append({"muscle": entry["muscle"], "fraction": float(fraction)})
    return result


def flatten_sets(state: dict, rules: dict) -> list[dict]:
    """全セッションのセットを、評価済みのフラットなレコード列にする。

    各レコード: 日付 / 種目 / 分類結果 / 筋群ごとの換算セット数。
    以降の集計（週間ボリューム・疲労・進捗）はすべてこの列から計算する。
    """
    exercises = {ex["id"]: ex for ex in state.get("exercises", []) if ex.get("id")}
    records: list[dict] = []

    for session in state.get("sessions", []):
        session_date = parse_date(session.get("date"))
        if session_date is None:
            continue
        for index, raw_set in enumerate(session.get("sets", [])):
            exercise = exercises.get(raw_set.get("exerciseId"))
            if exercise is None:
                continue
            evaluated = classify_set(raw_set, rules)
            contributions = {}
            for target in exercise_muscles(exercise, rules):
                contributions[target["muscle"]] = evaluated["credit"] * target["fraction"]
            records.append(
                {
                    "date": session_date,
                    "sessionId": session.get("id"),
                    "exerciseId": exercise["id"],
                    "exerciseName": exercise.get("name", ""),
                    "index": index,
                    "contributions": contributions,
                    "muscleFractions": {
                        t["muscle"]: t["fraction"] for t in exercise_muscles(exercise, rules)
                    },
                    **evaluated,
                }
            )

    records.sort(key=lambda r: (r["date"], r["sessionId"] or "", r["index"]))
    return records
