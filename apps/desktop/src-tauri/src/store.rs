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
    // v5: P5 现实养龟手账、现实图鉴、救助档案与保护积分。
    "CREATE TABLE real_pets (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        species_code    TEXT    NOT NULL,
        name            TEXT    NOT NULL,
        acquired_at     TEXT    NOT NULL,
        price_minor     INTEGER NOT NULL DEFAULT 0,
        currency        TEXT    NOT NULL DEFAULT 'CNY',
        source          TEXT    NOT NULL DEFAULT '人工繁育',
        photo_path      TEXT,
        notes           TEXT    NOT NULL DEFAULT '',
        shell_length_mm REAL,
        weight_g        REAL,
        created_at      INTEGER NOT NULL
    );
    CREATE TABLE real_logs (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        pet_id          INTEGER NOT NULL,
        kind            TEXT    NOT NULL,
        note            TEXT    NOT NULL DEFAULT '',
        weight_g        REAL,
        shell_length_mm REAL,
        cost_minor      INTEGER NOT NULL DEFAULT 0,
        logged_at       INTEGER NOT NULL,
        created_at      INTEGER NOT NULL
    );
    CREATE INDEX idx_real_logs_pet ON real_logs(pet_id, logged_at DESC);
    CREATE TABLE real_photos (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        pet_id     INTEGER NOT NULL,
        path       TEXT    NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX idx_real_photos_pet ON real_photos(pet_id, id DESC);
    CREATE TABLE real_species_notes (
        species_code  TEXT PRIMARY KEY,
        status        TEXT NOT NULL,
        note          TEXT NOT NULL DEFAULT '',
        first_kept_at TEXT,
        updated_at    INTEGER NOT NULL
    );
    CREATE TABLE protection (
        id         INTEGER PRIMARY KEY CHECK (id = 1),
        points     INTEGER NOT NULL DEFAULT 0,
        rescues    INTEGER NOT NULL DEFAULT 0,
        treated    INTEGER NOT NULL DEFAULT 0,
        releases   INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO protection (id, points, rescues, treated, releases, updated_at)
    VALUES (1, 0, 0, 0, 0, 0);
    CREATE TABLE rescue_cases (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        species_code TEXT    NOT NULL,
        iucn         TEXT    NOT NULL,
        stage        TEXT    NOT NULL DEFAULT 'intake',
        health       REAL    NOT NULL DEFAULT 40,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL
    );",
    // v6: P5.1 饲养员执照、考试记录与每日科普。
    "CREATE TABLE keeper (
        id           INTEGER PRIMARY KEY CHECK (id = 1),
        license_level INTEGER NOT NULL DEFAULT 0,
        exam_best    INTEGER NOT NULL DEFAULT 0,
        exam_attempts INTEGER NOT NULL DEFAULT 0,
        last_exam_at INTEGER NOT NULL DEFAULT 0,
        updated_at   INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO keeper
        (id, license_level, exam_best, exam_attempts, last_exam_at, updated_at)
    VALUES (1, 0, 0, 0, 0, 0);
    CREATE TABLE daily_tip (
        id         INTEGER PRIMARY KEY CHECK (id = 1),
        day_key    TEXT    NOT NULL DEFAULT '',
        tip_index  INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO daily_tip (id, day_key, tip_index, updated_at) VALUES (1, '', 0, 0);",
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

/// 一只真实饲养的龟。
#[derive(Debug, Clone, PartialEq)]
pub struct RealPet {
    pub id: i64,
    pub species_code: String,
    pub name: String,
    pub acquired_at: String,
    pub price_minor: i64,
    pub currency: String,
    pub source: String,
    pub photo_path: Option<String>,
    pub notes: String,
    pub shell_length_mm: Option<f32>,
    pub weight_g: Option<f32>,
    pub created_at: u64,
}

/// 新增真实龟的入参。
pub struct NewRealPet<'a> {
    pub species_code: &'a str,
    pub name: &'a str,
    pub acquired_at: &'a str,
    pub price_minor: i64,
    pub currency: &'a str,
    pub source: &'a str,
    pub notes: &'a str,
    pub shell_length_mm: Option<f32>,
    pub weight_g: Option<f32>,
}

/// 一条日常记录（投喂 / 换水 / 晒背 / 用药 / 测量 / 备注）。
#[derive(Debug, Clone, PartialEq)]
pub struct RealLog {
    pub id: i64,
    pub pet_id: i64,
    pub kind: String,
    pub note: String,
    pub weight_g: Option<f32>,
    pub shell_length_mm: Option<f32>,
    pub cost_minor: i64,
    pub logged_at: u64,
    pub created_at: u64,
}

pub struct NewRealLog<'a> {
    pub pet_id: i64,
    pub kind: &'a str,
    pub note: &'a str,
    pub weight_g: Option<f32>,
    pub shell_length_mm: Option<f32>,
    pub cost_minor: i64,
    pub logged_at: u64,
}

/// 现实图鉴里某个物种的手记状态：kept / seen / want。
#[derive(Debug, Clone, PartialEq)]
pub struct SpeciesNote {
    pub species_code: String,
    pub status: String,
    pub note: String,
    pub first_kept_at: Option<String>,
    pub updated_at: u64,
}

/// 保护积分与救助统计。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct ProtectionRow {
    pub points: i64,
    pub rescues: i64,
    pub treated: i64,
    pub releases: i64,
    pub updated_at: u64,
}

/// 一条救助档案。stage: intake / treated / released。
#[derive(Debug, Clone, PartialEq)]
pub struct RescueRow {
    pub id: i64,
    pub species_code: String,
    pub iucn: String,
    pub stage: String,
    pub health: f32,
    pub created_at: u64,
    pub updated_at: u64,
}

/// 手账统计：龟数、记录数、照片数与总花费（分）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct RealStats {
    pub pets: i64,
    pub logs: i64,
    pub photos: i64,
    pub spend_minor: i64,
}

/// 饲养员执照与考试记录。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct KeeperRow {
    pub license_level: i64,
    pub exam_best: i64,
    pub exam_attempts: i64,
    pub last_exam_at: u64,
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

    /// 数据目录：存档文件所在目录，照片与导出备份都放在这里。
    pub fn data_dir(&self) -> PathBuf {
        self.path
            .parent()
            .map(|dir| dir.to_path_buf())
            .unwrap_or_else(|| PathBuf::from("."))
    }

    /// 新增一只真实饲养的龟，并在同一事务里把该物种标为「已养」。
    pub fn add_real_pet(&self, pet: &NewRealPet<'_>) -> Result<RealPet, String> {
        let created_at = now_secs()?;
        let mut conn = self.conn.lock().expect("store 锁 poisoned");
        let tx = conn.transaction().map_err(db_err)?;
        tx.execute(
            "INSERT INTO real_pets
                (species_code, name, acquired_at, price_minor, currency, source,
                 notes, shell_length_mm, weight_g, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            rusqlite::params![
                pet.species_code,
                pet.name,
                pet.acquired_at,
                pet.price_minor,
                pet.currency,
                pet.source,
                pet.notes,
                pet.shell_length_mm,
                pet.weight_g,
                created_at as i64,
            ],
        )
        .map_err(db_err)?;
        let id = tx.last_insert_rowid();
        tx.execute(
            "INSERT INTO real_species_notes (species_code, status, note, first_kept_at, updated_at)
             VALUES (?1, 'kept', '', ?2, ?3)
             ON CONFLICT(species_code) DO UPDATE SET
                status = 'kept',
                first_kept_at = COALESCE(real_species_notes.first_kept_at, excluded.first_kept_at),
                updated_at = excluded.updated_at",
            rusqlite::params![pet.species_code, pet.acquired_at, created_at as i64],
        )
        .map_err(db_err)?;
        tx.commit().map_err(db_err)?;

        Ok(RealPet {
            id,
            species_code: pet.species_code.to_string(),
            name: pet.name.to_string(),
            acquired_at: pet.acquired_at.to_string(),
            price_minor: pet.price_minor,
            currency: pet.currency.to_string(),
            source: pet.source.to_string(),
            photo_path: None,
            notes: pet.notes.to_string(),
            shell_length_mm: pet.shell_length_mm,
            weight_g: pet.weight_g,
            created_at,
        })
    }

    /// 全部真实龟，最近录入在前。
    pub fn list_real_pets(&self) -> Result<Vec<RealPet>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let mut stmt = conn
            .prepare(
                "SELECT id, species_code, name, acquired_at, price_minor, currency,
                        source, photo_path, notes, shell_length_mm, weight_g, created_at
                 FROM real_pets ORDER BY id DESC",
            )
            .map_err(db_err)?;
        let rows = stmt
            .query_map([], |row| {
                Ok(RealPet {
                    id: row.get(0)?,
                    species_code: row.get(1)?,
                    name: row.get(2)?,
                    acquired_at: row.get(3)?,
                    price_minor: row.get(4)?,
                    currency: row.get(5)?,
                    source: row.get(6)?,
                    photo_path: row.get(7)?,
                    notes: row.get(8)?,
                    shell_length_mm: row.get(9)?,
                    weight_g: row.get(10)?,
                    created_at: row.get::<_, i64>(11)? as u64,
                })
            })
            .map_err(db_err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db_err)
    }

    /// 更新封面照片路径，并追加一条照片记录。
    pub fn set_real_photo(&self, pet_id: i64, path: &str) -> Result<(), String> {
        let created_at = now_secs()?;
        let mut conn = self.conn.lock().expect("store 锁 poisoned");
        let tx = conn.transaction().map_err(db_err)?;
        let changed = tx
            .execute(
                "UPDATE real_pets SET photo_path = ?1 WHERE id = ?2",
                rusqlite::params![path, pet_id],
            )
            .map_err(db_err)?;
        if changed == 0 {
            return Err("未找到这只龟".to_string());
        }
        tx.execute(
            "INSERT INTO real_photos (pet_id, path, created_at) VALUES (?1, ?2, ?3)",
            rusqlite::params![pet_id, path, created_at as i64],
        )
        .map_err(db_err)?;
        tx.commit().map_err(db_err)
    }

    /// 某只龟的照片，最新在前。
    pub fn list_real_photos(&self, pet_id: i64, limit: u32) -> Result<Vec<String>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let mut stmt = conn
            .prepare(
                "SELECT path FROM real_photos WHERE pet_id = ?1 ORDER BY id DESC LIMIT ?2",
            )
            .map_err(db_err)?;
        let rows = stmt
            .query_map(rusqlite::params![pet_id, limit as i64], |row| row.get(0))
            .map_err(db_err)?;
        rows.collect::<Result<Vec<String>, _>>().map_err(db_err)
    }

    /// 追加一条日常记录。
    pub fn add_real_log(&self, log: &NewRealLog<'_>) -> Result<RealLog, String> {
        let created_at = now_secs()?;
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let exists: bool = conn
            .query_row(
                "SELECT 1 FROM real_pets WHERE id = ?1",
                [log.pet_id],
                |_| Ok(true),
            )
            .optional()
            .map_err(db_err)?
            .unwrap_or(false);
        if !exists {
            return Err("未找到这只龟".to_string());
        }
        conn.execute(
            "INSERT INTO real_logs
                (pet_id, kind, note, weight_g, shell_length_mm, cost_minor, logged_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            rusqlite::params![
                log.pet_id,
                log.kind,
                log.note,
                log.weight_g,
                log.shell_length_mm,
                log.cost_minor,
                log.logged_at as i64,
                created_at as i64,
            ],
        )
        .map_err(db_err)?;

        // 测量记录顺手更新龟的当前体型数据，手账头图保持最新。
        if log.weight_g.is_some() || log.shell_length_mm.is_some() {
            conn.execute(
                "UPDATE real_pets SET
                    weight_g = COALESCE(?1, weight_g),
                    shell_length_mm = COALESCE(?2, shell_length_mm)
                 WHERE id = ?3",
                rusqlite::params![log.weight_g, log.shell_length_mm, log.pet_id],
            )
            .map_err(db_err)?;
        }

        Ok(RealLog {
            id: conn.last_insert_rowid(),
            pet_id: log.pet_id,
            kind: log.kind.to_string(),
            note: log.note.to_string(),
            weight_g: log.weight_g,
            shell_length_mm: log.shell_length_mm,
            cost_minor: log.cost_minor,
            logged_at: log.logged_at,
            created_at,
        })
    }

    /// 某只龟的记录时间线，最新在前；`pet_id == 0` 表示全部。
    pub fn list_real_logs(&self, pet_id: i64, limit: u32) -> Result<Vec<RealLog>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let mut stmt = conn
            .prepare(
                "SELECT id, pet_id, kind, note, weight_g, shell_length_mm, cost_minor,
                        logged_at, created_at
                 FROM real_logs
                 WHERE (?1 = 0 OR pet_id = ?1)
                 ORDER BY logged_at DESC, id DESC LIMIT ?2",
            )
            .map_err(db_err)?;
        let rows = stmt
            .query_map(rusqlite::params![pet_id, limit as i64], |row| {
                Ok(RealLog {
                    id: row.get(0)?,
                    pet_id: row.get(1)?,
                    kind: row.get(2)?,
                    note: row.get(3)?,
                    weight_g: row.get(4)?,
                    shell_length_mm: row.get(5)?,
                    cost_minor: row.get(6)?,
                    logged_at: row.get::<_, i64>(7)? as u64,
                    created_at: row.get::<_, i64>(8)? as u64,
                })
            })
            .map_err(db_err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db_err)
    }

    /// 某只龟的记录数与最近记录时间，供手账列表展示。
    pub fn real_log_summary(&self) -> Result<Vec<(i64, i64, u64)>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let mut stmt = conn
            .prepare(
                "SELECT pet_id, COUNT(*), MAX(logged_at) FROM real_logs GROUP BY pet_id",
            )
            .map_err(db_err)?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, i64>(2)? as u64,
                ))
            })
            .map_err(db_err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db_err)
    }

    /// 写入 / 更新现实图鉴的物种手记。
    pub fn set_species_note(
        &self,
        species_code: &str,
        status: &str,
        note: &str,
    ) -> Result<SpeciesNote, String> {
        if !matches!(status, "kept" | "seen" | "want" | "none") {
            return Err("未知的图鉴状态".to_string());
        }
        let updated_at = now_secs()?;
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.execute(
            "INSERT INTO real_species_notes (species_code, status, note, first_kept_at, updated_at)
             VALUES (?1, ?2, ?3, NULL, ?4)
             ON CONFLICT(species_code) DO UPDATE SET
                status = excluded.status,
                note = excluded.note,
                updated_at = excluded.updated_at",
            rusqlite::params![species_code, status, note, updated_at as i64],
        )
        .map_err(db_err)?;
        conn.query_row(
            "SELECT species_code, status, note, first_kept_at, updated_at
             FROM real_species_notes WHERE species_code = ?1",
            [species_code],
            |row| {
                Ok(SpeciesNote {
                    species_code: row.get(0)?,
                    status: row.get(1)?,
                    note: row.get(2)?,
                    first_kept_at: row.get(3)?,
                    updated_at: row.get::<_, i64>(4)? as u64,
                })
            },
        )
        .map_err(db_err)
    }

    /// 所有物种手记。
    pub fn list_species_notes(&self) -> Result<Vec<SpeciesNote>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let mut stmt = conn
            .prepare(
                "SELECT species_code, status, note, first_kept_at, updated_at
                 FROM real_species_notes ORDER BY updated_at DESC",
            )
            .map_err(db_err)?;
        let rows = stmt
            .query_map([], |row| {
                Ok(SpeciesNote {
                    species_code: row.get(0)?,
                    status: row.get(1)?,
                    note: row.get(2)?,
                    first_kept_at: row.get(3)?,
                    updated_at: row.get::<_, i64>(4)? as u64,
                })
            })
            .map_err(db_err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db_err)
    }

    /// 读取保护积分；首次运行时返回全零。
    pub fn protection(&self) -> Result<ProtectionRow, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.query_row(
            "SELECT points, rescues, treated, releases, updated_at FROM protection WHERE id = 1",
            [],
            |row| {
                Ok(ProtectionRow {
                    points: row.get(0)?,
                    rescues: row.get(1)?,
                    treated: row.get(2)?,
                    releases: row.get(3)?,
                    updated_at: row.get::<_, i64>(4)? as u64,
                })
            },
        )
        .map_err(db_err)
    }

    pub fn save_protection(&self, row: &ProtectionRow) -> Result<(), String> {
        let updated_at = now_secs()?;
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.execute(
            "INSERT INTO protection (id, points, rescues, treated, releases, updated_at)
             VALUES (1, ?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
                points = excluded.points,
                rescues = excluded.rescues,
                treated = excluded.treated,
                releases = excluded.releases,
                updated_at = excluded.updated_at",
            rusqlite::params![
                row.points,
                row.rescues,
                row.treated,
                row.releases,
                updated_at as i64,
            ],
        )
        .map_err(db_err)?;
        Ok(())
    }

    /// 新建救助档案。
    pub fn add_rescue(&self, species_code: &str, iucn: &str) -> Result<RescueRow, String> {
        let created_at = now_secs()?;
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.execute(
            "INSERT INTO rescue_cases (species_code, iucn, stage, health, created_at, updated_at)
             VALUES (?1, ?2, 'intake', 40, ?3, ?3)",
            rusqlite::params![species_code, iucn, created_at as i64],
        )
        .map_err(db_err)?;
        Ok(RescueRow {
            id: conn.last_insert_rowid(),
            species_code: species_code.to_string(),
            iucn: iucn.to_string(),
            stage: "intake".to_string(),
            health: 40.0,
            created_at,
            updated_at: created_at,
        })
    }

    pub fn rescue(&self, id: i64) -> Result<Option<RescueRow>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.query_row(
            "SELECT id, species_code, iucn, stage, health, created_at, updated_at
             FROM rescue_cases WHERE id = ?1",
            [id],
            read_rescue,
        )
        .optional()
        .map_err(db_err)
    }

    /// 救助档案列表；`active_only` 为真时只看未放归的。
    pub fn list_rescues(&self, active_only: bool) -> Result<Vec<RescueRow>, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let sql = if active_only {
            "SELECT id, species_code, iucn, stage, health, created_at, updated_at
             FROM rescue_cases WHERE stage != 'released' ORDER BY id DESC"
        } else {
            "SELECT id, species_code, iucn, stage, health, created_at, updated_at
             FROM rescue_cases ORDER BY id DESC LIMIT 20"
        };
        let mut stmt = conn.prepare(sql).map_err(db_err)?;
        let rows = stmt.query_map([], read_rescue).map_err(db_err)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(db_err)
    }

    /// 更新救助档案的阶段与健康度。
    pub fn update_rescue(&self, id: i64, stage: &str, health: f32) -> Result<RescueRow, String> {
        let updated_at = now_secs()?;
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let changed = conn
            .execute(
                "UPDATE rescue_cases SET stage = ?1, health = ?2, updated_at = ?3 WHERE id = ?4",
                rusqlite::params![stage, health, updated_at as i64, id],
            )
            .map_err(db_err)?;
        if changed == 0 {
            return Err("未找到这条救助档案".to_string());
        }
        conn.query_row(
            "SELECT id, species_code, iucn, stage, health, created_at, updated_at
             FROM rescue_cases WHERE id = ?1",
            [id],
            read_rescue,
        )
        .map_err(db_err)
    }

    /// 手账总览统计。
    pub fn real_stats(&self) -> Result<RealStats, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        let pets = count(&conn, "SELECT COUNT(*) FROM real_pets")?;
        let logs = count(&conn, "SELECT COUNT(*) FROM real_logs")?;
        let photos = count(&conn, "SELECT COUNT(*) FROM real_photos")?;
        let spend_minor = conn
            .query_row(
                "SELECT COALESCE(SUM(price_minor), 0) FROM real_pets WHERE currency = 'CNY'",
                [],
                |row| row.get::<_, i64>(0),
            )
            .map_err(db_err)?;
        Ok(RealStats {
            pets,
            logs,
            photos,
            spend_minor,
        })
    }

    /// 饲养员执照记录。
    pub fn keeper(&self) -> Result<KeeperRow, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.query_row(
            "SELECT license_level, exam_best, exam_attempts, last_exam_at
             FROM keeper WHERE id = 1",
            [],
            |row| {
                Ok(KeeperRow {
                    license_level: row.get(0)?,
                    exam_best: row.get(1)?,
                    exam_attempts: row.get(2)?,
                    last_exam_at: row.get::<_, i64>(3)? as u64,
                })
            },
        )
        .map_err(db_err)
    }

    pub fn save_keeper(&self, row: &KeeperRow) -> Result<(), String> {
        let updated_at = now_secs()?;
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.execute(
            "INSERT INTO keeper
                (id, license_level, exam_best, exam_attempts, last_exam_at, updated_at)
             VALUES (1, ?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET
                license_level = excluded.license_level,
                exam_best = excluded.exam_best,
                exam_attempts = excluded.exam_attempts,
                last_exam_at = excluded.last_exam_at,
                updated_at = excluded.updated_at",
            rusqlite::params![
                row.license_level,
                row.exam_best,
                row.exam_attempts,
                row.last_exam_at as i64,
                updated_at as i64,
            ],
        )
        .map_err(db_err)?;
        Ok(())
    }

    /// 每日科普状态：上次展示的日期键与条目下标。
    pub fn tip_state(&self) -> Result<(String, i64), String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.query_row(
            "SELECT day_key, tip_index FROM daily_tip WHERE id = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(db_err)
    }

    pub fn save_tip(&self, day_key: &str, tip_index: i64) -> Result<(), String> {
        let updated_at = now_secs()?;
        let conn = self.conn.lock().expect("store 锁 poisoned");
        conn.execute(
            "INSERT INTO daily_tip (id, day_key, tip_index, updated_at)
             VALUES (1, ?1, ?2, ?3)
             ON CONFLICT(id) DO UPDATE SET
                day_key = excluded.day_key,
                tip_index = excluded.tip_index,
                updated_at = excluded.updated_at",
            rusqlite::params![day_key, tip_index, updated_at as i64],
        )
        .map_err(db_err)?;
        Ok(())
    }

    pub fn hatch_count(&self) -> Result<i64, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        count(&conn, "SELECT COUNT(*) FROM hatch_record")
    }

    pub fn real_log_count(&self) -> Result<i64, String> {
        let conn = self.conn.lock().expect("store 锁 poisoned");
        count(&conn, "SELECT COUNT(*) FROM real_logs")
    }
}

fn count(conn: &Connection, sql: &str) -> Result<i64, String> {
    conn.query_row(sql, [], |row| row.get(0)).map_err(db_err)
}

fn read_rescue(row: &rusqlite::Row<'_>) -> rusqlite::Result<RescueRow> {
    Ok(RescueRow {
        id: row.get(0)?,
        species_code: row.get(1)?,
        iucn: row.get(2)?,
        stage: row.get(3)?,
        health: row.get(4)?,
        created_at: row.get::<_, i64>(5)? as u64,
        updated_at: row.get::<_, i64>(6)? as u64,
    })
}

fn now_secs() -> Result<u64, String> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_secs())
        .map_err(|err| err.to_string())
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

    #[test]
    fn real_journal_roundtrip() {
        let path = temp_path("real-journal");
        let store = Store::open(&path).expect("打开数据库");

        let pet = store
            .add_real_pet(&NewRealPet {
                species_code: "cuora_flavomarginata",
                name: "小缘",
                acquired_at: "2025-04-12",
                price_minor: 68000,
                currency: "CNY",
                source: "人工繁育",
                notes: "来自本地繁育者",
                shell_length_mm: Some(78.0),
                weight_g: Some(96.5),
            })
            .expect("录入真实龟");
        assert!(pet.id > 0);
        assert_eq!(pet.name, "小缘");

        let log = store
            .add_real_log(&NewRealLog {
                pet_id: pet.id,
                kind: "measure",
                note: "第一次称重",
                weight_g: Some(98.2),
                shell_length_mm: Some(79.0),
                cost_minor: 0,
                logged_at: 1_760_000_000,
            })
            .expect("写入记录");
        assert_eq!(log.pet_id, pet.id);

        let pets = store.list_real_pets().expect("列出真实龟");
        assert_eq!(pets.len(), 1);
        assert!((pets[0].weight_g.unwrap() - 98.2).abs() < f32::EPSILON);

        let logs = store.list_real_logs(pet.id, 50).expect("时间线");
        assert_eq!(logs.len(), 1);
        assert_eq!(logs[0].note, "第一次称重");

        let summary = store.real_log_summary().expect("统计");
        assert_eq!(summary[0].0, pet.id);
        assert_eq!(summary[0].1, 1);

        // 首次录入自动标记为「已养」
        let notes = store.list_species_notes().expect("图鉴手记");
        assert_eq!(notes.len(), 1);
        assert_eq!(notes[0].status, "kept");
        assert_eq!(notes[0].first_kept_at.as_deref(), Some("2025-04-12"));

        store
            .set_real_photo(pet.id, "photos/pet-1-1.jpg")
            .expect("写照片");
        assert_eq!(
            store.list_real_photos(pet.id, 5).expect("照片列表"),
            vec!["photos/pet-1-1.jpg".to_string()]
        );

        let stats = store.real_stats().expect("总览");
        assert_eq!(stats.pets, 1);
        assert_eq!(stats.logs, 1);
        assert_eq!(stats.photos, 1);
        assert_eq!(stats.spend_minor, 68000);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn species_note_upserts_without_clearing_first_kept() {
        let path = temp_path("species-note");
        let store = Store::open(&path).expect("打开数据库");

        store
            .set_species_note("mauremys_reevesii", "want", "想养一只")
            .expect("写入想养");
        let note = store
            .set_species_note("mauremys_reevesii", "kept", "已经养上了")
            .expect("改为已养");
        assert_eq!(note.status, "kept");
        assert_eq!(note.first_kept_at, None);

        store
            .add_real_pet(&NewRealPet {
                species_code: "mauremys_reevesii",
                name: "阿草",
                acquired_at: "2026-01-08",
                price_minor: 12000,
                currency: "CNY",
                source: "人工繁育",
                notes: "",
                shell_length_mm: None,
                weight_g: None,
            })
            .expect("录入");

        let kept = store
            .list_species_notes()
            .expect("读取")
            .into_iter()
            .find(|item| item.species_code == "mauremys_reevesii")
            .expect("应有手记");
        assert_eq!(kept.status, "kept");
        assert_eq!(kept.first_kept_at.as_deref(), Some("2026-01-08"));
        assert_eq!(kept.note, "已经养上了");

        assert!(store.set_species_note("x", "unknown", "").is_err());

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn protection_and_rescue_flow_persist() {
        let path = temp_path("protection");
        let store = Store::open(&path).expect("打开数据库");

        let initial = store.protection().expect("初始积分");
        assert_eq!(initial.points, 0);

        let case = store
            .add_rescue("cuora_trifasciata", "CR")
            .expect("接收救助");
        assert_eq!(case.stage, "intake");
        assert!((case.health - 40.0).abs() < f32::EPSILON);

        let treated = store
            .update_rescue(case.id, "treated", 82.0)
            .expect("更新档案");
        assert_eq!(treated.stage, "treated");

        let released = store
            .update_rescue(case.id, "released", 100.0)
            .expect("放归");
        assert_eq!(released.stage, "released");

        assert_eq!(store.list_rescues(true).expect("活跃档案").len(), 0);
        assert_eq!(store.list_rescues(false).expect("全部档案").len(), 1);

        store
            .save_protection(&ProtectionRow {
                points: 120,
                rescues: 1,
                treated: 1,
                releases: 1,
                updated_at: 0,
            })
            .expect("写保护积分");
        let saved = store.protection().expect("读取保护积分");
        assert_eq!(saved.points, 120);
        assert_eq!(saved.releases, 1);
        assert!(saved.updated_at > 0);

        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn keeper_license_and_daily_tip_persist() {
        let path = temp_path("keeper");
        let store = Store::open(&path).expect("打开数据库");

        let initial = store.keeper().expect("初始执照");
        assert_eq!(initial.license_level, 0);
        assert_eq!(initial.exam_attempts, 0);

        store
            .save_keeper(&KeeperRow {
                license_level: 2,
                exam_best: 92,
                exam_attempts: 3,
                last_exam_at: 1_760_000_000,
            })
            .expect("保存执照");
        let saved = store.keeper().expect("读取执照");
        assert_eq!(saved.license_level, 2);
        assert_eq!(saved.exam_best, 92);

        let (day, index) = store.tip_state().expect("科普状态");
        assert_eq!(day, "");
        assert_eq!(index, 0);
        store.save_tip("20301", 7).expect("保存科普");
        let (day, index) = store.tip_state().expect("科普状态");
        assert_eq!(day, "20301");
        assert_eq!(index, 7);

        assert_eq!(store.hatch_count().expect("孵化数"), 0);
        assert_eq!(store.real_log_count().expect("手账记录数"), 0);

        let _ = std::fs::remove_file(&path);
    }
}
