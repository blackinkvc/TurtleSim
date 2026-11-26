//! P3 孵化：温湿度与天数共同决定性别、体型偏移与幼体品相。
//!
//! 确定性约定：
//! - 外表基因只由根代码推导，孵化环境不会改变纹样与颜色；
//! - 性别采用 TSD 1a（低温偏雄、高温偏雌），由根代码种子做确定性抽样；
//! - 同根代码 + 同孵化参数，任何机器上必得同一只幼体。

use crate::genome::{self, Genome, Quality, Rarity};
use crate::rng::SplitMix64;
use crate::root_code::RootCode;

pub const MIN_TEMP: f32 = 26.0;
pub const MAX_TEMP: f32 = 33.0;
pub const MIN_DAYS: u32 = 45;
pub const MAX_DAYS: u32 = 90;
pub const MIN_HUMIDITY: f32 = 60.0;
pub const MAX_HUMIDITY: f32 = 90.0;
pub const IDEAL_TEMP: f32 = 29.0;
pub const IDEAL_DAYS: u32 = 60;
pub const IDEAL_HUMIDITY: f32 = 80.0;

/// 孵化参数。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Incubation {
    pub temp_c: f32,
    pub days: u32,
    pub humidity: f32,
}

impl Incubation {
    pub fn new(temp_c: f32, days: u32, humidity: f32) -> Self {
        Self {
            temp_c,
            days,
            humidity,
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        if !(MIN_TEMP..=MAX_TEMP).contains(&self.temp_c) {
            return Err(format!("孵化温度需在 {MIN_TEMP}–{MAX_TEMP}℃"));
        }
        if !(MIN_DAYS..=MAX_DAYS).contains(&self.days) {
            return Err(format!("孵化天数需在 {MIN_DAYS}–{MAX_DAYS} 天"));
        }
        if !(MIN_HUMIDITY..=MAX_HUMIDITY).contains(&self.humidity) {
            return Err(format!("孵化湿度需在 {MIN_HUMIDITY}–{MAX_HUMIDITY}%"));
        }
        Ok(())
    }

    fn seed_salt(&self) -> u64 {
        (self.temp_c * 10.0).round() as u64
            ^ ((self.days as u64) << 12)
            ^ (((self.humidity * 10.0).round() as u64) << 28)
    }
}

/// 性别。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Sex {
    Male,
    Female,
}

impl Sex {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Male => "male",
            Self::Female => "female",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Male => "雄",
            Self::Female => "雌",
        }
    }
}

/// TSD 1a：≤27℃ 偏雄，≥31℃ 偏雌，中间线性过渡，29℃ 时雌性概率 50%。
pub fn female_probability(temp_c: f32) -> f32 {
    let t = temp_c.clamp(MIN_TEMP, MAX_TEMP);
    let p = if t <= 27.0 {
        0.08
    } else if t >= 31.0 {
        0.92
    } else {
        0.08 + (t - 27.0) / 4.0 * 0.84
    };
    (p * 1000.0).round() / 1000.0
}

/// 一次孵化的结果。
#[derive(Debug, Clone, PartialEq)]
pub struct HatchOutcome {
    pub genome: Genome,
    pub sex: Sex,
    /// 按温度曲线公示的雌性概率。
    pub female_chance: f32,
    /// 环境微调后的体型系数。
    pub size_factor: f32,
    pub quality: Quality,
    pub rarity: Rarity,
    pub temp_c: f32,
    pub days: u32,
    pub humidity: f32,
    pub note: &'static str,
}

/// 孵化。环境偏差只影响幼体健康与体型，不改变基因。
pub fn hatch(root: &RootCode, incubation: &Incubation) -> Result<HatchOutcome, String> {
    incubation.validate()?;

    let genome = genome::derive(root);
    let mut rng = SplitMix64::new(
        root.seed
            ^ ((root.species_hash as u64) << 48)
            ^ 0x4841_5443_4800_0001
            ^ incubation.seed_salt(),
    );

    let female_chance = female_probability(incubation.temp_c);
    let sex = if rng.next_f32() < female_chance {
        Sex::Female
    } else {
        Sex::Male
    };

    let temp_dev = (incubation.temp_c - IDEAL_TEMP).abs();
    let day_dev = (incubation.days as f32 - IDEAL_DAYS as f32).abs();
    let humidity_dev = (incubation.humidity - IDEAL_HUMIDITY).abs();

    let penalty = temp_dev * 2.4 + day_dev * 0.25 + humidity_dev * 0.35;
    let health = (100.0 - penalty * 2.0).clamp(45.0, 100.0);
    let size_adjust = 1.0 - (incubation.temp_c - IDEAL_TEMP) * 0.008;
    let size_factor =
        ((genome.size_factor * size_adjust).clamp(0.8, 1.2) * 1000.0).round() / 1000.0;

    let quality = genome::quality_of(&genome, health, 55.0);
    let rarity = genome::rarity_of(&genome);

    Ok(HatchOutcome {
        genome,
        sex,
        female_chance,
        size_factor,
        quality,
        rarity,
        temp_c: incubation.temp_c,
        days: incubation.days,
        humidity: incubation.humidity,
        note: hatch_note(penalty),
    })
}

fn hatch_note(penalty: f32) -> &'static str {
    if penalty < 2.0 {
        "温湿度接近理想，幼体状态极佳"
    } else if penalty < 5.0 {
        "孵化顺利，幼体健康"
    } else {
        "温湿度偏差较大，幼体偏弱，建议下次贴近理想区间"
    }
}

/// 鉴定档位：普通鉴定误差 ±8，高级鉴定 ±3。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InspectLevel {
    Basic,
    Advanced,
}

impl InspectLevel {
    pub fn label(self) -> &'static str {
        match self {
            Self::Basic => "普通鉴定",
            Self::Advanced => "高级鉴定",
        }
    }

    pub fn error_margin(self) -> f32 {
        match self {
            Self::Basic => 8.0,
            Self::Advanced => 3.0,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Basic => "basic",
            Self::Advanced => "advanced",
        }
    }
}

/// 鉴定报告：给出误差区间而不是精确真值。
#[derive(Debug, Clone, PartialEq)]
pub struct Inspection {
    pub estimate: f32,
    pub low: f32,
    pub high: f32,
    pub margin: f32,
    pub rarity: Rarity,
    pub certificate: String,
    pub level: InspectLevel,
}

/// 鉴定：真值始终落在公示区间内。
pub fn inspect(root: &RootCode, level: InspectLevel, health: f32, lineage: f32) -> Inspection {
    let genome = genome::derive(root);
    let truth = genome::quality_of(&genome, health, lineage).total;
    let margin = level.error_margin();

    let mut rng = SplitMix64::new(
        root.seed ^ 0x494E_5350_4543_5401 ^ u64::from(level == InspectLevel::Advanced),
    );
    let jitter = rng.range_f32(-margin * 0.7, margin * 0.7);
    let estimate = ((truth + jitter).clamp(0.0, 100.0) * 10.0).round() / 10.0;

    Inspection {
        estimate,
        low: ((estimate - margin).max(0.0) * 10.0).round() / 10.0,
        high: ((estimate + margin).min(100.0) * 10.0).round() / 10.0,
        margin,
        rarity: genome::rarity_of(&genome),
        certificate: format!(
            "TS1-CERT-{:04X}-{:06X}",
            root.species_hash,
            (root.seed & 0xFF_FFFF) as u32
        ),
        level,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn root(seed: u64) -> RootCode {
        RootCode::new("mauremys_reevesii", seed)
    }

    #[test]
    fn tsd_curve_is_monotonic() {
        let mut previous = -1.0;
        for step in 0..=70 {
            let temp = MIN_TEMP + step as f32 * 0.1;
            let p = female_probability(temp);
            assert!(p >= previous, "温度 {temp} 处雌性概率下降");
            assert!((0.0..=1.0).contains(&p));
            previous = p;
        }
        assert!(female_probability(26.0) < 0.1);
        assert!((female_probability(29.0) - 0.5).abs() < 0.01);
        assert!(female_probability(33.0) > 0.9);
    }

    #[test]
    fn incubation_rejects_out_of_range() {
        assert!(Incubation::new(25.0, 60, 80.0).validate().is_err());
        assert!(Incubation::new(29.0, 40, 80.0).validate().is_err());
        assert!(Incubation::new(29.0, 60, 95.0).validate().is_err());
        assert!(Incubation::new(29.0, 60, 80.0).validate().is_ok());
    }

    #[test]
    fn hatch_is_deterministic() {
        let incubation = Incubation::new(29.5, 62, 82.0);
        let a = hatch(&root(20261126), &incubation).expect("孵化");
        let b = hatch(&root(20261126), &incubation).expect("孵化");
        assert_eq!(a, b);
    }

    /// 100 次孵化：每个性状都能由根代码与环境解释，全部落在合法区间。
    #[test]
    fn hundred_hatches_are_explainable() {
        for seed in 0..100 {
            let temp = 26.0 + (seed % 70) as f32 * 0.1;
            let incubation =
                Incubation::new(temp, 45 + (seed % 46) as u32, 60.0 + (seed % 31) as f32);
            let outcome = hatch(&root(seed), &incubation).expect("孵化");

            assert_eq!(outcome.genome, genome::derive(&root(seed)));
            assert_eq!(outcome.female_chance, female_probability(temp));
            assert!((0.8..=1.2).contains(&outcome.size_factor));
            assert!((0.0..=100.0).contains(&outcome.quality.total));
            assert!(outcome.days >= MIN_DAYS && outcome.days <= MAX_DAYS);

            if temp >= 31.0 {
                assert!(outcome.female_chance > 0.9);
            }
        }
    }

    /// 高温组雌性数量应显著多于低温组。
    #[test]
    fn temperature_biases_sex() {
        let cold = Incubation::new(26.0, 60, 80.0);
        let hot = Incubation::new(33.0, 60, 80.0);
        let mut cold_female = 0;
        let mut hot_female = 0;

        for seed in 0..400 {
            if hatch(&root(seed), &cold).expect("孵化").sex == Sex::Female {
                cold_female += 1;
            }
            if hatch(&root(seed), &hot).expect("孵化").sex == Sex::Female {
                hot_female += 1;
            }
        }

        assert!(
            hot_female > cold_female + 200,
            "高温雌性 {hot_female} 应远多于低温 {cold_female}"
        );
    }

    #[test]
    fn ideal_incubation_scores_higher() {
        let ideal = hatch(&root(7), &Incubation::new(29.0, 60, 80.0)).expect("孵化");
        let rough = hatch(&root(7), &Incubation::new(33.0, 88, 62.0)).expect("孵化");
        assert!(ideal.quality.health > rough.quality.health);
        assert!(ideal.quality.total > rough.quality.total);
    }

    #[test]
    fn inspection_interval_contains_truth() {
        for seed in 0..200 {
            let r = root(seed);
            let genome = genome::derive(&r);
            let truth = genome::quality_of(&genome, 90.0, 55.0).total;
            for level in [InspectLevel::Basic, InspectLevel::Advanced] {
                let report = inspect(&r, level, 90.0, 55.0);
                assert!(
                    report.low <= truth && truth <= report.high,
                    "种子 {seed} 真值 {truth} 不在 [{}, {}]",
                    report.low,
                    report.high
                );
                assert_eq!(report.margin, level.error_margin());
                assert!(report.certificate.starts_with("TS1-CERT-"));
            }
        }
    }
}
