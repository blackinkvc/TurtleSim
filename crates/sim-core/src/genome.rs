//! 基因组：由根代码确定性推导出的外观参数。
//!
//! P0 只覆盖外形最小集；物种级边界（morphBounds）在 P3 接入数据层。

use crate::rng::SplitMix64;
use crate::root_code::RootCode;

/// 甲壳纹样类型。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShellPattern {
    Concentric,
    Radial,
    Marbled,
    Reticulated,
}

impl ShellPattern {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Concentric => "concentric",
            Self::Radial => "radial",
            Self::Marbled => "marbled",
            Self::Reticulated => "reticulated",
        }
    }

    fn from_index(index: u32) -> Self {
        match index % 4 {
            0 => Self::Concentric,
            1 => Self::Radial,
            2 => Self::Marbled,
            _ => Self::Reticulated,
        }
    }
}

/// 一只龟的可渲染基因参数。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Genome {
    pub pattern: ShellPattern,
    /// 色相偏移（0..1），叠加到物种基础色上。
    pub hue: f32,
    pub saturation: f32,
    pub lightness: f32,
    pub extra_scute: bool,
    pub albino: bool,
    /// 体型系数，1.0 为基准。
    pub size_factor: f32,
    /// 生长纹密度（0..1）。
    pub growth_ring: f32,
    /// 壳形圆度（0..1），越高越接近圆润的椭球。
    pub shell_roundness: f32,
    /// 甲缝整齐度（0..1），越高盾片接缝越对称。
    pub seam_alignment: f32,
}

const ALBINO_CHANCE: f32 = 0.01;
const EXTRA_SCUTE_CHANCE: f32 = 0.06;

/// 会客概率公示用的常量：白化 1%，错甲 6%，四种纹样等概率。
pub const MORPH_ODDS: MorphOdds = MorphOdds {
    albino: ALBINO_CHANCE,
    extra_scute: EXTRA_SCUTE_CHANCE,
};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MorphOdds {
    pub albino: f32,
    pub extra_scute: f32,
}

/// 由根代码推导基因组；同根代码必须得到完全相同的值。
pub fn derive(root: &RootCode) -> Genome {
    // 物种哈希参与播种，避免同 seed 在跨物种间撞出相同基因
    let seed = root.seed ^ ((root.species_hash as u64) << 32) ^ 0x5DEE_CE66_D1CE_4E5B;
    let mut rng = SplitMix64::new(seed);

    Genome {
        pattern: ShellPattern::from_index(rng.below(4)),
        hue: quantize(rng.range_f32(0.02, 0.16)),
        saturation: quantize(rng.range_f32(0.25, 0.75)),
        lightness: quantize(rng.range_f32(0.22, 0.58)),
        extra_scute: rng.chance(EXTRA_SCUTE_CHANCE),
        albino: rng.chance(ALBINO_CHANCE),
        size_factor: quantize(rng.range_f32(0.85, 1.15)),
        growth_ring: quantize(rng.next_f32()),
        shell_roundness: quantize(rng.range_f32(0.35, 0.98)),
        seam_alignment: quantize(rng.range_f32(0.3, 0.98)),
    }
}

/// 量化到 3 位小数，规避跨平台浮点尾差。
fn quantize(value: f32) -> f32 {
    (value * 1000.0).round() / 1000.0
}

fn quantize1(value: f32) -> f32 {
    (value * 10.0).round() / 10.0
}

/// 稀有度五档，与规划附录 C 对齐。
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Rarity {
    Common,
    Uncommon,
    Rare,
    Precious,
    Legendary,
}

impl Rarity {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Common => "common",
            Self::Uncommon => "uncommon",
            Self::Rare => "rare",
            Self::Precious => "precious",
            Self::Legendary => "legendary",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Common => "普通",
            Self::Uncommon => "少见",
            Self::Rare => "稀有",
            Self::Precious => "珍稀",
            Self::Legendary => "极珍",
        }
    }

    pub fn from_score(score: f32) -> Self {
        match score {
            s if s < 25.0 => Self::Common,
            s if s < 45.0 => Self::Uncommon,
            s if s < 65.0 => Self::Rare,
            s if s < 85.0 => Self::Precious,
            _ => Self::Legendary,
        }
    }
}

/// 品相分（0-100）及其分项。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Quality {
    pub total: f32,
    pub pattern: f32,
    pub body: f32,
    pub roundness: f32,
    pub seam: f32,
    pub health: f32,
    pub lineage: f32,
    pub rare: f32,
}

/// 纹样完整度：纹样类型 + 生长纹密度共同决定。
fn pattern_score(genome: &Genome) -> f32 {
    let base = match genome.pattern {
        ShellPattern::Concentric => 68.0,
        ShellPattern::Radial => 73.0,
        ShellPattern::Marbled => 82.0,
        ShellPattern::Reticulated => 78.0,
    };
    (base + (genome.growth_ring - 0.5) * 24.0).clamp(0.0, 100.0)
}

/// 体型比例：越接近 1.0 越端正。
fn body_score(genome: &Genome) -> f32 {
    (100.0 - (genome.size_factor - 1.0).abs() * 250.0).clamp(0.0, 100.0)
}

fn rare_score(genome: &Genome) -> f32 {
    if genome.albino {
        100.0
    } else if genome.extra_scute {
        70.0
    } else {
        20.0
    }
}

/// 品相评分：纹样、体型、壳形圆度、甲缝整齐度、健康、血统与稀有变异共同决定。
pub fn quality_of(genome: &Genome, health: f32, lineage: f32) -> Quality {
    let pattern = pattern_score(genome);
    let body = body_score(genome);
    let roundness = (genome.shell_roundness * 100.0).clamp(0.0, 100.0);
    let seam = (genome.seam_alignment * 100.0).clamp(0.0, 100.0);
    let health = health.clamp(0.0, 100.0);
    let lineage = lineage.clamp(0.0, 100.0);
    let rare = rare_score(genome);
    let total = 0.28 * pattern
        + 0.16 * body
        + 0.12 * roundness
        + 0.12 * seam
        + 0.12 * health
        + 0.12 * lineage
        + 0.08 * rare;

    Quality {
        total: quantize1(total.clamp(0.0, 100.0)),
        pattern: quantize1(pattern),
        body: quantize1(body),
        roundness: quantize1(roundness),
        seam: quantize1(seam),
        health: quantize1(health),
        lineage: quantize1(lineage),
        rare: quantize1(rare),
    }
}

/// 稀有度评分：变异与纹样共同抬升，映射到五档。
pub fn rarity_score(genome: &Genome) -> f32 {
    let mut score: f32 = 12.0;
    if genome.albino {
        score += 55.0;
    }
    if genome.extra_scute {
        score += 22.0;
    }
    score += match genome.pattern {
        ShellPattern::Concentric => 0.0,
        ShellPattern::Radial => 8.0,
        ShellPattern::Marbled => 16.0,
        ShellPattern::Reticulated => 12.0,
    };
    if (genome.size_factor - 1.0).abs() > 0.1 {
        score += 6.0;
    }
    if genome.shell_roundness > 0.85 {
        score += 4.0;
    }
    if genome.seam_alignment > 0.85 {
        score += 5.0;
    }
    score.clamp(0.0, 100.0)
}

pub fn rarity_of(genome: &Genome) -> Rarity {
    Rarity::from_score(rarity_score(genome))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn genome(seed: u64) -> Genome {
        derive(&RootCode::new("mauremys_reevesii", seed))
    }

    #[test]
    fn same_root_same_genome() {
        let root = RootCode::new("trachemys_scripta", 42);
        assert_eq!(derive(&root), derive(&root));
    }

    #[test]
    fn quality_stays_in_range() {
        for seed in 0..1000 {
            let g = genome(seed);
            let q = quality_of(&g, 92.0, 55.0);
            assert!((0.0..=100.0).contains(&q.total), "品相越界：{}", q.total);
            for part in [q.pattern, q.body, q.roundness, q.seam, q.health, q.lineage, q.rare] {
                assert!((0.0..=100.0).contains(&part));
            }
        }
    }

    #[test]
    fn rarity_tiers_match_score() {
        for seed in 0..500 {
            let g = genome(seed);
            let score = rarity_score(&g);
            let tier = rarity_of(&g);
            assert_eq!(tier, Rarity::from_score(score));
            assert_eq!(tier, Rarity::from_score(score));
        }
    }

    /// 1000 个种子里白化应接近 1%，错甲接近 6%，保证概率公示可信。
    #[test]
    fn morph_rates_match_disclosure() {
        let mut albino = 0;
        let mut extra = 0;
        let total = 1000;
        for seed in 0..total {
            let g = genome(seed);
            if g.albino {
                albino += 1;
            }
            if g.extra_scute {
                extra += 1;
            }
        }
        assert!((2..=25).contains(&albino), "白化 {albino}/1000 偏离 1%");
        assert!((40..=85).contains(&extra), "错甲 {extra}/1000 偏离 6%");
    }

    #[test]
    fn albino_has_highest_quality_ceiling() {
        let mut base = Genome {
            pattern: ShellPattern::Marbled,
            hue: 0.08,
            saturation: 0.5,
            lightness: 0.4,
            extra_scute: false,
            albino: false,
            size_factor: 1.0,
            growth_ring: 0.5,
            shell_roundness: 0.7,
            seam_alignment: 0.7,
        };
        let normal = quality_of(&base, 95.0, 60.0);
        base.albino = true;
        let albino = quality_of(&base, 95.0, 60.0);
        assert!(albino.total > normal.total);
    }
}
