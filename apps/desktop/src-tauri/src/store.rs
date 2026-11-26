//! 本地存档：SQLite + 版本化迁移。
//!
//! 存档只保存纯数据，模拟内核本身依然无 IO、无系统时间。

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension};
use sim_core::{Economy, Environment, Pet};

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
];

pub struct Saved {
    pub pet: Pet,
    pub env: Environment,
    pub economy: Economy,
    pub updated_at: u64,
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

        tx.commit().map_err(db_err)?;
        Ok(updated_at)
    }

    pub fn load(&self) -> Result<Option<Saved>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let saved = conn
            .query_row(
                "SELECT hunger, health, growth, stress, weight_g, age_minutes,
                        hot_c, cool_c, humidity, uvb, updated_at
                 FROM pet_state WHERE id = 1",
                [],
                |row| {
                    Ok(Saved {
                        pet: Pet {
                            hunger: row.get(0)?,
                            health: row.get(1)?,
                            growth: row.get(2)?,
                            stress: row.get(3)?,
                            weight_g: row.get(4)?,
                            age_minutes: row.get::<_, i64>(5)? as u64,
                        },
                        env: Environment {
                            hot_c: row.get(6)?,
                            cool_c: row.get(7)?,
                            humidity: row.get(8)?,
                            uvb: row.get(9)?,
                        },
                        economy: Economy::default(),
                        updated_at: row.get::<_, i64>(10)? as u64,
                    })
                },
            )
            .optional()
            .map_err(db_err)?;

        let Some(mut saved) = saved else {
            return Ok(None);
        };

        saved.economy = conn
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

        Ok(Some(saved))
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
