"""
NexorClient: Unified High-Level Developer Client.
Integrates MemoryLedger context compilation, Ephemeral Redaction,
Value-Memory routing, and response re-hydration.
"""

from typing import Optional, List, Dict, Any
from SmartMemory import MemoryLedger
from SmartRouter import AutoRouter, RoutingPolicy, RoutingDecision
from SmartRouter.adapters import ProviderAdapterRegistry


class NexorResponse:
    def __init__(
        self,
        text: str,
        routing: RoutingDecision,
        citations: List[str],
        memories_used: List[Dict[str, Any]],
        raw_output: str,
    ):
        self.text = text
        self.routing = routing
        self.citations = citations
        self.memories_used = memories_used
        self.raw_output = raw_output

    @property
    def savings_percentage(self) -> float:
        return self.routing.estimated_savings_pct


class NexorClient:
    """
    Unified client coordinating MemoryLedger and SmartRouter.
    """

    def __init__(
        self,
        vault: Optional[MemoryLedger] = None,
        policy: Optional[RoutingPolicy] = None,
    ):
        self.vault = vault or MemoryLedger()
        self.policy = policy or RoutingPolicy()
        self.router = AutoRouter(self.policy)
        self.registry = ProviderAdapterRegistry()

    def chat(
        self,
        prompt: str,
        mode: Optional[str] = None,
        token_budget: Optional[int] = None,
    ) -> NexorResponse:
        """
        Executes end-to-end Smart Memory + Routing Chat pipeline:
        1. Retrieve relevant memory slots from MemoryLedger
        2. Calculate Memory Value Score and Route
        3. Compile context with Ephemeral Redaction (<REDACTED_SLOT_N>)
        4. Query LLM provider
        5. Re-hydrate masked tokens locally
        """
        budget = token_budget or self.policy.token_budget

        # 1. Hybrid query
        matched_memories = self.vault.query_hybrid(prompt, limit=5)

        # 2. Smart routing with Value-Memory Entropy Discount
        decision = self.router.route(prompt, matched_memories, mode=mode)

        # 3. Privacy compile with ephemeral tokens
        compiled = self.vault.context(prompt, provider=decision.provider, token_budget=budget)

        full_prompt = f"{compiled['prompt_prefix']}\n\nUser Question:\n{prompt}"

        # 4. Generate via selected provider
        adapter = self.registry.get(decision.provider)
        raw_output = adapter.generate(full_prompt, model=decision.selected_model)

        # 5. Local re-hydration of redacted tokens
        final_text = raw_output
        for token, original_val in compiled["rehydration_map"].items():
            final_text = final_text.replace(token, original_val)

        # Extract citations
        citations = []
        for m in matched_memories:
            citations.extend(m.get("slot", {}).get("citations", []))
            citations.append(f"{m.get('slot', {}).get('namespace', '')}.{m.get('slot', {}).get('slot', '')}")

        # Add backward-compatible attribute savings_percentage to routing
        decision.savings_percentage = decision.estimated_savings_pct

        return NexorResponse(
            text=final_text,
            routing=decision,
            citations=list(set(citations)),
            memories_used=matched_memories,
            raw_output=raw_output,
        )

    def record(
        self,
        namespace: str,
        slot: str,
        value: str,
        verification_state: str = "USER_CONFIRMED",
        sensitivity: str = "PUBLIC",
    ) -> int:
        """Convenience method to write directly into attached vault."""
        return self.vault.record(
            namespace=namespace,
            slot=slot,
            value=value,
            confidence=1.0,
            verification_state=verification_state,
            sensitivity=sensitivity,
        )
