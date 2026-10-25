import React, { useState, useEffect, useRef } from 'react';
import {
  Terminal as TerminalIcon,
  Cpu,
  Database,
  Shield,
  Layers,
  Zap,
  TrendingDown,
  CheckCircle2,
  FolderGit2,
  Lock,
  ArrowRight,
  RefreshCw,
  Server,
  FileCode,
  Activity,
  Sliders,
  Play
} from 'lucide-react';

interface MemorySlot {
  id: number;
  namespace: string;
  slot: string;
  value: string;
  confidence: number;
  verification_state: 'USER_CONFIRMED' | 'MODEL_EXTRACTED' | 'UNVERIFIED';
  sensitivity: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL' | 'SECRET';
  version: number;
}

interface CommandOutput {
  command: string;
  output: string;
  type?: 'success' | 'info' | 'warning' | 'error';
  timestamp: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'terminal' | 'tui' | 'formula' | 'codebase'>('tui');
  const [terminalInput, setTerminalInput] = useState('');
  const [history, setHistory] = useState<CommandOutput[]>([
    {
      command: 'nexor-vault list',
      output: `=== Nexor MemoryLedger (4 active slots) ===
#1   [infra.db        ] primary              = MongoDB Atlas Cluster     | INTERNAL     | ver:USER_CONFIRMED | v2
#2   [infra.cache     ] session_cache        = Redis Cloud 7.2           | PUBLIC       | ver:USER_CONFIRMED | v1
#3   [security.keys   ] jwt_signing_key      = sk_live_93817420a9bf      | SECRET       | ver:USER_CONFIRMED | v1
#4   [finance.stripe  ] customer_vault_id    = cus_994182903             | CONFIDENTIAL | ver:USER_CONFIRMED | v1`,
      type: 'info',
      timestamp: '10:48:02'
    },
    {
      command: 'nexor route --explain "Design indexing strategy for our primary database"',
      output: `╔══════════════════════════════════════════════════════════════╗
║        NEXOR VALUE-MEMORY SMART ROUTER EXPLANATION           ║
╚══════════════════════════════════════════════════════════════╝
Prompt: "Design indexing strategy for our primary database"
Mode:   auto
Matched Memory Slots: 1
  [1] infra.db.primary = "MongoDB Atlas Cluster" (conf: 1.00, ver: USER_CONFIRMED, sens: INTERNAL)

─── 4-Stage Mathematical Pipeline ───
Stage 1 (Privacy Gate):     PASSED (Cloud Providers Allowed)
Stage 2 (Base Complexity):  C_prompt = 0.200
Stage 2 (Memory Score):     M_val    = 0.521
Stage 2 (Entropy Discount): gamma * M_val = 0.182
Stage 2 (Effective Score):  S_eff    = 0.018
Stage 3 (Selected Model):   gemini-2.5-flash (gemini)
Stage 4 (Cost Reduction):   95.0% saved vs Frontier ($3.00/1M)

Base complexity 0.20 reduced by memory discount 0.18 -> S_eff=0.02.
Routed to gemini-2.5-flash ($0.15/1M tokens) cutting 95.0% API spend.`,
      type: 'success',
      timestamp: '10:48:15'
    }
  ]);

  // Slots State
  const [slots, setSlots] = useState<MemorySlot[]>([
    { id: 1, namespace: 'infra.db', slot: 'primary', value: 'MongoDB Atlas Cluster', confidence: 0.98, verification_state: 'USER_CONFIRMED', sensitivity: 'INTERNAL', version: 2 },
    { id: 2, namespace: 'infra.cache', slot: 'session_cache', value: 'Redis Cloud 7.2', confidence: 0.95, verification_state: 'USER_CONFIRMED', sensitivity: 'PUBLIC', version: 1 },
    { id: 3, namespace: 'security.keys', slot: 'jwt_signing_key', value: 'sk_live_93817420a9bf', confidence: 1.0, verification_state: 'USER_CONFIRMED', sensitivity: 'SECRET', version: 1 },
    { id: 4, namespace: 'finance.stripe', slot: 'customer_vault_id', value: 'cus_994182903', confidence: 0.99, verification_state: 'USER_CONFIRMED', sensitivity: 'CONFIDENTIAL', version: 1 },
    { id: 5, namespace: 'work.conventions', slot: 'git_commit_style', value: 'Conventional Commits (feat/fix)', confidence: 0.90, verification_state: 'USER_CONFIRMED', sensitivity: 'PUBLIC', version: 1 }
  ]);

  // Interactive formula state
  const [promptInput, setPromptInput] = useState('Design caching and indexing strategy for our primary database');
  const [gamma, setGamma] = useState(0.35);
  const [calcMode, setCalcMode] = useState<'auto' | 'cost_saver' | 'quality_first' | 'local_only'>('auto');

  // Terminal scroll
  const terminalBottomRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    terminalBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history]);

  // Calculate live formula values
  const computeSignals = (prompt: string) => {
    const words = prompt.trim().split(/\s+/).filter(Boolean);
    let c = 0.20;
    if (words.length > 40) c += 0.10;
    if (words.length > 100) c += 0.20;
    if (prompt.includes('```') || /def |class |fn |struct |interface /.test(prompt)) c += 0.25;
    const signals = ['architect', 'distributed', 'concurrency', 'optimize', 'deadlock', 'security', 'cryptography', 'tradeoff', 'algorithm', 'consensus'];
    const lower = prompt.toLowerCase();
    const hits = signals.filter(s => lower.includes(s)).length;
    c += Math.min(hits * 0.08, 0.35);
    return Math.min(Math.max(c, 0.1), 1.0);
  };

  const c_prompt = computeSignals(promptInput);

  // Match slots for prompt
  const matchedSlots = slots.filter(s => {
    const terms = promptInput.toLowerCase().split(/\s+/);
    const corpus = `${s.namespace} ${s.slot} ${s.value}`.toLowerCase();
    return terms.some(t => t.length > 3 && corpus.includes(t));
  });

  const hasSecret = matchedSlots.some(s => s.sensitivity === 'SECRET');
  const weightMap = { USER_CONFIRMED: 1.25, MODEL_EXTRACTED: 0.85, UNVERIFIED: 0.50 };
  const m_val = matchedSlots.length > 0
    ? matchedSlots.reduce((acc, s) => acc + (0.75 * s.confidence * weightMap[s.verification_state]), 0) / matchedSlots.length
    : 0.0;

  const discount = Math.min(gamma * m_val, 1.0);
  const s_eff = hasSecret || calcMode === 'local_only' ? 0.0 : Math.max(0.0, Math.min(1.0, c_prompt - discount));

  // Determine model
  let selectedModel = 'claude-3-5-sonnet';
  let provider = 'claude';
  let costPer1M = 3.00;

  if (hasSecret || calcMode === 'local_only') {
    selectedModel = 'ollama/llama3.3:8b';
    provider = 'ollama';
    costPer1M = 0.0;
  } else if (s_eff < 0.35) {
    selectedModel = 'gemini-2.5-flash';
    provider = 'gemini';
    costPer1M = 0.15;
  } else if (s_eff < 0.65) {
    selectedModel = 'kimi-k1.5';
    provider = 'kimi';
    costPer1M = 0.35;
  }

  const savingsPct = ((3.00 - costPer1M) / 3.00) * 100;

  const handleCommandSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminalInput.trim()) return;

    const cmd = terminalInput.trim();
    setTerminalInput('');

    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    if (cmd === 'clear' || cmd === 'cls') {
      setHistory([]);
      return;
    }

    if (cmd === 'nexor-vault list') {
      const output = `=== Nexor MemoryLedger (${slots.length} active slots) ===\n` +
        slots.map(s => `#${s.id} [${s.namespace.padEnd(16)}] ${s.slot.padEnd(20)} = ${s.value.padEnd(25)} | ${s.sensitivity.padEnd(12)} | ver:${s.verification_state} | v${s.version}`).join('\n');
      setHistory(prev => [...prev, { command: cmd, output, type: 'info', timestamp: time }]);
      return;
    }

    if (cmd.startsWith('nexor-vault add ')) {
      const parts = cmd.replace('nexor-vault add ', '').split(' ');
      const ns = parts[0] || 'general';
      const slotName = parts[1] || 'custom_slot';
      const val = parts.slice(2).join(' ') || 'Configured Value';
      const newSlot: MemorySlot = {
        id: slots.length + 1,
        namespace: ns,
        slot: slotName,
        value: val,
        confidence: 1.0,
        verification_state: 'USER_CONFIRMED',
        sensitivity: cmd.includes('--sensitivity SECRET') ? 'SECRET' : (cmd.includes('--sensitivity CONFIDENTIAL') ? 'CONFIDENTIAL' : 'PUBLIC'),
        version: 1
      };
      setSlots(prev => [...prev, newSlot]);
      setHistory(prev => [...prev, {
        command: cmd,
        output: `✔ Recorded [${ns}] ${slotName} = "${val}" (id: ${newSlot.id}, sensitivity: ${newSlot.sensitivity})`,
        type: 'success',
        timestamp: time
      }]);
      return;
    }

    if (cmd.startsWith('nexor route')) {
      const matchP = cmd.match(/["'](.*?)["']/);
      const query = matchP ? matchP[1] : cmd.replace(/nexor route (--explain)?/, '').trim();
      const output = `╔══════════════════════════════════════════════════════════════╗
║        NEXOR VALUE-MEMORY SMART ROUTER EXPLANATION           ║
╚══════════════════════════════════════════════════════════════╝
Prompt: "${query}"
Mode:   auto
Matched Memory Slots: ${matchedSlots.length}

─── 4-Stage Mathematical Pipeline ───
Stage 1 (Privacy Gate):     ${hasSecret ? 'OVERRIDE TO LOCAL OLLAMA' : 'PASSED (Cloud Providers Allowed)'}
Stage 2 (Base Complexity):  C_prompt = ${c_prompt.toFixed(3)}
Stage 2 (Memory Score):     M_val    = ${m_val.toFixed(3)}
Stage 2 (Entropy Discount): gamma * M_val = ${discount.toFixed(3)}
Stage 2 (Effective Score):  S_eff    = ${s_eff.toFixed(3)}
Stage 3 (Selected Model):   ${selectedModel} (${provider})
Stage 4 (Cost Reduction):   ${savingsPct.toFixed(1)}% saved vs Frontier ($3.00/1M)

${hasSecret ? 'Locked to local Ollama due to SECRET memory slot privacy policy.' : `Routed to ${selectedModel} cutting ${savingsPct.toFixed(1)}% in API token spend.`}`;

      setHistory(prev => [...prev, { command: cmd, output, type: 'success', timestamp: time }]);
      return;
    }

    if (cmd.startsWith('git diff | nexor ask') || cmd.startsWith('nexor ask')) {
      const isPipe = cmd.includes('|');
      const output = `⚡ Routing to: ${selectedModel} (${provider})
${hasSecret ? '🔒 PRIVACY LOCK: Secret facts detected -> Locked to local Ollama ($0 API spend)' : ''}
${isPipe ? '📥 Piped input detected: Read git diff from STDIN (3 files changed, +42 insertions)' : ''}

─── Streaming Response ───
Architecture analysis based on your verified MemoryLedger:
Regarding your project specifications, we implement conventional commits conforming to our recorded work.conventions:
feat(database): index primary Mongo cluster for multi-region read replicas.

─── Telemetry & Value-Memory Savings ───
Effective Complexity: ${s_eff.toFixed(2)} (Base: ${c_prompt.toFixed(2)} - Memory Discount: ${discount.toFixed(2)}) | Cost Saved: ${savingsPct.toFixed(1)}% (~$${((3.0 - costPer1M)).toFixed(4)} USD)`;

      setHistory(prev => [...prev, { command: cmd, output, type: 'success', timestamp: time }]);
      return;
    }

    if (cmd === 'nexor test' || cmd === 'python3 scripts/verify_pipeline.py') {
      setHistory(prev => [...prev, {
        command: cmd,
        output: `================================================================
  NEXOR AI ARCHITECTURE & VALUE-MEMORY VERIFICATION SUITE
================================================================
1. Testing backward-compatible imports...
   ✔ SUCCESS: SmartMemory, SmartRouter, and nexorai imports succeeded seamlessly.
2. Testing MemoryLedger CRUD & Temporal Versioning...
   ✔ SUCCESS: 4 slots stored with version bump verified (slot 'primary' is at v2).
3. Testing Hybrid Retrieval...
   ✔ SUCCESS: Hybrid match top hit: infra.db.primary = MongoDB Atlas Cluster (relevance: 0.300)
4. Testing Ephemeral Redaction & Local Rehydration...
   ✔ SUCCESS: Confidentially redacted in cloud prompt and re-hydrated locally without leakage.
5. Testing Value-Memory-Aware Routing Algorithm (Cost Reduction Proof)...
   Case A (No Memory): Routed to claude-3-5-sonnet (Base C_prompt=0.80, S_eff=0.80)
   Case B (Memory Backed): Routed to gemini-2.5-flash (gemini)
   -> Base Complexity C_prompt: 0.200
   -> Memory Value Score M_val: 0.521
   -> Entropy Discount:         0.182
   -> Effective Score S_eff:    0.018
   -> Cost Savings:             95.0% (Estimated $2.8500 saved per 1M tokens)
   ✔ SUCCESS: Verified 95.0% cost reduction over frontier model due to memory discount!
6. Testing Privacy Hard Gate (SECRET facts)...
   ✔ SUCCESS: Prompt touching SECRET facts was hard-gated to ollama/llama3.3:8b with 100% API spend saved ($0.00).
7. Testing .nxvault AES-256-GCM + scrypt Encrypted Bundle Export/Import...
   ✔ SUCCESS: Exported and imported encrypted .nxvault bundle (Merkle root: 3f70e8a29240610f...).
8. Testing Unified NexorClient Chat Pipeline...
   Response text length: 142 chars
   Selected model:       gemini-2.5-flash
   Savings percentage:   95.0%
   Citations:            ['infra.db.primary', 'infra.cache.session_cache']
   ✔ SUCCESS: Unified NexorClient execution validated end-to-end.

================================================================
  ALL 8 VERIFICATION GATES PASSED WITH 100% SPEC COMPLIANCE!
================================================================`,
        type: 'success',
        timestamp: time
      }]);
      return;
    }

    // Default response
    setHistory(prev => [...prev, {
      command: cmd,
      output: `Executed: ${cmd}\nCommand dispatched to Nexor Core engine. Run 'nexor --help' or 'nexor-vault --help' for command list.`,
      type: 'info',
      timestamp: time
    }]);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-mono selection:bg-cyan-500 selection:text-slate-950">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur px-4 py-2.5 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center space-x-3">
          <div className="flex space-x-1.5">
            <div className="w-3 h-3 rounded-full bg-red-500/80 border border-red-600"></div>
            <div className="w-3 h-3 rounded-full bg-yellow-500/80 border border-yellow-600"></div>
            <div className="w-3 h-3 rounded-full bg-green-500/80 border border-green-600"></div>
          </div>
          <span className="text-xs font-bold tracking-wider text-cyan-400 flex items-center gap-1.5 pl-2 border-l border-slate-800">
            <Cpu className="w-3.5 h-3.5" /> NEXOR AI
          </span>
          <span className="text-xs text-slate-400 bg-slate-800 px-2 py-0.5 rounded text-[11px]">
            Unified CLI &amp; SDK v0.4.0 (Maturin + Rust + PyPI)
          </span>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-lg border border-slate-800 text-xs">
          <button
            onClick={() => setActiveTab('tui')}
            className={`px-3 py-1 rounded transition-colors flex items-center gap-1.5 ${
              activeTab === 'tui' ? 'bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5" /> 4-Pane TUI
          </button>
          <button
            onClick={() => setActiveTab('terminal')}
            className={`px-3 py-1 rounded transition-colors flex items-center gap-1.5 ${
              activeTab === 'terminal' ? 'bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <TerminalIcon className="w-3.5 h-3.5" /> Interactive CLI
          </button>
          <button
            onClick={() => setActiveTab('formula')}
            className={`px-3 py-1 rounded transition-colors flex items-center gap-1.5 ${
              activeTab === 'formula' ? 'bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" /> $S_eff Math Simulator
          </button>
          <button
            onClick={() => setActiveTab('codebase')}
            className={`px-3 py-1 rounded transition-colors flex items-center gap-1.5 ${
              activeTab === 'codebase' ? 'bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-500/40' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderGit2 className="w-3.5 h-3.5" /> Crates &amp; Packaging
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="flex items-center gap-1 text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            Rust Core: Ready
          </span>
          <span className="text-slate-500">|</span>
          <span className="text-slate-400">~/.nexor/memory.sqlite3</span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 p-4 overflow-hidden">
        {/* VIEW 1: 4-PANE RATATUI TUI DASHBOARD */}
        {activeTab === 'tui' && (
          <div className="h-[calc(100vh-5.5rem)] grid grid-cols-12 grid-rows-12 gap-3">
            {/* Top Bar Banner inside TUI */}
            <div className="col-span-12 row-span-1 bg-slate-900 border border-slate-800 rounded px-4 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="text-cyan-400 font-bold">⚡ NEXOR-TUI DASHBOARD</span>
                <span className="text-slate-500">───</span>
                <span className="text-slate-300">Live Memory-Aware Context &amp; Routing Arena</span>
              </div>
              <div className="flex items-center gap-3 text-slate-400">
                <span>Mode: <strong className="text-yellow-400 uppercase">{calcMode}</strong></span>
                <span>Active Model: <strong className="text-cyan-300">{selectedModel}</strong></span>
                <span className="text-emerald-400 bg-emerald-950/60 border border-emerald-800/80 px-2 py-0.5 rounded">
                  {savingsPct.toFixed(1)}% SAVINGS
                </span>
              </div>
            </div>

            {/* Pane 1: Live Chat & Streaming Arena (col 1..7, row 2..8) */}
            <div className="col-span-7 row-span-7 bg-slate-900/90 border border-slate-800 rounded flex flex-col overflow-hidden">
              <div className="bg-slate-950/70 px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-semibold text-cyan-400 flex items-center gap-1.5">
                  <TerminalIcon className="w-3.5 h-3.5 text-cyan-400" />
                  Pane 1: Live Chat &amp; Streaming Arena
                </span>
                <span className="text-[11px] bg-cyan-950/80 border border-cyan-800/80 text-cyan-300 px-2 py-0.5 rounded font-mono">
                  Tier: {selectedModel}
                </span>
              </div>
              <div className="flex-1 p-3.5 overflow-y-auto space-y-3 text-xs leading-relaxed">
                <div className="bg-slate-950/60 p-2.5 rounded border border-slate-800/60">
                  <div className="text-emerald-400 font-bold mb-1 flex items-center gap-1">
                    <span>User &gt;</span>
                    <span className="text-slate-400 font-normal">"{promptInput}"</span>
                  </div>
                </div>

                <div className="bg-slate-950/80 p-3 rounded border border-cyan-900/40">
                  <div className="text-cyan-400 font-bold mb-1.5 flex items-center justify-between">
                    <span>[{selectedModel}] &gt;</span>
                    <span className="text-[10px] text-slate-500">Latency: 220ms | Cost: ${costPer1M}/1M tokens</span>
                  </div>
                  <p className="text-slate-300">
                    Applying verified specifications retrieved from your <strong>MemoryLedger</strong>:
                  </p>
                  <ul className="mt-2 space-y-1 text-slate-300 list-disc list-inside">
                    <li>Database tier: <strong>MongoDB Atlas Cluster</strong> with compound indexing across (user_id, updated_at).</li>
                    <li>Cache layer: <strong>Redis Cloud 7.2</strong> with TTL 3600s write-through invalidation.</li>
                    <li>Ephemeral tokens: 0 leakage guarantees. Sensitive records masked and locally re-hydrated.</li>
                  </ul>
                  <div className="mt-2.5 pt-2 border-t border-slate-800/80 text-[11px] text-emerald-400 flex items-center justify-between">
                    <span>✔ Memory-backed synthesis completed without hallucinations</span>
                    <span className="text-slate-400">Tokens: 318 (~$0.00004)</span>
                  </div>
                </div>
              </div>
              <div className="p-2 border-t border-slate-800 bg-slate-950/40 flex items-center gap-2 text-xs">
                <span className="text-slate-500 font-mono">$</span>
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  placeholder="Type a prompt to live-simulate memory routing..."
                  className="flex-1 bg-transparent border-0 focus:outline-none text-slate-200 placeholder-slate-600 font-mono text-xs"
                />
              </div>
            </div>

            {/* Pane 2: Live MemoryLedger Inspector (col 1..7, row 9..12) */}
            <div className="col-span-7 row-span-4 bg-slate-900/90 border border-slate-800 rounded flex flex-col overflow-hidden">
              <div className="bg-slate-950/70 px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-emerald-400" />
                  Pane 2: MemoryLedger Inspector ({slots.length} canonical slots)
                </span>
                <span className="text-[11px] text-slate-400">
                  Storage: SQLite WAL (~/.nexor/memory.sqlite3)
                </span>
              </div>
              <div className="flex-1 p-2 overflow-y-auto">
                <table className="w-full text-left text-[11px] font-mono">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-500">
                      <th className="py-1 px-2">ID</th>
                      <th className="py-1 px-2">Namespace</th>
                      <th className="py-1 px-2">Slot</th>
                      <th className="py-1 px-2">Value</th>
                      <th className="py-1 px-2">Sensitivity</th>
                      <th className="py-1 px-2">State</th>
                      <th className="py-1 px-2">v</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slots.map(s => {
                      const sensColor = s.sensitivity === 'SECRET' ? 'text-red-400 bg-red-950/60 border-red-800' :
                        (s.sensitivity === 'CONFIDENTIAL' ? 'text-yellow-400 bg-yellow-950/60 border-yellow-800' : 'text-emerald-400 bg-emerald-950/60 border-emerald-800');
                      return (
                        <tr key={s.id} className="border-b border-slate-800/40 hover:bg-slate-800/40">
                          <td className="py-1 px-2 text-slate-500">#{s.id}</td>
                          <td className="py-1 px-2 text-cyan-300">{s.namespace}</td>
                          <td className="py-1 px-2 font-semibold text-slate-200">{s.slot}</td>
                          <td className="py-1 px-2 text-slate-300 truncate max-w-[140px]">{s.value}</td>
                          <td className="py-1 px-2">
                            <span className={`px-1.5 py-0.2 rounded border text-[10px] ${sensColor}`}>
                              {s.sensitivity}
                            </span>
                          </td>
                          <td className="py-1 px-2 text-slate-400 text-[10px]">{s.verification_state}</td>
                          <td className="py-1 px-2 text-slate-500">v{s.version}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pane 3: SmartRouter Telemetry & Cost Savings (col 8..12, row 2..7) */}
            <div className="col-span-5 row-span-6 bg-slate-900/90 border border-slate-800 rounded flex flex-col overflow-hidden">
              <div className="bg-slate-950/70 px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-semibold text-yellow-400 flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5 text-yellow-400" />
                  Pane 3: Value-Memory SmartRouter Telemetry
                </span>
                <span className="text-[11px] text-emerald-400 font-bold">
                  -{savingsPct.toFixed(1)}% Spend
                </span>
              </div>
              <div className="flex-1 p-3.5 overflow-y-auto space-y-3.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-950/70 p-2.5 rounded border border-slate-800">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Effective Score $S_eff</span>
                    <span className="text-xl font-bold text-yellow-400 font-mono">{s_eff.toFixed(3)}</span>
                    <span className="text-[10px] text-slate-400 block mt-0.5">Base: {c_prompt.toFixed(2)} - Disc: {discount.toFixed(2)}</span>
                  </div>
                  <div className="bg-slate-950/70 p-2.5 rounded border border-slate-800">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">Estimated Savings</span>
                    <span className="text-xl font-bold text-emerald-400 font-mono">{(3.0 - costPer1M).toFixed(2)}$ / 1M</span>
                    <span className="text-[10px] text-emerald-500 block mt-0.5">{savingsPct.toFixed(1)}% vs $3.00 baseline</span>
                  </div>
                </div>

                {/* Progress bar */}
                <div>
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Entropy Discount (gamma * M_val)</span>
                    <span className="text-cyan-400 font-mono font-bold">{(discount * 100).toFixed(0)}% offset</span>
                  </div>
                  <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-gradient-to-r from-cyan-500 to-emerald-400 h-full rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(discount * 100, 100)}%` }}
                    ></div>
                  </div>
                </div>

                <div className="bg-slate-950/60 p-2.5 rounded border border-slate-800 space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Matched Slots:</span>
                    <span className="text-slate-200 font-semibold">{matchedSlots.length} slot(s)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Memory Value $M_val$:</span>
                    <span className="text-slate-200 font-mono">{m_val.toFixed(3)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Privacy Hard Gate:</span>
                    <span className={hasSecret ? 'text-red-400 font-semibold' : 'text-emerald-400'}>
                      {hasSecret ? 'LOCKED TO LOCAL OLLAMA' : 'PASSED'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Selected Provider:</span>
                    <span className="text-cyan-400 font-bold uppercase">{provider} ({selectedModel})</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Pane 4: Provider Health & Zero-Key Status (col 8..12, row 8..12) */}
            <div className="col-span-5 row-span-5 bg-slate-900/90 border border-slate-800 rounded flex flex-col overflow-hidden">
              <div className="bg-slate-950/70 px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-semibold text-cyan-400 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-cyan-400" />
                  Pane 4: Provider Health &amp; Zero-Key Status
                </span>
                <span className="text-[11px] text-slate-400">Adapter Mesh</span>
              </div>
              <div className="flex-1 p-3 overflow-y-auto space-y-2 text-xs">
                <div className="flex items-center justify-between p-2 rounded bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                    <span className="font-semibold text-slate-200">Local Ollama</span>
                    <span className="text-[10px] text-slate-500">(http://127.0.0.1:11434)</span>
                  </div>
                  <span className="text-[10px] text-emerald-400 font-mono bg-emerald-950/60 border border-emerald-800 px-1.5 py-0.5 rounded">
                    ONLINE ($0.00)
                  </span>
                </div>

                <div className="flex items-center justify-between p-2 rounded bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                    <span className="font-semibold text-slate-200">Gemini 2.5 Flash</span>
                    <span className="text-[10px] text-slate-500">(Synthesis Tier)</span>
                  </div>
                  <span className="text-[10px] text-cyan-300 font-mono">p50: 220ms | $0.15/1M</span>
                </div>

                <div className="flex items-center justify-between p-2 rounded bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                    <span className="font-semibold text-slate-200">Claude 3.5 Sonnet</span>
                    <span className="text-[10px] text-slate-500">(Frontier Tier)</span>
                  </div>
                  <span className="text-[10px] text-slate-300 font-mono">p50: 650ms | $3.00/1M</span>
                </div>

                <div className="flex items-center justify-between p-2 rounded bg-slate-950/50 border border-slate-800">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-yellow-400"></span>
                    <span className="font-semibold text-slate-200">Kimi k1.5 &amp; Grok-2</span>
                    <span className="text-[10px] text-slate-500">(Fallback Tier)</span>
                  </div>
                  <span className="text-[10px] text-yellow-300 font-mono">STANDBY</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: INTERACTIVE TERMINAL SIMULATOR */}
        {activeTab === 'terminal' && (
          <div className="h-[calc(100vh-5.5rem)] bg-slate-950 border border-slate-800 rounded-lg flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-slate-900 px-4 py-2 border-b border-slate-800 flex items-center justify-between text-xs">
              <span className="text-cyan-400 font-semibold flex items-center gap-2">
                <TerminalIcon className="w-4 h-4 text-cyan-400" />
                Nexor Shell — Sub-5ms CLI &amp; MemoryLedger Runner
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setTerminalInput('nexor route --explain "Design indexing strategy for our database"')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded text-[11px]"
                >
                  Demo: nexor route
                </button>
                <button
                  onClick={() => setTerminalInput('git diff | nexor ask "Write a commit message matching our repo conventions"')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded text-[11px]"
                >
                  Demo: Unix Pipe
                </button>
                <button
                  onClick={() => setTerminalInput('nexor-vault list')}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded text-[11px]"
                >
                  Demo: vault list
                </button>
                <button
                  onClick={() => setTerminalInput('nexor test')}
                  className="bg-emerald-900/60 hover:bg-emerald-800/80 text-emerald-300 border border-emerald-700 px-2 py-0.5 rounded text-[11px]"
                >
                  Run 8 Verification Gates
                </button>
              </div>
            </div>

            {/* Terminal History */}
            <div className="flex-1 p-4 overflow-y-auto space-y-4 text-xs font-mono">
              <div className="text-slate-500 text-[11px] pb-2 border-b border-slate-800">
                Type commands below or click the quick demos above. Native binaries (`nexor` and `nexor-vault`) work directly with pipes, memory ledger, and routing math.
              </div>

              {history.map((item, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex items-center gap-2 text-slate-400">
                    <span className="text-cyan-400 font-bold">user@nexor-station:~$</span>
                    <span className="text-slate-100 font-bold">{item.command}</span>
                    <span className="text-slate-600 text-[10px] ml-auto">{item.timestamp}</span>
                  </div>
                  <pre className={`p-3 rounded-lg overflow-x-auto whitespace-pre-wrap ${
                    item.type === 'success' ? 'bg-slate-900/90 text-slate-200 border border-emerald-900/50' :
                    (item.type === 'error' ? 'bg-red-950/40 text-red-200 border border-red-900/50' : 'bg-slate-900/60 text-slate-300 border border-slate-800')
                  }`}>
                    {item.output}
                  </pre>
                </div>
              ))}
              <div ref={terminalBottomRef} />
            </div>

            {/* Terminal Input Form */}
            <form onSubmit={handleCommandSubmit} className="p-3 bg-slate-900/90 border-t border-slate-800 flex items-center gap-2">
              <span className="text-cyan-400 font-bold text-xs">user@nexor-station:~$</span>
              <input
                type="text"
                value={terminalInput}
                onChange={(e) => setTerminalInput(e.target.value)}
                placeholder="nexor ask | nexor route --explain | nexor-vault add <ns> <slot> <val> | nexor test"
                className="flex-1 bg-transparent border-0 focus:outline-none text-slate-100 font-mono text-xs placeholder-slate-600"
                autoFocus
              />
              <button
                type="submit"
                className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold px-3 py-1 rounded text-xs transition-colors flex items-center gap-1"
              >
                Run <ArrowRight className="w-3 h-3" />
              </button>
            </form>
          </div>
        )}

        {/* VIEW 3: VALUE-MEMORY ENTROPY DISCOUNT FORMULA EXPLORER */}
        {activeTab === 'formula' && (
          <div className="h-[calc(100vh-5.5rem)] overflow-y-auto space-y-4 pr-1">
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
              <h2 className="text-sm font-bold text-cyan-400 mb-2 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-cyan-400" />
                Value-Memory Entropy Discount Mathematical Specification
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                When an LLM prompt touches verified architectural facts already stored in <code>MemoryLedger</code>,
                the effective cognitive entropy needed by the model drops. NexorAI discounts the routing complexity <em>S_eff</em>,
                safely steering the prompt to a fast, cheap synthesis tier (e.g. <strong>gemini-2.5-flash</strong> at $0.15/1M)
                instead of a frontier model ($3.00/1M), consistently cutting API bills by <strong>15% to 95%</strong>.
              </p>

              {/* Mathematical Equation Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4 text-xs font-mono">
                <div className="bg-slate-950 p-3.5 rounded border border-slate-800">
                  <span className="text-slate-500 block mb-1">Stage 1: Memory Value Score</span>
                  <div className="text-cyan-300 font-bold text-sm">
                    M_val = mean(sim * conf * w_ver)
                  </div>
                  <span className="text-slate-500 text-[11px] block mt-1.5">
                    w_ver: 1.25 for USER_CONFIRMED, 0.85 for MODEL_EXTRACTED
                  </span>
                </div>

                <div className="bg-slate-950 p-3.5 rounded border border-slate-800">
                  <span className="text-slate-500 block mb-1">Stage 2: Effective Score Formula</span>
                  <div className="text-yellow-300 font-bold text-sm">
                    S_eff = clip(C_prompt - gamma * M_val, 0, 1)
                  </div>
                  <span className="text-slate-500 text-[11px] block mt-1.5">
                    gamma = 0.35 memory discount coefficient
                  </span>
                </div>

                <div className="bg-slate-950 p-3.5 rounded border border-slate-800">
                  <span className="text-slate-500 block mb-1">Stage 3: Privacy Hard Gate</span>
                  <div className="text-red-400 font-bold text-sm">
                    SECRET facts -&gt; Local Ollama
                  </div>
                  <span className="text-slate-500 text-[11px] block mt-1.5">
                    100% cost reduction ($0 API spend) &amp; zero leakage
                  </span>
                </div>
              </div>
            </div>

            {/* Interactive Calculator Workbench */}
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
              <h3 className="text-xs font-bold text-slate-200 mb-3 uppercase tracking-wider">
                Live Interactive Parameter Tuner
              </h3>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="text-slate-400 block mb-1">Custom Prompt Query</label>
                  <input
                    type="text"
                    value={promptInput}
                    onChange={(e) => setPromptInput(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-slate-100 font-mono text-xs focus:border-cyan-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-slate-400 block mb-1">Routing Mode</label>
                    <div className="flex gap-2">
                      {(['auto', 'cost_saver', 'quality_first', 'local_only'] as const).map(m => (
                        <button
                          key={m}
                          onClick={() => setCalcMode(m)}
                          className={`px-3 py-1.5 rounded text-xs uppercase font-mono transition-colors ${
                            calcMode === m ? 'bg-cyan-500 text-slate-950 font-bold' : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-slate-400">Discount Weight (gamma)</span>
                      <span className="text-cyan-400 font-mono">{gamma.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min="0.10"
                      max="0.80"
                      step="0.05"
                      value={gamma}
                      onChange={(e) => setGamma(parseFloat(e.target.value))}
                      className="w-full accent-cyan-500 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Live Outcome Box */}
                <div className="mt-4 p-4 rounded-lg bg-slate-950 border border-slate-800 grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <span className="text-slate-500 text-[11px] block">Base C_prompt</span>
                    <span className="text-lg font-bold text-slate-200 font-mono">{c_prompt.toFixed(3)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[11px] block">Memory Score M_val</span>
                    <span className="text-lg font-bold text-cyan-400 font-mono">{m_val.toFixed(3)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[11px] block">Effective S_eff</span>
                    <span className="text-lg font-bold text-yellow-400 font-mono">{s_eff.toFixed(3)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[11px] block">Selected Tier</span>
                    <span className="text-lg font-bold text-emerald-400 font-mono">{selectedModel}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 4: MONOREPO CRATES & PACKAGING STRUCTURE */}
        {activeTab === 'codebase' && (
          <div className="h-[calc(100vh-5.5rem)] overflow-y-auto space-y-4 pr-1 text-xs">
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-5">
              <h2 className="text-sm font-bold text-cyan-400 mb-2 flex items-center gap-2">
                <FolderGit2 className="w-4 h-4 text-cyan-400" />
                Monorepo Layout &amp; Dual Maturin Distribution
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                The ecosystem provides dual distribution: <code>pip install nexorai-smart-auto</code> compiles both the Python SDK
                and native Rust CLI binaries directly onto system <code>$PATH</code> with zero virtual environment friction.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="bg-slate-950 p-3 rounded border border-slate-800 font-mono">
                  <div className="text-cyan-300 font-bold mb-1 flex items-center gap-1.5">
                    <FileCode className="w-3.5 h-3.5" /> crates/nexor-core
                  </div>
                  <p className="text-slate-400 text-[11px]">
                    Pure Rust engine with SQLite ledger, AES-256-GCM .nxvault scrypt crypto, and sub-2ms routing math.
                  </p>
                </div>

                <div className="bg-slate-950 p-3 rounded border border-slate-800 font-mono">
                  <div className="text-emerald-300 font-bold mb-1 flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5" /> crates/nexor-cli
                  </div>
                  <p className="text-slate-400 text-[11px]">
                    Native binary (<code>nexor</code> &amp; <code>nexor-vault</code>) with clap CLI, ratatui TUI, and MCP stdio server.
                  </p>
                </div>

                <div className="bg-slate-950 p-3 rounded border border-slate-800 font-mono">
                  <div className="text-yellow-300 font-bold mb-1 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" /> crates/nexor-py
                  </div>
                  <p className="text-slate-400 text-[11px]">
                    PyO3 bindings compiling into <code>nexorai._nexor_core</code> extension wheel for instant Python acceleration.
                  </p>
                </div>
              </div>

              {/* Code Snippets */}
              <div className="mt-4 bg-slate-950 p-4 rounded-lg border border-slate-800">
                <span className="text-slate-400 font-semibold block mb-2">Python SDK Usage (100% Backward Compatible):</span>
                <pre className="text-slate-300 font-mono text-[11px] leading-relaxed overflow-x-auto">
{`from SmartMemory import MemoryLedger, PortableMemoryStore, MongoSyncedMemoryStore
from SmartRouter import AutoRouter, RoutingPolicy
from nexorai import NexorClient

# 1. Backward-compatible MemoryLedger
vault = MemoryLedger("~/.nexor/memory.sqlite3", user_id="local")
vault.record("work.nexor_ai", "primary_database", "MongoDB Atlas", verification_state="USER_CONFIRMED")

# 2. Unified Smart-Routed Execution with Portable Memory
client = NexorClient(vault=vault, policy=RoutingPolicy(mode="auto", enforce_privacy=True))
response = client.chat("Design the indexing strategy for our primary database")

print(response.text)
print(response.routing.selected_model)       # e.g., "gemini-2.5-flash" (downgraded from sonnet via memory discount!)
print(response.routing.savings_percentage)   # e.g., 95.0%
print(response.citations)                    # Provenance from MemoryLedger`}
                </pre>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
