mod store;

use std::sync::Mutex;

use sim_core::{
    adaptation, adopt_cost, appraise, can_commercial_sale, derive_genome, environment_ok, hatch,
    hibernation_state, inspect, intake_points, level_of, license_gate, profile_of, quality_of,
    rarity_of, recipe_cost, release_points, score_exam, simulate_offline, tip_for, tick_adapted,
    treat_points, treated_health, xp_level, xp_of, Devices, Economy, Environment, Genome,
    HatchOutcome, Incubation, Ingredient, InspectLevel, Origin, Pet, Receipt, Recipe, RootCode,
    RECIPES, RELEASE_HEALTH,
};
use store::{
    NewHatch, NewRealLog, NewRealPet, ProtectionRow, RealPet, SpeciesNote, Store, TankRow,
};
use tauri::Manager;

/// 一个装饰物的摆放数据。
#[derive(Debug, Clone, PartialEq)]
struct DecorItem {
    key: String,
    x: f32,
    z: f32,
    rot: f32,
}

fn parse_decor(raw: &str) -> Vec<DecorItem> {
    serde_json::from_str::<Vec<serde_json::Value>>(raw)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|item| {
            Some(DecorItem {
                key: item.get("key")?.as_str()?.to_string(),
                x: item.get("x")?.as_f64()? as f32,
                z: item.get("z")?.as_f64()? as f32,
                rot: item.get("rot").and_then(|value| value.as_f64()).unwrap_or(0.0) as f32,
            })
        })
        .collect()
}

fn decor_json(items: &[DecorItem]) -> serde_json::Value {
    serde_json::Value::Array(
        items
            .iter()
            .map(|item| {
                serde_json::json!({
                    "key": item.key,
                    "x": item.x,
                    "z": item.z,
                    "rot": item.rot,
                })
            })
            .collect(),
    )
}

/// 录入一只现实龟的入参。
#[derive(serde::Deserialize)]
struct NewRealPetInput {
    species_code: String,
    name: String,
    acquired_at: String,
    price_minor: i64,
    currency: String,
    source: String,
    notes: String,
    shell_length_mm: Option<f32>,
    weight_g: Option<f32>,
}

/// 一条日常记录的入参。
#[derive(serde::Deserialize)]
struct NewRealLogInput {
    pet_id: i64,
    kind: String,
    note: String,
    weight_g: Option<f32>,
    shell_length_mm: Option<f32>,
    cost_minor: Option<i64>,
}

/// 现实图鉴手记的入参。
#[derive(serde::Deserialize)]
struct SpeciesNoteInput {
    species_code: String,
    status: String,
    note: String,
}

/// 当前生态箱的配置：物种、根代码种子、套件、设备与装饰布局。
#[derive(Debug, Clone, PartialEq)]
struct SimConfig {
    tank_id: i64,
    name: String,
    species: String,
    seed: String,
    kit: String,
    devices: Devices,
    decor: Vec<DecorItem>,
    cold_minutes: u32,
}

impl Default for SimConfig {
    fn default() -> Self {
        Self {
            tank_id: 1,
            name: "1 号缸".to_string(),
            species: "mauremys_reevesii".to_string(),
            seed: "20261126".to_string(),
            kit: "aquatic".to_string(),
            devices: Devices::default(),
            decor: Vec::new(),
            cold_minutes: 0,
        }
    }
}

/// 桌面端运行时状态：当前箱的龟、环境、设备与经济状态。
struct SimState {
    pet: Mutex<Pet>,
    env: Mutex<Environment>,
    economy: Mutex<Economy>,
    config: Mutex<SimConfig>,
}

impl Default for SimState {
    fn default() -> Self {
        Self {
            pet: Mutex::new(Pet::default()),
            env: Mutex::new(Environment::default()),
            economy: Mutex::new(Economy::default()),
            config: Mutex::new(SimConfig::default()),
        }
    }
}

impl SimState {
    fn pair(&self) -> (Pet, Environment) {
        (
            *self.pet.lock().expect("pet 锁 poisoned"),
            *self.env.lock().expect("env 锁 poisoned"),
        )
    }

    fn config(&self) -> SimConfig {
        self.config.lock().expect("config 锁 poisoned").clone()
    }

    fn has_pet(&self) -> bool {
        self.economy.lock().expect("economy 锁 poisoned").has_pet
    }

    fn restore(&self, pet: Pet, env: Environment, economy: Economy, config: SimConfig) {
        *self.pet.lock().expect("pet 锁 poisoned") = pet;
        *self.env.lock().expect("env 锁 poisoned") = env;
        *self.economy.lock().expect("economy 锁 poisoned") = economy;
        *self.config.lock().expect("config 锁 poisoned") = config;
    }

    fn restore_tank(&self, tank: &TankRow, economy: Economy) {
        self.restore(
            tank.pet,
            tank.env,
            economy,
            SimConfig {
                tank_id: tank.id,
                name: tank.name.clone(),
                species: tank.species.clone(),
                seed: tank.seed.clone(),
                kit: tank.kit.clone(),
                devices: tank.devices,
                decor: parse_decor(&tank.decor),
                cold_minutes: tank.cold_minutes,
            },
        );
    }

    /// 把内存状态打包成一个可落库的箱位。
    fn current_tank(&self, updated_at: u64) -> TankRow {
        let (pet, env) = self.pair();
        let config = self.config();
        TankRow {
            id: config.tank_id,
            name: config.name,
            species: config.species,
            seed: config.seed,
            kit: config.kit,
            pet,
            env,
            devices: config.devices,
            decor: decor_json(&config.decor).to_string(),
            cold_minutes: config.cold_minutes,
            updated_at,
        }
    }

    fn view(&self) -> serde_json::Value {
        let (pet, env) = self.pair();
        let config = self.config();
        let profile = profile_of(&config.species);
        let report = adaptation(&env, &profile, &config.devices);
        let effective = config.devices.effective(&env, &profile);
        let hibernation = hibernation_state(&effective, &profile);
        let econ = *self.economy.lock().expect("economy 锁 poisoned");
        let snapshot = pet.snapshot(&env);
        let env_ok = report.total >= 70.0;

        serde_json::json!({
            "hunger": snapshot.hunger,
            "health": snapshot.health,
            "growth": snapshot.growth,
            "stress": snapshot.stress,
            "weightG": snapshot.weight_g,
            "ageMinutes": snapshot.age_minutes,
            "envOk": env_ok,
            "status": if econ.has_pet { snapshot.status } else { "生态箱空置，等待引进新龟" },
            "hasPet": econ.has_pet,
            "cash": econ.cash,
            "reputation": round1(econ.reputation),
            "day": econ.day,
            "species": config.species,
            "seed": config.seed,
            "kit": config.kit,
            "tankId": config.tank_id,
            "environment": {
                "hotC": round1(env.hot_c),
                "coolC": round1(env.cool_c),
                "humidity": round1(env.humidity),
                "uvb": round1(env.uvb),
            },
            "effective": {
                "hotC": round1(effective.hot_c),
                "coolC": round1(effective.cool_c),
                "humidity": round1(effective.humidity),
                "uvb": round1(effective.uvb),
            },
            "devices": {
                "heater": config.devices.heater,
                "mister": config.devices.mister,
                "lamp": config.devices.lamp,
                "filter": config.devices.filter,
            },
            "adaptation": {
                "total": report.total,
                "label": report.label,
                "advice": report.advice,
                "temp": report.temp,
                "humidity": report.humidity,
                "uvb": report.uvb,
                "filtration": report.filtration,
            },
            "hibernation": {
                "active": hibernation.active,
                "progress": hibernation.progress,
                "wakeRisk": hibernation.wake_risk,
                "supported": profile.hibernation_c.is_some(),
            },
            "decor": decor_json(&config.decor),
        })
    }

    /// 经营面板所需的完整快照。
    fn economy_view(&self) -> serde_json::Value {
        let econ = *self.economy.lock().expect("economy 锁 poisoned");

        let market: Vec<serde_json::Value> = Ingredient::ALL
            .iter()
            .map(|item| {
                serde_json::json!({
                    "key": item.key(),
                    "label": item.label(),
                    "basePrice": item.base_price(),
                    "price": item.price_on(econ.day),
                    "owned": econ.stock.get(*item),
                })
            })
            .collect();

        let pantry: Vec<serde_json::Value> = RECIPES
            .iter()
            .enumerate()
            .map(|(index, item)| {
                serde_json::json!({
                    "key": item.key,
                    "label": item.label,
                    "count": econ.prepared[index],
                })
            })
            .collect();

        let recipes: Vec<serde_json::Value> = RECIPES
            .iter()
            .enumerate()
            .map(|(index, item)| recipe_json(item, index, &econ))
            .collect();

        serde_json::json!({
            "cash": econ.cash,
            "reputation": round1(econ.reputation),
            "day": econ.day,
            "sales": econ.sales,
            "hasPet": econ.has_pet,
            "stockTotal": econ.stock.total(),
            "stock": {
                "leafy": econ.stock.leafy,
                "insect": econ.stock.insect,
                "pellet": econ.stock.pellet,
            },
            "freezer": {
                "level": econ.freezer_level,
                "capacity": econ.capacity(),
                "nextUpgradeCost": econ.next_freezer_cost(),
            },
            "pantry": pantry,
            "market": market,
            "recipes": recipes,
        })
    }
}

fn recipe_json(recipe: &Recipe, index: usize, econ: &Economy) -> serde_json::Value {
    serde_json::json!({
        "key": recipe.key,
        "label": recipe.label,
        "cost": recipe_cost(recipe, econ.day),
        "count": econ.prepared[index],
        "ready": econ.stock.covers(recipe.inputs),
        "inputs": {
            "leafy": recipe.inputs.leafy,
            "insect": recipe.inputs.insect,
            "pellet": recipe.inputs.pellet,
        },
    })
}

/// 内核自检：前端启动时调用，确认 Rust 侧版本联通。
#[tauri::command]
fn sim_version() -> String {
    sim_core::smoke()
}

/// 当前龟的状态快照。
#[tauri::command]
fn sim_snapshot(state: tauri::State<'_, SimState>) -> serde_json::Value {
    state.view()
}

/// 投喂一份基础食材：消耗库存并返回最新快照。
#[tauri::command]
fn sim_feed(food: String, state: tauri::State<'_, SimState>) -> Result<serde_json::Value, String> {
    do_feed(&state, &food)
}

/// 投喂一份加工成品。
#[tauri::command]
fn sim_feed_prepared(
    recipe: String,
    state: tauri::State<'_, SimState>,
) -> Result<serde_json::Value, String> {
    do_feed_prepared(&state, &recipe)
}

/// 推进模拟时间（分钟）。前端每 5 秒调用一次，传入 5。
#[tauri::command]
fn sim_tick(minutes: u32, state: tauri::State<'_, SimState>) -> serde_json::Value {
    do_tick(&state, minutes)
}

fn do_feed(state: &SimState, food: &str) -> Result<serde_json::Value, String> {
    let ingredient =
        Ingredient::parse(food).ok_or_else(|| "投喂请使用菜叶 / 昆虫 / 龟粮".to_string())?;

    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    let mut pet = state.pet.lock().expect("pet 锁 poisoned");
    let receipt = econ.feed_raw(ingredient, &mut pet)?;
    drop(pet);
    drop(econ);

    Ok(serde_json::json!({
        "accepted": true,
        "message": receipt.message,
        "snapshot": state.view(),
    }))
}

fn do_feed_prepared(state: &SimState, recipe: &str) -> Result<serde_json::Value, String> {
    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    let mut pet = state.pet.lock().expect("pet 锁 poisoned");
    let receipt = econ.feed_prepared(recipe, &mut pet)?;
    drop(pet);
    drop(econ);

    Ok(serde_json::json!({
        "accepted": true,
        "message": receipt.message,
        "snapshot": state.view(),
        "economy": state.economy_view(),
    }))
}

fn do_tick(state: &SimState, minutes: u32) -> serde_json::Value {
    let env = *state.env.lock().expect("env 锁 poisoned");
    let config = state.config();
    let profile = profile_of(&config.species);

    if state.has_pet() {
        let mut pet = state.pet.lock().expect("pet 锁 poisoned");
        tick_adapted(&mut pet, &env, &profile, &config.devices, minutes.min(10_000));
        let age = pet.age_minutes;
        drop(pet);

        if let Ok(mut econ) = state.economy.lock() {
            econ.sync_day(age);
        }
    }

    state.view()
}

/// 环境是否满足舒适区间，供 UI 提示。
#[tauri::command]
fn sim_environment_ok(state: tauri::State<'_, SimState>) -> bool {
    let env = *state.env.lock().expect("env 锁 poisoned");
    environment_ok(&env)
}

/// 买入基础食材。
#[tauri::command]
fn sim_buy(
    ingredient: String,
    qty: u32,
    state: tauri::State<'_, SimState>,
) -> Result<serde_json::Value, String> {
    let kind = Ingredient::parse(&ingredient).ok_or_else(|| "未知食材".to_string())?;
    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    let receipt = econ.buy(kind, qty)?;
    drop(econ);
    Ok(receipt_reply(&state, receipt))
}

/// 加工一份成品饲料。
#[tauri::command]
fn sim_craft(
    recipe: String,
    state: tauri::State<'_, SimState>,
) -> Result<serde_json::Value, String> {
    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    let receipt = econ.craft(&recipe)?;
    drop(econ);
    Ok(receipt_reply(&state, receipt))
}

/// 升级冰柜。
#[tauri::command]
fn sim_upgrade_freezer(state: tauri::State<'_, SimState>) -> Result<serde_json::Value, String> {
    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    let receipt = econ.upgrade_freezer()?;
    drop(econ);
    Ok(receipt_reply(&state, receipt))
}

/// 当前龟的出售估价（不执行交易）。
#[tauri::command]
fn sim_appraise(
    species: String,
    seed: u64,
    species_value: i64,
    trade_policy: String,
    iucn: String,
    state: tauri::State<'_, SimState>,
) -> serde_json::Value {
    let pet = pet_copy(&state);
    let genome = derive_genome(&RootCode::new(species.trim(), seed));
    let reputation = state
        .economy
        .lock()
        .expect("economy 锁 poisoned")
        .reputation;
    let appraisal = appraise(&pet, &genome, species_value, &trade_policy, reputation);
    let decision = can_commercial_sale(Origin::Captive, &iucn, &trade_policy);

    serde_json::json!({
        "price": if decision.allowed { appraisal.price } else { 0 },
        "reputationGain": round1(appraisal.reputation_gain),
        "sellable": appraisal.sellable && decision.allowed,
        "reason": if decision.allowed { appraisal.reason } else { decision.reason },
        "adoptCost": adopt_cost(species_value),
        "protected": !decision.allowed,
    })
}

/// 出售当前龟：按估价入账、结算口碑，并清空箱位等待引进。
#[tauri::command]
fn sim_sell(
    species: String,
    seed: u64,
    species_value: i64,
    trade_policy: String,
    iucn: String,
    state: tauri::State<'_, SimState>,
) -> Result<serde_json::Value, String> {
    do_sell(&state, &species, seed, species_value, &trade_policy, &iucn)
}

fn do_sell(
    state: &SimState,
    species: &str,
    seed: u64,
    species_value: i64,
    trade_policy: &str,
    iucn: &str,
) -> Result<serde_json::Value, String> {
    let decision = can_commercial_sale(Origin::Captive, iucn, trade_policy);
    if !decision.allowed {
        return Err(decision.reason.to_string());
    }

    let pet = pet_copy(state);
    let genome = derive_genome(&RootCode::new(species.trim(), seed));

    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    let appraisal = appraise(&pet, &genome, species_value, trade_policy, econ.reputation);
    let receipt = econ.apply_sale(appraisal)?;
    drop(econ);

    *state.pet.lock().expect("pet 锁 poisoned") = Pet::default();
    Ok(serde_json::json!({
        "receipt": {
            "spent": receipt.spent,
            "earned": receipt.earned,
            "message": receipt.message,
        },
        "price": appraisal.price,
        "reputationGain": round1(appraisal.reputation_gain),
        "economy": state.economy_view(),
        "snapshot": state.view(),
    }))
}

/// 引进一只新幼体：保护物种需要执照、经验与金币同时达标。
#[tauri::command]
fn sim_adopt(
    species: String,
    species_value: i64,
    iucn: String,
    trade_policy: String,
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    do_adopt_checked(&state, &store, &species, species_value, &iucn, &trade_policy)
}

fn do_adopt_checked(
    state: &SimState,
    store: &Store,
    species: &str,
    species_value: i64,
    iucn: &str,
    trade_policy: &str,
) -> Result<serde_json::Value, String> {
    let base = adopt_cost(species_value);
    let gate = license_gate(iucn, trade_policy);
    let keeper = store.keeper()?;
    let (cash, day, sales) = {
        let econ = state.economy.lock().expect("economy 锁 poisoned");
        (econ.cash, econ.day as i64, econ.sales as i64)
    };
    let xp = keeper_xp(store, day, sales)?;

    let (cost, label) = match gate {
        None => (base, "普通物种".to_string()),
        Some(gate) => {
            let cost = base * gate.cost_percent / 100;
            let mut missing = Vec::new();
            if keeper.license_level < gate.level as i64 {
                missing.push(format!(
                    "{}（当前 Lv.{}）",
                    gate.title, keeper.license_level
                ));
            }
            if xp < gate.xp {
                missing.push(format!("养龟经验 {}（当前 {}）", gate.xp, xp));
            }
            if cash < cost {
                missing.push(format!("金币 {}（当前 {}）", cost, cash));
            }
            if !missing.is_empty() {
                return Err(format!(
                    "{}属于保护物种，引进需要：{}",
                    species,
                    missing.join("、")
                ));
            }
            (cost, gate.title.to_string())
        }
    };

    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    if econ.has_pet {
        return Err("当前已有龟，先出售再引进".to_string());
    }
    if cost > econ.cash {
        return Err(format!("金币不足：引进需要 {}，现有 {}", cost, econ.cash));
    }
    econ.cash -= cost;
    econ.has_pet = true;
    drop(econ);

    *state.pet.lock().expect("pet 锁 poisoned") = Pet::default();
    let receipt = Receipt {
        spent: cost,
        earned: 0,
        message: format!("引进幼体，花费 {} 币（{}）", cost, label),
    };
    Ok(receipt_reply(state, receipt))
}

#[cfg(test)]
fn do_adopt_cost(state: &SimState, cost: i64) -> Result<serde_json::Value, String> {
    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    if econ.has_pet {
        return Err("当前已有龟，先出售再引进".to_string());
    }
    if cost > econ.cash {
        return Err(format!("金币不足：引进需要 {}，现有 {}", cost, econ.cash));
    }
    econ.cash -= cost;
    econ.has_pet = true;
    drop(econ);

    *state.pet.lock().expect("pet 锁 poisoned") = Pet::default();
    let receipt = Receipt {
        spent: cost,
        earned: 0,
        message: format!("引进幼体，花费 {} 币", cost),
    };
    Ok(receipt_reply(state, receipt))
}

/// 养龟经验：从游戏天数、成交、孵化、手账记录与保护积分换算。
fn keeper_xp(store: &Store, day: i64, sales: i64) -> Result<i64, String> {
    Ok(xp_of(
        day,
        sales,
        store.hatch_count()?,
        store.real_log_count()?,
        store.protection()?.points,
    ))
}

fn receipt_reply(state: &SimState, receipt: sim_core::Receipt) -> serde_json::Value {
    serde_json::json!({
        "spent": receipt.spent,
        "earned": receipt.earned,
        "message": receipt.message,
        "economy": state.economy_view(),
        "snapshot": state.view(),
    })
}

fn pet_copy(state: &SimState) -> Pet {
    *state.pet.lock().expect("pet 锁 poisoned")
}

/// 经营面板数据。
#[tauri::command]
fn sim_economy(state: tauri::State<'_, SimState>) -> serde_json::Value {
    state.economy_view()
}

/// 写入本地 SQLite 存档（当前箱位 + 经济）。
#[tauri::command]
fn sim_save(
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let updated_at = persist(&state, &store)?;
    Ok(serde_json::json!({
        "saved": true,
        "updatedAt": updated_at,
        "path": store.path(),
    }))
}

fn persist(state: &SimState, store: &Store) -> Result<u64, String> {
    let (pet, env) = state.pair();
    let econ = *state.economy.lock().expect("economy 锁 poisoned");
    let mut tank = state.current_tank(0);
    let (id, updated_at) = store.save_tank(&tank)?;
    store.save(&pet, &env, &econ)?;

    if id != tank.id {
        tank.id = id;
        state.config.lock().expect("config 锁 poisoned").tank_id = id;
        store.set_active(id)?;
    }
    Ok(updated_at)
}

/// 读取存档并恢复到运行时状态；无存档时返回 loaded=false。
#[tauri::command]
fn sim_load(
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let Some(saved) = store.load()? else {
        return Ok(serde_json::json!({ "loaded": false }));
    };

    let economy = saved.economy;
    let tank = TankRow {
        id: saved.tank_id,
        name: saved.name,
        species: saved.species,
        seed: saved.seed,
        kit: saved.kit,
        pet: saved.pet,
        env: saved.env,
        devices: saved.devices,
        decor: saved.decor,
        cold_minutes: saved.cold_minutes,
        updated_at: saved.updated_at,
    };
    state.restore_tank(&tank, economy);
    Ok(serde_json::json!({
        "loaded": true,
        "updatedAt": saved.updated_at,
        "path": store.path(),
        "snapshot": state.view(),
        "economy": state.economy_view(),
    }))
}

/// 启动时查询存档概况（是否存在、时间、路径、schema 版本）。
#[tauri::command]
fn sim_save_info(store: tauri::State<'_, Store>) -> Result<serde_json::Value, String> {
    let saved = store.load()?;
    Ok(serde_json::json!({
        "exists": saved.is_some(),
        "updatedAt": saved.as_ref().map(|item| item.updated_at),
        "path": store.path(),
        "schemaVersion": store.schema_version(),
    }))
}

/// P4：可选的六套生态箱套件。
const KITS: [&str; 6] = [
    "aquatic",
    "rainforest",
    "marsh",
    "desert",
    "stream",
    "nursery",
];

fn tanks_json(store: &Store) -> Result<serde_json::Value, String> {
    let active = store.active_tank_id()?;
    let rows = store.tanks()?;
    let list: Vec<serde_json::Value> = rows
        .iter()
        .map(|row| {
            let profile = profile_of(&row.species);
            let report = adaptation(&row.env, &profile, &row.devices);
            serde_json::json!({
                "id": row.id,
                "name": row.name,
                "species": row.species,
                "kit": row.kit,
                "adaptation": report.total,
                "adaptationLabel": report.label,
                "active": row.id == active,
            })
        })
        .collect();

    Ok(serde_json::json!({ "tanks": list, "activeId": active }))
}

/// P4：调整温度、湿度与 UVB 设定值。
#[tauri::command]
fn sim_set_environment(
    hot_c: f32,
    cool_c: f32,
    humidity: f32,
    uvb: f32,
    state: tauri::State<'_, SimState>,
) -> serde_json::Value {
    let mut env = state.env.lock().expect("env 锁 poisoned");
    env.hot_c = hot_c.clamp(0.0, 45.0);
    env.cool_c = cool_c.clamp(0.0, 45.0);
    env.humidity = humidity.clamp(0.0, 100.0);
    env.uvb = uvb.clamp(0.0, 10.0);
    drop(env);
    state.view()
}

/// P4：调整自动化设备档位（加热 / 雾化 / UVB 灯 / 过滤）。
#[tauri::command]
fn sim_set_devices(
    heater: u8,
    mister: u8,
    lamp: u8,
    filter: u8,
    state: tauri::State<'_, SimState>,
) -> serde_json::Value {
    state.config.lock().expect("config 锁 poisoned").devices =
        Devices::new(heater, mister, lamp, filter);
    state.view()
}

/// P4：切换当前箱的物种与根代码种子。
#[tauri::command]
fn sim_set_species(
    species: String,
    seed: String,
    state: tauri::State<'_, SimState>,
) -> Result<serde_json::Value, String> {
    let species = species.trim();
    if !sim_core::PROFILES.iter().any(|item| item.code == species) {
        return Err("未知物种代码".to_string());
    }
    let mut config = state.config.lock().expect("config 锁 poisoned");
    config.species = species.to_string();
    config.seed = seed.trim().to_string();
    drop(config);
    Ok(state.view())
}

/// P4：切换当前箱的场景套件。
#[tauri::command]
fn sim_set_kit(kit: String, state: tauri::State<'_, SimState>) -> Result<serde_json::Value, String> {
    let kit = kit.trim();
    if !KITS.contains(&kit) {
        return Err("未知套件".to_string());
    }
    state.config.lock().expect("config 锁 poisoned").kit = kit.to_string();
    Ok(state.view())
}

/// P4：全部生态箱概览（含各自适配度）。
#[tauri::command]
fn sim_tanks(store: tauri::State<'_, Store>) -> Result<serde_json::Value, String> {
    tanks_json(&store)
}

/// P4：新建生态箱并切换到新箱。
#[tauri::command]
fn sim_create_tank(
    name: String,
    species: String,
    seed: String,
    kit: String,
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let name = name.trim();
    let species = species.trim();
    let seed = seed.trim();
    let kit = kit.trim();
    if name.is_empty() {
        return Err("箱名不能为空".to_string());
    }
    if !sim_core::PROFILES.iter().any(|item| item.code == species) {
        return Err("未知物种代码".to_string());
    }
    if !KITS.contains(&kit) {
        return Err("未知套件".to_string());
    }

    let updated_at = persist(&state, &store)?;
    let row = store.create_tank(name, species, seed, kit)?;
    let econ = *state.economy.lock().expect("economy 锁 poisoned");
    state.restore_tank(&row, econ);

    let mut reply = tanks_json(&store)?;
    reply["snapshot"] = state.view();
    reply["updatedAt"] = serde_json::json!(updated_at);
    Ok(reply)
}

/// P4：切换到指定生态箱。
#[tauri::command]
fn sim_switch_tank(
    id: i64,
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    if id != state.config().tank_id {
        persist(&state, &store)?;
        let Some(row) = store.tank(id)? else {
            return Err("箱位不存在".to_string());
        };
        let econ = *state.economy.lock().expect("economy 锁 poisoned");
        store.set_active(id)?;
        state.restore_tank(&row, econ);
    }

    let mut reply = tanks_json(&store)?;
    reply["snapshot"] = state.view();
    Ok(reply)
}

/// P4：摆放 / 收起装饰物（同一 key 再次点击即为收起）。
#[tauri::command]
fn sim_place_decor(
    key: String,
    x: f32,
    z: f32,
    rot: f32,
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let key = key.trim().to_string();
    if key.is_empty() {
        return Err("装饰物名称不能为空".to_string());
    }

    let mut config = state.config.lock().expect("config 锁 poisoned");
    if let Some(index) = config.decor.iter().position(|item| item.key == key) {
        config.decor.remove(index);
    } else {
        if config.decor.len() >= 14 {
            return Err("装饰物已达上限".to_string());
        }
        config.decor.push(DecorItem {
            key,
            x: x.clamp(-0.95, 0.95),
            z: z.clamp(-0.6, 0.6),
            rot,
        });
    }
    drop(config);

    persist(&state, &store)?;
    Ok(state.view())
}

/// P4：清空当前箱的装饰。
#[tauri::command]
fn sim_clear_decor(
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    state
        .config
        .lock()
        .expect("config 锁 poisoned")
        .decor
        .clear();
    persist(&state, &store)?;
    Ok(state.view())
}

/// P4：离线结算指定天数（1–365），返回变化量与最新快照。
#[tauri::command]
fn sim_offline(
    days: u32,
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    do_offline(&state, &store, days)
}

fn do_offline(state: &SimState, store: &Store, days: u32) -> Result<serde_json::Value, String> {
    let days = days.clamp(1, 365);
    let config = state.config();
    let env = *state.env.lock().expect("env 锁 poisoned");
    let profile = profile_of(&config.species);
    let minutes = days.saturating_mul(24 * 60);

    let report = if state.has_pet() {
        let mut pet = state.pet.lock().expect("pet 锁 poisoned");
        let report = simulate_offline(&mut pet, &env, &profile, &config.devices, minutes);
        let age = pet.age_minutes;
        drop(pet);
        if let Ok(mut econ) = state.economy.lock() {
            econ.sync_day(age);
        }
        serde_json::json!({
            "days": days,
            "minutes": report.minutes,
            "hibernating": report.hibernating,
            "hungerDelta": report.hunger_delta,
            "healthDelta": report.health_delta,
            "growthDelta": report.growth_delta,
            "weightDelta": report.weight_delta,
        })
    } else {
        serde_json::json!({
            "days": days,
            "minutes": 0,
            "hibernating": false,
            "hungerDelta": 0.0,
            "healthDelta": 0.0,
            "growthDelta": 0.0,
            "weightDelta": 0.0,
        })
    };

    persist(state, store)?;
    Ok(serde_json::json!({
        "report": report,
        "snapshot": state.view(),
        "economy": state.economy_view(),
    }))
}

/// P4：一键进入 / 结束冬眠（低温静养）。
#[tauri::command]
fn sim_hibernate(
    on: bool,
    state: tauri::State<'_, SimState>,
) -> Result<serde_json::Value, String> {
    do_hibernate(&state, on)
}

fn do_hibernate(state: &SimState, on: bool) -> Result<serde_json::Value, String> {
    let config = state.config();
    let profile = profile_of(&config.species);
    let mut env = state.env.lock().expect("env 锁 poisoned");

    if on {
        let Some(threshold) = profile.hibernation_c else {
            return Err("该物种不建议冬眠".to_string());
        };
        env.hot_c = threshold - 1.0;
        env.cool_c = (threshold - 3.0).max(2.0);
        env.uvb = 1.0;
    } else {
        env.hot_c = mid(profile.hot);
        env.cool_c = mid(profile.cool);
        env.humidity = mid(profile.humidity);
        env.uvb = mid(profile.uvb);
    }
    drop(env);
    Ok(state.view())
}

fn mid(range: (f32, f32)) -> f32 {
    (range.0 + range.1) / 2.0
}

/// 由物种与种子生成根代码与基因组预览。
#[tauri::command]
fn preview_root_code(species: String, seed: u64) -> Result<serde_json::Value, String> {
    let species = species.trim();
    if species.is_empty() {
        return Err("物种代码不能为空".to_string());
    }

    let root = RootCode::new(species, seed);
    let genome = derive_genome(&root);
    let quality = quality_of(&genome, 90.0, 55.0);
    let rarity = rarity_of(&genome);

    Ok(serde_json::json!({
        "code": root.encode(),
        "speciesHash": root.species_hash,
        "pattern": genome.pattern.as_str(),
        "hue": genome.hue,
        "saturation": genome.saturation,
        "lightness": genome.lightness,
        "extraScute": genome.extra_scute,
        "albino": genome.albino,
        "sizeFactor": genome.size_factor,
        "growthRing": genome.growth_ring,
        "quality": quality.total,
        "rarity": rarity.as_str(),
        "rarityLabel": rarity.label(),
    }))
}

/// P3：孵化一枚蛋并写入本地档案。
#[tauri::command]
fn sim_hatch(
    species: String,
    seed: u64,
    temp_c: f32,
    days: u32,
    humidity: f32,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    do_hatch(&store, &species, seed, temp_c, days, humidity)
}

fn do_hatch(
    store: &Store,
    species: &str,
    seed: u64,
    temp_c: f32,
    days: u32,
    humidity: f32,
) -> Result<serde_json::Value, String> {
    let species = species.trim();
    if species.is_empty() {
        return Err("物种代码不能为空".to_string());
    }

    let root = RootCode::new(species, seed);
    let outcome = hatch(&root, &Incubation::new(temp_c, days, humidity))?;
    let code = root.encode();
    let row = store.add_hatch(&NewHatch {
        root_code: &code,
        species,
        sex: outcome.sex.as_str(),
        quality: outcome.quality.total,
        rarity: outcome.rarity.as_str(),
        source: "hatch",
        temp_c: outcome.temp_c,
        days: outcome.days,
        humidity: outcome.humidity,
    })?;

    Ok(hatch_json(
        &code,
        species,
        seed,
        &outcome,
        Some(row.id),
        row.created_at,
    ))
}

fn hatch_json(
    code: &str,
    species: &str,
    seed: u64,
    outcome: &HatchOutcome,
    id: Option<i64>,
    created_at: u64,
) -> serde_json::Value {
    serde_json::json!({
        "id": id,
        "code": code,
        "species": species,
        "seed": seed.to_string(),
        "sex": outcome.sex.as_str(),
        "sexLabel": outcome.sex.label(),
        "femaleChance": round3(outcome.female_chance),
        "sizeFactor": outcome.size_factor,
        "quality": {
            "total": outcome.quality.total,
            "pattern": outcome.quality.pattern,
            "body": outcome.quality.body,
            "roundness": outcome.quality.roundness,
            "seam": outcome.quality.seam,
            "health": outcome.quality.health,
            "lineage": outcome.quality.lineage,
            "rare": outcome.quality.rare,
        },
        "rarity": outcome.rarity.as_str(),
        "rarityLabel": outcome.rarity.label(),
        "tempC": outcome.temp_c,
        "days": outcome.days,
        "humidity": outcome.humidity,
        "note": outcome.note,
        "genome": genome_json(&outcome.genome, outcome.size_factor),
        "createdAt": created_at,
    })
}

fn genome_json(genome: &Genome, size_factor: f32) -> serde_json::Value {
    serde_json::json!({
        "pattern": genome.pattern.as_str(),
        "hue": genome.hue,
        "saturation": genome.saturation,
        "lightness": genome.lightness,
        "extraScute": genome.extra_scute,
        "albino": genome.albino,
        "sizeFactor": size_factor,
        "growthRing": genome.growth_ring,
        "shellRoundness": genome.shell_roundness,
        "seamAlignment": genome.seam_alignment,
    })
}

/// 最近的孵化与收藏记录。
#[tauri::command]
fn sim_hatches(store: tauri::State<'_, Store>) -> Result<serde_json::Value, String> {
    let rows = store.list_hatches(60)?;
    let records: Vec<serde_json::Value> = rows
        .iter()
        .map(|row| {
            serde_json::json!({
                "id": row.id,
                "code": row.root_code,
                "species": row.species,
                "sex": row.sex,
                "quality": row.quality,
                "rarity": row.rarity,
                "source": row.source,
                "tempC": row.temp_c,
                "days": row.days,
                "humidity": row.humidity,
                "createdAt": row.created_at,
            })
        })
        .collect();

    Ok(serde_json::json!({ "records": records }))
}

/// P3：稀有度鉴定，只给出误差区间与证书编号。
#[tauri::command]
fn sim_inspect(
    code: String,
    level: String,
    health: Option<f32>,
    lineage: Option<f32>,
) -> Result<serde_json::Value, String> {
    let root = RootCode::parse(&code).map_err(|err| err.to_string())?;
    let inspect_level = match level.trim() {
        "advanced" => InspectLevel::Advanced,
        _ => InspectLevel::Basic,
    };
    let report = inspect(
        &root,
        inspect_level,
        health.unwrap_or(90.0),
        lineage.unwrap_or(55.0),
    );

    Ok(serde_json::json!({
        "code": root.encode(),
        "estimate": report.estimate,
        "low": report.low,
        "high": report.high,
        "margin": report.margin,
        "rarity": report.rarity.as_str(),
        "rarityLabel": report.rarity.label(),
        "certificate": report.certificate,
        "level": report.level.as_str(),
        "levelLabel": report.level.label(),
    }))
}

/// 解码根代码，供收藏列表回到生态箱时取回种子。
#[tauri::command]
fn sim_decode_code(code: String) -> Result<serde_json::Value, String> {
    let root = RootCode::parse(&code).map_err(|err| err.to_string())?;
    Ok(serde_json::json!({
        "code": root.encode(),
        "seed": root.seed.to_string(),
        "speciesHash": root.species_hash,
    }))
}

/// P3：校验外部根代码并加入本地收藏。
#[tauri::command]
fn sim_collect(
    code: String,
    species: String,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    do_collect(&store, &code, &species)
}

fn do_collect(store: &Store, code: &str, species: &str) -> Result<serde_json::Value, String> {
    let species = species.trim();
    if species.is_empty() {
        return Err("物种代码不能为空".to_string());
    }

    let root = RootCode::parse(code).map_err(|err| err.to_string())?;
    let expected = RootCode::new(species, 0);
    if root.species_hash != expected.species_hash {
        return Err("根代码与所选物种不匹配".to_string());
    }

    let genome = derive_genome(&root);
    let quality = quality_of(&genome, 90.0, 55.0);
    let rarity = rarity_of(&genome);
    let normalized = root.encode();
    let row = store.add_hatch(&NewHatch {
        root_code: &normalized,
        species,
        sex: "unknown",
        quality: quality.total,
        rarity: rarity.as_str(),
        source: "import",
        temp_c: 0.0,
        days: 0,
        humidity: 0.0,
    })?;

    Ok(serde_json::json!({
        "code": normalized,
        "species": species,
        "rarity": rarity.as_str(),
        "rarityLabel": rarity.label(),
        "quality": quality.total,
        "genome": genome_json(&genome, genome.size_factor),
        "recordId": row.id,
        "createdAt": row.created_at,
    }))
}

/// 现实手账：全部真实龟 + 统计。
#[tauri::command]
fn sim_real_pets(store: tauri::State<'_, Store>) -> Result<serde_json::Value, String> {
    real_pets_json(&store)
}

#[tauri::command]
fn sim_real_add_pet(
    input: NewRealPetInput,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let name = input.name.trim();
    let species = input.species_code.trim();
    let acquired = input.acquired_at.trim();
    if name.is_empty() {
        return Err("请给这只龟起个名字".to_string());
    }
    if species.is_empty() {
        return Err("请选择物种".to_string());
    }
    if acquired.is_empty() {
        return Err("请填写购入日期".to_string());
    }
    if input.price_minor < 0 {
        return Err("价格不能为负数".to_string());
    }
    let currency = match input.currency.trim() {
        "USD" => "USD",
        "EUR" => "EUR",
        _ => "CNY",
    };
    let source = if input.source.trim().is_empty() {
        "人工繁育"
    } else {
        input.source.trim()
    };

    store.add_real_pet(&NewRealPet {
        species_code: species,
        name,
        acquired_at: acquired,
        price_minor: input.price_minor,
        currency,
        source,
        notes: input.notes.trim(),
        shell_length_mm: input.shell_length_mm.filter(|value| *value > 0.0),
        weight_g: input.weight_g.filter(|value| *value > 0.0),
    })?;
    real_pets_json(&store)
}

/// 追加一条日常记录并返回该龟的最新时间线。
#[tauri::command]
fn sim_real_log(
    input: NewRealLogInput,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    if !matches!(
        input.kind.as_str(),
        "feed" | "water" | "bask" | "med" | "measure" | "note"
    ) {
        return Err("未知的记录类型".to_string());
    }
    let cost = input.cost_minor.unwrap_or(0).max(0);
    let log = store.add_real_log(&NewRealLog {
        pet_id: input.pet_id,
        kind: &input.kind,
        note: input.note.trim(),
        weight_g: input.weight_g.filter(|value| *value > 0.0),
        shell_length_mm: input.shell_length_mm.filter(|value| *value > 0.0),
        cost_minor: cost,
        logged_at: secs_now()?,
    })?;

    Ok(serde_json::json!({
        "log": log_json(&log),
        "logs": store.list_real_logs(input.pet_id, 200)?.iter().map(log_json).collect::<Vec<_>>(),
        "stats": stats_json(&store)?,
    }))
}

/// 某只龟（或全部）的时间线。
#[tauri::command]
fn sim_real_logs(
    pet_id: i64,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let rows = store.list_real_logs(pet_id, 200)?;
    Ok(serde_json::json!({
        "logs": rows.iter().map(log_json).collect::<Vec<_>>(),
    }))
}

/// 保存一张照片：前端已用 canvas 重编码去掉 EXIF，这里只做落盘与登记。
#[tauri::command]
fn sim_real_photo(
    pet_id: i64,
    data_url: String,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let (header, payload) = data_url
        .split_once(',')
        .ok_or_else(|| "照片格式不正确".to_string())?;
    let ext = if header.contains("image/png") { "png" } else { "jpg" };
    if !header.starts_with("data:image/") {
        return Err("只支持图片文件".to_string());
    }
    let bytes = base64_decode(payload)?;
    if bytes.is_empty() {
        return Err("照片内容为空".to_string());
    }
    if bytes.len() > 6 * 1024 * 1024 {
        return Err("照片过大，请压缩到 6MB 以内".to_string());
    }

    let dir = store.data_dir().join("photos");
    std::fs::create_dir_all(&dir).map_err(|err| format!("创建照片目录失败：{err}"))?;
    let name = format!("pet-{pet_id}-{}.{ext}", millis_now()?);
    let path = dir.join(name);
    std::fs::write(&path, &bytes).map_err(|err| format!("写入照片失败：{err}"))?;
    let path_text = path.display().to_string();
    store.set_real_photo(pet_id, &path_text)?;

    Ok(serde_json::json!({
        "path": path_text,
        "bytes": bytes.len(),
        "dataUrl": data_url,
    }))
}

/// 现实图鉴手记列表。
#[tauri::command]
fn sim_real_notes(store: tauri::State<'_, Store>) -> Result<serde_json::Value, String> {
    let notes = store.list_species_notes()?;
    Ok(serde_json::json!({
        "notes": notes.iter().map(note_json).collect::<Vec<_>>(),
    }))
}

#[tauri::command]
fn sim_real_set_note(
    input: SpeciesNoteInput,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    if input.species_code.trim().is_empty() {
        return Err("物种代码不能为空".to_string());
    }
    let note = store.set_species_note(input.species_code.trim(), &input.status, input.note.trim())?;
    Ok(serde_json::json!({ "note": note_json(&note) }))
}

/// 导出自包含备份：龟、时间线、照片（base64）与保护积分一次写全。
#[tauri::command]
fn sim_real_export(store: tauri::State<'_, Store>) -> Result<serde_json::Value, String> {
    let pets = store.list_real_pets()?;
    let mut pet_items = Vec::new();
    let mut log_total = 0usize;
    let mut photo_total = 0usize;

    for pet in &pets {
        let logs = store.list_real_logs(pet.id, 1000)?;
        let photos = store.list_real_photos(pet.id, 6)?;
        let photo_items: Vec<serde_json::Value> = photos
            .iter()
            .filter_map(|path| {
                let data = photo_data_url(path).ok()?;
                photo_total += 1;
                Some(serde_json::json!({
                    "path": path,
                    "data": data,
                }))
            })
            .collect();
        log_total += logs.len();
        pet_items.push(serde_json::json!({
            "pet": pet_json(pet, None, 0, 0),
            "logs": logs.iter().map(log_json).collect::<Vec<_>>(),
            "photos": photo_items,
        }));
    }

    let payload = serde_json::json!({
        "app": "TurtleSim",
        "kind": "real-journal",
        "version": 1,
        "exportedAt": secs_now()?,
        "protection": protection_json(&store.protection()?),
        "speciesNotes": store.list_species_notes()?.iter().map(note_json).collect::<Vec<_>>(),
        "pets": pet_items,
    });

    let dir = store.data_dir().join("exports");
    std::fs::create_dir_all(&dir).map_err(|err| format!("创建导出目录失败：{err}"))?;
    let path = dir.join(format!("real-journal-{}.json", secs_now()?));
    let text = serde_json::to_string_pretty(&payload).map_err(|err| err.to_string())?;
    std::fs::write(&path, text.as_bytes()).map_err(|err| format!("写入备份失败：{err}"))?;

    Ok(serde_json::json!({
        "path": path.display().to_string(),
        "bytes": text.len(),
        "pets": pets.len(),
        "logs": log_total,
        "photos": photo_total,
    }))
}

/// 保护页总览：积分、等级、救助档案。
#[tauri::command]
fn sim_protection(store: tauri::State<'_, Store>) -> Result<serde_json::Value, String> {
    protection_page_json(&store)
}

#[tauri::command]
fn sim_rescue_intake(
    species: String,
    iucn: String,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let species = species.trim();
    let iucn = iucn.trim().to_uppercase();
    if species.is_empty() {
        return Err("请选择救助物种".to_string());
    }
    let case = store.add_rescue(species, &iucn)?;
    let mut protection = store.protection()?;
    protection.points += intake_points(&iucn);
    protection.rescues += 1;
    store.save_protection(&protection)?;

    Ok(serde_json::json!({
        "case": rescue_json(&case),
        "page": protection_page_json(&store)?,
    }))
}

#[tauri::command]
fn sim_rescue_treat(
    id: i64,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let case = store
        .rescue(id)?
        .ok_or_else(|| "未找到这条救助档案".to_string())?;
    if case.stage == "released" {
        return Err("这只龟已经放归".to_string());
    }
    if case.health >= 100.0 {
        return Err("健康度已满，可以直接放归".to_string());
    }

    let health = treated_health(case.health);
    let stage = if health >= RELEASE_HEALTH {
        "treated"
    } else {
        "intake"
    };
    let updated = store.update_rescue(id, stage, health)?;
    let mut protection = store.protection()?;
    protection.points += treat_points(&case.iucn);
    protection.treated += 1;
    store.save_protection(&protection)?;

    Ok(serde_json::json!({
        "case": rescue_json(&updated),
        "page": protection_page_json(&store)?,
    }))
}

#[tauri::command]
fn sim_rescue_release(
    id: i64,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let case = store
        .rescue(id)?
        .ok_or_else(|| "未找到这条救助档案".to_string())?;
    if case.stage == "released" {
        return Err("这只龟已经放归".to_string());
    }
    if case.health < RELEASE_HEALTH {
        return Err(format!(
            "健康度需达到 {RELEASE_HEALTH:.0} 才能放归，先继续治疗"
        ));
    }

    let updated = store.update_rescue(id, "released", 100.0)?;
    let mut protection = store.protection()?;
    protection.points += release_points(&case.iucn);
    protection.releases += 1;
    store.save_protection(&protection)?;

    Ok(serde_json::json!({
        "case": rescue_json(&updated),
        "page": protection_page_json(&store)?,
    }))
}

/// 饲养员档案：执照、经验、每日科普。
#[tauri::command]
fn sim_keeper(
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    keeper_payload(&state, &store)
}

/// 执照考试题库（不含答案）。
#[tauri::command]
fn sim_exam_questions() -> serde_json::Value {
    serde_json::json!({
        "passScore": 80,
        "questions": sim_core::EXAM_QUESTIONS.iter().map(|question| serde_json::json!({
            "id": question.id,
            "prompt": question.prompt,
            "options": question.options,
        })).collect::<Vec<_>>(),
    })
}

/// 交卷判分；通过后执照等级 +1（最高 3 级）。
#[tauri::command]
fn sim_exam_submit(
    answers: Vec<usize>,
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let result = score_exam(&answers);
    let mut keeper = store.keeper()?;
    keeper.exam_attempts += 1;
    keeper.exam_best = keeper.exam_best.max(result.score as i64);
    keeper.last_exam_at = secs_now()?;
    if result.passed {
        keeper.license_level = (keeper.license_level + 1).min(3);
    }
    store.save_keeper(&keeper)?;

    let review: Vec<serde_json::Value> = sim_core::EXAM_QUESTIONS
        .iter()
        .enumerate()
        .map(|(index, question)| serde_json::json!({
            "id": question.id,
            "chosen": answers.get(index).copied(),
            "answer": question.answer,
            "correct": answers.get(index) == Some(&question.answer),
            "explain": question.explain,
        }))
        .collect();

    Ok(serde_json::json!({
        "result": {
            "correct": result.correct,
            "total": result.total,
            "score": result.score,
            "passed": result.passed,
        },
        "review": review,
        "keeper": keeper_payload(&state, &store)?,
    }))
}

/// 每日一条养龟科普，跨天自动轮换。
#[tauri::command]
fn sim_daily_tip(store: tauri::State<'_, Store>) -> Result<serde_json::Value, String> {
    daily_tip_json(&store)
}

fn keeper_payload(state: &SimState, store: &Store) -> Result<serde_json::Value, String> {
    let keeper = store.keeper()?;
    let (day, sales) = {
        let econ = state.economy.lock().expect("economy 锁 poisoned");
        (econ.day as i64, econ.sales as i64)
    };
    let hatches = store.hatch_count()?;
    let real_logs = store.real_log_count()?;
    let protection = store.protection()?.points;
    let xp = xp_of(day, sales, hatches, real_logs, protection);
    let (rank, title) = xp_level(xp);

    Ok(serde_json::json!({
        "licenseLevel": keeper.license_level,
        "examBest": keeper.exam_best,
        "examAttempts": keeper.exam_attempts,
        "lastExamAt": keeper.last_exam_at,
        "xp": xp,
        "xpLevel": { "rank": rank, "title": title },
        "breakdown": {
            "day": day * 3,
            "sales": sales * 8,
            "hatches": hatches * 25,
            "realLogs": real_logs * 4,
            "protection": protection,
        },
        "daily": daily_tip_json(store)?,
    }))
}

fn daily_tip_json(store: &Store) -> Result<serde_json::Value, String> {
    let day = (secs_now()? / 86_400) as i64;
    let key = day.to_string();
    let (stored_day, stored_index) = store.tip_state()?;
    let index = if stored_day == key {
        stored_index
    } else {
        let next = day.rem_euclid(sim_core::DAILY_TIPS.len() as i64);
        store.save_tip(&key, next)?;
        next
    };

    Ok(serde_json::json!({
        "date": key,
        "index": index,
        "tip": tip_for(index),
        "total": sim_core::DAILY_TIPS.len(),
    }))
}

fn real_pets_json(store: &Store) -> Result<serde_json::Value, String> {
    let pets = store.list_real_pets()?;
    let summary = store.real_log_summary()?;
    let items: Vec<serde_json::Value> = pets
        .iter()
        .map(|pet| {
            let (count, last) = summary
                .iter()
                .find(|item| item.0 == pet.id)
                .map(|item| (item.1, item.2))
                .unwrap_or((0, 0));
            pet_json(pet, None, count, last)
        })
        .collect();

    Ok(serde_json::json!({
        "pets": items,
        "stats": stats_json(store)?,
    }))
}

fn pet_json(pet: &RealPet, photo_data: Option<String>, log_count: i64, last_log_at: u64) -> serde_json::Value {
    let photo = photo_data.or_else(|| {
        pet.photo_path
            .as_ref()
            .and_then(|path| photo_data_url(path).ok())
    });
    serde_json::json!({
        "id": pet.id,
        "speciesCode": pet.species_code,
        "name": pet.name,
        "acquiredAt": pet.acquired_at,
        "priceMinor": pet.price_minor,
        "currency": pet.currency,
        "source": pet.source,
        "photoPath": pet.photo_path,
        "photoData": photo,
        "notes": pet.notes,
        "shellLengthMm": pet.shell_length_mm,
        "weightG": pet.weight_g,
        "createdAt": pet.created_at,
        "logCount": log_count,
        "lastLogAt": last_log_at,
    })
}

fn log_json(log: &store::RealLog) -> serde_json::Value {
    serde_json::json!({
        "id": log.id,
        "petId": log.pet_id,
        "kind": log.kind,
        "note": log.note,
        "weightG": log.weight_g,
        "shellLengthMm": log.shell_length_mm,
        "costMinor": log.cost_minor,
        "loggedAt": log.logged_at,
        "createdAt": log.created_at,
    })
}

fn note_json(note: &SpeciesNote) -> serde_json::Value {
    serde_json::json!({
        "speciesCode": note.species_code,
        "status": note.status,
        "note": note.note,
        "firstKeptAt": note.first_kept_at,
        "updatedAt": note.updated_at,
    })
}

fn stats_json(store: &Store) -> Result<serde_json::Value, String> {
    let stats = store.real_stats()?;
    Ok(serde_json::json!({
        "pets": stats.pets,
        "logs": stats.logs,
        "photos": stats.photos,
        "spendMinor": stats.spend_minor,
    }))
}

fn protection_page_json(store: &Store) -> Result<serde_json::Value, String> {
    let protection = store.protection()?;
    Ok(serde_json::json!({
        "protection": protection_json(&protection),
        "cases": store.list_rescues(false)?.iter().map(rescue_json).collect::<Vec<_>>(),
        "activeCases": store.list_rescues(true)?.len(),
    }))
}

fn protection_json(row: &ProtectionRow) -> serde_json::Value {
    let level = level_of(row.points);
    serde_json::json!({
        "points": row.points,
        "rescues": row.rescues,
        "treated": row.treated,
        "releases": row.releases,
        "level": {
            "rank": level.rank,
            "title": level.title,
            "nextAt": level.next_at,
        },
    })
}

fn rescue_json(case: &store::RescueRow) -> serde_json::Value {
    serde_json::json!({
        "id": case.id,
        "speciesCode": case.species_code,
        "iucn": case.iucn,
        "stage": case.stage,
        "health": case.health,
        "createdAt": case.created_at,
        "updatedAt": case.updated_at,
    })
}

fn photo_data_url(path: &str) -> Result<String, String> {
    let bytes = std::fs::read(path).map_err(|err| format!("读取照片失败：{err}"))?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err("照片过大".to_string());
    }
    let mime = if path.ends_with(".png") {
        "image/png"
    } else {
        "image/jpeg"
    };
    Ok(format!("data:{mime};base64,{}", base64_encode(&bytes)))
}

fn secs_now() -> Result<u64, String> {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_secs())
        .map_err(|err| err.to_string())
}

fn millis_now() -> Result<u128, String> {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_millis())
        .map_err(|err| err.to_string())
}

const BASE64_TABLE: &[u8; 64] =
    b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn base64_encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = u32::from(chunk[0]);
        let b1 = u32::from(*chunk.get(1).unwrap_or(&0));
        let b2 = u32::from(*chunk.get(2).unwrap_or(&0));
        let value = (b0 << 16) | (b1 << 8) | b2;
        out.push(BASE64_TABLE[((value >> 18) & 63) as usize] as char);
        out.push(BASE64_TABLE[((value >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            BASE64_TABLE[((value >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            BASE64_TABLE[(value & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn base64_decode(text: &str) -> Result<Vec<u8>, String> {
    fn value_of(byte: u8) -> Option<u32> {
        match byte {
            b'A'..=b'Z' => Some(u32::from(byte - b'A')),
            b'a'..=b'z' => Some(u32::from(byte - b'a') + 26),
            b'0'..=b'9' => Some(u32::from(byte - b'0') + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }

    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let mut buffer = 0u32;
    let mut bits = 0u32;
    for byte in text.bytes() {
        if byte == b'=' || byte.is_ascii_whitespace() {
            continue;
        }
        let value = value_of(byte).ok_or_else(|| "照片编码损坏".to_string())?;
        buffer = (buffer << 6) | value;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buffer >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

fn round1(value: f32) -> f32 {
    (value * 10.0).round() / 10.0
}

fn round3(value: f32) -> f32 {
    (value * 1000.0).round() / 1000.0
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(SimState::default())
        .setup(|app| {
            let dir = app
                .path()
                .app_data_dir()
                .map_err(|err| io_err(format!("无法定位应用数据目录：{err}")))?;
            std::fs::create_dir_all(&dir).map_err(|err| io_err(err.to_string()))?;
            let store = Store::open(dir.join("turtlesim.db")).map_err(io_err)?;
            app.manage(store);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            sim_version,
            sim_snapshot,
            sim_feed,
            sim_feed_prepared,
            sim_tick,
            sim_environment_ok,
            sim_buy,
            sim_craft,
            sim_upgrade_freezer,
            sim_appraise,
            sim_sell,
            sim_adopt,
            sim_economy,
            sim_save,
            sim_load,
            sim_save_info,
            sim_set_environment,
            sim_set_devices,
            sim_set_species,
            sim_set_kit,
            sim_tanks,
            sim_create_tank,
            sim_switch_tank,
            sim_place_decor,
            sim_clear_decor,
            sim_offline,
            sim_hibernate,
            preview_root_code,
            sim_hatch,
            sim_hatches,
            sim_inspect,
            sim_decode_code,
            sim_collect,
            sim_real_pets,
            sim_real_add_pet,
            sim_real_log,
            sim_real_logs,
            sim_real_photo,
            sim_real_notes,
            sim_real_set_note,
            sim_real_export,
            sim_protection,
            sim_rescue_intake,
            sim_rescue_treat,
            sim_rescue_release,
            sim_keeper,
            sim_exam_questions,
            sim_exam_submit,
            sim_daily_tip
        ])
        .run(tauri::generate_context!())
        .expect("TurtleSim 启动失败");
}

fn io_err(message: String) -> std::io::Error {
    std::io::Error::other(message)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn number(view: &serde_json::Value, key: &str) -> f64 {
        view[key].as_f64().expect("字段应为数字")
    }

    fn state_with_stock(leafy: u32, insect: u32, pellet: u32) -> SimState {
        let state = SimState::default();
        state.economy.lock().unwrap().stock = sim_core::Stock::new(leafy, insect, pellet);
        state
    }

    #[test]
    fn default_state_is_healthy() {
        let state = SimState::default();
        let view = state.view();
        assert_eq!(view["envOk"], true);
        assert_eq!(view["hasPet"], true);
        assert_eq!(view["cash"], 1200);
        assert!(number(&view, "health") > 90.0);
        assert!(number(&view, "hunger") > 60.0);
    }

    #[test]
    fn feeding_raises_hunger_and_weight() {
        let state = state_with_stock(0, 3, 0);
        let before = state.view();
        let reply = do_feed(&state, "insect").expect("投喂成功");
        let after = reply["snapshot"].clone();

        assert_eq!(reply["accepted"], true);
        assert!(number(&after, "hunger") > number(&before, "hunger"));
        assert!(number(&after, "weightG") > number(&before, "weightG"));
        assert_eq!(state.economy.lock().unwrap().stock.insect, 2);
    }

    #[test]
    fn feeding_without_stock_fails() {
        let state = SimState::default();
        let err = do_feed(&state, "leafy").unwrap_err();
        assert!(err.contains("库存为 0"));
    }

    #[test]
    fn feeding_refuses_when_full() {
        let state = state_with_stock(3, 0, 0);
        state.pet.lock().unwrap().hunger = 98.0;
        let err = do_feed(&state, "leafy").unwrap_err();

        assert!(err.contains("饱"));
        // 拒绝时不应扣库存
        assert_eq!(state.economy.lock().unwrap().stock.leafy, 3);
    }

    #[test]
    fn tick_advances_age_and_drains_hunger() {
        let state = SimState::default();
        let before = state.view();
        let after = do_tick(&state, 120);

        assert_eq!(
            after["ageMinutes"].as_u64().unwrap(),
            before["ageMinutes"].as_u64().unwrap() + 120
        );
        assert!(number(&after, "hunger") < number(&before, "hunger"));
    }

    #[test]
    fn tick_advances_economy_day() {
        let state = SimState::default();
        let view = do_tick(&state, 1_440);
        assert_eq!(view["day"], 1);
    }

    #[test]
    fn selling_clears_tank_and_returns_cash() {
        let state = SimState::default();
        let before = state.view()["cash"].as_i64().unwrap();
        state.pet.lock().unwrap().growth = 90.0;

        let reply = do_sell(&state, "mauremys_reevesii", 20261126, 1800, "free", "EN")
            .expect("出售成功");

        assert!(reply["price"].as_i64().unwrap() > 0);
        assert_eq!(reply["snapshot"]["hasPet"], false);
        assert!(state.view()["cash"].as_i64().unwrap() > before);
    }

    #[test]
    fn adopting_costs_money_after_sale() {
        let state = SimState::default();
        state.economy.lock().unwrap().has_pet = false;
        let before = state.view()["cash"].as_i64().unwrap();

        let reply = do_adopt_cost(&state, adopt_cost(1800)).expect("引进成功");

        let after = state.view()["cash"].as_i64().unwrap();
        assert!(after < before);
        assert_eq!(reply["snapshot"]["hasPet"], true);
        assert_eq!(reply["spent"], adopt_cost(1800));
    }

    #[test]
    fn protected_species_blocked_without_license() {
        let path = std::env::temp_dir().join(format!(
            "turtlesim-adopt-gate-{}-{}.db",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|value| value.as_nanos())
                .unwrap_or(0)
        ));
        let store = Store::open(&path).expect("打开数据库");
        let state = SimState::default();
        state.economy.lock().unwrap().has_pet = false;
        let before = state.economy.lock().unwrap().cash;

        let error = do_adopt_checked(
            &state,
            &store,
            "cuora_trifasciata",
            9000,
            "CR",
            "prohibited",
        )
        .expect_err("无执照不应允许引进");
        assert!(error.contains("保护物种"));
        assert_eq!(state.economy.lock().unwrap().cash, before);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn base64_roundtrip_for_photo_payloads() {
        let samples: [&[u8]; 5] = [b"", b"a", b"ab", b"abc", &[0, 255, 10, 128, 64]];
        for sample in samples {
            let encoded = base64_encode(sample);
            let decoded = base64_decode(&encoded).expect("解码");
            assert_eq!(decoded, sample);
        }
        assert!(base64_decode("!!!!").is_err());
    }

    #[test]
    fn photo_file_roundtrips_to_data_url() {
        let path = std::env::temp_dir().join(format!(
            "turtlesim-photo-{}-{}.jpg",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|value| value.as_nanos())
                .unwrap_or(0)
        ));
        let bytes = [0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46];
        std::fs::write(&path, bytes).expect("写入临时照片");

        let url = photo_data_url(&path.display().to_string()).expect("生成 data URL");
        assert!(url.starts_with("data:image/jpeg;base64,"));
        let payload = url.split_once(',').expect("payload").1;
        assert_eq!(base64_decode(payload).expect("解码"), bytes);

        let _ = std::fs::remove_file(&path);
    }

    fn temp_store(name: &str) -> (Store, std::path::PathBuf) {
        let path =
            std::env::temp_dir().join(format!("turtlesim-cmd-{name}-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        (Store::open(&path).expect("打开数据库"), path)
    }

    #[test]
    fn hatch_is_deterministic_and_persisted() {
        let (store, path) = temp_store("hatch");
        let first = do_hatch(&store, "mauremys_reevesii", 20261126, 30.0, 62, 82.0).expect("孵化");
        let second = do_hatch(&store, "mauremys_reevesii", 20261126, 30.0, 62, 82.0).expect("孵化");

        assert_eq!(first["code"], second["code"]);
        assert_eq!(first["sex"], second["sex"]);
        assert_eq!(first["quality"]["total"], second["quality"]["total"]);
        assert_eq!(store.list_hatches(10).expect("读取").len(), 2);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn collecting_rejects_species_mismatch() {
        let (store, path) = temp_store("collect");
        let code = RootCode::new("mauremys_reevesii", 7).encode();

        let err = do_collect(&store, &code, "trachemys_scripta").unwrap_err();
        assert!(err.contains("不匹配"));

        let ok = do_collect(&store, &code, "mauremys_reevesii").expect("收藏");
        assert_eq!(ok["code"], code);
        assert_eq!(store.list_hatches(10).expect("读取")[0].source, "import");

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn same_tank_exposes_species_adaptation_gap() {
        let state = SimState::default();
        let grass = state.view()["adaptation"]["total"].as_f64().unwrap();

        state.config.lock().unwrap().species = "centrochelys_sulcata".to_string();
        let sulcata = state.view()["adaptation"]["total"].as_f64().unwrap();

        assert!(grass >= 85.0, "草龟适配度应较高，实际 {grass}");
        assert!(sulcata < grass - 15.0, "同箱不同物种应有明显差异");
        assert_eq!(state.view()["envOk"], false);
    }

    #[test]
    fn offline_settlement_reports_and_persists() {
        let (store, path) = temp_store("offline");
        let state = SimState::default();

        let reply = do_offline(&state, &store, 30).expect("离线结算");

        assert_eq!(reply["report"]["days"], 30);
        assert_eq!(reply["report"]["minutes"], 30 * 24 * 60);
        assert_eq!(reply["snapshot"]["ageMinutes"], 30 * 24 * 60);
        assert!(reply["report"]["hungerDelta"].as_f64().unwrap() < 0.0);

        let saved = store.load().expect("读取存档").expect("应有存档");
        assert_eq!(saved.pet.age_minutes, 30 * 24 * 60);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn hibernation_only_for_temperate_species() {
        let state = SimState::default();
        let view = do_hibernate(&state, true).expect("进入冬眠");
        assert_eq!(view["hibernation"]["active"], true);
        assert!(view["environment"]["coolC"].as_f64().unwrap() <= 9.0);

        let awake = do_hibernate(&state, false).expect("结束冬眠");
        assert_eq!(awake["hibernation"]["active"], false);

        state.config.lock().unwrap().species = "centrochelys_sulcata".to_string();
        assert!(do_hibernate(&state, true).is_err());
    }

    #[test]
    fn switching_tanks_restores_species_devices_and_decor() {
        let (store, path) = temp_store("switch");
        let state = SimState::default();

        // 1 号缸改成沙漠箱并落库
        {
            let mut config = state.config.lock().unwrap();
            config.species = "centrochelys_sulcata".to_string();
            config.kit = "desert".to_string();
            config.devices = Devices::new(3, 0, 2, 3);
            config.decor.push(DecorItem {
                key: "rock".to_string(),
                x: 0.2,
                z: 0.1,
                rot: 0.5,
            });
        }
        let tank = state.current_tank(0);
        store.save_tank(&tank).expect("保存 1 号缸");

        let second = store
            .create_tank("2 号缸", "mauremys_reevesii", "99", "marsh")
            .expect("新建 2 号缸");
        let econ = *state.economy.lock().unwrap();
        state.restore_tank(&second, econ);

        assert_eq!(state.config().kit, "marsh");
        assert_eq!(state.view()["species"], "mauremys_reevesii");
        assert!(state.view()["decor"].as_array().unwrap().is_empty());

        let back = store.tank(tank.id).expect("读取").expect("存在");
        state.restore_tank(&back, econ);
        assert_eq!(state.config().species, "centrochelys_sulcata");
        assert_eq!(state.config().kit, "desert");
        assert_eq!(state.config().devices, Devices::new(3, 0, 2, 3));
        assert_eq!(state.view()["decor"].as_array().unwrap().len(), 1);

        let _ = std::fs::remove_file(&path);
    }
}
