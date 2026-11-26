//! P5 动物保护线：交易合规判定、救助积分与保护等级。
//!
//! 规则只依赖传入的物种保护信息，保持纯函数，方便命令层与前端共用同一套判定。

/// 个体来源。野生个体一律禁止商业买卖，人工繁育个体按保护等级管理。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Origin {
    Wild,
    Captive,
}

impl Origin {
    pub fn label(self) -> &'static str {
        match self {
            Origin::Wild => "野生个体",
            Origin::Captive => "人工繁育",
        }
    }
}

/// 一次商业出售的合规结论。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct SaleDecision {
    pub allowed: bool,
    /// 需要繁育许可才可交易（当前版本保留给提示文案，不额外收取费用）。
    pub requires_permit: bool,
    pub reason: &'static str,
}

/// IUCN 受威胁等级：极危 / 濒危 / 易危。
pub fn is_threatened(iucn: &str) -> bool {
    matches!(iucn, "CR" | "EN" | "VU")
}

/// 是否已经灭绝（含野外灭绝），此类物种只存在于档案与复原模型里。
pub fn is_extinct(iucn: &str) -> bool {
    matches!(iucn, "EX" | "EW")
}

/// 商业出售合规判定。
///
/// - 保护名录中的 `prohibited` / `banned` 物种永久禁售；
/// - 已灭绝物种只作科普展示；
/// - 野生来源的受威胁物种禁止捕捉与买卖；
/// - 极危物种即使人工繁育也只允许保育繁育，不得商业出售；
/// - 濒危 / 易危的人工繁育个体可凭繁育记录交易。
pub fn can_commercial_sale(origin: Origin, iucn: &str, trade_policy: &str) -> SaleDecision {
    if matches!(trade_policy, "prohibited" | "banned") {
        return SaleDecision {
            allowed: false,
            requires_permit: false,
            reason: "该物种列入保护名录，禁止商业交易",
        };
    }
    if is_extinct(iucn) {
        return SaleDecision {
            allowed: false,
            requires_permit: false,
            reason: "已灭绝物种仅存在于科普档案，不可交易",
        };
    }
    if origin == Origin::Wild && is_threatened(iucn) {
        return SaleDecision {
            allowed: false,
            requires_permit: false,
            reason: "野生个体受法律保护，禁止捕捉与买卖",
        };
    }
    if iucn == "CR" {
        return SaleDecision {
            allowed: false,
            requires_permit: true,
            reason: "极危物种仅限保育繁育，禁止商业出售",
        };
    }
    if is_threatened(iucn) {
        return SaleDecision {
            allowed: true,
            requires_permit: true,
            reason: "人工繁育个体，凭繁育记录合法交易",
        };
    }
    SaleDecision {
        allowed: true,
        requires_permit: false,
        reason: "可合法交易",
    }
}

/// 放归所需的最低健康度。
pub const RELEASE_HEALTH: f32 = 70.0;

/// 刚接收救助时的健康度。
pub const INTAKE_HEALTH: f32 = 40.0;

/// 一次治疗后的健康度，上限 100。
pub fn treated_health(current: f32) -> f32 {
    (current + 28.0).min(100.0)
}

/// 威胁等级权重：越濒危，救助积分越高。
fn threat_weight(iucn: &str) -> i64 {
    match iucn {
        "CR" => 8,
        "EN" => 6,
        "VU" => 4,
        "NT" => 2,
        "LC" => 1,
        _ => 0,
    }
}

/// 接收救助获得的积分。
pub fn intake_points(iucn: &str) -> i64 {
    threat_weight(iucn) * 5
}

/// 完成一次治疗获得的积分。
pub fn treat_points(iucn: &str) -> i64 {
    threat_weight(iucn) * 3
}

/// 成功放归获得的积分。
pub fn release_points(iucn: &str) -> i64 {
    threat_weight(iucn) * 8
}

/// 保护等级。`next_at` 为升到下一级所需积分。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProtectionLevel {
    pub rank: u8,
    pub title: &'static str,
    pub next_at: Option<i64>,
}

/// 按累计积分换算保护等级。
pub fn level_of(points: i64) -> ProtectionLevel {
    let points = points.max(0);
    if points >= 300 {
        ProtectionLevel {
            rank: 5,
            title: "物种守护者",
            next_at: None,
        }
    } else if points >= 160 {
        ProtectionLevel {
            rank: 4,
            title: "守护者",
            next_at: Some(300),
        }
    } else if points >= 80 {
        ProtectionLevel {
            rank: 3,
            title: "保育员",
            next_at: Some(160),
        }
    } else if points >= 30 {
        ProtectionLevel {
            rank: 2,
            title: "救助员",
            next_at: Some(80),
        }
    } else {
        ProtectionLevel {
            rank: 1,
            title: "见习志愿者",
            next_at: Some(30),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wild_threatened_individuals_are_never_sellable() {
        let decision = can_commercial_sale(Origin::Wild, "EN", "restricted");
        assert!(!decision.allowed);
        assert!(decision.reason.contains("野生"));

        let cr = can_commercial_sale(Origin::Wild, "CR", "free");
        assert!(!cr.allowed);
    }

    #[test]
    fn critically_endangered_captive_stock_is_conservation_only() {
        let decision = can_commercial_sale(Origin::Captive, "CR", "restricted");
        assert!(!decision.allowed);
        assert!(decision.requires_permit);
        assert!(decision.reason.contains("极危"));
    }

    #[test]
    fn endangered_captive_stock_can_trade_with_records() {
        let en = can_commercial_sale(Origin::Captive, "EN", "restricted");
        assert!(en.allowed);
        assert!(en.requires_permit);

        let vu = can_commercial_sale(Origin::Captive, "VU", "restricted");
        assert!(vu.allowed);
    }

    #[test]
    fn prohibited_and_extinct_species_are_blocked() {
        let prohibited = can_commercial_sale(Origin::Captive, "LC", "prohibited");
        assert!(!prohibited.allowed);
        assert!(prohibited.reason.contains("禁止商业交易"));

        let extinct = can_commercial_sale(Origin::Captive, "EX", "restricted");
        assert!(!extinct.allowed);
        assert!(extinct.reason.contains("灭绝"));

        let safe = can_commercial_sale(Origin::Captive, "LC", "free");
        assert!(safe.allowed);
        assert!(!safe.requires_permit);
    }

    #[test]
    fn rescue_points_scale_with_threat_level() {
        assert!(intake_points("CR") > intake_points("EN"));
        assert!(intake_points("EN") > intake_points("VU"));
        assert!(release_points("CR") > treat_points("CR"));
        assert_eq!(intake_points("EX"), 0);
        assert_eq!(release_points("LC"), 8);
    }

    #[test]
    fn treatment_stops_at_full_health() {
        assert!((treated_health(40.0) - 68.0).abs() < f32::EPSILON);
        assert!((treated_health(90.0) - 100.0).abs() < f32::EPSILON);
        assert!(treated_health(30.0) < RELEASE_HEALTH);
    }

    #[test]
    fn protection_levels_advance_with_points() {
        assert_eq!(level_of(0).title, "见习志愿者");
        assert_eq!(level_of(30).title, "救助员");
        assert_eq!(level_of(80).title, "保育员");
        assert_eq!(level_of(160).rank, 4);
        assert_eq!(level_of(999).title, "物种守护者");
        assert_eq!(level_of(999).next_at, None);
        assert_eq!(level_of(-5).rank, 1);
    }

    #[test]
    fn threatened_flags_match_iucn() {
        assert!(is_threatened("CR"));
        assert!(is_threatened("EN"));
        assert!(is_threatened("VU"));
        assert!(!is_threatened("NT"));
        assert!(!is_threatened("LC"));
        assert!(is_extinct("EX"));
    }
}
