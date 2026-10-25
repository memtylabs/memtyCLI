//! Temporal Value Ledger for NexorAI SmartMemory.
//! Provides sub-millisecond SQLite storage and hybrid retrieval.

use rusqlite::{params, Connection, Result as SqlResult};
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Sensitivity {
    PUBLIC,
    INTERNAL,
    CONFIDENTIAL,
    SECRET,
}

impl Sensitivity {
    pub fn as_str(&self) -> &'static str {
        match self {
            Sensitivity::PUBLIC => "PUBLIC",
            Sensitivity::INTERNAL => "INTERNAL",
            Sensitivity::CONFIDENTIAL => "CONFIDENTIAL",
            Sensitivity::SECRET => "SECRET",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.to_uppercase().as_str() {
            "SECRET" => Sensitivity::SECRET,
            "CONFIDENTIAL" => Sensitivity::CONFIDENTIAL,
            "INTERNAL" => Sensitivity::INTERNAL,
            _ => Sensitivity::PUBLIC,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum VerificationState {
    USER_CONFIRMED,
    MODEL_EXTRACTED,
    UNVERIFIED,
}

impl VerificationState {
    pub fn as_str(&self) -> &'static str {
        match self {
            VerificationState::USER_CONFIRMED => "USER_CONFIRMED",
            VerificationState::MODEL_EXTRACTED => "MODEL_EXTRACTED",
            VerificationState::UNVERIFIED => "UNVERIFIED",
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.to_uppercase().as_str() {
            "USER_CONFIRMED" => VerificationState::USER_CONFIRMED,
            "MODEL_EXTRACTED" => VerificationState::MODEL_EXTRACTED,
            _ => VerificationState::UNVERIFIED,
        }
    }

    pub fn weight(&self) -> f64 {
        match self {
            VerificationState::USER_CONFIRMED => 1.25,
            VerificationState::MODEL_EXTRACTED => 0.85,
            VerificationState::UNVERIFIED => 0.50,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemorySlot {
    pub id: i64,
    pub user_id: String,
    pub namespace: String,
    pub slot: String,
    pub value: String,
    pub confidence: f64,
    pub verification_state: VerificationState,
    pub sensitivity: Sensitivity,
    pub version: i64,
    pub is_tombstone: bool,
    pub source_hash: String,
    pub citations: Vec<String>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RetrievedMemory {
    pub slot: MemorySlot,
    pub relevance: f64,
}

pub struct MemoryLedger {
    conn: Connection,
    user_id: String,
}

impl MemoryLedger {
    pub fn open<P: AsRef<Path>>(path: P, user_id: &str) -> SqlResult<Self> {
        let conn = Connection::open(path)?;
        let ledger = Self {
            conn,
            user_id: user_id.to_string(),
        };
        ledger.migrate()?;
        Ok(ledger)
    }

    pub fn open_in_memory(user_id: &str) -> SqlResult<Self> {
        let conn = Connection::open_in_memory()?;
        let ledger = Self {
            conn,
            user_id: user_id.to_string(),
        };
        ledger.migrate()?;
        Ok(ledger)
    }

    fn migrate(&self) -> SqlResult<()> {
        self.conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS memory_slots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                namespace TEXT NOT NULL,
                slot TEXT NOT NULL,
                value TEXT NOT NULL,
                confidence REAL NOT NULL DEFAULT 1.0,
                verification_state TEXT NOT NULL DEFAULT 'UNVERIFIED',
                sensitivity TEXT NOT NULL DEFAULT 'PUBLIC',
                version INTEGER NOT NULL DEFAULT 1,
                is_tombstone INTEGER NOT NULL DEFAULT 0,
                source_hash TEXT NOT NULL DEFAULT '',
                citations TEXT NOT NULL DEFAULT '[]',
                updated_at INTEGER NOT NULL
            );

            CREATE UNIQUE INDEX IF NOT EXISTS idx_user_ns_slot ON memory_slots(user_id, namespace, slot);
            CREATE INDEX IF NOT EXISTS idx_user_ns ON memory_slots(user_id, namespace);
            CREATE INDEX IF NOT EXISTS idx_sensitivity ON memory_slots(sensitivity);

            CREATE TABLE IF NOT EXISTS router_telemetry (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                namespace TEXT NOT NULL,
                model TEXT NOT NULL,
                success_count INTEGER NOT NULL DEFAULT 0,
                penalties INTEGER NOT NULL DEFAULT 0,
                last_used INTEGER NOT NULL
            );
            ",
        )?;
        Ok(())
    }

    pub fn record(
        &self,
        namespace: &str,
        slot: &str,
        value: &str,
        confidence: f64,
        verification_state: VerificationState,
        sensitivity: Sensitivity,
        citations: &[String],
    ) -> SqlResult<i64> {
        let now = chrono::Utc::now().timestamp_millis();
        let citations_json = serde_json::to_string(citations).unwrap_or_else(|_| "[]".to_string());
        let source_hash = format!("{:x}", sha2::Sha256::digest(value.as_bytes()));

        // Check if exists for version bump
        let existing_version: Option<i64> = self
            .conn
            .query_row(
                "SELECT version FROM memory_slots WHERE user_id = ?1 AND namespace = ?2 AND slot = ?3",
                params![self.user_id, namespace, slot],
                |row| row.get(0),
            )
            .ok();

        let new_version = existing_version.map(|v| v + 1).unwrap_or(1);

        self.conn.execute(
            "INSERT INTO memory_slots (
                user_id, namespace, slot, value, confidence, verification_state,
                sensitivity, version, is_tombstone, source_hash, citations, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, ?10, ?11)
            ON CONFLICT(user_id, namespace, slot) DO UPDATE SET
                value = excluded.value,
                confidence = excluded.confidence,
                verification_state = excluded.verification_state,
                sensitivity = excluded.sensitivity,
                version = excluded.version,
                is_tombstone = 0,
                source_hash = excluded.source_hash,
                citations = excluded.citations,
                updated_at = excluded.updated_at",
            params![
                self.user_id,
                namespace,
                slot,
                value,
                confidence,
                verification_state.as_str(),
                sensitivity.as_str(),
                new_version,
                source_hash,
                citations_json,
                now
            ],
        )?;

        Ok(self.conn.last_insert_rowid())
    }

    pub fn tombstone(&self, namespace: &str, slot: &str) -> SqlResult<bool> {
        let now = chrono::Utc::now().timestamp_millis();
        let affected = self.conn.execute(
            "UPDATE memory_slots SET is_tombstone = 1, updated_at = ?3 WHERE user_id = ?1 AND namespace = ?2 AND slot = ?4",
            params![self.user_id, namespace, now, slot],
        )?;
        Ok(affected > 0)
    }

    pub fn list(&self, namespace_filter: Option<&str>) -> SqlResult<Vec<MemorySlot>> {
        let mut sql = "SELECT id, user_id, namespace, slot, value, confidence, verification_state, sensitivity, version, is_tombstone, source_hash, citations, updated_at FROM memory_slots WHERE user_id = ?1 AND is_tombstone = 0".to_string();
        if namespace_filter.is_some() {
            sql.push_str(" AND namespace LIKE ?2");
        }
        sql.push_str(" ORDER BY updated_at DESC");

        let mut stmt = self.conn.prepare(&sql)?;
        let rows = if let Some(ns) = namespace_filter {
            let pattern = format!("{}%", ns);
            stmt.query_map(params![self.user_id, pattern], Self::map_row)?
        } else {
            stmt.query_map(params![self.user_id], Self::map_row)?
        };

        let mut slots = Vec::new();
        for r in rows {
            slots.push(r?);
        }
        Ok(slots)
    }

    pub fn query_hybrid(&self, query: &str, limit: usize) -> SqlResult<Vec<RetrievedMemory>> {
        let tokens: Vec<String> = query
            .to_lowercase()
            .split_whitespace()
            .filter(|w| w.len() > 2)
            .map(|s| s.to_string())
            .collect();

        let all = self.list(None)?;
        let mut scored: Vec<RetrievedMemory> = all
            .into_iter()
            .map(|slot| {
                let target = format!("{} {} {}", slot.namespace, slot.slot, slot.value).to_lowercase();
                let mut matches = 0;
                for t in &tokens {
                    if target.contains(t) {
                        matches += 1;
                    }
                }
                let token_score = if tokens.is_empty() {
                    0.5
                } else {
                    matches as f64 / tokens.len() as f64
                };
                let final_score = (token_score * 0.7) + (slot.confidence * 0.3);
                RetrievedMemory {
                    slot,
                    relevance: final_score,
                }
            })
            .filter(|rm| rm.relevance > 0.15)
            .collect();

        scored.sort_by(|a, b| b.relevance.partial_cmp(&a.relevance).unwrap());
        scored.truncate(limit);
        Ok(scored)
    }

    fn map_row(row: &rusqlite::Row) -> SqlResult<MemorySlot> {
        let citations_raw: String = row.get(11)?;
        let citations: Vec<String> = serde_json::from_str(&citations_raw).unwrap_or_default();
        let ver_str: String = row.get(6)?;
        let sens_str: String = row.get(7)?;

        Ok(MemorySlot {
            id: row.get(0)?,
            user_id: row.get(1)?,
            namespace: row.get(2)?,
            slot: row.get(3)?,
            value: row.get(4)?,
            confidence: row.get(5)?,
            verification_state: VerificationState::from_str_lossy(&ver_str),
            sensitivity: Sensitivity::from_str_lossy(&sens_str),
            version: row.get(8)?,
            is_tombstone: row.get::<_, i64>(9)? != 0,
            source_hash: row.get(10)?,
            citations,
            updated_at: row.get(12)?,
        })
    }
}
