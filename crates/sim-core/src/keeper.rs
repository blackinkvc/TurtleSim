//! P5 饲养员成长线：执照考试题库、经验换算、保护物种准入门槛与每日科普。

use crate::conservation::is_threatened;

/// 一道执照考试题。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExamQuestion {
    pub id: u8,
    pub prompt: &'static str,
    pub options: [&'static str; 4],
    pub answer: usize,
    pub explain: &'static str,
}

/// 题库：覆盖光照、温度、水质、冬眠、救助与法律合规。
pub const EXAM_QUESTIONS: [ExamQuestion; 12] = [
    ExamQuestion {
        id: 1,
        prompt: "中华草龟晒背时最需要补充的是哪一项？",
        options: ["红外线", "UVB 紫外线", "纯氧气", "二氧化碳"],
        answer: 1,
        explain: "UVB 帮助龟类合成维生素 D3，进而吸收钙质，预防软甲。",
    },
    ExamQuestion {
        id: 2,
        prompt: "水龟缸的晒台温度通常应保持在什么范围？",
        options: ["18–22℃", "22–26℃", "30–35℃", "40℃ 以上"],
        answer: 2,
        explain: "晒台需要明显高于水温，30–35℃ 能让龟有效升高体温并消化食物。",
    },
    ExamQuestion {
        id: 3,
        prompt: "发现龟壳发软、四肢无力，最可能缺乏什么？",
        options: ["蛋白质", "钙与维生素 D3", "纤维素", "脂肪"],
        answer: 1,
        explain: "软甲多与钙磷比例失衡和缺乏 UVB 有关，应调整饮食与光照。",
    },
    ExamQuestion {
        id: 4,
        prompt: "关于野生龟类的正确做法是？",
        options: ["带回家饲养", "拍照记录后原地放回", "卖给龟市", "投喂后再带走"],
        answer: 1,
        explain: "野生个体受法律保护，也可能携带病原，观察记录后应原地放回。",
    },
    ExamQuestion {
        id: 5,
        prompt: "水龟日常换水的合理频率更接近？",
        options: ["一个月一次", "半年一次", "视水质每周 1–2 次", "永远不换"],
        answer: 2,
        explain: "有过滤也不能完全替代换水，应根据氨氮、浑浊度与气味每周换 1–2 次。",
    },
    ExamQuestion {
        id: 6,
        prompt: "冬眠前最重要的准备是什么？",
        options: ["突然降温", "清肠并确认健康", "大量投喂", "停止光照一周"],
        answer: 1,
        explain: "冬眠前需停食清肠、确认无病，并缓慢降温，避免肠胃内容物腐败。",
    },
    ExamQuestion {
        id: 7,
        prompt: "极危（CR）物种的人工繁育个体通常如何处理？",
        options: ["自由买卖", "仅限保育繁育与科研", "放生到任意水域", "作为宠物出口"],
        answer: 1,
        explain: "极危物种即便人工繁育也以保育繁育为主，商业交易受到严格限制。",
    },
    ExamQuestion {
        id: 8,
        prompt: "龟缸过滤系统最主要的作用是？",
        options: ["增香", "培养硝化细菌、分解氨氮", "降温", "补充 UVB"],
        answer: 1,
        explain: "过滤器承载硝化系统，把有毒氨氮转为亚硝酸盐再到硝酸盐，需配合换水。",
    },
    ExamQuestion {
        id: 9,
        prompt: "陆龟的主要食物结构应当以什么为主？",
        options: ["高蛋白肉食", "高纤维牧草与蔬菜", "水果", "龟粮 alone"],
        answer: 1,
        explain: "陆龟需要高纤维、低蛋白的牧草与深色蔬菜，水果只能少量。",
    },
    ExamQuestion {
        id: 10,
        prompt: "新龟到家后首先应该做什么？",
        options: ["立刻混养", "隔离观察并补水", "马上大量投喂", "直接冬眠"],
        answer: 1,
        explain: "新龟应单独隔离观察 2–4 周，排查疾病与寄生虫后再考虑混养。",
    },
    ExamQuestion {
        id: 11,
        prompt: "保护名录中的物种，商业出售的正确前提是？",
        options: ["只要有钱", "人工繁育记录与许可齐全", "外观好看", "卖家口头保证"],
        answer: 1,
        explain: "受保护物种交易需要合法来源与繁育记录，野生个体一律禁止买卖。",
    },
    ExamQuestion {
        id: 12,
        prompt: "龟类放归自然前必须确认什么？",
        options: ["体型够大", "健康达标且为本地原生种", "颜色漂亮", "已经成年"],
        answer: 1,
        explain: "放归需健康达标、无病原，并且是本地原生种，避免外来种入侵与疾病传播。",
    },
];

/// 判卷结果。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExamResult {
    pub correct: usize,
    pub total: usize,
    pub score: u32,
    pub passed: bool,
}

/// 判卷：答对 80% 视为通过。
pub fn score_exam(answers: &[usize]) -> ExamResult {
    let total = EXAM_QUESTIONS.len();
    let correct = EXAM_QUESTIONS
        .iter()
        .enumerate()
        .filter(|(index, question)| answers.get(*index) == Some(&question.answer))
        .count();
    let score = (correct * 100 / total.max(1)) as u32;
    ExamResult {
        correct,
        total,
        score,
        passed: correct * 10 >= total * 8,
    }
}

/// 饲养经验：由游戏天数、成交、孵化、现实手账记录与保护积分共同累积。
pub fn xp_of(day: i64, sales: i64, hatches: i64, real_logs: i64, protection_points: i64) -> i64 {
    (day.max(0) * 3
        + sales.max(0) * 8
        + hatches.max(0) * 25
        + real_logs.max(0) * 4
        + protection_points.max(0))
    .max(0)
}

/// 经验等级。
pub fn xp_level(xp: i64) -> (u8, &'static str) {
    if xp >= 1200 {
        (5, "资深饲养员")
    } else if xp >= 600 {
        (4, "熟练饲养员")
    } else if xp >= 300 {
        (3, "进阶饲养员")
    } else if xp >= 100 {
        (2, "见习饲养员")
    } else {
        (1, "新手")
    }
}

/// 保护物种的饲养准入门槛：执照等级、养龟经验与金币。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LicenseGate {
    pub level: u8,
    pub xp: i64,
    pub title: &'static str,
    /// 准入金相对于普通引种成本的倍数（百分比）。
    pub cost_percent: i64,
}

/// 返回某物种的准入门槛；非保护物种返回 None。
pub fn license_gate(iucn: &str, trade_policy: &str) -> Option<LicenseGate> {
    let protected = matches!(trade_policy, "prohibited" | "banned" | "restricted")
        || is_threatened(iucn)
        || matches!(iucn, "EX" | "EW");
    if !protected {
        return None;
    }
    let (level, xp, title) = match iucn {
        "CR" | "EX" | "EW" => (3, 600, "动物保护饲养员执照 · 高级"),
        "EN" => (2, 300, "动物保护饲养员执照 · 中级"),
        "VU" => (1, 150, "动物保护饲养员执照 · 初级"),
        _ => (1, 80, "动物保护饲养员执照 · 初级"),
    };
    Some(LicenseGate {
        level,
        xp,
        title,
        cost_percent: 200,
    })
}

/// 每日科普条目，按天轮换。
pub const DAILY_TIPS: [&str; 14] = [
    "晒背不是越久越好：提供 30–35℃ 的晒点，让龟自己选择停留时间。",
    "UVB 灯管有衰减，通常 6–12 个月就需要更换，即使还能亮。",
    "龟壳上的白斑可能是水垢，也可能是真菌，先提高晒背与通风再判断。",
    "新龟隔离观察 2–4 周，是对它和原住龟都负责的做法。",
    "水龟也需要完全干燥的晒台，长期泡水容易腐甲。",
    "冬眠前必须停食清肠，温度缓慢下降，病龟和幼龟不建议冬眠。",
    "陆龟的蔬菜要多样化，深色叶菜优于水果，水果糖分过高。",
    "过滤棉负责物理拦截，生化滤材才是分解氨氮的主力。",
    "不要随意放生：外来种会挤占本地龟的栖息地，还可能传播疾病。",
    "野生龟拍照记录就好，带走它既违法，也往往养不活。",
    "龟的性别在孵化期由温度决定，这就是温度依赖型性别决定（TSD）。",
    "极危物种即使人工繁育，也以保育繁育和科研为主，禁止商业买卖。",
    "钙粉要配合 UVB 和适量磷，单独补钙吸收效率并不高。",
    "每天观察一次粪便和食欲，比任何补品都更早发现健康问题。",
];

/// 按天取一条科普。
pub fn tip_for(day_index: i64) -> &'static str {
    let len = DAILY_TIPS.len() as i64;
    DAILY_TIPS[day_index.rem_euclid(len) as usize]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn perfect_exam_passes_and_empty_fails() {
        let answers: Vec<usize> = EXAM_QUESTIONS.iter().map(|item| item.answer).collect();
        let perfect = score_exam(&answers);
        assert_eq!(perfect.correct, EXAM_QUESTIONS.len());
        assert_eq!(perfect.score, 100);
        assert!(perfect.passed);

        let empty = score_exam(&[]);
        assert_eq!(empty.correct, 0);
        assert!(!empty.passed);
    }

    #[test]
    fn exam_threshold_is_eighty_percent() {
        let mut answers: Vec<usize> = EXAM_QUESTIONS.iter().map(|item| item.answer).collect();
        answers[0] = (EXAM_QUESTIONS[0].answer + 1) % 4;
        answers[1] = (EXAM_QUESTIONS[1].answer + 1) % 4;
        let result = score_exam(&answers);
        assert_eq!(result.correct, EXAM_QUESTIONS.len() - 2);
        assert!(result.passed);

        answers[2] = (EXAM_QUESTIONS[2].answer + 1) % 4;
        assert!(!score_exam(&answers).passed);
    }

    #[test]
    fn xp_and_levels_grow_with_care() {
        assert_eq!(xp_of(0, 0, 0, 0, 0), 0);
        assert!(xp_of(10, 1, 1, 5, 30) > xp_of(10, 0, 0, 0, 0));
        assert_eq!(xp_level(0).0, 1);
        assert_eq!(xp_level(120).0, 2);
        assert_eq!(xp_level(700).0, 4);
        assert_eq!(xp_level(5000).0, 5);
    }

    #[test]
    fn protected_species_need_license_but_common_ones_do_not() {
        assert!(license_gate("LC", "free").is_none());
        let vu = license_gate("VU", "restricted").expect("易危需要门槛");
        assert_eq!(vu.level, 1);
        let en = license_gate("EN", "restricted").expect("濒危需要门槛");
        assert_eq!(en.level, 2);
        let cr = license_gate("CR", "prohibited").expect("极危需要门槛");
        assert_eq!(cr.level, 3);
        assert!(cr.xp >= en.xp);
        assert_eq!(cr.cost_percent, 200);
    }

    #[test]
    fn daily_tips_rotate_by_day() {
        let first = tip_for(0);
        let second = tip_for(1);
        assert_ne!(first, second);
        assert_eq!(tip_for(DAILY_TIPS.len() as i64), first);
        assert!(!first.is_empty());
    }
}
