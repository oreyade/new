"""デモデータ生成（動作確認・グラフ表示の確認用）。

実データではない。UIの「デモデータを読み込む」から生成される。
"""

from __future__ import annotations

import random
from datetime import date, timedelta

from .constants import DEFAULT_TARGETS, EXERCISE_LIBRARY, MUSCLE_KEYS

PLAN = {
    "upper_a": ["ベンチプレス", "ラットプルダウン", "ショルダープレス", "バーベルカール", "ケーブルプレスダウン"],
    "lower_a": ["バックスクワット", "ルーマニアンデッドリフト", "レッグカール", "カーフレイズ"],
    "upper_b": ["インクラインダンベルプレス", "バーベルロウ", "サイドレイズ", "インクラインダンベルカール", "スカルクラッシャー"],
    "lower_b": ["レッグプレス", "ヒップスラスト", "レッグエクステンション", "カーフレイズ"],
}

START_WEIGHT = {
    "ベンチプレス": 75.0,
    "インクラインダンベルプレス": 26.0,
    "ラットプルダウン": 60.0,
    "バーベルロウ": 60.0,
    "ショルダープレス": 40.0,
    "サイドレイズ": 10.0,
    "バーベルカール": 30.0,
    "インクラインダンベルカール": 12.0,
    "ケーブルプレスダウン": 30.0,
    "スカルクラッシャー": 25.0,
    "バックスクワット": 95.0,
    "レッグプレス": 150.0,
    "レッグエクステンション": 50.0,
    "ルーマニアンデッドリフト": 90.0,
    "レッグカール": 45.0,
    "ヒップスラスト": 100.0,
    "カーフレイズ": 60.0,
}


def build_demo_state(today: date | None = None, weeks: int = 6) -> dict:
    today = today or date.today()
    rng = random.Random(20260908)

    library = {item["name"]: item for item in EXERCISE_LIBRARY}
    used_names = sorted({name for names in PLAN.values() for name in names})

    exercises = []
    for index, name in enumerate(used_names):
        template = library[name]
        is_lower = template["lower"]
        exercises.append(
            {
                "id": f"ex{index + 1}",
                "name": name,
                "muscles": template["muscles"],
                "lower": is_lower,
                "targetRepMin": 8,
                "targetRepMax": 12,
                "targetSets": 3,
                "targetRirMin": 1,
                "targetRirMax": 3,
                "weightStep": 5.0 if is_lower else 2.5,
                "currentWeight": START_WEIGHT[name],
            }
        )
    ids = {ex["name"]: ex["id"] for ex in exercises}

    weights = dict(START_WEIGHT)
    sessions = []
    day_cycle = ["upper_a", "lower_a", "upper_b", "lower_b"]
    offsets = [0, 1, 3, 5]  # 週内のトレーニング日

    for week_index in range(weeks - 1, -1, -1):
        week_end = today - timedelta(days=7 * week_index)
        week_start = week_end - timedelta(days=6)
        for slot, offset in enumerate(offsets):
            session_date = week_start + timedelta(days=offset)
            if session_date > today:
                continue
            day_key = day_cycle[slot % len(day_cycle)]
            sets = []
            for name in PLAN[day_key]:
                weight = weights[name]
                base_reps = rng.choice([12, 11, 10, 12])
                for set_index in range(3):
                    reps = max(5, base_reps - set_index - rng.choice([0, 0, 1]))
                    rir = max(0, min(4, 3 - set_index - rng.choice([0, 1])))
                    sets.append(
                        {
                            "exerciseId": ids[name],
                            "weight": weight,
                            "reps": reps,
                            "rir": rir,
                            "formBreakdown": rir == 0 and rng.random() < 0.12,
                        }
                    )
                # 目標上限を達成できていれば次回に向けて増量
                if base_reps >= 12 and rng.random() < 0.55:
                    step = 5.0 if library[name]["lower"] else 2.5
                    weights[name] = round(weight + step, 1)
            sessions.append(
                {
                    "id": f"s-{session_date.isoformat()}-{slot}",
                    "date": session_date.isoformat(),
                    "sets": sets,
                }
            )

    for exercise in exercises:
        exercise["currentWeight"] = weights[exercise["name"]]

    muscles = {}
    priorities = {"chest": "high", "back": "high", "shoulders": "normal", "calves": "low"}
    for key in MUSCLE_KEYS:
        muscles[key] = {
            "priority": priorities.get(key, "normal"),
            "targetMin": DEFAULT_TARGETS[key]["min"],
            "targetMax": DEFAULT_TARGETS[key]["max"],
        }

    return {
        "version": 1,
        "profile": {
            "bodyweightKg": 74,
            "trainingYears": 4,
            "daysPerWeek": 4,
            "goal": "hypertrophy",
            "unit": "kg",
        },
        "muscles": muscles,
        "exercises": exercises,
        "sessions": sessions,
        "settings": {"rules": {}},
    }
