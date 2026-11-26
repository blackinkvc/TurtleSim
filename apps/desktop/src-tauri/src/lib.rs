use std::sync::Mutex;

use sim_core::{derive_genome, environment_ok, feed, tick, Environment, FoodKind, Pet, RootCode};

/// 桌面端运行时状态：一只龟 + 一套环境参数。
#[derive(Default)]
struct SimState {
    pet: Mutex<Pet>,
    env: Mutex<Environment>,
}

impl SimState {
    fn view(&self) -> serde_json::Value {
        let pet = self.pet.lock().expect("pet 锁 poisoned");
        let env = self.env.lock().expect("env 锁 poisoned");
        let snapshot = pet.snapshot(&env);
        serde_json::json!({
            "hunger": snapshot.hunger,
            "health": snapshot.health,
            "growth": snapshot.growth,
            "stress": snapshot.stress,
            "weightG": snapshot.weight_g,
            "ageMinutes": snapshot.age_minutes,
            "envOk": snapshot.env_ok,
            "status": snapshot.status,
        })
    }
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

/// 投喂一次，返回是否吃下与提示文案，并附带最新快照。
#[tauri::command]
fn sim_feed(food: String, state: tauri::State<'_, SimState>) -> serde_json::Value {
    do_feed(&state, &food)
}

/// 推进模拟时间（分钟）。前端每 5 秒调用一次，传入 5。
#[tauri::command]
fn sim_tick(minutes: u32, state: tauri::State<'_, SimState>) -> serde_json::Value {
    do_tick(&state, minutes)
}

fn do_feed(state: &SimState, food: &str) -> serde_json::Value {
    let kind = FoodKind::parse(food.trim());
    let mut pet = state.pet.lock().expect("pet 锁 poisoned");
    let result = feed(&mut pet, kind);
    drop(pet);

    serde_json::json!({
        "accepted": result.accepted,
        "message": result.message,
        "snapshot": state.view(),
    })
}

fn do_tick(state: &SimState, minutes: u32) -> serde_json::Value {
    let env = *state.env.lock().expect("env 锁 poisoned");
    {
        let mut pet = state.pet.lock().expect("pet 锁 poisoned");
        tick(&mut pet, &env, minutes.min(10_000));
    }
    state.view()
}

/// 环境是否满足舒适区间，供 UI 提示。
#[tauri::command]
fn sim_environment_ok(state: tauri::State<'_, SimState>) -> bool {
    let env = state.env.lock().expect("env 锁 poisoned");
    environment_ok(&env)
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
    }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(SimState::default())
        .invoke_handler(tauri::generate_handler![
            sim_version,
            sim_snapshot,
            sim_feed,
            sim_tick,
            sim_environment_ok,
            preview_root_code
        ])
        .run(tauri::generate_context!())
        .expect("TurtleSim 启动失败");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn number(view: &serde_json::Value, key: &str) -> f64 {
        view[key].as_f64().expect("字段应为数字")
    }

    #[test]
    fn default_state_is_healthy() {
        let state = SimState::default();
        let view = state.view();
        assert_eq!(view["envOk"], true);
        assert!(number(&view, "health") > 90.0);
        assert!(number(&view, "hunger") > 60.0);
    }

    #[test]
    fn feeding_raises_hunger_and_weight() {
        let state = SimState::default();
        let before = state.view();
        let reply = do_feed(&state, "insect");
        let after = reply["snapshot"].clone();

        assert_eq!(reply["accepted"], true);
        assert!(number(&after, "hunger") > number(&before, "hunger"));
        assert!(number(&after, "weightG") > number(&before, "weightG"));
    }

    #[test]
    fn feeding_refuses_when_full() {
        let state = SimState::default();
        state.pet.lock().unwrap().hunger = 98.0;
        let reply = do_feed(&state, "leafy");

        assert_eq!(reply["accepted"], false);
        assert!(reply["message"].as_str().unwrap().contains("饱"));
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
}
