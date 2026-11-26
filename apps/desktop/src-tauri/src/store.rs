//! 本地存档：SQLite + 版本化迁移。
//!
//! 存档只保存纯数据，模拟内核本身依然无 IO、无系统时间。

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension};
use sim_core::{Devices, Economy, Environment, Pet};

/// 迁移脚本列表：索引 i 对应从版本 i 升到 i+1。新增迁移只往后追加，不改旧脚本。
const MIGRATIONS: &[&str] = &[
    // v1: 单只龟的存档位（id 恒为 1，后续多龟再扩展为多行）。
    "CREATE TABLE pet_state (
        id          INTEGER PRIMARY KEY CHECK (id = 1),
        hunger      REAL    NOT NULL,
        health      REAL    NOT NULL,
        growth      REAL    NOT NULL,
        stress      REAL    NOT NULL,
        weight_g    REAL    NOT NULL,
        age_minutes INTEGER NOT NULL,
        hot_c       REAL    NOT NULL,
        cool_c      REAL    NOT NULL,
        humidity    REAL    NOT NULL,
        uvb         REAL    NOT NULL,
        updated_at  INTEGER NOT NULL
    );",
    // v2: P2 经济状态（货币、口碑、冰柜、库存与成品）。
    "CREATE TABLE economy (
        id            INTEGER PRIMARY KEY CHECK (id = 1),
        cash          INTEGER NOT NULL,
        reputation    REAL    NOT NULL,
        day           INTEGER NOT NULL,
        sales         INTEGER NOT NULL,
        leafy         INTEGER NOT NULL,
        insect        INTEGER NOT NULL,
        pellet        INTEGER NOT NULL,
        leaf_plate    INTEGER NOT NULL,
        insect_mix    INTEGER NOT NULL,
        balanced      INTEGER NOT NULL,
        freezer_level INTEGER NOT NULL,
        has_pet       INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
    );",
    // v3: P3 孵化档案与本地代码收藏。
    "CREATE TABLE hatch_record (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        root_code  TEXT    NOT NULL,
        species    TEXT    NOT NULL,
        sex        TEXT    NOT NULL,
        quality    REAL    NOT NULL,
        rarity     TEXT    NOT NULL,
        source     TEXT    NOT NULL DEFAULT 'hatch',
        temp_c     REAL    NOT NULL,
        days       INTEGER NOT NULL,
        humidity   REAL    NOT NULL,
        created_at INTEGER NOT NULL
    );",
    // v4: P4 多生态箱存档（每箱独立宠物、环境、设备与装饰布局）。
    "CREATE TABLE tank (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        name         TEXT    NOT NULL,
        species      TEXT    NOT NULL,
        seed         TEXT    NOT NULL,
        kit          TEXT    NOT NULL,
        hunger       REAL    NOT NULL,
        health       REAL    NOT NULL,
        growth       REAL    NOT NULL,
        stress       REAL    NOT NULL,
        weight_g     REAL    NOT NULL,
        age_minutes  INTEGER NOT NULL,
        hot_c        REAL    NOT NULL,
        cool_c       REAL    NOT NULL,
        humidity     REAL    NOT NULL,
        uvb          REAL    NOT NULL,
        heater       INTEGER NOT NULL,
        mister       INTEGER NOT NULL,
        lamp         INTEGER NOT NULL,
        filter       INTEGER NOT NULL,
        decor        TEXT    NOT NULL DEFAULT '[]',
        cold_minutes INTEGER NOT NULL DEFAULT 0,
        updated_at   INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO tank
        (id, name, species, seed, kit, hunger, health, growth, stress,
         weight_g, age_minutes, hot_c, cool_c, humidity, uvb,
         heater, mister, lamp, filter, decor, cold_minutes, updated_at)
    VALUES (1, '1 号缸', 'mauremys_reevesii', '20261126', 'aquatic',
            70.0, 96.0, 12.0, 8.0, 180.0, 0, 30.0, 24.0, 70.0, 3.0,
            1, 1, 1, 1, '[]', 0, 0);
    UPDATE tank SET
        hunger      = COALESCE((SELECT hunger FROM pet_state WHERE id = 1), hunger),
        health      = COALESCE((SELECT health FROM pet_state WHERE id = 1), health),
        growth      = COALESCE((SELECT growth FROM pet_state WHERE id = 1), growth),
        stress      = COALESCE((SELECT stress FROM pet_state WHERE id = 1), stress),
        weight_g    = COALESCE((SELECT weight_g FROM pet_state WHERE id = 1), weight_g),
        age_minutes = COALESCE((SELECT age_minutes FROM pet_state WHERE id = 1), age_minutes),
        hot_c       = COALESCE((SELECT hot_c FROM pet_state WHERE id = 1), hot_c),
        cool_c      = COALESCE((SELECT cool_c FROM pet_state WHERE id = 1), cool_c),
        humidity    = COALESCE((SELECT humidity FROM pet_state WHERE id = 1), humidity),
        uvb         = COALESCE((SELECT uvb FROM pet_state WHERE id = 1), uvb),
        updated_at  = COALESCE((SELECT updated_at FROM pet_state WHERE id = 1), updated_at)
    WHERE id = 1;
    CREATE TABLE active_tank (
        id      INTEGER PRIMARY KEY CHECK (id = 1),
        tank_id INTEGER NOT NULL
    );
    INSERT INTO active_tank (id, tank_id) VALUES (1, 1);",
];

pub struct Saved {
    pub pet: Pet,
    pub env: Environment,
    pub economy: Economy,
    pub devices: Devices,
    pub tank_id: i64,
    pub name: String,
    pub species: String,
    pub seed: String,
    pub kit: String,
    pub decor: String,
    pub cold_minutes: u32,
    pub updated_at: u64,
}

/// 一个生态箱的完整存档行。
#[derive(Debug, Clone, PartialEq)]
pub struct TankRow {
    pub id: i64,
    pub name: String,
    pub species: String,
    pub seed: String,
    pub kit: String,
    pub pet: Pet,
    pub env: Environment,
    pub devices: Devices,
    pub decor: String,
    pub cold_minutes: u32,
    pub updated_at: u64,
}

impl TankRow {
    /// 新建箱位的默认值：空箱状态由经济系统的 has_pet 控制，这里先给健康幼体参数。
    fn fresh(name: &str, species: &str, seed: &str, kit: &str) -> Self {
        Self {
            id: 0,
            name: name.to_string(),
            species: species.to_string(),
            seed: seed.to_string(),
            kit: kit.to_string(),
            pet: Pet::default(),
            env: Environment::default(),
            devices: Devices::default(),
            decor: "[]".to_string(),
            cold_minutes: 0,
            updated_at: 0,
        }
    }
}

/// 一条孵化 / 收藏记录。
#[derive(Debug, Clone, PartialEq)]
pub struct HatchRow {
    pub id: i64,
    pub root_code: String,
    pub species: String,
    pub sex: String,
    pub quality: f32,
    pub rarity: String,
    pub source: String,
    pub temp_c: f32,
    pub days: u32,
    pub humidity: f32,
    pub created_at: u64,
}

/// 新增记录的入参；时间戳由本层写入。
pub struct NewHatch<'a> {
    pub root_code: &'a str,
    pub species: &'a str,
    pub sex: &'a str,
    pub quality: f32,
    pub rarity: &'a str,
    pub source: &'a str,
    pub temp_c: f32,
    pub days: u32,
    pub humidity: f32,
}

pub struct Store {
    conn: Mutex<Connection>,
    path: PathBuf,
}

impl Store {
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let path = path.as_ref().to_path_buf();
        let conn = Connection::open(&path).map_err(db_err)?;
        conn.pragma_update(None, "journal_mode", "WAL")
            .map_err(db_err)?;
        Self::migrate(&conn)?;
        Ok(Self {
            conn: Mutex::new(conn),
            path,
        })
    }

    /// 迁移骨架：按 `user_version` 逐条执行，保证旧存档可平滑升级。
    fn migrate(conn: &Connection) -> Result<(), String> {
        let mut version: i64 = conn
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .map_err(db_err)?;

        while (version as usize) < MIGRATIONS.len() {
            let sql = MIGRATIONS[version as usize];
            let tx = conn.unchecked_transaction().map_err(db_err)?;
            tx.execute_batch(sql).map_err(db_err)?;
            version += 1;
            tx.pragma_update(None, "user_version", version)
                .map_err(db_err)?;
            tx.commit().map_err(db_err)?;
        }

        Ok(())
    }

    pub fn schema_version(&self) -> i64 {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap_or(0)
    }

    pub fn path(&self) -> String {
        self.path.display().to_string()
    }

    /// 写入唯一存档位（pet_state + economy 同事务），返回更新时间（Unix 秒）。
    pub fn save(&self, pet: &Pet, env: &Environment, econ: &Economy) -> Result<u64, String> {
        let updated_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|err| err.to_string())?
            .as_secs();

        let mut conn = self.conn.lock().expect("store 锁 poisoned");
        let tx = conn.transaction().map_err(db_err)?;
        tx.execute(
            "INSERT INTO pet_state
                (id, hunger, health, growth, stress, weight_g, age_minutes,
                 hot_c, cool_c, humidity, uvb, updated_at)
             VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
             ON CONFLICT(id) DO UPDATE SET
                hunger = excluded.hunger,
                health = excluded.health,
                growth = excluded.growth,
                stress = excluded.stress,
                weight_g = excluded.weight_g,
                age_minutes = excluded.age_minutes,
                hot_c = excluded.hot_c,
                cool_c = excluded.cool_c,
                humidity = excluded.humidity,
                uvb = excluded.uvb,
                updated_at = excluded.updated_at",
            rusqlite::params![
                pet.hunger,
                pet.health,
                pet.growth,
                pet.stress,
                pet.weight_g,
                pet.age_minutes as i64,
                env.hot_c,
                env.cool_c,
                env.humidity,
                env.uvb,
                updated_at as i64,
            ],
        )
        .map_err(db_err)?;

        tx.execute(
            "INSERT INTO economy
                (id, cash, reputation, day, sales, leafy, insect, pellet,
                 leaf_plate, insect_mix, balanced, freezer_level, has_pet, updated_at)
             VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
             ON CONFLICT(id) DO UPDATE SET
                cash = excluded.cash,
                reputation = excluded.reputation,
                day = excluded.day,
                sales = excluded.sales,
                leafy = excluded.leafy,
                insect = excluded.insect,
                pellet = excluded.pellet,
                leaf_plate = excluded.leaf_plate,
                insect_mix = excluded.insect_mix,
                balanced = excluded.balanced,
                freezer_level = excluded.freezer_level,
                has_pet = excluded.has_pet,
                updated_at = excluded.updated_at",
            rusqlite::params![
                econ.cash,
                econ.reputation,
                econ.day as i64,
                econ.sales as i64,
                econ.stock.leafy as i64,
                econ.stock.insect as i64,
                econ.stock.pellet as i64,
                econ.prepared[0] as i64,
                econ.prepared[1] as i64,
                econ.prepared[2] as i64,
                econ.freezer_level as i64,
                i64::from(econ.has_pet),
                updated_at as i64,
            ],
        )
        .map_err(db_err)?;

        tx.execute(
            "UPDATE tank SET
                hunger = ?1, health = ?2, growth = ?3, stress = ?4, weight_g = ?5,
                age_minutes = ?6, hot_c = ?7, cool_c = ?8, humidity = ?9, uvb = ?10,
                updated_at = ?11
             WHERE id = (SELECT tank_id FROM active_tank WHERE id = 1)",
            rusqlite::params![
                pet.hunger,
                pet.health,
                pet.growth,
                pet.stress,
                pet.weight_g,
                pet.age_minutes as i64,
                env.hot_c,
                env.cool_c,
                env.humidity,
                env.uvb,
                updated_at as i64,
            ],
        )
        .map_err(db_err)?;

        tx.commit().map_err(db_err)?;
        Ok(updated_at)
    }

    /// 读取当前活跃生态箱；`updated_at == 0` 视为「从未存档」。
    pub fn load(&self) -> Result<Option<Saved>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let tank = conn
            .query_row(
                "SELECT t.id, t.name, t.species, t.seed, t.kit,
                        t.hunger, t.health, t.growth, t.stress, t.weight_g, t.age_minutes,
                        t.hot_c, t.cool_c, t.humidity, t.uvb,
                        t.heater, t.mister, t.lamp, t.filter, t.decor, t.cold_minutes,
                        t.updated_at
                 FROM tank t JOIN active_tank a ON a.tank_id = t.id
                 WHERE a.id = 1",
                [],
                read_tank,
            )
            .optional()
            .map_err(db_err)?;

        let Some(tank) = tank else {
            return Ok(None);
        };
        if tank.updated_at == 0 {
            return Ok(None);
        }

        let economy = conn
            .query_row(
                "SELECT cash, reputation, day, sales, leafy, insect, pellet,
                        leaf_plate, insect_mix, balanced, freezer_level, has_pet
                 FROM economy WHERE id = 1",
                [],
                |row| {
                    Ok(Economy {
                        cash: row.get(0)?,
                        reputation: row.get(1)?,
                        day: row.get::<_, i64>(2)? as u32,
                        sales: row.get::<_, i64>(3)? as u32,
                        stock: sim_core::Stock::new(
                            row.get::<_, i64>(4)? as u32,
                            row.get::<_, i64>(5)? as u32,
                            row.get::<_, i64>(6)? as u32,
                        ),
                        prepared: [
                            row.get::<_, i64>(7)? as u32,
                            row.get::<_, i64>(8)? as u32,
                            row.get::<_, i64>(9)? as u32,
                        ],
                        freezer_level: row.get::<_, i64>(10)? as u8,
                        has_pet: row.get::<_, i64>(11)? != 0,
                    })
                },
            )
            .optional()
            .map_err(db_err)?
            .unwrap_or_default();

        Ok(Some(Saved {
            pet: tank.pet,
            env: tank.env,
            economy,
            devices: tank.devices,
            tank_id: tank.id,
            name: tank.name,
            species: tank.species,
            seed: tank.seed,
            kit: tank.kit,
            decor: tank.decor,
            cold_minutes: tank.cold_minutes,
            updated_at: tank.updated_at,
        }))
    }

    /// 全部生态箱，按创建顺序排列。
    pub fn tanks(&self) -> Result<Vec<TankRow>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let mut stmt = conn
            .prepare(
                "SELECT id, name, species, seed, kit,
                        hunger, health, growth, stress, weight_g, age_minutes,
                        hot_c, cool_c, humidity, uvb,
                        heater, mister, lamp, filter, decor, cold_minutes, updated_at
                 FROM tank ORDER BY id ASC",
            )
            .map_err(db_err)?;
        let rows = stmt.query_map([], read_tank).map_err(db_err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db_err)
    }

    pub fn tank(&self, id: i64) -> Result<Option<TankRow>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.query_row(
            "SELECT id, name, species, seed, kit,
                    hunger, health, growth, stress, weight_g, age_minutes,
                    hot_c, cool_c, humidity, uvb,
                    heater, mister, lamp, filter, decor, cold_minutes, updated_at
             FROM tank WHERE id = ?1",
            [id],
            read_tank,
        )
        .optional()
        .map_err(db_err)
    }

    pub fn active_tank_id(&self) -> Result<i64, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.query_row("SELECT tank_id FROM active_tank WHERE id = 1", [], |row| {
            row.get(0)
        })
        .map_err(db_err)
    }

    pub fn set_active(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.execute("UPDATE active_tank SET tank_id = ?1 WHERE id = 1", [id])
            .map_err(db_err)?;
        Ok(())
    }

    /// 写入（或新建）一个生态箱，返回更新时间。
    pub fn save_tank(&self, tank: &TankRow) -> Result<(i64, u64), String> {
        let updated_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|err| err.to_string())?
            .as_secs();
        let conn = self.conn.lock().expect("store 锁 poisoned");

        let id = if tank.id == 0 {
            conn.execute(
                "INSERT INTO tank
                    (name, species, seed, kit, hunger, health, growth, stress, weight_g,
                     age_minutes, hot_c, cool_c, humidity, uvb,
                     heater, mister, lamp, filter, decor, cold_minutes, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                         ?15, ?16, ?17, ?18, ?19, ?20, ?21)",
                rusqlite::params![
                    tank.name,
                    tank.species,
                    tank.seed,
                    tank.kit,
                    tank.pet.hunger,
                    tank.pet.health,
                    tank.pet.growth,
                    tank.pet.stress,
                    tank.pet.weight_g,
                    tank.pet.age_minutes as i64,
                    tank.env.hot_c,
                    tank.env.cool_c,
                    tank.env.humidity,
                    tank.env.uvb,
                    i64::from(tank.devices.heater),
                    i64::from(tank.devices.mister),
                    i64::from(tank.devices.lamp),
                    i64::from(tank.devices.filter),
                    tank.decor,
                    tank.cold_minutes as i64,
                    updated_at as i64,
                ],
            )
            .map_err(db_err)?;
            conn.last_insert_rowid()
        } else {
            conn.execute(
                "UPDATE tank SET
                    name = ?1, species = ?2, seed = ?3, kit = ?4,
                    hunger = ?5, health = ?6, growth = ?7, stress = ?8, weight_g = ?9,
                    age_minutes = ?10, hot_c = ?11, cool_c = ?12, humidity = ?13, uvb = ?14,
                    heater = ?15, mister = ?16, lamp = ?17, filter = ?18,
                    decor = ?19, cold_minutes = ?20, updated_at = ?21
                 WHERE id = ?22",
                rusqlite::params![
                    tank.name,
                    tank.species,
                    tank.seed,
                    tank.kit,
                    tank.pet.hunger,
                    tank.pet.health,
                    tank.pet.growth,
                    tank.pet.stress,
                    tank.pet.weight_g,
                    tank.pet.age_minutes as i64,
                    tank.env.hot_c,
                    tank.env.cool_c,
                    tank.env.humidity,
                    tank.env.uvb,
                    i64::from(tank.devices.heater),
                    i64::from(tank.devices.mister),
                    i64::from(tank.devices.lamp),
                    i64::from(tank.devices.filter),
                    tank.decor,
                    tank.cold_minutes as i64,
                    updated_at as i64,
                    tank.id,
                ],
            )
            .map_err(db_err)?;
            tank.id
        };

        Ok((id, updated_at))
    }

    /// 新建一个生态箱并切换为活跃箱，返回新行。
    pub fn create_tank(
        &self,
        name: &str,
        species: &str,
        seed: &str,
        kit: &str,
    ) -> Result<TankRow, String> {
        let mut row = TankRow::fresh(name, species, seed, kit);
        let (id, updated_at) = self.save_tank(&row)?;
        row.id = id;
        row.updated_at = updated_at;
        self.set_active(id)?;
        Ok(row)
    }

    /// 追加一条孵化 / 导入记录并返回落库后的完整行。
    pub fn add_hatch(&self, record: &NewHatch<'_>) -> Result<HatchRow, String> {
        let created_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|err| err.to_string())?
            .as_secs();
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.execute(
            "INSERT INTO hatch_record
                (root_code, species, sex, quality, rarity, source, temp_c, days, humidity, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            rusqlite::params![
                record.root_code,
                record.species,
                record.sex,
                record.quality,
                record.rarity,
                record.source,
                record.temp_c,
                record.days as i64,
                record.humidity,
                created_at as i64,
            ],
        )
        .map_err(db_err)?;

        Ok(HatchRow {
            id: conn.last_insert_rowid(),
            root_code: record.root_code.to_string(),
            species: record.species.to_string(),
            sex: record.sex.to_string(),
            quality: record.quality,
            rarity: record.rarity.to_string(),
            source: record.source.to_string(),
            temp_c: record.temp_c,
            days: record.days,
            humidity: record.humidity,
            created_at,
        })
    }

    /// 最近 limit 条记录，新记录在前。
    pub fn list_hatches(&self, limit: u32) -> Result<Vec<HatchRow>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let mut stmt = conn
            .prepare(
                "SELECT id, root_code, species, sex, quality, rarity, source,
                        temp_c, days, humidity, created_at
                 FROM hatch_record ORDER BY id DESC LIMIT ?1",
            )
            .map_err(db_err)?;
        let rows = stmt
            .query_map([limit as i64], |row| {
                Ok(HatchRow {
                    id: row.get(0)?,
                    root_code: row.get(1)?,
                    species: row.get(2)?,
                    sex: row.get(3)?,
                    quality: row.get(4)?,
                    rarity: row.get(5)?,
                    source: row.get(6)?,
                    temp_c: row.get(7)?,
                    days: row.get::<_, i64>(8)? as u32,
                    humidity: row.get(9)?,
                    created_at: row.get::<_, i64>(10)? as u64,
                })
            })
            .map_err(db_err)?;

        rows.collect::<Result<Vec<_>, _>>().map_err(db_err)
    }
}

fn read_tank(row: &rusqlite::Row<'_>) -> rusqlite::Result<TankRow> {
    Ok(TankRow {
        id: row.get(0)?,
        name: row.get(1)?,
        species: row.get(2)?,
        seed: row.get(3)?,
        kit: row.get(4)?,
        pet: Pet {
            hunger: row.get(5)?,
            health: row.get(6)?,
            growth: row.get(7)?,
            stress: row.get(8)?,
            weight_g: row.get(9)?,
            age_minutes: row.get::<_, i64>(10)? as u64,
        },
        env: Environment {
            hot_c: row.get(11)?,
            cool_c: row.get(12)?,
            humidity: row.get(13)?,
            uvb: row.get(14)?,
        },
        devices: Devices::new(
            row.get::<_, i64>(15)? as u8,
            row.get::<_, i64>(16)? as u8,
            row.get::<_, i64>(17)? as u8,
            row.get::<_, i64>(18)? as u8,
        ),
        decor: row.get(19)?,
        cold_minutes: row.get::<_, i64>(20)? as u32,
        updated_at: row.get::<_, i64>(21)? as u64,
    })
}

fn db_err(err: rusqlite::Error) -> String {
    format!("存档读写失败：{err}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("turtlesim-test-{name}-{}.db", std::process::id()))
    }

    #[test]
    fn empty_store_loads_nothing() {
        let path = temp_path("empty");
        let store = Store::open(&path).expect("打开数据库");
        assert!(store.load().expect("读取存档").is_none());
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn save_then_load_roundtrip() {
        let path = temp_path("roundtrip");
        let store = Store::open(&path).expect("打开数据库");

        let pet = Pet {
            hunger: 55.5,
            weight_g: 202.4,
            age_minutes: 321,
            ..Pet::default()
        };
        let env = Environment::default();
        let econ = Economy {
            cash: 777,
            reputation: 63.5,
            freezer_level: 2,
            stock: sim_core::Stock::new(3, 0, 0),
            prepared: [0, 0, 2],
            ..Economy::default()
        };

        store.save(&pet, &env, &econ).expect("写入存档");
        let loaded = store.load().expect("读取存档").expect("应有存档");

        assert!((loaded.pet.hunger - 55.5).abs() < f32::EPSILON);
        assert!((loaded.pet.weight_g - 202.4).abs() < f32::EPSILON);
        assert_eq!(loaded.pet.age_minutes, 321);
        assert_eq!(loaded.economy.cash, 777);
        assert!((loaded.economy.reputation - 63.5).abs() < f32::EPSILON);
        assert_eq!(loaded.economy.stock.leafy, 3);
        assert_eq!(loaded.economy.prepared[2], 2);
        assert_eq!(loaded.economy.freezer_level, 2);
        assert!(loaded.updated_at > 0);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn migration_sets_schema_version() {
        let path = temp_path("migrate");
        let store = Store::open(&path).expect("打开数据库");
        assert_eq!(store.schema_version(), MIGRATIONS.len() as i64);

        // 二次打开不应重复执行迁移
        drop(store);
        let reopened = Store::open(&path).expect("再次打开数据库");
        assert_eq!(reopened.schema_version(), MIGRATIONS.len() as i64);

        let _ = std::fs::remove_file(&path);
    }

    /// 老存档（只有 v1 的 pet_state）升级到 v2 后，龟的数据保留、经济取默认值。
    #[test]
    fn v1_database_upgrades_to_v2() {
        let path = temp_path("upgrade");
        {
            let conn = Connection::open(&path).expect("建库");
            conn.execute_batch(MIGRATIONS[0]).expect("执行 v1");
            conn.pragma_update(None, "user_version", 1).expect("写版本");
            conn.execute(
                "INSERT INTO pet_state
                    (id, hunger, health, growth, stress, weight_g, age_minutes,
                     hot_c, cool_c, humidity, uvb, updated_at)
                 VALUES (1, 44.0, 88.0, 20.0, 5.0, 210.0, 900, 30.0, 24.0, 70.0, 3.0, 1)",
                [],
            )
            .expect("写入 v1 存档");
        }

        let store = Store::open(&path).expect("升级打开");
        assert_eq!(store.schema_version(), MIGRATIONS.len() as i64);

        let loaded = store.load().expect("读取").expect("应有存档");
        assert_eq!(loaded.pet.age_minutes, 900);
        assert_eq!(loaded.economy.cash, sim_core::economy::START_CASH);
        assert!(loaded.economy.has_pet);

        // 升级后可以正常写入经济数据
        store
            .save(&loaded.pet, &loaded.env, &loaded.economy)
            .expect("写入");

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn migration_seeds_default_tank() {
        let path = temp_path("tank-default");
        let store = Store::open(&path).expect("打开数据库");
        let tanks = store.tanks().expect("读取箱位");
        assert_eq!(tanks.len(), 1);
        assert_eq!(tanks[0].name, "1 号缸");
        assert_eq!(tanks[0].species, "mauremys_reevesii");
        assert_eq!(tanks[0].kit, "aquatic");
        assert_eq!(store.active_tank_id().expect("活跃箱"), 1);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn multiple_tanks_keep_independent_state() {
        let path = temp_path("tank-multi");
        let store = Store::open(&path).expect("打开数据库");

        let mut first = store.tanks().expect("读取")[0].clone();
        first.pet.hunger = 42.0;
        first.devices = Devices::new(3, 0, 2, 1);
        first.decor = r#"[{"key":"rock","x":0.2,"z":0.1,"rot":0}]"#.to_string();
        let (_, at) = store.save_tank(&first).expect("保存 1 号缸");
        assert!(at > 0);

        let second = store
            .create_tank("2 号缸", "centrochelys_sulcata", "77", "desert")
            .expect("新建 2 号缸");
        assert_eq!(store.active_tank_id().expect("活跃箱"), second.id);

        let mut loaded = store.tank(second.id).expect("读取").expect("存在");
        loaded.pet.hunger = 88.0;
        loaded.env.humidity = 35.0;
        store.save_tank(&loaded).expect("保存 2 号缸");

        let rows = store.tanks().expect("列全部箱位");
        assert_eq!(rows.len(), 2);
        assert!((rows[0].pet.hunger - 42.0).abs() < f32::EPSILON);
        assert_eq!(rows[0].devices, Devices::new(3, 0, 2, 1));
        assert!(rows[0].decor.contains("rock"));
        assert!((rows[1].pet.hunger - 88.0).abs() < f32::EPSILON);
        assert!((rows[1].env.humidity - 35.0).abs() < f32::EPSILON);

        // 切回 1 号缸后，存档读取到的应是 1 号缸的数据
        store.set_active(rows[0].id).expect("切换");
        let saved = store.load().expect("读取").expect("应有存档");
        assert!((saved.pet.hunger - 42.0).abs() < f32::EPSILON);
        assert_eq!(saved.kit, "aquatic");

        let _ = std::fs::remove_file(&path);
    }

    /// v3 存档升级到 v4：旧的 pet_state 自动变成 1 号缸，装备与装饰取默认值。
    #[test]
    fn v3_database_upgrades_to_multi_tank() {
        let path = temp_path("upgrade-v4");
        {
            let conn = Connection::open(&path).expect("建库");
            for sql in &MIGRATIONS[..3] {
                conn.execute_batch(sql).expect("执行旧迁移");
            }
            conn.pragma_update(None, "user_version", 3).expect("写版本");
            conn.execute(
                "INSERT INTO pet_state
                    (id, hunger, health, growth, stress, weight_g, age_minutes,
                     hot_c, cool_c, humidity, uvb, updated_at)
                 VALUES (1, 33.0, 80.0, 25.0, 12.0, 240.0, 5000, 29.0, 23.0, 72.0, 3.0, 1700000000)",
                [],
            )
            .expect("写入 v3 存档");
        }

        let store = Store::open(&path).expect("升级打开");
        assert_eq!(store.schema_version(), MIGRATIONS.len() as i64);

        let saved = store.load().expect("读取").expect("升级后应有存档");
        assert!((saved.pet.hunger - 33.0).abs() < f32::EPSILON);
        assert_eq!(saved.pet.age_minutes, 5000);
        assert_eq!(saved.tank_id, 1);
        assert_eq!(saved.devices, Devices::default());
        assert_eq!(saved.decor, "[]");

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn hatch_records_roundtrip() {
        let path = temp_path("hatch");
        let store = Store::open(&path).expect("打开数据库");

        let row = store
            .add_hatch(&NewHatch {
                root_code: "TS1-TEST0-TEST0-TEST0-TEST0",
                species: "mauremys_reevesii",
                sex: "female",
                quality: 78.4,
                rarity: "rare",
                source: "hatch",
                temp_c: 30.0,
                days: 60,
                humidity: 80.0,
            })
            .expect("写入孵化记录");
        assert_eq!(row.id, 1);
        assert!(row.created_at > 0);

        let list = store.list_hatches(10).expect("读取孵化记录");
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].root_code, row.root_code);
        assert_eq!(list[0].sex, "female");
        assert_eq!(list[0].days, 60);
        assert!((list[0].quality - 78.4).abs() < f32::EPSILON);

        let _ = std::fs::remove_file(&path);
    }
}
