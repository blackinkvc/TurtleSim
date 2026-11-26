//! 宠物状态与照料循环（P1 第一切片）。
//!
//! 纯函数 + 状态转移，不依赖时间与随机源；同一输入必得同一输出。

/// 生态箱环境参数。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Environment {
    pub hot_c: f32,
    pub cool_c: f32,
    pub humidity: f32,
    pub uvb: f32,
}

impl Default for Environment {
    fn default() -> Self {
        Self {
            hot_c: 30.0,
            cool_c: 24.0,
            humidity: 70.0,
            uvb: 3.0,
        }
    }
}

/// 一只龟的可变状态（数值均为 0..100，体重单位克）。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Pet {
    pub hunger: f32,
    pub health: f32,
    pub growth: f32,
    pub stress: f32,
    pub weight_g: f32,
    pub age_minutes: u64,
}

impl Default for Pet {
    fn default() -> Self {
        Self {
            hunger: 70.0,
            health: 96.0,
            growth: 12.0,
            stress: 8.0,
            weight_g: 180.0,
            age_minutes: 0,
        }
    }
}

/// 食物种类与营养。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FoodKind {
    Leafy,
    Insect,
    Pellet,
    /// P2 加工成品：菜叶拼盘。
    LeafPlate,
    /// P2 加工成品：虫干拌粮。
    InsectMix,
    /// P2 加工成品：均衡营养餐。
    Balanced,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Nutrition {
    pub calories: f32,
    pub growth: f32,
    pub weight_gain: f32,
}

impl FoodKind {
    pub fn parse(value: &str) -> Self {
        match value {
            "leafy" => Self::Leafy,
            "insect" => Self::Insect,
            "leaf_plate" => Self::LeafPlate,
            "insect_mix" => Self::InsectMix,
            "balanced" => Self::Balanced,
            _ => Self::Pellet,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Leafy => "菜叶",
            Self::Insect => "昆虫",
            Self::Pellet => "龟粮",
            Self::LeafPlate => "菜叶拼盘",
            Self::InsectMix => "虫干拌粮",
            Self::Balanced => "均衡营养餐",
        }
    }

    pub fn nutrition(self) -> Nutrition {
        match self {
            Self::Leafy => Nutrition {
                calories: 26.0,
                growth: 0.12,
                weight_gain: 0.8,
            },
            Self::Insect => Nutrition {
                calories: 34.0,
                growth: 0.2,
                weight_gain: 1.6,
            },
            Self::Pellet => Nutrition {
                calories: 30.0,
                growth: 0.16,
                weight_gain: 1.2,
            },
            Self::LeafPlate => Nutrition {
                calories: 58.0,
                growth: 0.34,
                weight_gain: 2.2,
            },
            Self::InsectMix => Nutrition {
                calories: 76.0,
                growth: 0.52,
                weight_gain: 3.4,
            },
            Self::Balanced => Nutrition {
                calories: 100.0,
                growth: 0.66,
                weight_gain: 4.2,
            },
        }
    }
}

/// 一次投喂的结果。
#[derive(Debug, Clone, PartialEq)]
pub struct FeedResult {
    pub accepted: bool,
    pub message: String,
}

/// 给前端展示的快照。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Snapshot {
    pub hunger: f32,
    pub health: f32,
    pub growth: f32,
    pub stress: f32,
    pub weight_g: f32,
    pub age_minutes: u64,
    pub env_ok: bool,
    pub status: &'static str,
}

/// 环境是否在舒适区间。
pub fn environment_ok(env: &Environment) -> bool {
    (28.0..=32.0).contains(&env.hot_c)
        && (22.0..=25.0).contains(&env.cool_c)
        && (60.0..=80.0).contains(&env.humidity)
        && (2.0..=4.0).contains(&env.uvb)
}

/// 投喂：拒绝过饱，其余按营养值结算。
pub fn feed(pet: &mut Pet, food: FoodKind) -> FeedResult {
    if pet.hunger >= 92.0 {
        return FeedResult {
            accepted: false,
            message: format!("{} 放到嘴边也不吃：已经饱了", food.label()),
        };
    }

    let nutrition = food.nutrition();
    pet.hunger = clamp(pet.hunger + nutrition.calories, 0.0, 100.0);
    pet.weight_g += nutrition.weight_gain;
    pet.growth = clamp(pet.growth + nutrition.growth, 0.0, 100.0);
    pet.stress = clamp(pet.stress - 8.0, 0.0, 100.0);
    pet.health = clamp(pet.health + 0.4, 0.0, 100.0);

    FeedResult {
        accepted: true,
        message: format!("吃下了{}，饱食度 +{:.0}", food.label(), nutrition.calories),
    }
}

/// 推进 minutes 分钟：饱食度下降、环境不适会掉健康、状态好会缓慢恢复。
pub fn tick(pet: &mut Pet, env: &Environment, minutes: u32) {
    let env_ok = environment_ok(env);

    for _ in 0..minutes {
        pet.age_minutes += 1;
        pet.hunger = clamp(pet.hunger - 0.06, 0.0, 100.0);

        if pet.hunger < 15.0 {
            pet.health -= 0.02;
            pet.stress += 0.03;
        } else if pet.hunger > 60.0 && env_ok {
            pet.health += 0.004;
            pet.stress -= 0.01;
        }

        if !env_ok {
            pet.health -= 0.01;
            pet.stress += 0.02;
        }

        pet.growth = clamp(pet.growth + 0.0008, 0.0, 100.0);
        pet.weight_g += 0.002;
        pet.health = clamp(pet.health, 0.0, 100.0);
        pet.stress = clamp(pet.stress, 0.0, 100.0);
    }
}

impl Pet {
    pub fn snapshot(&self, env: &Environment) -> Snapshot {
        let env_ok = environment_ok(env);
        Snapshot {
            hunger: round1(self.hunger),
            health: round1(self.health),
            growth: round1(self.growth),
            stress: round1(self.stress),
            weight_g: round1(self.weight_g),
            age_minutes: self.age_minutes,
            env_ok,
            status: status_of(self, env_ok),
        }
    }
}

fn status_of(pet: &Pet, env_ok: bool) -> &'static str {
    if !env_ok {
        "环境参数不舒适，正在应激"
    } else if pet.hunger < 15.0 {
        "很饿，急需投喂"
    } else if pet.health < 50.0 {
        "状态不佳，需要干预"
    } else if pet.hunger > 80.0 {
        "吃饱了，正在晒背"
    } else {
        "状态平稳，缓慢生长"
    }
}

fn clamp(value: f32, min: f32, max: f32) -> f32 {
    value.max(min).min(max)
}

fn round1(value: f32) -> f32 {
    (value * 10.0).round() / 10.0
}
