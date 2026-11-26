//! TurtleSim 确定性模拟内核。
//!
//! 硬约束：
//! - 本 crate 不允许任何 IO、系统时间与全局随机源；
//! - 一切随机性都必须来自外部传入的种子；
//! - 同种子、同输入必须得到同结果（跨平台、跨进程）。

pub mod conservation;
pub mod economy;
pub mod keeper;
pub mod genome;
pub mod habitat;
pub mod incubation;
pub mod pet;
pub mod rng;
pub mod root_code;

pub use conservation::{
    can_commercial_sale, intake_points, is_extinct, is_threatened, level_of, release_points,
    treat_points, treated_health, Origin, ProtectionLevel, SaleDecision, INTAKE_HEALTH,
    RELEASE_HEALTH,
};
pub use keeper::{
    license_gate, score_exam, tip_for, xp_level, xp_of, ExamQuestion, ExamResult, LicenseGate,
    DAILY_TIPS, EXAM_QUESTIONS,
};
pub use economy::{
    adopt_cost, appraise, recipe_cost, Appraisal, DayReport, Economy, Ingredient, Receipt, Recipe,
    Stock, RECIPES,
};
pub use habitat::{
    adaptation, hibernation_state, profile_of, simulate_offline, tick_adapted, Adaptation, Devices,
    HibernationState, OfflineReport, SpeciesProfile, PROFILES,
};
pub use genome::{
    derive as derive_genome, quality_of, rarity_of, rarity_score, Genome, MorphOdds, Quality,
    Rarity, ShellPattern, MORPH_ODDS,
};
pub use incubation::{
    female_probability, hatch, inspect, HatchOutcome, Incubation, InspectLevel, Inspection, Sex,
    IDEAL_DAYS, IDEAL_HUMIDITY, IDEAL_TEMP, MAX_DAYS, MAX_HUMIDITY, MAX_TEMP, MIN_DAYS,
    MIN_HUMIDITY, MIN_TEMP,
};
pub use pet::{environment_ok, feed, tick, Environment, FeedResult, FoodKind, Pet, Snapshot};
pub use root_code::{RootCode, RootCodeError};

/// 内核自检：供命令层与前端确认版本联通。
pub fn smoke() -> String {
    format!("sim-core {} ok", env!("CARGO_PKG_VERSION"))
}
