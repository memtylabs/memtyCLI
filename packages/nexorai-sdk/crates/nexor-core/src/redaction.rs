//! Ephemeral Redaction and Privacy Compiler.
//! Redacts CONFIDENTIAL facts with reversible tokens and isolates SECRET facts to local runtimes.

use crate::ledger::{MemorySlot, Sensitivity};
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct CompiledContext {
    pub formatted_prompt_prefix: String,
    pub forced_local_provider: bool,
    pub rehydration_map: HashMap<String, String>,
    pub redacted_slots_count: usize,
    pub secret_facts_count: usize,
}

pub struct PrivacyCompiler;

impl PrivacyCompiler {
    pub fn compile(
        slots: &[MemorySlot],
        provider: &str,
        token_budget: usize,
    ) -> CompiledContext {
        let mut forced_local = false;
        let mut rehydration_map = HashMap::new();
        let mut redacted_count = 0;
        let mut secret_count = 0;
        let mut prompt_lines = Vec::new();

        prompt_lines.push("### RELEVANT VERIFIED MEMORY CONTEXT:".to_string());

        let mut approx_tokens = 0;
        let max_tokens = if token_budget == 0 { 1024 } else { token_budget };

        for (idx, slot) in slots.iter().enumerate() {
            // Check sensitivity
            match slot.sensitivity {
                Sensitivity::SECRET => {
                    secret_count += 1;
                    if provider != "ollama" && provider != "local" {
                        forced_local = true;
                    }
                    prompt_lines.push(format!(
                        "- [INTERNAL SECRET] {}.{} = {}",
                        slot.namespace, slot.slot, slot.value
                    ));
                }
                Sensitivity::CONFIDENTIAL => {
                    if provider == "ollama" || provider == "local" {
                        prompt_lines.push(format!(
                            "- {}.{} = {}",
                            slot.namespace, slot.slot, slot.value
                        ));
                    } else {
                        // Ephemeral redaction
                        redacted_count += 1;
                        let token = format!("<REDACTED_SLOT_{}>", idx + 1);
                        rehydration_map.insert(token.clone(), slot.value.clone());
                        prompt_lines.push(format!(
                            "- {}.{} = {}",
                            slot.namespace, slot.slot, token
                        ));
                    }
                }
                Sensitivity::INTERNAL | Sensitivity::PUBLIC => {
                    prompt_lines.push(format!(
                        "- {}.{} = {} (confidence: {:.2}, state: {})",
                        slot.namespace, slot.slot, slot.value, slot.confidence, slot.verification_state.as_str()
                    ));
                }
            }

            approx_tokens += slot.value.split_whitespace().count() + 10;
            if approx_tokens > max_tokens {
                break;
            }
        }

        CompiledContext {
            formatted_prompt_prefix: prompt_lines.join("\n"),
            forced_local_provider: forced_local,
            rehydration_map,
            redacted_slots_count: redacted_count,
            secret_facts_count: secret_count,
        }
    }

    pub fn rehydrate(text: &str, rehydration_map: &HashMap<String, String>) -> String {
        let mut result = text.to_string();
        for (token, actual_value) in rehydration_map {
            result = result.replace(token, actual_value);
        }
        result
    }
}
