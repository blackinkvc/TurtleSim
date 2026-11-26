//! 本地存档：SQLite + 版本化迁移。
//!
//! 存档只保存纯数据，模拟内核本身依然无 IO、无系统时间。

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension};
use sim_core::{Environment, Pet};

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
];

pub struct Saved {
    pub pet: Pet,
    pub env: Environment,
    pub updated_at: u64,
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

    /// 写入唯一存档位，返回更新时间（Unix 秒）。
    pub fn save(&self, pet: &Pet, env: &Environment) -> Result<u64, String> {
        let updated_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|err| err.to_string())?
            .as_secs();

        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.execute(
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
                        updated_at: row.get::<_, i64>(10)? as u64,
                    })
                },
            )
            .optional()
            .map_err(db_err)?;

        Ok(saved)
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

        store.save(&pet, &env).expect("写入存档");
        let loaded = store.load().expect("读取存档").expect("应有存档");

        assert!((loaded.pet.hunger - 55.5).abs() < f32::EPSILON);
        assert!((loaded.pet.weight_g - 202.4).abs() < f32::EPSILON);
        assert_eq!(loaded.pet.age_minutes, 321);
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
}
