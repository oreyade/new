"""筋群定義・既定の換算ルール・種目テンプレート。

ここに置く数値はすべて「既定値（初期値）」であり、
筋肥大における絶対的な正解ではない。ユーザーは設定画面から変更できる。
"""

# --- 筋群 -----------------------------------------------------------------

MUSCLES = [
    {"key": "chest", "label": "胸"},
    {"key": "back", "label": "背中"},
    {"key": "shoulders", "label": "肩"},
    {"key": "biceps", "label": "上腕二頭筋"},
    {"key": "triceps", "label": "上腕三頭筋"},
    {"key": "quads", "label": "大腿四頭筋"},
    {"key": "hamstrings", "label": "ハムストリング"},
    {"key": "glutes", "label": "臀部"},
    {"key": "calves", "label": "ふくらはぎ"},
]

MUSCLE_KEYS = [m["key"] for m in MUSCLES]
MUSCLE_LABELS = {m["key"]: m["label"] for m in MUSCLES}

PRIORITIES = {
    "high": {"label": "最優先", "weight": 1.25},
    "normal": {"label": "通常", "weight": 1.0},
    "low": {"label": "低優先", "weight": 0.75},
}

# --- セット換算ルール（既定値・変更可能） --------------------------------
#
# RIR 0-3 を筋肥大に有効な「ハードセット」として扱う。
# RIR 4 以上は区別し、部分的な換算値のみを与える（0 ではなく、
# 「まったく無意味」とも「同等」とも扱わないという立場）。

DEFAULT_RULES = {
    "hardSetRirMax": 3,          # これ以下の RIR をハードセットとみなす
    "partialCredit": {           # RIR 4 以上のセットの換算係数
        "4": 0.5,
        "5": 0.25,
    },
    "warmupRirMin": 6,           # これ以上はウォームアップ/準備セット扱い（換算 0）
    "minHypertrophyReps": 5,     # これ未満は「高強度寄り」として注記する
    "maxHypertrophyReps": 30,    # これを超えると注記する
    "secondaryDefaultFraction": 0.5,  # 補助筋への既定換算率
    "volumeSpikeRatio": 1.30,    # 前週比でこの倍率を超えたら「増加中」と表示
    "performanceDropRatio": 0.95,  # 直近が基準比でこれを下回ったら「低下」と表示
    "recoveryHintDays": 2,       # 同一筋群の間隔がこの日数未満なら注記
    "loadStepUpperKg": 2.5,      # 上半身種目の既定増量ステップ
    "loadStepLowerKg": 5.0,      # 下半身種目の既定増量ステップ
    "deloadRatio": 0.90,         # 連続不振時の重量調整率
    "stallSessions": 3,          # 停滞判定に使う直近セッション数
}

# --- 既定の週間目標セット数（ユーザーが必ず編集できる） ------------------
#
# 「固定された最適セット数」ではない。あくまで入力を省くための初期値。

DEFAULT_TARGETS = {
    "chest": {"min": 10, "max": 16},
    "back": {"min": 12, "max": 18},
    "shoulders": {"min": 8, "max": 14},
    "biceps": {"min": 6, "max": 12},
    "triceps": {"min": 6, "max": 12},
    "quads": {"min": 8, "max": 16},
    "hamstrings": {"min": 6, "max": 14},
    "glutes": {"min": 6, "max": 14},
    "calves": {"min": 6, "max": 12},
}

# --- 種目テンプレート -----------------------------------------------------
#
# muscles: [{"muscle": key, "fraction": 主働 1.0 / 補助 0.5 など}]

EXERCISE_LIBRARY = [
    {
        "name": "ベンチプレス",
        "muscles": [
            {"muscle": "chest", "fraction": 1.0},
            {"muscle": "triceps", "fraction": 0.5},
            {"muscle": "shoulders", "fraction": 0.5},
        ],
        "lower": False,
    },
    {
        "name": "インクラインダンベルプレス",
        "muscles": [
            {"muscle": "chest", "fraction": 1.0},
            {"muscle": "shoulders", "fraction": 0.5},
            {"muscle": "triceps", "fraction": 0.5},
        ],
        "lower": False,
    },
    {
        "name": "ケーブルフライ",
        "muscles": [{"muscle": "chest", "fraction": 1.0}],
        "lower": False,
    },
    {
        "name": "ラットプルダウン",
        "muscles": [
            {"muscle": "back", "fraction": 1.0},
            {"muscle": "biceps", "fraction": 0.5},
        ],
        "lower": False,
    },
    {
        "name": "バーベルロウ",
        "muscles": [
            {"muscle": "back", "fraction": 1.0},
            {"muscle": "biceps", "fraction": 0.5},
        ],
        "lower": False,
    },
    {
        "name": "チンニング",
        "muscles": [
            {"muscle": "back", "fraction": 1.0},
            {"muscle": "biceps", "fraction": 0.5},
        ],
        "lower": False,
    },
    {
        "name": "ショルダープレス",
        "muscles": [
            {"muscle": "shoulders", "fraction": 1.0},
            {"muscle": "triceps", "fraction": 0.5},
        ],
        "lower": False,
    },
    {
        "name": "サイドレイズ",
        "muscles": [{"muscle": "shoulders", "fraction": 1.0}],
        "lower": False,
    },
    {
        "name": "リアデルトフライ",
        "muscles": [
            {"muscle": "shoulders", "fraction": 1.0},
            {"muscle": "back", "fraction": 0.5},
        ],
        "lower": False,
    },
    {
        "name": "バーベルカール",
        "muscles": [{"muscle": "biceps", "fraction": 1.0}],
        "lower": False,
    },
    {
        "name": "インクラインダンベルカール",
        "muscles": [{"muscle": "biceps", "fraction": 1.0}],
        "lower": False,
    },
    {
        "name": "ケーブルプレスダウン",
        "muscles": [{"muscle": "triceps", "fraction": 1.0}],
        "lower": False,
    },
    {
        "name": "スカルクラッシャー",
        "muscles": [{"muscle": "triceps", "fraction": 1.0}],
        "lower": False,
    },
    {
        "name": "バックスクワット",
        "muscles": [
            {"muscle": "quads", "fraction": 1.0},
            {"muscle": "glutes", "fraction": 0.5},
        ],
        "lower": True,
    },
    {
        "name": "レッグプレス",
        "muscles": [
            {"muscle": "quads", "fraction": 1.0},
            {"muscle": "glutes", "fraction": 0.5},
        ],
        "lower": True,
    },
    {
        "name": "レッグエクステンション",
        "muscles": [{"muscle": "quads", "fraction": 1.0}],
        "lower": True,
    },
    {
        "name": "ルーマニアンデッドリフト",
        "muscles": [
            {"muscle": "hamstrings", "fraction": 1.0},
            {"muscle": "glutes", "fraction": 1.0},
            {"muscle": "back", "fraction": 0.5},
        ],
        "lower": True,
    },
    {
        "name": "レッグカール",
        "muscles": [{"muscle": "hamstrings", "fraction": 1.0}],
        "lower": True,
    },
    {
        "name": "ヒップスラスト",
        "muscles": [
            {"muscle": "glutes", "fraction": 1.0},
            {"muscle": "hamstrings", "fraction": 0.5},
        ],
        "lower": True,
    },
    {
        "name": "カーフレイズ",
        "muscles": [{"muscle": "calves", "fraction": 1.0}],
        "lower": True,
    },
]
