# NexorAI Unified SDK & CLI Ecosystem (`nexorai-smart-auto`)

Production-grade hybrid Rust + Python SDK and CLI ecosystem featuring **Value-Memory-Aware Smart Routing**, **MemoryLedger**, **.nxvault** AES-256-GCM encryption, interactive **Ratatui 4-pane TUI**, and **Model Context Protocol (MCP)** stdio server.

## Installation

### Via PyPI (Dual Distribution with Native Rust Binaries)
```bash
pip install nexorai-smart-auto
# or using uv
uv tool install nexorai-smart-auto
```
Both `nexor` and `nexor-vault` are placed directly onto your system `$PATH`—zero manual virtual environment activation required.

### Quick POSIX / Windows Installers
```bash
# Linux / macOS
curl -sSf https://raw.githubusercontent.com/rohannk86/Open_AI_Bot/main/packages/nexorai-sdk/scripts/install-smartmemory.sh | sh

# Windows PowerShell
irm https://raw.githubusercontent.com/rohannk86/Open_AI_Bot/main/packages/nexorai-sdk/scripts/install-smartmemory.ps1 | iex
```

---

## 1. Value-Memory-Aware SmartRouter Math

The 4-stage routing pipeline cuts LLM API spend by **15% to 95%** by discounting prompt complexity against verified memory density:

$$M_{\text{val}} = \text{mean}(\text{similarity} \times \text{confidence} \times w_{\text{verification}})$$
$$S_{\text{eff}} = \text{clip}(C_{\text{prompt}} - \gamma \cdot M_{\text{val}}, 0.0, 1.0)$$

- **Stage 1 (Privacy Hard Gate):** Prompts touching `SECRET` facts immediately route to local **Ollama** ($0 cost, 0 cloud leakage).
- **Stage 2 (Memory Discount):** Verified facts drop $S_{\text{eff}}$, routing queries to cheap/fast synthesis models (**gemini-2.5-flash** at $0.15/1M) instead of frontier models (**claude-3-5-sonnet** at $3.00/1M).
- **Stage 3 (Ephemeral Redaction):** `CONFIDENTIAL` facts are masked with `<REDACTED_SLOT_N>` tokens before hitting the cloud, then re-hydrated locally in the terminal stream.

---

## 2. CLI Usage

```bash
# Query with Value-Memory routing
nexor ask "Design our caching strategy"

# Unix pipe native
git diff | nexor ask "Write a commit message matching our repo conventions"

# Mathematical routing dry-run
nexor route --explain "Design indexing strategy for our database"

# Side-by-side terminal arena
nexor compare "Design distributed lock" --models gemini,claude,ollama

# Interactive 4-pane Ratatui TUI
nexor tui

# Model Context Protocol stdio server for Cursor & Claude Desktop
nexor mcp

# Memory Vault operations
nexor-vault add infra.db primary "MongoDB Atlas" --confirmed --sensitivity INTERNAL
nexor-vault list
nexor-vault context claude "Database configuration"
nexor-vault export backup.nxvault --passphrase "secret"
nexor-vault import backup.nxvault --passphrase "secret"
```

---

## 3. Python SDK Usage

```python
from SmartMemory import MemoryLedger, PortableMemoryStore, MongoSyncedMemoryStore
from SmartRouter import AutoRouter, RoutingPolicy
from nexorai import NexorClient

# 1. Backward-compatible MemoryLedger
vault = MemoryLedger("~/.nexor/memory.sqlite3", user_id="local")
vault.record("work.nexor_ai", "primary_database", "MongoDB Atlas", verification_state="USER_CONFIRMED")

# 2. Unified Smart-Routed Execution with Portable Memory
client = NexorClient(vault=vault, policy=RoutingPolicy(mode="auto", enforce_privacy=True))
response = client.chat("Design the indexing strategy for our primary database")

print(response.text)
print(response.routing.selected_model)       # e.g., "gemini-2.5-flash" (downgraded via memory discount!)
print(response.routing.savings_percentage)   # e.g., 95.0%
print(response.citations)                    # Provenance from MemoryLedger
```
