"""判定ロジックのテスト。仕様書に書かれた具体例をそのまま検証する。

実行: python3 -m unittest discover -s tests -v
"""

import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server.engine import analyze  # noqa: E402
from server.engine.demo import build_demo_state  # noqa: E402
from server.engine.progression import evaluate_exercise, round_to_step  # noqa: E402
from server.engine.sets import classify_set, estimated_1rm, flatten_sets, merge_rules  # noqa: E402
from server.engine.volume import volume_status, window_metrics  # noqa: E402

TODAY = date(2026, 9, 8)
RULES = merge_rules(None)

BENCH = {
    "id": "bench",
    "name": "ベンチプレス",
    "muscles": [
        {"muscle": "chest", "fraction": 1.0},
        {"muscle": "triceps", "fraction": 0.5},
    ],
    "targetRepMin": 8,
    "targetRepMax": 12,
    "targetSets": 3,
    "targetRirMin": 1,
    "targetRirMax": 3,
    "weightStep": 2.5,
}


def make_state(sessions, exercises=None, muscles=None):
    return {
        "profile": {"bodyweightKg": 75, "trainingYears": 3, "daysPerWeek": 4, "goal": "hypertrophy"},
        "muscles": muscles or {},
        "exercises": exercises or [BENCH],
        "sessions": sessions,
        "settings": {"rules": {}},
    }


def session(day_offset, sets, exercise_id="bench"):
    day = TODAY - timedelta(days=day_offset)
    return {
        "id": f"s{day_offset}",
        "date": day.isoformat(),
        "sets": [
            {"exerciseId": exercise_id, "weight": w, "reps": r, "rir": rir, "formBreakdown": form}
            for (w, r, rir, form) in sets
        ],
    }


class TestSetClassification(unittest.TestCase):
    """3. 筋肥大におけるハードセット"""

    def test_rir_0_to_3_is_hard_set(self):
        for rir in (0, 1, 2, 3):
            result = classify_set({"weight": 80, "reps": 10, "rir": rir}, RULES)
            self.assertEqual(result["category"], "hard", f"RIR{rir}")
            self.assertEqual(result["credit"], 1.0)

    def test_rir_4_and_5_are_counted_separately(self):
        four = classify_set({"weight": 80, "reps": 10, "rir": 4}, RULES)
        five = classify_set({"weight": 80, "reps": 10, "rir": 5}, RULES)
        self.assertEqual(four["category"], "sub")
        self.assertEqual(five["category"], "sub")
        self.assertLess(four["credit"], 1.0)
        self.assertGreater(four["credit"], five["credit"])

    def test_rir_6_or_more_is_preparation_set(self):
        result = classify_set({"weight": 60, "reps": 10, "rir": 7}, RULES)
        self.assertEqual(result["category"], "prep")
        self.assertEqual(result["credit"], 0.0)

    def test_proximity_and_fatigue_cost_are_reported_separately(self):
        near = classify_set({"weight": 80, "reps": 8, "rir": 0}, RULES)
        moderate = classify_set({"weight": 80, "reps": 8, "rir": 3}, RULES)
        self.assertGreater(near["proximity"], moderate["proximity"])
        self.assertGreater(near["fatigueCost"], moderate["fatigueCost"])

    def test_form_breakdown_is_noted(self):
        result = classify_set({"weight": 85, "reps": 8, "rir": 0, "formBreakdown": True}, RULES)
        self.assertTrue(any("フォーム" in note for note in result["notes"]))

    def test_estimated_1rm_increases_with_reps_and_rir(self):
        self.assertAlmostEqual(estimated_1rm(100, 0, 0), 0.0)
        self.assertGreater(estimated_1rm(80, 10, 2), estimated_1rm(80, 10, 0))
        self.assertGreater(estimated_1rm(80, 12, 1), estimated_1rm(80, 10, 1))


class TestWeeklyVolume(unittest.TestCase):
    """4/5. 週間ボリュームと目標範囲との比較"""

    def setUp(self):
        state = make_state([
            session(1, [(80, 10, 2, False)] * 3),
            session(3, [(80, 10, 2, False)] * 3),
            session(9, [(80, 10, 2, False)] * 4),   # 前週
        ])
        self.records = flatten_sets(state, RULES)

    def test_last_7_days_counts_only_that_window(self):
        week = window_metrics(self.records, "chest", TODAY - timedelta(days=6), TODAY)
        self.assertEqual(week["hardSets"], 6.0)

    def test_previous_week_is_separate(self):
        prev = window_metrics(self.records, "chest", TODAY - timedelta(days=13), TODAY - timedelta(days=7))
        self.assertEqual(prev["hardSets"], 4.0)

    def test_secondary_muscle_gets_fractional_credit(self):
        week = window_metrics(self.records, "triceps", TODAY - timedelta(days=6), TODAY)
        self.assertEqual(week["hardSets"], 3.0)  # 6セット × 0.5

    def test_status_uses_user_target_range_only(self):
        target = {"min": 12, "max": 16}
        self.assertEqual(volume_status(9, target)["level"], "under")
        self.assertEqual(volume_status(14, target)["level"], "in_range")
        self.assertEqual(volume_status(19, target)["level"], "over")
        # 範囲を変えれば同じセット数でも判定は変わる（固定の正解を持たない）
        self.assertEqual(volume_status(9, {"min": 6, "max": 10})["level"], "in_range")


class TestProgressiveOverload(unittest.TestCase):
    """6. 漸進的過負荷（仕様書の例をそのまま検証）"""

    def _evaluate(self, sets_by_session, muscle_status=None):
        sessions = [session(offset, sets) for offset, sets in sets_by_session]
        state = make_state(sessions)
        records = flatten_sets(state, RULES)
        return evaluate_exercise(BENCH, records, TODAY, RULES, muscle_status)

    def test_all_sets_at_top_of_range_increases_load(self):
        # 80kg × 12,12,12 (RIR 目標内) → 82.5kg 8〜12
        result = self._evaluate([(3, [(80, 12, 2, False), (80, 12, 1, False), (80, 12, 1, False)])])
        self.assertEqual(result["decision"]["code"], "increase_load")
        self.assertEqual(result["next"]["weight"], 82.5)
        self.assertEqual((result["next"]["repMin"], result["next"]["repMax"]), (8, 12))
        self.assertEqual(result["next"]["sets"], 3)

    def test_reps_inside_range_keeps_weight(self):
        # 80kg × 10,8,7 → 重量維持
        result = self._evaluate([(3, [(80, 10, 2, False), (80, 8, 1, False), (80, 7, 1, False)])])
        self.assertEqual(result["decision"]["code"], "hold")
        self.assertEqual(result["next"]["weight"], 80)

    def test_all_reps_in_range_targets_more_reps(self):
        result = self._evaluate([(3, [(80, 10, 2, False), (80, 9, 2, False), (80, 8, 1, False)])])
        self.assertEqual(result["decision"]["code"], "add_reps")
        self.assertEqual(result["next"]["weight"], 80)
        self.assertGreater(result["next"]["repMin"], 8)

    def test_two_failed_sessions_trigger_deload(self):
        result = self._evaluate([
            (7, [(80, 7, 1, False), (80, 6, 0, False), (80, 6, 0, False)]),
            (3, [(80, 7, 1, False), (80, 6, 1, False), (80, 5, 0, False)]),
        ])
        self.assertEqual(result["decision"]["code"], "deload")
        self.assertLess(result["next"]["weight"], 80)

    def test_volume_progression_is_offered_when_muscle_is_under_target(self):
        result = self._evaluate(
            [(3, [(80, 10, 2, False), (80, 9, 2, False), (80, 8, 2, False)])],
            muscle_status={"level": "under"},
        )
        self.assertIsNotNone(result["alternative"])
        self.assertEqual(result["alternative"]["code"], "add_set")

    def test_no_history_asks_for_first_log(self):
        state = make_state([])
        result = evaluate_exercise(BENCH, flatten_sets(state, RULES), TODAY, RULES)
        self.assertEqual(result["decision"]["code"], "start")

    def test_round_to_step(self):
        self.assertEqual(round_to_step(81.3, 2.5), 82.5)
        self.assertEqual(round_to_step(72.0, 5.0), 70.0)


class TestRirManagement(unittest.TestCase):
    """7. RIR管理: 重量が伸びても、RIR0＋フォーム破綻は単純な成功としない"""

    def test_top_reps_with_form_breakdown_is_not_a_simple_success(self):
        sessions = [session(3, [(85, 12, 0, True), (85, 12, 0, True), (85, 12, 0, False)])]
        records = flatten_sets(make_state(sessions), RULES)
        result = evaluate_exercise(BENCH, records, TODAY, RULES)
        self.assertEqual(result["decision"]["code"], "technical_hold")
        self.assertEqual(result["next"]["weight"], 85)          # 増量しない
        self.assertGreaterEqual(result["next"]["rirMin"], 1)    # RIR0を推奨しない
        self.assertIn("単純な成功とは扱いません", result["decision"]["reason"])

    def test_rir_below_target_floor_alone_also_blocks_load_increase(self):
        sessions = [session(3, [(85, 12, 0, False), (85, 12, 0, False), (85, 12, 0, False)])]
        records = flatten_sets(make_state(sessions), RULES)
        result = evaluate_exercise(BENCH, records, TODAY, RULES)
        self.assertEqual(result["decision"]["code"], "technical_hold")


class TestDashboardAndPlanner(unittest.TestCase):
    """8/9/10. ダッシュボード・筋群状態・疲労シグナル"""

    def setUp(self):
        squat = {
            "id": "squat", "name": "スクワット", "lower": True,
            "muscles": [{"muscle": "quads", "fraction": 1.0}, {"muscle": "glutes", "fraction": 0.5}],
            "targetRepMin": 8, "targetRepMax": 12, "targetSets": 3,
            "targetRirMin": 1, "targetRirMax": 3, "weightStep": 5,
        }
        sessions = [
            session(2, [(80, 10, 2, False)] * 3),
            {**session(1, [(120, 10, 2, False)] * 3), "sets": [
                {"exerciseId": "squat", "weight": 120, "reps": 10, "rir": 2} for _ in range(3)
            ]},
        ]
        muscles = {
            "chest": {"priority": "high", "targetMin": 12, "targetMax": 16},
            "quads": {"priority": "low", "targetMin": 8, "targetMax": 14},
        }
        self.state = make_state(sessions, exercises=[BENCH, squat], muscles=muscles)
        self.result = analyze(self.state, TODAY.isoformat())

    def test_analysis_has_all_dashboard_sections(self):
        for key in ("summary", "muscles", "exercises", "signals", "plan", "charts"):
            self.assertIn(key, self.result)
        self.assertEqual(len(self.result["muscles"]), 9)

    def test_muscle_report_contains_required_fields(self):
        chest = next(m for m in self.result["muscles"] if m["key"] == "chest")
        self.assertEqual(chest["week"]["hardSets"], 3.0)
        self.assertEqual(chest["daysSinceLast"], 2)
        self.assertEqual(chest["status"]["level"], "under")
        self.assertIn("direction", chest["trend"])

    def test_plan_prioritises_under_volume_muscles(self):
        focus = [f["muscle"] for f in self.result["plan"]["focus"]]
        self.assertIn("chest", focus)          # 不足かつ最優先
        self.assertNotIn("calves", focus)      # 目標に対する不足が小さい/優先度低

    def test_priority_decides_between_equally_deficient_muscles(self):
        row = {
            "id": "row", "name": "バーベルロウ",
            "muscles": [{"muscle": "back", "fraction": 1.0}],
            "targetRepMin": 8, "targetRepMax": 12, "targetSets": 3,
            "targetRirMin": 1, "targetRirMax": 3, "weightStep": 2.5,
        }
        sessions = [
            session(2, [(80, 10, 2, False)] * 3),
            {"id": "row2", "date": (TODAY - timedelta(days=2)).isoformat(), "sets": [
                {"exerciseId": "row", "weight": 70, "reps": 10, "rir": 2} for _ in range(3)
            ]},
        ]
        muscles = {
            "chest": {"priority": "high", "targetMin": 12, "targetMax": 16},
            "back": {"priority": "normal", "targetMin": 12, "targetMax": 16},
        }
        state = make_state(sessions, exercises=[BENCH, row], muscles=muscles)
        ranking = analyze(state, TODAY.isoformat())["plan"]["ranking"]
        chest = next(r for r in ranking if r["key"] == "chest")
        back = next(r for r in ranking if r["key"] == "back")
        self.assertEqual(chest["week"]["hardSets"], back["week"]["hardSets"])
        self.assertGreater(chest["score"], back["score"])

    def test_plan_items_carry_full_prescription(self):
        item = next(i for i in self.result["plan"]["items"] if i["exerciseId"] == "bench")
        for key in ("weight", "repMin", "repMax", "sets", "rirMin", "rirMax"):
            self.assertIn(key, item)

    def test_muscle_trained_today_is_deprioritised(self):
        state = make_state([session(0, [(80, 10, 2, False)] * 6)])
        plan = analyze(state, TODAY.isoformat())["plan"]
        chest_score = next(r["score"] for r in plan["ranking"] if r["key"] == "chest")
        other_score = next(r["score"] for r in plan["ranking"] if r["key"] == "back")
        self.assertLess(chest_score, other_score)

    def test_signals_are_descriptive_not_diagnostic(self):
        state = make_state([
            session(9, [(80, 10, 2, False)] * 3),
            session(2, [(80, 10, 0, False)] * 9),
        ])
        signals = analyze(state, TODAY.isoformat())["signals"]
        messages = " ".join(s["message"] for s in signals)
        self.assertNotIn("オーバートレーニング", messages)
        self.assertTrue(any(s["code"] == "volume_increase" for s in signals))
        self.assertTrue(any(s["code"] == "high_intensity_streak" for s in signals))


class TestCustomRules(unittest.TestCase):
    """「絶対的な正解」を持たない: ルールを変えれば判定も変わる"""

    def test_user_can_change_hard_set_threshold(self):
        state = make_state([session(1, [(80, 10, 4, False)] * 3)])
        default = analyze(state, TODAY.isoformat())
        chest_default = next(m for m in default["muscles"] if m["key"] == "chest")
        self.assertEqual(chest_default["week"]["hardSets"], 0.0)
        self.assertEqual(chest_default["week"]["partialSets"], 3.0)

        state["settings"]["rules"] = {"hardSetRirMax": 4}
        changed = analyze(state, TODAY.isoformat())
        chest_changed = next(m for m in changed["muscles"] if m["key"] == "chest")
        self.assertEqual(chest_changed["week"]["hardSets"], 3.0)


class TestEndToEnd(unittest.TestCase):
    def test_demo_state_analyses_without_error(self):
        state = build_demo_state(TODAY)
        result = analyze(state, TODAY.isoformat())
        self.assertGreater(result["summary"]["weekHardSets"], 0)
        self.assertTrue(result["plan"]["items"])
        self.assertEqual(len(result["charts"]["weeklyByMuscle"]["chest"]), 8)

    def test_empty_state_does_not_crash(self):
        result = analyze({"exercises": [], "sessions": []}, TODAY.isoformat())
        self.assertEqual(result["summary"]["weekHardSets"], 0)
        self.assertEqual(result["plan"]["items"], [])


if __name__ == "__main__":
    unittest.main()
