//! P2 经济闭环：货币、库存、冰柜、配方、市场与出售估价。
//!
//! 与 `pet` 模块一样保持纯函数 + 确定性：价格只由天数与品类推导，
//! 不读取系统时间、不使用全局随机源，保证 30 天模拟在任何机器上结果一致。

use crate::genome::{Genome, ShellPattern};
use crate::pet::{feed, FoodKind, Pet};

/// 开局金币。
pub const START_CASH: i64 = 1200;
/// 引进幼体的价格比例（占物种基准价值的百分比）。
pub const ADOPT_RATIO: i64 = 15;
/// 引进幼体的最低价格，避免廉价物种零成本复制。
pub const ADOPT_MIN: i64 = 120;
/// 成品架容量（按份数计）。
pub const PANTRY_CAPACITY: u32 = 12;
/// 冰柜三级容量。
pub const FREEZER_CAPACITY: [u32; 3] = [16, 32, 48];
/// 升到下一级的价格：索引 0 表示升到 2 级、1 表示升到 3 级。
pub const FREEZER_UPGRADE_COST: [i64; 2] = [300, 800];
/// 口碑门槛：限制交易物种需要的最低口碑。
pub const RESTRICTED_REPUTATION: f32 = 30.0;

/// 基础食材。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ingredient {
    Leafy,
    Insect,
    Pellet,
}

impl Ingredient {
    pub const ALL: [Self; 3] = [Self::Leafy, Self::Insect, Self::Pellet];

    pub fn key(self) -> &'static str {
        match self {
            Self::Leafy => "leafy",
            Self::Insect => "insect",
            Self::Pellet => "pellet",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Leafy => "菜叶",
            Self::Insect => "昆虫",
            Self::Pellet => "龟粮",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value.trim() {
            "leafy" => Some(Self::Leafy),
            "insect" => Some(Self::Insect),
            "pellet" => Some(Self::Pellet),
            _ => None,
        }
    }

    /// 基准价（币/份）。
    pub fn base_price(self) -> i64 {
        match self {
            Self::Leafy => 6,
            Self::Insect => 12,
            Self::Pellet => 9,
        }
    }

    /// 原始食材对应的食物种类。
    pub fn food(self) -> FoodKind {
        match self {
            Self::Leafy => FoodKind::Leafy,
            Self::Insect => FoodKind::Insect,
            Self::Pellet => FoodKind::Pellet,
        }
    }

    /// 市场波动：按天与品类做确定性摆动，范围约 ±20%。
    pub fn price_on(self, day: u32) -> i64 {
        let salt = match self {
            Self::Leafy => 0,
            Self::Insect => 1,
            Self::Pellet => 2,
        };
        let swing = ((day.wrapping_mul(13) + salt * 7) % 41) as i64 - 20;
        (self.base_price() * (100 + swing) / 100).max(1)
    }
}

/// 食材库存。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Stock {
    pub leafy: u32,
    pub insect: u32,
    pub pellet: u32,
}

impl Stock {
    pub const fn new(leafy: u32, insect: u32, pellet: u32) -> Self {
        Self {
            leafy,
            insect,
            pellet,
        }
    }

    pub fn total(self) -> u32 {
        self.leafy + self.insect + self.pellet
    }

    pub fn get(self, ingredient: Ingredient) -> u32 {
        match ingredient {
            Ingredient::Leafy => self.leafy,
            Ingredient::Insect => self.insect,
            Ingredient::Pellet => self.pellet,
        }
    }

    fn add(&mut self, ingredient: Ingredient, qty: u32) {
        match ingredient {
            Ingredient::Leafy => self.leafy += qty,
            Ingredient::Insect => self.insect += qty,
            Ingredient::Pellet => self.pellet += qty,
        }
    }

    /// 是否足够覆盖 `needed`。
    pub fn covers(self, needed: Stock) -> bool {
        self.leafy >= needed.leafy && self.insect >= needed.insect && self.pellet >= needed.pellet
    }

    fn take(&mut self, needed: Stock) {
        self.leafy -= needed.leafy;
        self.insect -= needed.insect;
        self.pellet -= needed.pellet;
    }
}

/// 加工配方：消耗食材，产出一份成品饲料。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Recipe {
    pub key: &'static str,
    pub label: &'static str,
    pub inputs: Stock,
    pub food: FoodKind,
}

pub const RECIPES: [Recipe; 3] = [
    Recipe {
        key: "leaf_plate",
        label: "菜叶拼盘",
        inputs: Stock::new(2, 0, 0),
        food: FoodKind::LeafPlate,
    },
    Recipe {
        key: "insect_mix",
        label: "虫干拌粮",
        inputs: Stock::new(0, 1, 1),
        food: FoodKind::InsectMix,
    },
    Recipe {
        key: "balanced",
        label: "均衡营养餐",
        inputs: Stock::new(1, 1, 1),
        food: FoodKind::Balanced,
    },
];

pub fn recipe(key: &str) -> Option<(usize, &'static Recipe)> {
    RECIPES
        .iter()
        .enumerate()
        .find(|(_, item)| item.key == key.trim())
}

/// 按当天市场价折算一份配方的食材成本。
pub fn recipe_cost(recipe: &Recipe, day: u32) -> i64 {
    Ingredient::ALL
        .iter()
        .map(|item| item.price_on(day) * recipe.inputs.get(*item) as i64)
        .sum()
}

/// 引进一只幼体的价格。
pub fn adopt_cost(species_value: i64) -> i64 {
    (species_value * ADOPT_RATIO / 100).max(ADOPT_MIN)
}

/// 一次买卖的回执。
#[derive(Debug, Clone, PartialEq)]
pub struct Receipt {
    pub spent: i64,
    pub earned: i64,
    pub message: String,
}

/// 出售估价结果。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Appraisal {
    pub price: i64,
    pub reputation_gain: f32,
    pub sellable: bool,
    pub reason: &'static str,
}

/// 一天结算的摘要。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct DayReport {
    pub days: u32,
    pub spoiled: u32,
}

impl DayReport {
    pub fn message(self) -> String {
        if self.days == 0 {
            return String::new();
        }
        if self.spoiled > 0 {
            format!(
                "过去 {} 天，冰柜超容腐坏 {} 份食材",
                self.days, self.spoiled
            )
        } else {
            format!("过去 {} 天，库存与口碑已结算", self.days)
        }
    }
}

/// 玩家经济状态。
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Economy {
    pub cash: i64,
    pub reputation: f32,
    pub day: u32,
    pub sales: u32,
    pub stock: Stock,
    /// 成品库存，顺序与 [`RECIPES`] 一致。
    pub prepared: [u32; 3],
    /// 冰柜等级 1..=3。
    pub freezer_level: u8,
    /// 是否持有龟；出售后需重新引进。
    pub has_pet: bool,
}

impl Default for Economy {
    fn default() -> Self {
        Self::new(START_CASH)
    }
}

impl Economy {
    pub fn new(cash: i64) -> Self {
        Self {
            cash,
            reputation: 50.0,
            day: 0,
            sales: 0,
            stock: Stock::default(),
            prepared: [0; 3],
            freezer_level: 1,
            has_pet: true,
        }
    }

    pub fn capacity(&self) -> u32 {
        let index = (self.freezer_level.saturating_sub(1) as usize).min(FREEZER_CAPACITY.len() - 1);
        FREEZER_CAPACITY[index]
    }

    pub fn next_freezer_cost(&self) -> Option<i64> {
        let level = self.freezer_level as usize;
        if level >= FREEZER_CAPACITY.len() {
            None
        } else {
            Some(FREEZER_UPGRADE_COST[level - 1])
        }
    }

    /// 买入基础食材：先查冰柜空间，再查金币。
    pub fn buy(&mut self, ingredient: Ingredient, qty: u32) -> Result<Receipt, String> {
        if qty == 0 {
            return Err("数量必须大于 0".to_string());
        }
        let capacity = self.capacity();
        if self.stock.total() + qty > capacity {
            return Err(format!(
                "冰柜空间不足：{} / {} 份，可先升级冰柜",
                self.stock.total(),
                capacity
            ));
        }
        let cost = ingredient.price_on(self.day) * qty as i64;
        if cost > self.cash {
            return Err(format!("金币不足：需要 {}，现有 {}", cost, self.cash));
        }

        self.cash -= cost;
        self.stock.add(ingredient, qty);
        Ok(Receipt {
            spent: cost,
            earned: 0,
            message: format!("买入 {} ×{}，花费 {} 币", ingredient.label(), qty, cost),
        })
    }

    /// 基础食材直接投喂：消耗 1 份库存，营养按原始食材结算。
    pub fn feed_raw(&mut self, ingredient: Ingredient, pet: &mut Pet) -> Result<Receipt, String> {
        if !self.has_pet {
            return Err("生态箱里还没有龟".to_string());
        }
        if self.stock.get(ingredient) == 0 {
            return Err(format!("{} 库存为 0，先去市场买料", ingredient.label()));
        }

        let result = feed(pet, ingredient.food());
        if !result.accepted {
            return Err(result.message);
        }

        match ingredient {
            Ingredient::Leafy => self.stock.leafy -= 1,
            Ingredient::Insect => self.stock.insect -= 1,
            Ingredient::Pellet => self.stock.pellet -= 1,
        }
        Ok(Receipt {
            spent: 0,
            earned: 0,
            message: result.message,
        })
    }

    /// 按配方加工一份成品。
    pub fn craft(&mut self, recipe_key: &str) -> Result<Receipt, String> {
        let (index, recipe) = recipe(recipe_key).ok_or_else(|| "未知配方".to_string())?;
        if self.prepared[index] >= PANTRY_CAPACITY {
            return Err(format!("成品架已满（{} 份）", PANTRY_CAPACITY));
        }
        if !self.stock.covers(recipe.inputs) {
            return Err(format!("{} 的食材不足", recipe.label));
        }

        self.stock.take(recipe.inputs);
        self.prepared[index] += 1;
        Ok(Receipt {
            spent: 0,
            earned: 0,
            message: format!("做好了 1 份{}", recipe.label),
        })
    }

    /// 取出一份成品并投喂；未持有龟时拒绝。
    pub fn feed_prepared(&mut self, recipe_key: &str, pet: &mut Pet) -> Result<Receipt, String> {
        if !self.has_pet {
            return Err("生态箱里还没有龟".to_string());
        }
        let (index, recipe) = recipe(recipe_key).ok_or_else(|| "未知配方".to_string())?;
        if self.prepared[index] == 0 {
            return Err(format!("{} 还没有做", recipe.label));
        }

        let result = feed(pet, recipe.food);
        if !result.accepted {
            return Err(result.message);
        }

        self.prepared[index] -= 1;
        Ok(Receipt {
            spent: 0,
            earned: 0,
            message: result.message,
        })
    }

    /// 升级冰柜。
    pub fn upgrade_freezer(&mut self) -> Result<Receipt, String> {
        let cost = self
            .next_freezer_cost()
            .ok_or_else(|| "冰柜已经是最高级".to_string())?;
        if cost > self.cash {
            return Err(format!("金币不足：需要 {}，现有 {}", cost, self.cash));
        }

        self.cash -= cost;
        self.freezer_level += 1;
        Ok(Receipt {
            spent: cost,
            earned: 0,
            message: format!(
                "冰柜升到 {} 级，容量 {} 份",
                self.freezer_level,
                self.capacity()
            ),
        })
    }

    /// 结算出售：加钱、加口碑、累计销量，并清空当前龟位。
    pub fn apply_sale(&mut self, appraisal: Appraisal) -> Result<Receipt, String> {
        if !appraisal.sellable {
            return Err(appraisal.reason.to_string());
        }
        if !self.has_pet {
            return Err("生态箱里还没有龟".to_string());
        }

        self.cash += appraisal.price;
        self.reputation = (self.reputation + appraisal.reputation_gain).clamp(0.0, 100.0);
        self.sales += 1;
        self.has_pet = false;
        Ok(Receipt {
            spent: 0,
            earned: appraisal.price,
            message: format!(
                "售出成功，入账 {} 币，口碑 {:+.1}",
                appraisal.price, appraisal.reputation_gain
            ),
        })
    }

    /// 引进一只新幼体：扣钱、清空成品架以外的状态由命令层重置。
    pub fn adopt(&mut self, species_value: i64) -> Result<Receipt, String> {
        if self.has_pet {
            return Err("当前已有龟，先出售再引进".to_string());
        }
        let cost = adopt_cost(species_value);
        if cost > self.cash {
            return Err(format!("金币不足：引进需要 {}，现有 {}", cost, self.cash));
        }

        self.cash -= cost;
        self.has_pet = true;
        Ok(Receipt {
            spent: cost,
            earned: 0,
            message: format!("引进幼体，花费 {} 币", cost),
        })
    }

    /// 按龟龄推进天数：口碑缓慢回落，超容食材腐坏。
    pub fn sync_day(&mut self, age_minutes: u64) -> DayReport {
        let elapsed = (age_minutes / 1_440) as u32;
        if elapsed <= self.day {
            return DayReport::default();
        }

        let days = elapsed - self.day;
        let mut spoiled = 0;
        for _ in 0..days {
            self.reputation = (self.reputation - 0.4).clamp(0.0, 100.0);
            spoiled += self.spoil_excess();
        }
        self.day = elapsed;

        DayReport { days, spoiled }
    }

    /// 超出冰柜容量的部分按菜叶→昆虫→龟粮的顺序腐坏。
    fn spoil_excess(&mut self) -> u32 {
        let capacity = self.capacity() as i64;
        let mut excess = self.stock.total() as i64 - capacity;
        if excess <= 0 {
            return 0;
        }

        let mut spoiled = 0;
        for ingredient in Ingredient::ALL {
            if excess <= 0 {
                break;
            }
            let available = self.stock.get(ingredient) as i64;
            let take = available.min(excess);
            if take > 0 {
                let remaining = (available - take) as u32;
                match ingredient {
                    Ingredient::Leafy => self.stock.leafy = remaining,
                    Ingredient::Insect => self.stock.insect = remaining,
                    Ingredient::Pellet => self.stock.pellet = remaining,
                }
                excess -= take;
                spoiled += take as u32;
            }
        }
        spoiled
    }
}

/// 出售估价：成长、健康、基因与口碑共同决定价格。
pub fn appraise(
    pet: &Pet,
    genome: &Genome,
    species_value: i64,
    trade_policy: &str,
    reputation: f32,
) -> Appraisal {
    let reputation = reputation.clamp(0.0, 100.0);
    let reputation_gain = reputation_delta(pet);

    if trade_policy == "prohibited" || trade_policy == "banned" {
        return Appraisal {
            price: 0,
            reputation_gain,
            sellable: false,
            reason: "该物种属于保护物种，禁止商业交易",
        };
    }
    let low_reputation = trade_policy == "restricted" && reputation < RESTRICTED_REPUTATION;
    let growth_factor = 0.35 + (pet.growth as f64 / 100.0) * 0.9;
    let health_factor = 0.55 + (pet.health as f64 / 200.0);
    let gene_factor = gene_bonus(genome);
    let mut reputation_factor = 0.85 + (reputation as f64 / 100.0) * 0.35;
    if low_reputation {
        // 口碑不足时仍可成交，但压价 20%，避免把玩家锁死在无法出售的状态。
        reputation_factor *= 0.8;
    }

    let price =
        (species_value as f64 * growth_factor * health_factor * gene_factor * reputation_factor)
            .round()
            .max(1.0) as i64;

    Appraisal {
        price,
        reputation_gain,
        sellable: true,
        reason: if low_reputation {
            "口碑不足 30，限制物种成交价 -20%"
        } else {
            "可出售"
        },
    }
}

/// 口碑变化：养得好的龟卖出去涨口碑，状态差的会掉口碑。
fn reputation_delta(pet: &Pet) -> f32 {
    let quality = (pet.growth / 100.0) * 0.45
        + (pet.health / 100.0) * 0.45
        + (1.0 - pet.stress / 100.0) * 0.10;
    ((quality - 0.6) * 8.0).clamp(-2.5, 3.0)
}

fn gene_bonus(genome: &Genome) -> f64 {
    let mut bonus = 1.0;
    if genome.albino {
        bonus += 0.35;
    }
    if genome.extra_scute {
        bonus += 0.08;
    }
    bonus += match genome.pattern {
        ShellPattern::Concentric => 0.0,
        ShellPattern::Radial => 0.03,
        ShellPattern::Marbled => 0.06,
        ShellPattern::Reticulated => 0.05,
    };
    bonus
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::genome::derive as derive_genome;
    use crate::pet::{tick, Environment};
    use crate::root_code::RootCode;

    fn genome() -> Genome {
        derive_genome(&RootCode::new("mauremys_reevesii", 20261126))
    }

    #[test]
    fn price_is_deterministic_and_bounded() {
        for day in 0..60 {
            for ingredient in Ingredient::ALL {
                let price = ingredient.price_on(day);
                assert_eq!(price, ingredient.price_on(day));
                assert!(price >= 1);
                assert!(price <= ingredient.base_price() * 2);
            }
        }
    }

    #[test]
    fn buying_without_cash_fails() {
        let mut econ = Economy::new(10);
        let err = econ.buy(Ingredient::Insect, 2).unwrap_err();
        assert!(err.contains("金币不足"));
        assert_eq!(econ.cash, 10);
    }

    #[test]
    fn freezer_capacity_limits_purchase() {
        let mut econ = Economy::new(10_000);
        let capacity = econ.capacity();
        econ.buy(Ingredient::Leafy, capacity).unwrap();
        let err = econ.buy(Ingredient::Leafy, 1).unwrap_err();
        assert!(err.contains("冰柜空间不足"));

        econ.upgrade_freezer().unwrap();
        assert!(econ.capacity() > capacity);
    }

    #[test]
    fn crafting_consumes_ingredients() {
        let mut econ = Economy::new(10_000);
        econ.buy(Ingredient::Leafy, 1).unwrap();
        econ.buy(Ingredient::Insect, 1).unwrap();
        econ.buy(Ingredient::Pellet, 1).unwrap();

        econ.craft("balanced").unwrap();
        assert_eq!(econ.stock.total(), 0);
        assert_eq!(econ.prepared[2], 1);

        let err = econ.craft("balanced").unwrap_err();
        assert!(err.contains("食材不足"));
    }

    #[test]
    fn spoilage_trims_excess_stock() {
        let mut econ = Economy::new(10_000);
        let capacity = econ.capacity();
        econ.buy(Ingredient::Leafy, capacity).unwrap();
        econ.stock.leafy += 10;

        let report = econ.sync_day(1_440);
        assert_eq!(report.days, 1);
        assert_eq!(report.spoiled, 10);
        assert_eq!(econ.stock.total(), capacity);
    }

    #[test]
    fn restricted_species_gets_price_penalty_at_low_reputation() {
        let pet = Pet::default();
        let low = appraise(&pet, &genome(), 2600, "restricted", 10.0);
        assert!(low.sellable, "口碑不足也应可成交，避免死锁");
        assert!(low.reason.contains("-20%"));

        let ok = appraise(&pet, &genome(), 2600, "restricted", 50.0);
        assert!(ok.sellable);
        assert!(ok.price > low.price);
    }

    #[test]
    fn prohibited_species_cannot_be_sold() {
        let pet = Pet::default();
        let appraisal = appraise(&pet, &genome(), 5000, "prohibited", 80.0);
        assert!(!appraisal.sellable);
        assert_eq!(appraisal.price, 0);
        assert!(appraisal.reason.contains("禁止"));
    }

    #[test]
    fn worst_case_sale_covers_adoption() {
        let pet = Pet {
            growth: 0.0,
            health: 0.0,
            stress: 100.0,
            ..Pet::default()
        };
        let appraisal = appraise(&pet, &genome(), 1800, "free", 0.0);
        assert!(appraisal.price > adopt_cost(1800));
    }

    #[test]
    fn feeding_raw_consumes_stock() {
        let mut econ = Economy::new(1_000);
        let mut pet = Pet::default();
        econ.buy(Ingredient::Leafy, 2).unwrap();

        econ.feed_raw(Ingredient::Leafy, &mut pet).unwrap();
        assert_eq!(econ.stock.leafy, 1);

        pet.hunger = 10.0;
        econ.feed_raw(Ingredient::Leafy, &mut pet).unwrap();
        pet.hunger = 10.0;
        let err = econ.feed_raw(Ingredient::Leafy, &mut pet).unwrap_err();
        assert!(err.contains("库存为 0"));
    }

    #[test]
    fn prepared_food_feeds_and_decrements_pantry() {
        let mut econ = Economy::new(1_000);
        let mut pet = Pet::default();
        for ingredient in Ingredient::ALL {
            econ.buy(ingredient, 1).unwrap();
        }
        econ.craft("balanced").unwrap();

        econ.feed_prepared("balanced", &mut pet).unwrap();
        assert_eq!(econ.prepared[2], 0);
        let err = econ.feed_prepared("balanced", &mut pet).unwrap_err();
        assert!(err.contains("还没有做"));
    }

    /// 30 天闭环：每天 1 份均衡营养餐，靠生长与健康撑起售价。
    #[test]
    fn thirty_day_loop_stays_solvent() {
        let env = Environment::default();
        let mut econ = Economy::default();
        let mut pet = Pet::default();
        let start_cash = econ.cash;

        assert_eq!(start_cash, START_CASH);
        assert!(econ.has_pet);

        for _day in 0..30 {
            while econ.prepared[2] == 0 {
                for ingredient in Ingredient::ALL {
                    if !econ.stock.covers(Stock::new(1, 1, 1)) {
                        econ.buy(ingredient, 1).expect("买料");
                    }
                }
                econ.craft("balanced").expect("加工");
            }

            if pet.hunger < 55.0 {
                econ.feed_prepared("balanced", &mut pet).expect("投喂");
            }

            tick(&mut pet, &env, 1_440);
            econ.sync_day(pet.age_minutes);
            assert!(econ.cash >= 0, "第 {} 天现金为负", econ.day);
        }

        let appraisal = appraise(&pet, &genome(), 1800, "free", econ.reputation);
        assert!(appraisal.sellable);
        let total = econ.cash + appraisal.price;
        assert!(
            total > start_cash,
            "30 天闭环应盈利：{start_cash} -> {total}"
        );
        assert!(total - adopt_cost(1800) > 0, "结余应够引进下一只幼体");
    }

    /// 反套利：同一天买入再按配方加工，不会凭空产生金币。
    #[test]
    fn crafting_does_not_create_money() {
        let mut econ = Economy::new(10_000);
        for ingredient in Ingredient::ALL {
            econ.buy(ingredient, 1).unwrap();
        }
        let cash_after_buy = econ.cash;
        econ.craft("balanced").unwrap();
        assert_eq!(econ.cash, cash_after_buy);
        assert_eq!(econ.prepared[2], 1);
    }
}
