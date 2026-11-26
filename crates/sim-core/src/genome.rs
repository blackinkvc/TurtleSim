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
}

const ALBINO_CHANCE: f32 = 0.01;
const EXTRA_SCUTE_CHANCE: f32 = 0.06;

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
    }
}

/// 量化到 3 位小数，规避跨平台浮点尾差。
fn quantize(value: f32) -> f32 {
    (value * 1000.0).round() / 1000.0
}
