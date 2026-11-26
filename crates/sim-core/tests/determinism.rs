//! 确定性回归测试：根代码、基因组与跨平台一致性约束。

use std::collections::HashSet;

use sim_core::{derive_genome, RootCode};

const SPECIES: [&str; 3] = [
    "mauremys_reevesii",
    "cuora_flavomarginata",
    "trachemys_scripta",
];

#[test]
fn root_code_roundtrip() {
    for species in SPECIES {
        for seed in [0u64, 1, 42, 20261126, u64::MAX] {
            let original = RootCode::new(species, seed);
            let encoded = original.encode();
            let parsed = RootCode::parse(&encoded).expect("合法根代码应能解析");
            assert_eq!(original, parsed);
            assert_eq!(encoded, parsed.encode());
        }
    }
}

#[test]
fn parse_is_case_and_separator_tolerant() {
    let code = RootCode::new("mauremys_reevesii", 99);
    let encoded = code.encode();
    let messy = format!(" {} ", encoded.to_lowercase());
    assert_eq!(RootCode::parse(&messy).unwrap(), code);
}

#[test]
fn same_code_same_genome() {
    for species in SPECIES {
        for seed in [7u64, 1024, 999_999] {
            let root = RootCode::new(species, seed);
            let first = derive_genome(&root);
            let second = derive_genome(&root);
            assert_eq!(first, second, "同根代码必须得到同基因");
        }
    }
}

#[test]
fn genome_varies_across_seeds() {
    let mut seen = HashSet::new();
    for seed in 0..128u64 {
        let genome = derive_genome(&RootCode::new("trachemys_scripta", seed));
        seen.insert(format!(
            "{}|{}|{}|{}|{}|{}|{}|{}",
            genome.pattern.as_str(),
            genome.hue,
            genome.saturation,
            genome.lightness,
            genome.extra_scute,
            genome.albino,
            genome.size_factor,
            genome.growth_ring
        ));
    }
    assert!(
        seen.len() >= 120,
        "128 个种子只产生 {} 种基因，随机空间过窄",
        seen.len()
    );
}

#[test]
fn genome_is_bounded() {
    for seed in 0..256u64 {
        let genome = derive_genome(&RootCode::new("cuora_flavomarginata", seed));
        assert!((0.0..1.0).contains(&genome.hue));
        assert!((0.0..1.0).contains(&genome.saturation));
        assert!((0.0..1.0).contains(&genome.lightness));
        assert!((0.0..1.0).contains(&genome.growth_ring));
        assert!((0.85..=1.15).contains(&genome.size_factor));
    }
}

#[test]
fn invalid_codes_are_rejected() {
    assert!(RootCode::parse("").is_err());
    assert!(RootCode::parse("TS1-00000-00000-00000-0000").is_err());
    assert!(RootCode::parse("XX1-00000-00000-00000-00000").is_err());
    assert!(RootCode::parse("TS1-00000-00000-00000-0000U").is_err());
}
