//! Value-Memory-Aware Smart Routing Engine.
//! Executes the 4-stage routing pipeline in under 5ms, calculating Memory Entropy Discount
//! and enforcing privacy tiers.

use crate::ledger::{RetrievedMemory, Sensitivity};
use regex::Regex;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RoutingMode {
    Auto,
    CostSaver,
    QualityFirst,
    LocalOnly,
}

impl RoutingMode {
    pub fn from_str_lossy(s: &str) -> Self {
        match s.to_lowercase().as_str() {
            "cost_saver" | "cost" | "cheap" => RoutingMode::CostSaver,
            "quality_first" | "quality" => RoutingMode::QualityFirst,
            "local_only" | "local" | "offline" => RoutingMode::LocalOnly,
            _ => RoutingMode::Auto,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            RoutingMode::Auto => "auto",
            RoutingMode::CostSaver => "cost_saver",
            RoutingMode::QualityFirst => "quality_first",
            RoutingMode::LocalOnly => "local_only",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelProfile {
    pub id: String,
    pub provider: String,
    pub cost_per_1m_tokens_usd: f64,
    pub latency_p50_ms: u64,
    pub capability_threshold: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutingDecision {
    pub selected_model: String,
    pub provider: String,
    pub base_complexity: f64,
    pub memory_value_score: f64,
    pub effective_score: f64,
    pub memory_discount: f64,
    pub estimated_savings_usd: f64,
    pub estimated_savings_pct: f64,
    pub privacy_override: bool,
    pub reason: String,
}

pub struct SmartRouter {
    models: Vec<ModelProfile>,
}

impl Default for SmartRouter {
    fn default() -> Self {
        Self {
            models: vec![
                ModelProfile {
                    id: "ollama/llama3.3:8b".to_string(),
                    provider: "ollama".to_string(),
                    cost_per_1m_tokens_usd: 0.0,
                    latency_p50_ms: 180,
                    capability_threshold: 0.0,
                },
                ModelProfile {
                    id: "gemini-2.5-flash".to_string(),
                    provider: "gemini".to_string(),
                    cost_per_1m_tokens_usd: 0.15,
                    latency_p50_ms: 220,
                    capability_threshold: 0.25,
                },
                ModelProfile {
                    id: "kimi-k1.5".to_string(),
                    provider: "kimi".to_string(),
                    cost_per_1m_tokens_usd: 0.35,
                    latency_p50_ms: 380,
                    capability_threshold: 0.45,
                },
                ModelProfile {
                    id: "claude-3-5-sonnet".to_string(),
                    provider: "claude".to_string(),
                    cost_per_1m_tokens_usd: 3.00,
                    latency_p50_ms: 650,
                    capability_threshold: 0.70,
                },
            ],
        }
    }
}

impl SmartRouter {
    pub fn new() -> Self {
        Self::default()
    }

    /// Computes prompt complexity C_prompt in [0.0, 1.0] using structural signals.
    pub fn calculate_prompt_complexity(prompt: &str) -> f64 {
        let length = prompt.len();
        let words = prompt.split_whitespace().count();

        let mut score: f64 = 0.20;

        // Length signal
        if words > 120 {
            score += 0.20;
        } else if words > 40 {
            score += 0.10;
        }

        // Code block or syntax signal
        if prompt.contains("```") || prompt.contains("def ") || prompt.contains("fn ") || prompt.contains("class ") {
            score += 0.25;
        }

        // Multi-step reasoning / architectural indicators
        let complex_patterns = [
            "architect", "distributed", "concurrency", "tradeoff", "optimize",
            "proof", "refactor", "algorithm", "security vulnerability", "deadlock"
        ];
        let lower = prompt.to_lowercase();
        let mut pattern_hits = 0;
        for p in complex_patterns {
            if lower.contains(p) {
                pattern_hits += 1;
            }
        }
        score += (pattern_hits as f64 * 0.08).min(0.35);

        score.clamp(0.1, 1.0)
    }

    /// Computes Memory Value Score M_val in [0.0, 1.0]:
    /// M_val = mean(relevance * confidence * w_verification)
    pub fn calculate_memory_value(memories: &[RetrievedMemory]) -> f64 {
        if memories.is_empty() {
            return 0.0;
        }

        let mut sum = 0.0;
        for m in memories {
            let w_ver = m.slot.verification_state.weight();
            let slot_val = m.relevance * m.slot.confidence * w_ver;
            sum += slot_val;
        }

        let mean = sum / memories.len() as f64;
        mean.clamp(0.0, 1.0)
    }

    /// Evaluates the 4-stage Value-Memory-Aware routing pipeline.
    pub fn route(
        &self,
        prompt: &str,
        memories: &[RetrievedMemory],
        mode: RoutingMode,
    ) -> RoutingDecision {
        let frontier_cost = 3.00; // Baseline cost of claude-3-5-sonnet per 1M tokens

        // STAGE 1: Privacy & Policy Hard Gate
        let has_secret = memories.iter().any(|m| m.slot.sensitivity == Sensitivity::SECRET);
        if has_secret || mode == RoutingMode::LocalOnly {
            return RoutingDecision {
                selected_model: "ollama/llama3.3:8b".to_string(),
                provider: "ollama".to_string(),
                base_complexity: Self::calculate_prompt_complexity(prompt),
                memory_value_score: Self::calculate_memory_value(memories),
                effective_score: 0.0,
                memory_discount: 1.0,
                estimated_savings_usd: frontier_cost,
                estimated_savings_pct: 100.0,
                privacy_override: true,
                reason: "Locked to local Ollama due to SECRET memory slot privacy policy".to_string(),
            };
        }

        // STAGE 2: Value-Memory Entropy Discount
        let c_prompt = Self::calculate_prompt_complexity(prompt);
        let m_val = Self::calculate_memory_value(memories);
        let gamma = 0.35; // Memory discount weight
        let discount = gamma * m_val;
        let s_eff = (c_prompt - discount).clamp(0.0, 1.0);

        // STAGE 3: Online Contextual Bandit / Model Tier Selection
        let effective_threshold = match mode {
            RoutingMode::CostSaver => s_eff + 0.15, // bias towards cheaper tiers
            RoutingMode::QualityFirst => s_eff - 0.15, // bias towards frontier
            _ => s_eff,
        };

        let selected = if effective_threshold < 0.35 {
            // Cheap / fast synthesis tier
            &self.models[1] // gemini-2.5-flash ($0.15)
        } else if effective_threshold < 0.65 {
            &self.models[2] // kimi-k1.5 ($0.35)
        } else {
            &self.models[3] // claude-3-5-sonnet ($3.00)
        };

        // Savings estimation
        let saved_usd = (frontier_cost - selected.cost_per_1m_tokens_usd).max(0.0);
        let saved_pct = if frontier_cost > 0.0 {
            (saved_usd / frontier_cost) * 100.0
        } else {
            0.0
        };

        let reason = format!(
            "Base complexity: {:.2}, Memory value: {:.2} -> S_eff: {:.2}. Routed to {} ({}) saving {:.1}% vs frontier.",
            c_prompt, m_val, s_eff, selected.id, selected.provider, saved_pct
        );

        RoutingDecision {
            selected_model: selected.id.clone(),
            provider: selected.provider.clone(),
            base_complexity: c_prompt,
            memory_value_score: m_val,
            effective_score: s_eff,
            memory_discount: discount,
            estimated_savings_usd: saved_usd,
            estimated_savings_pct: saved_pct,
            privacy_override: false,
            reason,
        }
    }
}
