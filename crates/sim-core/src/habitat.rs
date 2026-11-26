//! P4 生态箱深度模拟：物种环境偏好、设备档位、适配评分、冬眠与离线结算。
//!
//! 仍然是纯函数 + 确定性状态转移；离线结算逐年（分钟）推进，结果必须与在线
//! 逐分钟 tick 对齐，误差留在 2% 以内。

use crate::pet::{Environment, Pet};

/// 单物种的舒适区间与冬眠习性。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SpeciesProfile {
    pub code: &'static str,
    pub name: &'static str,
    /// 晒点温度区间（℃）。
    pub hot: (f32, f32),
    /// 冷区温度区间（℃）。
    pub cool: (f32, f32),
    /// 相对湿度区间（%）。
    pub humidity: (f32, f32),
    /// UVB 指数区间。
    pub uvb: (f32, f32),
    /// 冬眠触发温度；`None` 表示该物种不建议冬眠。
    pub hibernation_c: Option<f32>,
}

macro_rules! profile {
    ($code:expr, $name:expr, $hot:expr, $cool:expr, $hum:expr, $uvb:expr, $hib:expr) => {
        SpeciesProfile {
            code: $code,
            name: $name,
            hot: $hot,
            cool: $cool,
            humidity: $hum,
            uvb: $uvb,
            hibernation_c: $hib,
        }
    };
}

/// 与 packages/data/species/*.json 的 envProfile 保持一致。
pub const PROFILES: [SpeciesProfile; 40] = [
    profile!(
        "mauremys_reevesii",
        "中华草龟",
        (28.0, 32.0),
        (22.0, 25.0),
        (60.0, 80.0),
        (2.0, 4.0),
        Some(10.0)
    ),
    profile!(
        "cuora_flavomarginata",
        "黄缘闭壳龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (70.0, 85.0),
        (1.0, 3.0),
        Some(12.0)
    ),
    profile!(
        "cuora_trifasciata",
        "三线闭壳龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (70.0, 85.0),
        (1.0, 3.0),
        Some(12.0)
    ),
    profile!(
        "trachemys_scripta",
        "红耳龟",
        (28.0, 32.0),
        (22.0, 26.0),
        (55.0, 75.0),
        (2.0, 4.0),
        Some(10.0)
    ),
    profile!(
        "chelydra_serpentina",
        "北美拟鳄龟",
        (24.0, 28.0),
        (18.0, 22.0),
        (65.0, 85.0),
        (1.0, 3.0),
        None
    ),
    profile!(
        "graptemys_geographica",
        "地图龟",
        (27.0, 31.0),
        (21.0, 25.0),
        (60.0, 80.0),
        (2.0, 4.0),
        Some(10.0)
    ),
    profile!(
        "sternotherus_odoratus",
        "麝香龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (65.0, 85.0),
        (1.0, 3.0),
        None
    ),
    profile!(
        "testudo_hermanni",
        "赫曼陆龟",
        (28.0, 32.0),
        (20.0, 24.0),
        (40.0, 60.0),
        (3.0, 5.0),
        Some(8.0)
    ),
    profile!(
        "centrochelys_sulcata",
        "苏卡达陆龟",
        (32.0, 38.0),
        (24.0, 28.0),
        (30.0, 50.0),
        (4.0, 6.0),
        None
    ),
    profile!(
        "astrochelys_radiata",
        "辐射陆龟",
        (28.0, 33.0),
        (22.0, 26.0),
        (50.0, 70.0),
        (4.0, 6.0),
        None
    ),
    profile!(
        "chelonia_mydas",
        "绿海龟",
        (26.0, 30.0),
        (22.0, 26.0),
        (60.0, 80.0),
        (3.0, 5.0),
        None
    ),
    profile!(
        "eretmochelys_imbricata",
        "玳瑁",
        (26.0, 30.0),
        (22.0, 26.0),
        (60.0, 80.0),
        (3.0, 5.0),
        None
    ),
    profile!(
        "caretta_caretta",
        "蠵龟",
        (24.0, 28.0),
        (20.0, 24.0),
        (60.0, 80.0),
        (3.0, 5.0),
        None
    ),
    profile!(
        "dermochelys_coriacea",
        "棱皮龟",
        (20.0, 24.0),
        (16.0, 20.0),
        (60.0, 80.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "macrochelys_temminckii",
        "大鳄龟",
        (24.0, 28.0),
        (18.0, 22.0),
        (65.0, 85.0),
        (1.0, 3.0),
        None
    ),
    profile!(
        "apalone_ferox",
        "佛罗里达鳖",
        (26.0, 30.0),
        (20.0, 24.0),
        (60.0, 80.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "pelodiscus_sinensis",
        "中华鳖",
        (26.0, 30.0),
        (20.0, 24.0),
        (60.0, 80.0),
        (2.0, 4.0),
        Some(10.0)
    ),
    profile!(
        "palea_steindachneri",
        "山瑞鳖",
        (24.0, 28.0),
        (18.0, 22.0),
        (65.0, 85.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "platysternon_megacephalum",
        "平胸龟",
        (22.0, 26.0),
        (16.0, 20.0),
        (70.0, 90.0),
        (1.0, 3.0),
        None
    ),
    profile!(
        "sacalia_quadriocellata",
        "四眼斑水龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (70.0, 85.0),
        (2.0, 4.0),
        Some(12.0)
    ),
    profile!(
        "cuora_mccordi",
        "麦科德闭壳龟",
        (24.0, 28.0),
        (18.0, 22.0),
        (75.0, 90.0),
        (1.0, 3.0),
        Some(12.0)
    ),
    profile!(
        "mauremys_mutica",
        "黄喉拟水龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (65.0, 85.0),
        (2.0, 4.0),
        Some(10.0)
    ),
    profile!(
        "mauremys_sinensis",
        "中华花龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (65.0, 85.0),
        (2.0, 4.0),
        Some(10.0)
    ),
    profile!(
        "geoclemys_hamiltonii",
        "斑点池龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (65.0, 85.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "kinosternon_scorpioides",
        "蝎形动胸龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (65.0, 85.0),
        (1.0, 3.0),
        None
    ),
    profile!(
        "terrapene_carolina",
        "卡罗莱纳箱龟",
        (22.0, 26.0),
        (16.0, 20.0),
        (60.0, 80.0),
        (2.0, 4.0),
        Some(10.0)
    ),
    profile!(
        "testudo_graeca",
        "希腊陆龟",
        (28.0, 32.0),
        (20.0, 24.0),
        (40.0, 60.0),
        (3.0, 5.0),
        Some(8.0)
    ),
    profile!(
        "stigmochelys_pardalis",
        "豹纹陆龟",
        (30.0, 35.0),
        (22.0, 26.0),
        (30.0, 50.0),
        (4.0, 6.0),
        None
    ),
    profile!(
        "archelon_ischyros",
        "始祖龟",
        (20.0, 24.0),
        (16.0, 20.0),
        (60.0, 80.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "protostega_gigas",
        "原盖龟",
        (20.0, 24.0),
        (16.0, 20.0),
        (60.0, 80.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "carbonemys_cofrinii",
        "碳龟",
        (26.0, 30.0),
        (22.0, 26.0),
        (70.0, 90.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "stupendemys_geographicus",
        "巨型侧颈龟",
        (26.0, 30.0),
        (22.0, 26.0),
        (65.0, 85.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "proganochelys_quenstedti",
        "原颚龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (60.0, 80.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "odontochelys_semitestacea",
        "半甲齿龟",
        (26.0, 30.0),
        (22.0, 26.0),
        (65.0, 85.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "meiolania_platyceps",
        "卷角龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (55.0, 75.0),
        (3.0, 5.0),
        None
    ),
    profile!(
        "testudo_atlas",
        "阿特拉斯陆龟",
        (30.0, 35.0),
        (22.0, 26.0),
        (30.0, 50.0),
        (4.0, 6.0),
        None
    ),
    profile!(
        "sinemys_lens",
        "中国龟",
        (26.0, 30.0),
        (20.0, 24.0),
        (65.0, 85.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "manchurochelys_manchoukuoensis",
        "满洲龟",
        (24.0, 28.0),
        (18.0, 22.0),
        (65.0, 85.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "baena_arenosa",
        "包甲龟",
        (24.0, 28.0),
        (18.0, 22.0),
        (60.0, 80.0),
        (2.0, 4.0),
        None
    ),
    profile!(
        "eunotosaurus_africanus",
        "真齿龟",
        (30.0, 35.0),
        (22.0, 26.0),
        (30.0, 50.0),
        (4.0, 6.0),
        None
    ),
];

/// 未收录的物种统一按中华草龟的习性处理，避免空数据导致模拟中断。
pub fn profile_of(code: &str) -> SpeciesProfile {
    PROFILES
        .iter()
        .copied()
        .find(|item| item.code == code)
        .unwrap_or(PROFILES[0])
}

/// 自动化设备档位（0 = 关闭，3 = 强）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Devices {
    pub heater: u8,
    pub mister: u8,
    pub lamp: u8,
    pub filter: u8,
}

impl Default for Devices {
    fn default() -> Self {
        Self {
            heater: 1,
            mister: 1,
            lamp: 1,
            filter: 1,
        }
    }
}

impl Devices {
    pub fn new(heater: u8, mister: u8, lamp: u8, filter: u8) -> Self {
        Self {
            heater: heater.min(3),
            mister: mister.min(3),
            lamp: lamp.min(3),
            filter: filter.min(3),
        }
    }

    /// 设备把环境缓慢拉向当前物种的舒适中点，档位越高拉力越强。
    pub fn effective(&self, env: &Environment, profile: &SpeciesProfile) -> Environment {
        let heater = f32::from(self.heater.min(3));
        let mister = f32::from(self.mister.min(3));
        let lamp = f32::from(self.lamp.min(3));

        let hot_mid = mid(profile.hot);
        let cool_mid = mid(profile.cool);
        let hum_mid = mid(profile.humidity);
        let uvb_mid = mid(profile.uvb);

        let hot = (env.hot_c + (hot_mid - env.hot_c) * 0.07 * heater + 0.1 * lamp)
            .clamp(0.0, 50.0);
        let cool = (env.cool_c + (cool_mid - env.cool_c) * 0.05 * heater).clamp(0.0, 45.0);
        let humidity = (env.humidity + (hum_mid - env.humidity) * 0.08 * mister).clamp(0.0, 100.0);
        let uvb = (env.uvb + (uvb_mid - env.uvb) * 0.1 * lamp).clamp(0.0, 10.0);

        Environment {
            hot_c: round1(hot),
            cool_c: round1(cool),
            humidity: round1(humidity),
            uvb: round1(uvb),
        }
    }
}

/// 适配报告的单个维度得分（0..100）。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Adaptation {
    pub total: f32,
    pub temp: f32,
    pub humidity: f32,
    pub uvb: f32,
    pub filtration: f32,
    pub label: &'static str,
    pub advice: &'static str,
}

/// 评估环境对某个物种的适配度；设备过滤单独计入「水质」维度。
pub fn adaptation(env: &Environment, profile: &SpeciesProfile, devices: &Devices) -> Adaptation {
    let effective = devices.effective(env, profile);
    let temp = (range_score(effective.hot_c, profile.hot, 7.0)
        + range_score(effective.cool_c, profile.cool, 6.0))
        / 2.0;
    let humidity = range_score(effective.humidity, profile.humidity, 25.0);
    let uvb = range_score(effective.uvb, profile.uvb, 3.0);
    let filtration = f32::from(devices.filter.min(3)) / 3.0 * 100.0;

    let total = temp * 0.46 + humidity * 0.26 + uvb * 0.18 + filtration * 0.10;
    let total = round1(total);
    let label = match total {
        value if value >= 85.0 => "极佳",
        value if value >= 70.0 => "良好",
        value if value >= 50.0 => "一般",
        _ => "不适宜",
    };

    Adaptation {
        total,
        temp: round1(temp),
        humidity: round1(humidity),
        uvb: round1(uvb),
        filtration: round1(filtration),
        label,
        advice: advice_for(effective, profile, temp, humidity, uvb, filtration),
    }
}

fn advice_for(
    env: Environment,
    profile: &SpeciesProfile,
    temp: f32,
    humidity: f32,
    uvb: f32,
    filtration: f32,
) -> &'static str {
    let worst = temp.min(humidity).min(uvb).min(filtration);
    if worst >= 85.0 {
        return "环境稳定，保持日常维护即可";
    }
    if worst == temp {
        if env.hot_c < profile.hot.0 {
            return "晒点温度偏低：调高加热灯档位或提高热区设定";
        }
        if env.cool_c < profile.cool.0 {
            return "冷区温度偏低：打开加热垫让冷区回升";
        }
        if env.hot_c > profile.hot.1 {
            return "晒点温度偏高：降低加热档位并增加遮阴";
        }
        return "冷区温度偏高：加大通风，避免龟长期应激";
    }
    if worst == humidity {
        if env.humidity < profile.humidity.0 {
            return "湿度偏低：提高雾化档位或扩大水区面积";
        }
        return "湿度偏高：降低雾化档位并加强通风，防止腐甲";
    }
    if worst == uvb {
        if env.uvb < profile.uvb.0 {
            return "UVB 不足：提高 UVB 灯档位，帮助钙质吸收";
        }
        return "UVB 过强：降低灯管功率，避免灼伤眼睛";
    }
    if filtration < 60.0 {
        return "过滤偏弱：升级过滤设备，减少水质波动带来的应激";
    }
    "多项参数接近临界值，建议逐项微调"
}

/// 冬眠状态：温度低于物种阈值时进入代谢抑制。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HibernationState {
    pub active: bool,
    pub progress: f32,
    pub wake_risk: f32,
}

impl HibernationState {
    pub const INACTIVE: Self = Self {
        active: false,
        progress: 0.0,
        wake_risk: 0.0,
    };
}

pub fn hibernation_state(env: &Environment, profile: &SpeciesProfile) -> HibernationState {
    let Some(threshold) = profile.hibernation_c else {
        return HibernationState::INACTIVE;
    };
    let cool = env.cool_c.min(env.hot_c);
    if cool > threshold {
        return HibernationState::INACTIVE;
    }

    let depth = ((threshold - cool) / threshold).clamp(0.0, 1.0);
    let active = cool <= threshold - 1.0;
    let wake_risk = if env.hot_c > threshold + 6.0 {
        ((env.hot_c - threshold - 6.0) / 12.0).clamp(0.0, 1.0)
    } else {
        0.0
    };

    HibernationState {
        active,
        progress: if active {
            round1((depth * 220.0).clamp(15.0, 100.0))
        } else {
            0.0
        },
        wake_risk: round1(wake_risk * 100.0),
    }
}

/// 在线推进：每个模拟分钟都会结算环境、适配与冬眠。
pub fn tick_adapted(
    pet: &mut Pet,
    env: &Environment,
    profile: &SpeciesProfile,
    devices: &Devices,
    minutes: u32,
) {
    let effective = devices.effective(env, profile);
    let score = adaptation(&effective, profile, devices).total;
    let hibernation = hibernation_state(&effective, profile);
    let deficit = (75.0 - score).max(0.0);

    for _ in 0..minutes {
        pet.age_minutes += 1;

        if hibernation.active {
            pet.hunger = clamp(pet.hunger - 0.014, 0.0, 100.0);
            pet.weight_g = (pet.weight_g - 0.0006).max(0.0);
            pet.growth = clamp(pet.growth + 0.00015, 0.0, 100.0);
            pet.stress = clamp(pet.stress - 0.012, 0.0, 100.0);
            if hibernation.wake_risk > 35.0 {
                pet.health -= 0.004 * (hibernation.wake_risk / 100.0);
                pet.stress += 0.01;
            }
        } else {
            pet.hunger = clamp(pet.hunger - 0.06, 0.0, 100.0);

            if pet.hunger < 15.0 {
                pet.health -= 0.02;
                pet.stress += 0.03;
            } else if pet.hunger > 60.0 && score >= 75.0 {
                pet.health += 0.004;
                pet.stress -= 0.01;
            }

            if score < 60.0 {
                pet.health -= 0.006 + deficit * 0.0003;
                pet.stress += 0.015 + deficit * 0.0004;
            }

            pet.growth = clamp(pet.growth + 0.0008, 0.0, 100.0);
            pet.weight_g += 0.002;
        }

        pet.health = clamp(pet.health, 0.0, 100.0);
        pet.stress = clamp(pet.stress, 0.0, 100.0);
    }
}

/// 离线结算结果，供前端弹窗展示。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OfflineReport {
    pub minutes: u32,
    pub hibernating: bool,
    pub hunger_delta: f32,
    pub health_delta: f32,
    pub growth_delta: f32,
    pub weight_delta: f32,
}

/// 离线结算：按分钟完整复现在线 tick，保证误差远低于 2%。
pub fn simulate_offline(
    pet: &mut Pet,
    env: &Environment,
    profile: &SpeciesProfile,
    devices: &Devices,
    minutes: u32,
) -> OfflineReport {
    let before = *pet;
    tick_adapted(pet, env, profile, devices, minutes);
    let effective = devices.effective(env, profile);

    OfflineReport {
        minutes,
        hibernating: hibernation_state(&effective, profile).active,
        hunger_delta: round1(pet.hunger - before.hunger),
        health_delta: round1(pet.health - before.health),
        growth_delta: round2(pet.growth - before.growth),
        weight_delta: round1(pet.weight_g - before.weight_g),
    }
}

fn range_score(value: f32, range: (f32, f32), tolerance: f32) -> f32 {
    if value >= range.0 && value <= range.1 {
        return 100.0;
    }
    let distance = if value < range.0 {
        range.0 - value
    } else {
        value - range.1
    };
    (100.0 - distance / tolerance * 100.0).clamp(0.0, 100.0)
}

fn mid(range: (f32, f32)) -> f32 {
    (range.0 + range.1) / 2.0
}

fn clamp(value: f32, min: f32, max: f32) -> f32 {
    value.max(min).min(max)
}

fn round1(value: f32) -> f32 {
    (value * 10.0).round() / 10.0
}

fn round2(value: f32) -> f32 {
    (value * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn aquatic_env() -> Environment {
        Environment::default()
    }

    #[test]
    fn same_tank_fits_species_differently() {
        let env = aquatic_env();
        let grass = adaptation(&env, &profile_of("mauremys_reevesii"), &Devices::default());
        let sulcata = adaptation(&env, &profile_of("centrochelys_sulcata"), &Devices::default());

        assert!(grass.total >= 85.0, "草龟应高度适配，实际 {}", grass.total);
        assert!(
            sulcata.total <= 70.0,
            "苏卡达在同一箱内应明显不适配，实际 {}",
            sulcata.total
        );
        assert!(grass.total - sulcata.total >= 15.0);
    }

    #[test]
    fn devices_pull_environment_toward_profile() {
        let env = Environment {
            hot_c: 20.0,
            cool_c: 16.0,
            humidity: 30.0,
            uvb: 1.0,
        };
        let profile = profile_of("cuora_flavomarginata");
        let off = Devices::new(0, 0, 0, 0).effective(&env, &profile);
        let on = Devices::new(3, 3, 3, 3).effective(&env, &profile);

        assert!(on.hot_c > off.hot_c + 1.5);
        assert!(on.humidity > off.humidity, "雾化应把湿度拉向物种舒适区");
        assert!(on.uvb > off.uvb);
    }

    #[test]
    fn offline_settlement_matches_online_tick() {
        let env = aquatic_env();
        let profile = profile_of("mauremys_reevesii");
        let devices = Devices::default();

        let mut online = Pet::default();
        let mut offline = Pet::default();
        let minutes = 30 * 24 * 60;

        tick_adapted(&mut online, &env, &profile, &devices, minutes);
        let report = simulate_offline(&mut offline, &env, &profile, &devices, minutes);

        assert_eq!(online.age_minutes, offline.age_minutes);
        assert!((online.hunger - offline.hunger).abs() < 2.0);
        assert!((online.health - offline.health).abs() < 2.0);
        assert!((online.growth - offline.growth).abs() < 2.0);
        assert!((online.weight_g - offline.weight_g).abs() < 2.0);
        assert!(report.minutes == minutes);
    }

    #[test]
    fn hibernation_triggers_only_for_temperate_species() {
        let cold = Environment {
            hot_c: 9.0,
            cool_c: 7.0,
            humidity: 70.0,
            uvb: 2.0,
        };

        let grass = hibernation_state(&cold, &profile_of("mauremys_reevesii"));
        assert!(grass.active);
        assert!(grass.progress > 0.0);

        let sulcata = hibernation_state(&cold, &profile_of("centrochelys_sulcata"));
        assert!(!sulcata.active);
    }

    #[test]
    fn hibernation_reduces_metabolism() {
        let cold = Environment {
            hot_c: 9.0,
            cool_c: 7.0,
            humidity: 70.0,
            uvb: 2.0,
        };
        let profile = profile_of("mauremys_reevesii");
        let devices = Devices::new(0, 1, 0, 1);

        let mut winter = Pet::default();
        tick_adapted(&mut winter, &cold, &profile, &devices, 600);

        let mut summer = Pet::default();
        tick_adapted(&mut summer, &aquatic_env(), &profile, &devices, 600);

        assert!(winter.hunger > summer.hunger, "冬眠时消耗应明显降低");
        assert!(winter.growth < summer.growth);
    }

    #[test]
    fn advice_points_to_the_weakest_dimension() {
        let dry = Environment {
            hot_c: 35.0,
            cool_c: 26.0,
            humidity: 25.0,
            uvb: 5.0,
        };
        let report = adaptation(&dry, &profile_of("cuora_flavomarginata"), &Devices::new(0, 0, 0, 3));
        assert!(report.advice.contains("湿度"));
        assert!(report.total < 70.0);
    }
}
