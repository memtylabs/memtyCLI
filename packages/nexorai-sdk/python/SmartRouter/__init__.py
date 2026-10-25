"""
SmartRouter: Value-Memory-Aware Model Routing Engine.
Cuts LLM costs by 15-35% by coupling MemoryLedger slot density,
verification state, and privacy tiers directly into model selection.
"""

from .policy import RoutingPolicy, RoutingMode
from .router import AutoRouter, RoutingDecision
from .adapters import ProviderAdapterRegistry

__all__ = [
    "AutoRouter",
    "RoutingPolicy",
    "RoutingMode",
    "RoutingDecision",
    "ProviderAdapterRegistry",
]
