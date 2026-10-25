"""
Temporal Value Ledger for NexorAI SmartMemory.
Maintains canonical (user_id, namespace, slot) keys with version history, confidence,
verification_state, sensitivity tiers, and hybrid retrieval.
"""

import os
import json
import sqlite3
import hashlib
import time
from enum import Enum
from pathlib import Path
from typing import List, Dict, Any, Optional

try:
    from nexorai._nexor_core import PyMemoryLedger
    _HAS_RUST_CORE = True
except ImportError:
    PyMemoryLedger = None
    _HAS_RUST_CORE = False


class Sensitivity(str, Enum):
    PUBLIC = "PUBLIC"
    INTERNAL = "INTERNAL"
    CONFIDENTIAL = "CONFIDENTIAL"
    SECRET = "SECRET"


class VerificationState(str, Enum):
    USER_CONFIRMED = "USER_CONFIRMED"
    MODEL_EXTRACTED = "MODEL_EXTRACTED"
    UNVERIFIED = "UNVERIFIED"

    @property
    def weight(self) -> float:
        if self == VerificationState.USER_CONFIRMED:
            return 1.25
        elif self == VerificationState.MODEL_EXTRACTED:
            return 0.85
        return 0.50


class MemorySlot:
    def __init__(
        self,
        id: int,
        user_id: str,
        namespace: str,
        slot: str,
        value: str,
        confidence: float = 1.0,
        verification_state: str = "UNVERIFIED",
        sensitivity: str = "PUBLIC",
        version: int = 1,
        is_tombstone: bool = False,
        source_hash: str = "",
        citations: Optional[List[str]] = None,
        updated_at: Optional[int] = None,
    ):
        self.id = id
        self.user_id = user_id
        self.namespace = namespace
        self.slot = slot
        self.value = value
        self.confidence = float(confidence)
        self.verification_state = VerificationState(verification_state) if isinstance(verification_state, str) else verification_state
        self.sensitivity = Sensitivity(sensitivity) if isinstance(sensitivity, str) else sensitivity
        self.version = int(version)
        self.is_tombstone = bool(is_tombstone)
        self.source_hash = source_hash or hashlib.sha256(value.encode("utf-8")).hexdigest()
        self.citations = citations or []
        self.updated_at = updated_at or int(time.time() * 1000)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "user_id": self.user_id,
            "namespace": self.namespace,
            "slot": self.slot,
            "value": self.value,
            "confidence": self.confidence,
            "verification_state": self.verification_state.value,
            "sensitivity": self.sensitivity.value,
            "version": self.version,
            "is_tombstone": self.is_tombstone,
            "source_hash": self.source_hash,
            "citations": self.citations,
            "updated_at": self.updated_at,
        }


class MemoryLedger:
    """
    Temporal Value Ledger.
    Backed by SQLite and accelerated by Rust core when compiled wheels are present.
    """

    def __init__(self, db_path: Optional[str] = None, user_id: str = "local"):
        self.user_id = user_id
        if db_path is None or db_path == "~/.nexor/memory.sqlite3":
            home = Path.home() / ".nexor"
            home.mkdir(parents=True, exist_ok=True)
            self.db_path = str(home / "memory.sqlite3")
        else:
            self.db_path = os.path.expanduser(db_path)

        self._rust_engine = None
        if _HAS_RUST_CORE:
            try:
                self._rust_engine = PyMemoryLedger(self.db_path, self.user_id)
            except Exception:
                self._rust_engine = None

        self._init_sqlite()

    def _init_sqlite(self):
        with sqlite3.connect(self.db_path) as conn:
            conn.execute("PRAGMA journal_mode = WAL;")
            conn.execute("PRAGMA synchronous = NORMAL;")
            conn.execute("""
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
                )
            """)
            conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_user_ns_slot ON memory_slots(user_id, namespace, slot);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_user_ns ON memory_slots(user_id, namespace);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_sensitivity ON memory_slots(sensitivity);")
            conn.execute("""
                CREATE TABLE IF NOT EXISTS router_telemetry (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    namespace TEXT NOT NULL,
                    model TEXT NOT NULL,
                    success_count INTEGER NOT NULL DEFAULT 0,
                    penalties INTEGER NOT NULL DEFAULT 0,
                    last_used INTEGER NOT NULL
                )
            """)
            conn.commit()

    def record(
        self,
        namespace: str,
        slot: str,
        value: str,
        confidence: float = 1.0,
        verification_state: str = "UNVERIFIED",
        sensitivity: str = "PUBLIC",
        citations: Optional[List[str]] = None,
    ) -> int:
        """Records or updates a canonical memory slot with temporal versioning."""
        if self._rust_engine:
            try:
                return self._rust_engine.record(namespace, slot, value, confidence, verification_state, sensitivity)
            except Exception:
                pass

        now = int(time.time() * 1000)
        citations_json = json.dumps(citations or [])
        source_hash = hashlib.sha256(value.encode("utf-8")).hexdigest()

        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT version FROM memory_slots WHERE user_id = ? AND namespace = ? AND slot = ?",
                (self.user_id, namespace, slot)
            )
            row = cursor.fetchone()
            new_version = (row[0] + 1) if row else 1

            cursor.execute("""
                INSERT INTO memory_slots (
                    user_id, namespace, slot, value, confidence, verification_state,
                    sensitivity, version, is_tombstone, source_hash, citations, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
                ON CONFLICT(user_id, namespace, slot) DO UPDATE SET
                    value = excluded.value,
                    confidence = excluded.confidence,
                    verification_state = excluded.verification_state,
                    sensitivity = excluded.sensitivity,
                    version = excluded.version,
                    is_tombstone = 0,
                    source_hash = excluded.source_hash,
                    citations = excluded.citations,
                    updated_at = excluded.updated_at
            """, (
                self.user_id, namespace, slot, value, float(confidence),
                str(verification_state), str(sensitivity), new_version,
                source_hash, citations_json, now
            ))
            conn.commit()
            return cursor.lastrowid

    def list(self, namespace_filter: Optional[str] = None) -> List[MemorySlot]:
        """Lists active non-tombstone memory slots."""
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            if namespace_filter:
                cursor.execute(
                    "SELECT id, user_id, namespace, slot, value, confidence, verification_state, sensitivity, version, is_tombstone, source_hash, citations, updated_at FROM memory_slots WHERE user_id = ? AND is_tombstone = 0 AND namespace LIKE ? ORDER BY updated_at DESC",
                    (self.user_id, f"{namespace_filter}%")
                )
            else:
                cursor.execute(
                    "SELECT id, user_id, namespace, slot, value, confidence, verification_state, sensitivity, version, is_tombstone, source_hash, citations, updated_at FROM memory_slots WHERE user_id = ? AND is_tombstone = 0 ORDER BY updated_at DESC",
                    (self.user_id,)
                )

            slots = []
            for row in cursor.fetchall():
                citations = json.loads(row[11]) if row[11] else []
                slots.append(MemorySlot(
                    id=row[0],
                    user_id=row[1],
                    namespace=row[2],
                    slot=row[3],
                    value=row[4],
                    confidence=row[5],
                    verification_state=row[6],
                    sensitivity=row[7],
                    version=row[8],
                    is_tombstone=bool(row[9]),
                    source_hash=row[10],
                    citations=citations,
                    updated_at=row[12],
                ))
            return slots

    def query_hybrid(self, query: str, limit: int = 5) -> List[Dict[str, Any]]:
        """Fast hybrid token match + confidence scoring."""
        slots = self.list()
        tokens = [w.lower() for w in query.split() if len(w) > 2]

        scored = []
        for s in slots:
            corpus = f"{s.namespace} {s.slot} {s.value}".lower()
            if tokens:
                matches = sum(1 for t in tokens if t in corpus)
                token_score = matches / len(tokens)
            else:
                token_score = 0.5

            relevance = (token_score * 0.7) + (s.confidence * 0.3)
            if relevance > 0.15:
                scored.append({
                    "slot": s.to_dict(),
                    "relevance": relevance,
                })

        scored.sort(key=lambda x: x["relevance"], reverse=True)
        return scored[:limit]

    def tombstone(self, namespace: str, slot: str) -> bool:
        """Marks a slot as soft-deleted."""
        now = int(time.time() * 1000)
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute(
                "UPDATE memory_slots SET is_tombstone = 1, updated_at = ? WHERE user_id = ? AND namespace = ? AND slot = ?",
                (now, self.user_id, namespace, slot)
            )
            conn.commit()
            return cursor.rowcount > 0

    def context(self, query: str, provider: str = "claude", token_budget: int = 1024) -> Dict[str, Any]:
        """Ephemeral redaction compiler for LLM prompts."""
        matches = self.query_hybrid(query, limit=10)
        prompt_lines = ["### RELEVANT VERIFIED MEMORY CONTEXT:"]
        rehydration_map = {}
        forced_local = False
        redacted_count = 0
        secret_count = 0

        for idx, m in enumerate(matches):
            slot = m["slot"]
            sens = slot["sensitivity"]
            ns = slot["namespace"]
            k = slot["slot"]
            val = slot["value"]

            if sens == "SECRET":
                secret_count += 1
                if provider not in ("ollama", "local"):
                    forced_local = True
                prompt_lines.append(f"- [INTERNAL SECRET] {ns}.{k} = {val}")
            elif sens == "CONFIDENTIAL":
                if provider in ("ollama", "local"):
                    prompt_lines.append(f"- {ns}.{k} = {val}")
                else:
                    redacted_count += 1
                    placeholder = f"<REDACTED_SLOT_{idx + 1}>"
                    rehydration_map[placeholder] = val
                    prompt_lines.append(f"- {ns}.{k} = {placeholder}")
            else:
                prompt_lines.append(f"- {ns}.{k} = {val} (confidence: {slot['confidence']:.2f}, state: {slot['verification_state']})")

        return {
            "prompt_prefix": "\n".join(prompt_lines),
            "rehydration_map": rehydration_map,
            "forced_local_provider": forced_local,
            "redacted_slots_count": redacted_count,
            "secret_facts_count": secret_count,
        }
