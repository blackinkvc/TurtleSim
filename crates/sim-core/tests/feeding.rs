//! 喂养循环的确定性测试。

use sim_core::{environment_ok, feed, tick, Environment, FoodKind, Pet};

#[test]
fn feeding_raises_hunger_and_weight() {
    let mut pet = Pet::default();
    let before = pet.hunger;
    let weight = pet.weight_g;

    let result = feed(&mut pet, FoodKind::Leafy);

    assert!(result.accepted);
    assert!(pet.hunger > before);
    assert!(pet.weight_g > weight);
}

#[test]
fn refuses_when_full() {
    let mut pet = Pet {
        hunger: 95.0,
        ..Pet::default()
    };
    let result = feed(&mut pet, FoodKind::Insect);
    assert!(!result.accepted);
}

#[test]
fn hunger_decays_over_time() {
    let mut pet = Pet::default();
    let env = Environment::default();
    let before = pet.hunger;
    tick(&mut pet, &env, 120);
    assert!(pet.hunger < before);
    assert_eq!(pet.age_minutes, 120);
}

#[test]
fn bad_environment_costs_health() {
    let mut pet = Pet::default();
    let env = Environment {
        hot_c: 18.0,
        ..Environment::default()
    };
    assert!(!environment_ok(&env));

    let before = pet.health;
    tick(&mut pet, &env, 60);
    assert!(pet.health < before);
    assert!(pet.stress > 8.0);
}

#[test]
fn tick_is_deterministic() {
    let env = Environment::default();
    let mut a = Pet::default();
    let mut b = Pet::default();
    tick(&mut a, &env, 240);
    tick(&mut b, &env, 240);
    assert_eq!(a, b);
}

#[test]
fn values_stay_in_bounds() {
    let env = Environment::default();
    let mut pet = Pet::default();
    tick(&mut pet, &env, 20_000);
    let snapshot = pet.snapshot(&env);
    for value in [
        snapshot.hunger,
        snapshot.health,
        snapshot.growth,
        snapshot.stress,
    ] {
        assert!((0.0..=100.0).contains(&value), "越界值: {value}");
    }
}
