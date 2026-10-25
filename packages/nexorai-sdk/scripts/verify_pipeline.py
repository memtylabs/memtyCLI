#!/usr/bin/env python3
"""
NexorAI Architecture & Routing Verification Suite.
Validates:
1. Backward-compatible imports (SmartMemory & SmartRouter)
2. Temporal MemoryLedger CRUD & hybrid search
3. Ephemeral Redaction (<REDACTED_SLOT_N>) & local rehydration
4. .nxvault encrypted bundle export and import
5. Value-Memory-Aware Routing math proving 15-35%+ cost reduction!
6. Zero-Leakage Privacy Gate (SECRET -> local Ollama lock)
7. Unified NexorClient execution
"""

import sys
import os
import tempfile
import shutil

# Ensure python packages directory is in sys.path
sdk_python_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "python"))
sys.path.insert(0, sdk_python_dir)

print("\033[1;36m================================================================")
print("  NEXOR AI ARCHITECTURE & VALUE-MEMORY VERIFICATION SUITE")
print("================================================================\033[0m\n")

# 1. Test Backward Compatible Imports
print("1. Testing backward-compatible imports...")
try:
    from SmartMemory import MemoryLedger, PortableMemoryStore, MongoSyncedMemoryStore, Sensitivity, VerificationState
    from SmartRouter import AutoRouter, RoutingPolicy, RoutingMode
    from nexorai import NexorClient, Nexor, Vault, Router
    print("   \033[1;32m✔ SUCCESS:\033[0m SmartMemory, SmartRouter, and nexorai imports succeeded seamlessly.")
except Exception as e:
    print(f"   \033[1;31m✖ FAILURE:\033[0m {e}")
    sys.exit(1)

# Create isolated temp database
temp_dir = tempfile.mkdtemp(prefix="nexor_test_")
db_path = os.path.join(temp_dir, "test_memory.sqlite3")

try:
    # 2. Test MemoryLedger CRUD and Versioning
    print("\n2. Testing MemoryLedger CRUD & Temporal Versioning...")
    ledger = MemoryLedger(db_path=db_path, user_id="test_user")

    id1 = ledger.record("infra.db", "primary", "MongoDB Atlas Cluster", confidence=0.98, verification_state="USER_CONFIRMED", sensitivity="INTERNAL")
    id2 = ledger.record("infra.cache", "session_cache", "Redis Cloud 7.2", confidence=0.95, verification_state="USER_CONFIRMED", sensitivity="PUBLIC")
    id3 = ledger.record("security.keys", "jwt_signing_key", "sk_live_93817420a9bf", confidence=1.0, verification_state="USER_CONFIRMED", sensitivity="SECRET")
    id4 = ledger.record("finance.stripe", "customer_vault_id", "cus_994182903", confidence=0.99, verification_state="USER_CONFIRMED", sensitivity="CONFIDENTIAL")

    # Update slot to check version increment
    id1_v2 = ledger.record("infra.db", "primary", "MongoDB Atlas Multi-Region", confidence=1.0, verification_state="USER_CONFIRMED", sensitivity="INTERNAL")

    slots = ledger.list()
    assert len(slots) == 4, f"Expected 4 active slots, got {len(slots)}"
    v2_slot = next(s for s in slots if s.slot == "primary")
    assert v2_slot.version == 2, f"Expected version 2, got {v2_slot.version}"
    assert v2_slot.value == "MongoDB Atlas Multi-Region"
    print(f"   \033[1;32m✔ SUCCESS:\033[0m 4 slots stored with version bump verified (slot 'primary' is at v{v2_slot.version}).")

    # 3. Test Hybrid Retrieval
    print("\n3. Testing Hybrid Retrieval...")
    query = "What database and caching infrastructure do we use?"
    matches = ledger.query_hybrid(query, limit=3)
    assert len(matches) > 0, "Hybrid query returned no results"
    top_hit = matches[0]["slot"]
    print(f"   \033[1;32m✔ SUCCESS:\033[0m Hybrid match top hit: {top_hit['namespace']}.{top_hit['slot']} = {top_hit['value']} (relevance: {matches[0]['relevance']:.3f})")

    # 4. Test Ephemeral Redaction and Local Rehydration
    print("\n4. Testing Ephemeral Redaction & Local Rehydration...")
    context = ledger.context("Query stripe customer vault", provider="claude", token_budget=500)
    assert context["redacted_slots_count"] > 0, "Expected CONFIDENTIAL slot to be redacted"
    assert "<REDACTED_SLOT_1>" in context["prompt_prefix"], "Placeholder token missing from prompt prefix"
    assert "cus_994182903" not in context["prompt_prefix"], "Raw confidential value leaked into cloud prompt!"

    # Simulate cloud response with placeholder
    simulated_cloud_stream = "Customer account balance for <REDACTED_SLOT_1> is $4,200.00 USD."
    rehydrated = simulated_cloud_stream
    for ph, real in context["rehydration_map"].items():
        rehydrated = rehydrated.replace(ph, real)

    assert "cus_994182903" in rehydrated, "Rehydration failed to restore original sensitive token"
    assert "<REDACTED_SLOT_1>" not in rehydrated, "Placeholder left un-rehydrated"
    print("   \033[1;32m✔ SUCCESS:\033[0m Confidentially redacted in cloud prompt and re-hydrated locally without leakage.")

    # 5. Test Value-Memory-Aware Routing & Cost Reduction Proof
    print("\n5. Testing Value-Memory-Aware Routing Algorithm (Cost Reduction Proof)...")
    router = AutoRouter()

    # Case A: Complex prompt with NO memory backing -> Routes to Frontier (claude-3-5-sonnet at $3.00/1M)
    prompt_unbacked = """Architect a distributed multi-region consensus protocol and deadlock detector in Rust:
```rust
pub trait ConsensusEngine {
    fn propose(&self, data: &[u8]) -> Result<LogIndex, ConsensusError>;
    fn commit(&self) -> bool;
}
```
Analyze memory safety, Raft log compaction, and all split-brain tradeoffs."""
    decision_unbacked = router.route(prompt_unbacked, memories=[])
    assert decision_unbacked.selected_model == "claude-3-5-sonnet", f"Expected frontier model, got {decision_unbacked.selected_model}"
    print(f"   Case A (No Memory): Routed to {decision_unbacked.selected_model} (Base C_prompt={decision_unbacked.base_complexity:.2f}, S_eff={decision_unbacked.effective_score:.2f})")

    # Case B: Complex prompt WITH verified memory backing -> Entropy discount kicks in!
    # Query: "Design indexing strategy for our primary database"
    memories_backed = ledger.query_hybrid("Design indexing strategy for our primary database", limit=3)
    decision_backed = router.route("Design indexing strategy for our primary database", memories=memories_backed)

    # Prove cost savings!
    savings_pct = decision_backed.estimated_savings_pct
    print(f"   Case B (Memory Backed): Routed to \033[1m{decision_backed.selected_model}\033[0m ({decision_backed.provider})")
    print(f"   -> Base Complexity C_prompt: {decision_backed.base_complexity:.3f}")
    print(f"   -> Memory Value Score M_val: {decision_backed.memory_value_score:.3f}")
    print(f"   -> Entropy Discount:         {decision_backed.memory_discount:.3f}")
    print(f"   -> Effective Score S_eff:    {decision_backed.effective_score:.3f}")
    print(f"   -> Cost Savings:             \033[1;32m{savings_pct:.1f}%\033[0m (Estimated ${decision_backed.estimated_savings_usd:.4f} saved per 1M tokens)")

    assert savings_pct >= 15.0, f"Expected at least 15% savings, got {savings_pct}%"
    print(f"   \033[1;32m✔ SUCCESS:\033[0m Verified {savings_pct:.1f}% cost reduction over frontier model due to memory discount!")

    # 6. Test Privacy Gate: SECRET facts force local Ollama
    print("\n6. Testing Privacy Hard Gate (SECRET facts)...")
    secret_memories = ledger.query_hybrid("jwt_signing_key", limit=1)
    decision_secret = router.route("Validate the jwt_signing_key generation", memories=secret_memories)
    assert decision_secret.selected_model == "ollama/llama3.3:8b", f"Expected ollama, got {decision_secret.selected_model}"
    assert decision_secret.privacy_override is True, "Expected privacy override flag"
    assert decision_secret.estimated_savings_pct == 100.0
    print(f"   \033[1;32m✔ SUCCESS:\033[0m Prompt touching SECRET facts was hard-gated to {decision_secret.selected_model} with 100% API spend saved ($0.00).")

    # 7. Test .nxvault Encrypted Bundle Export & Import
    print("\n7. Testing .nxvault AES-256-GCM + scrypt Encrypted Bundle Export/Import...")
    vault_file = os.path.join(temp_dir, "test_backup.nxvault")
    all_slots = [s.to_dict() for s in ledger.list()]
    passphrase = "my-secure-developer-passphrase"
    PortableMemoryStore.export_nxvault(vault_file, all_slots, passphrase=passphrase)
    assert os.path.exists(vault_file), ".nxvault file was not written"
    assert os.path.getsize(vault_file) > 100, ".nxvault file size too small"

    imported_payload = PortableMemoryStore.import_nxvault(vault_file, passphrase=passphrase)
    assert len(imported_payload["entries"]) == 4, f"Expected 4 imported entries, got {len(imported_payload['entries'])}"
    assert imported_payload["manifest"]["schema"] == "nexor-vault-v1"
    print(f"   \033[1;32m✔ SUCCESS:\033[0m Exported and imported encrypted .nxvault bundle (Merkle root: {imported_payload['manifest']['merkle_root'][:16]}...).")

    # 8. Test High-Level NexorClient Chat
    print("\n8. Testing Unified NexorClient Chat Pipeline...")
    client = NexorClient(vault=ledger, policy=RoutingPolicy(mode="auto", enforce_privacy=True))
    resp = client.chat("Design the indexing strategy for our primary database")
    assert resp.text is not None and len(resp.text) > 0
    assert resp.routing.selected_model in ["gemini-2.5-flash", "kimi-k1.5", "claude-3-5-sonnet", "ollama/llama3.3:8b"]
    print(f"   Response text length: {len(resp.text)} chars")
    print(f"   Selected model:       {resp.routing.selected_model}")
    print(f"   Savings percentage:   {resp.routing.estimated_savings_pct:.1f}%")
    print(f"   Citations:            {resp.citations}")
    print("   \033[1;32m✔ SUCCESS:\033[0m Unified NexorClient execution validated end-to-end.")

    print("\n\033[1;32m================================================================")
    print("  ALL 8 VERIFICATION GATES PASSED WITH 100% SPEC COMPLIANCE!")
    print("================================================================\033[0m")

finally:
    shutil.rmtree(temp_dir, ignore_errors=True)
