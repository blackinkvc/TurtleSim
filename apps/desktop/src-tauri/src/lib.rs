mod store;

use std::sync::Mutex;

use sim_core::{
    adopt_cost, appraise, derive_genome, environment_ok, hatch, inspect, quality_of, rarity_of,
    recipe_cost, tick, Economy, Environment, Genome, HatchOutcome, Incubation, Ingredient,
    InspectLevel, Pet, Recipe, RootCode, RECIPES,
};
use store::{NewHatch, Store};
use tauri::Manager;

/// 桌面端运行时状态：一只龟 + 一套环境参数 + 经济状态。
struct SimState {
    pet: Mutex<Pet>,
    env: Mutex<Environment>,
    economy: Mutex<Economy>,
}

impl Default for SimState {
    fn default() -> Self {
        Self {
            pet: Mutex::new(Pet::default()),
            env: Mutex::new(Environment::default()),
            economy: Mutex::new(Economy::default()),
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

    fn restore(&self, pet: Pet, env: Environment, economy: Economy) {
        *self.pet.lock().expect("pet 锁 poisoned") = pet;
        *self.env.lock().expect("env 锁 poisoned") = env;
        *self.economy.lock().expect("economy 锁 poisoned") = economy;
    }

    fn view(&self) -> serde_json::Value {
        let (pet, env) = self.pair();
        let snapshot = pet.snapshot(&env);
        let econ = *self.economy.lock().expect("economy 锁 poisoned");
        serde_json::json!({
            "hunger": snapshot.hunger,
            "health": snapshot.health,
            "growth": snapshot.growth,
            "stress": snapshot.stress,
            "weightG": snapshot.weight_g,
            "ageMinutes": snapshot.age_minutes,
            "envOk": snapshot.env_ok,
            "status": if econ.has_pet { snapshot.status } else { "生态箱空置，等待引进新龟" },
            "hasPet": econ.has_pet,
            "cash": econ.cash,
            "reputation": round1(econ.reputation),
            "day": econ.day,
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
    let has_pet = state.economy.lock().expect("economy 锁 poisoned").has_pet;

    if has_pet {
        let mut pet = state.pet.lock().expect("pet 锁 poisoned");
        tick(&mut pet, &env, minutes.min(10_000));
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

    serde_json::json!({
        "price": appraisal.price,
        "reputationGain": round1(appraisal.reputation_gain),
        "sellable": appraisal.sellable,
        "reason": appraisal.reason,
        "adoptCost": adopt_cost(species_value),
    })
}

/// 出售当前龟：按估价入账、结算口碑，并清空箱位等待引进。
#[tauri::command]
fn sim_sell(
    species: String,
    seed: u64,
    species_value: i64,
    trade_policy: String,
    state: tauri::State<'_, SimState>,
) -> Result<serde_json::Value, String> {
    do_sell(&state, &species, seed, species_value, &trade_policy)
}

fn do_sell(
    state: &SimState,
    species: &str,
    seed: u64,
    species_value: i64,
    trade_policy: &str,
) -> Result<serde_json::Value, String> {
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

/// 引进一只新幼体：扣金币、重置状态，并开始新一局成长。
#[tauri::command]
fn sim_adopt(
    species_value: i64,
    state: tauri::State<'_, SimState>,
) -> Result<serde_json::Value, String> {
    do_adopt(&state, species_value)
}

fn do_adopt(state: &SimState, species_value: i64) -> Result<serde_json::Value, String> {
    let mut econ = state.economy.lock().expect("economy 锁 poisoned");
    let receipt = econ.adopt(species_value)?;
    drop(econ);

    *state.pet.lock().expect("pet 锁 poisoned") = Pet::default();
    Ok(receipt_reply(state, receipt))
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

/// 写入本地 SQLite 存档。
#[tauri::command]
fn sim_save(
    state: tauri::State<'_, SimState>,
    store: tauri::State<'_, Store>,
) -> Result<serde_json::Value, String> {
    let (pet, env) = state.pair();
    let econ = *state.economy.lock().expect("economy 锁 poisoned");
    let updated_at = store.save(&pet, &env, &econ)?;
    Ok(serde_json::json!({
        "saved": true,
        "updatedAt": updated_at,
        "path": store.path(),
    }))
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

    state.restore(saved.pet, saved.env, saved.economy);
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
            preview_root_code,
            sim_hatch,
            sim_hatches,
            sim_inspect,
            sim_decode_code,
            sim_collect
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

        let reply = do_sell(&state, "mauremys_reevesii", 20261126, 1800, "free").expect("出售成功");

        assert!(reply["price"].as_i64().unwrap() > 0);
        assert_eq!(reply["snapshot"]["hasPet"], false);
        assert!(state.view()["cash"].as_i64().unwrap() > before);
    }

    #[test]
    fn adopting_costs_money_after_sale() {
        let state = SimState::default();
        state.economy.lock().unwrap().has_pet = false;
        let before = state.view()["cash"].as_i64().unwrap();

        let reply = do_adopt(&state, 1800).expect("引进成功");

        let after = state.view()["cash"].as_i64().unwrap();
        assert!(after < before);
        assert_eq!(reply["snapshot"]["hasPet"], true);
        assert_eq!(reply["spent"], adopt_cost(1800));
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
}
