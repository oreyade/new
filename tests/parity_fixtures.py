"""Python版エンジンと、単体HTML用のJS移植版の出力が一致することを確認するための
共通フィクスチャ生成 + Python側の出力ダンプ。

  python3 tests/parity_fixtures.py <fixtures.json> <python_output.json>
  node    tests/parity_check.mjs  <fixtures.json> <python_output.json>
"""

import json
import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server.engine import analyze  # noqa: E402
from server.engine.demo import build_demo_state  # noqa: E402

TODAY = date(2026, 9, 8)

BENCH = {
    "id": "bench", "name": "ベンチプレス",
    "muscles": [{"muscle": "chest", "fraction": 1.0}, {"muscle": "triceps", "fraction": 0.5}],
    "targetRepMin": 8, "targetRepMax": 12, "targetSets": 3,
    "targetRirMin": 1, "targetRirMax": 3, "weightStep": 2.5,
}
SQUAT = {
    "id": "squat", "name": "バックスクワット", "lower": True,
    "muscles": [{"muscle": "quads", "fraction": 1.0}, {"muscle": "glutes", "fraction": 0.5}],
    "targetRepMin": 8, "targetRepMax": 12, "targetSets": 3,
    "targetRirMin": 1, "targetRirMax": 3, "weightStep": 5,
}
ROW = {
    "id": "row", "name": "バーベルロウ",
    "muscles": [{"muscle": "back", "fraction": 1.0}, {"muscle": "biceps", "fraction": 0.5}],
    "targetRepMin": 8, "targetRepMax": 12, "targetSets": 3,
    "targetRirMin": 1, "targetRirMax": 3, "weightStep": 2.5,
}


def sets_for(exercise_id, rows):
    return [
        {"exerciseId": exercise_id, "weight": w, "reps": r, "rir": rir, "formBreakdown": form}
        for (w, r, rir, form) in rows
    ]


def session(offset, exercise_id, rows, suffix=""):
    day = TODAY - timedelta(days=offset)
    return {
        "id": f"s{offset}{suffix}",
        "date": day.isoformat(),
        "sets": sets_for(exercise_id, rows),
    }


def state(sessions, exercises=None, muscles=None, rules=None, days_per_week=4):
    return {
        "profile": {"bodyweightKg": 75, "trainingYears": 3, "daysPerWeek": days_per_week,
                    "goal": "hypertrophy"},
        "muscles": muscles or {},
        "exercises": exercises or [BENCH],
        "sessions": sessions,
        "settings": {"rules": rules or {}},
    }


def build_fixtures():
    fixtures = []

    fixtures.append(("empty", {"exercises": [], "sessions": []}))

    fixtures.append(("increase_load", state([
        session(3, "bench", [(80, 12, 2, False), (80, 12, 1, False), (80, 12, 1, False)]),
    ])))

    fixtures.append(("hold_below_range", state([
        session(3, "bench", [(80, 10, 2, False), (80, 8, 1, False), (80, 7, 1, False)]),
    ])))

    fixtures.append(("add_reps", state([
        session(3, "bench", [(80, 10, 2, False), (80, 9, 2, False), (80, 8, 1, False)]),
    ])))

    fixtures.append(("technical_hold_form_breakdown", state([
        session(3, "bench", [(85, 12, 0, True), (85, 12, 0, True), (85, 12, 0, False)]),
    ])))

    fixtures.append(("deload_two_failures", state([
        session(7, "bench", [(80, 7, 1, False), (80, 6, 0, False), (80, 6, 0, False)]),
        session(3, "bench", [(80, 7, 1, False), (80, 6, 1, False), (80, 5, 0, False)]),
    ])))

    fixtures.append(("sub_sets_only", state([
        session(1, "bench", [(80, 10, 4, False)] * 3),
    ])))

    fixtures.append(("custom_rules_rir4_is_hard", state(
        [session(1, "bench", [(80, 10, 4, False)] * 3)],
        rules={"hardSetRirMax": 4},
    )))

    fixtures.append(("mixed_two_exercises", state(
        [
            session(2, "bench", [(80, 10, 2, False)] * 3),
            session(1, "squat", [(120, 10, 2, False)] * 3),
        ],
        exercises=[BENCH, SQUAT],
        muscles={
            "chest": {"priority": "high", "targetMin": 12, "targetMax": 16},
            "quads": {"priority": "low", "targetMin": 8, "targetMax": 14},
        },
    )))

    fixtures.append(("priority_tiebreak", state(
        [
            session(2, "bench", [(80, 10, 2, False)] * 3),
            session(2, "row", [(70, 10, 2, False)] * 3, suffix="b"),
        ],
        exercises=[BENCH, ROW],
        muscles={
            "chest": {"priority": "high", "targetMin": 12, "targetMax": 16},
            "back": {"priority": "normal", "targetMin": 12, "targetMax": 16},
        },
    )))

    fixtures.append(("volume_spike_and_intensity", state([
        session(9, "bench", [(80, 10, 2, False)] * 3),
        session(2, "bench", [(80, 10, 0, False)] * 9),
    ])))

    fixtures.append(("trained_today", state([
        session(0, "bench", [(80, 10, 2, False)] * 6),
    ])))

    fixtures.append(("over_target", state(
        [
            session(9, "bench", [(80, 10, 2, False)] * 10),
            session(2, "bench", [(80, 10, 2, False)] * 12),
        ],
        muscles={"chest": {"priority": "normal", "targetMin": 6, "targetMax": 10}},
    )))

    fixtures.append(("stall_three_sessions", state([
        session(12, "bench", [(80, 10, 2, False)] * 3),
        session(8, "bench", [(80, 10, 2, False)] * 3),
        session(4, "bench", [(80, 10, 2, False)] * 3),
    ])))

    fixtures.append(("warmup_sets_ignored", state([
        session(2, "bench", [(40, 12, 8, False), (60, 10, 6, False), (80, 10, 2, False)]),
    ])))

    fixtures.append(("six_week_demo", build_demo_state(TODAY)))

    fixtures.append(("five_days_per_week", state(
        [session(2, "bench", [(80, 10, 2, False)] * 3)],
        exercises=[BENCH, SQUAT, ROW],
        days_per_week=5,
    )))

    return fixtures


def main():
    fixtures_path = Path(sys.argv[1])
    output_path = Path(sys.argv[2])
    fixtures = build_fixtures()

    fixtures_path.write_text(
        json.dumps([{"name": name, "state": st, "today": TODAY.isoformat()} for name, st in fixtures],
                   ensure_ascii=False),
        encoding="utf-8",
    )
    results = {name: analyze(st, TODAY.isoformat()) for name, st in fixtures}
    output_path.write_text(json.dumps(results, ensure_ascii=False), encoding="utf-8")
    print(f"fixtures: {len(fixtures)} → {fixtures_path}")


if __name__ == "__main__":
    main()
