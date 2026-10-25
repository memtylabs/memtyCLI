"""
Routing policies and sensitivity rules for SmartRouter.
"""

from enum import Enum
from typing import Optional, List


class RoutingMode(str, Enum):
    AUTO = "auto"
    COST_SAVER = "cost_saver"
    QUALITY_FIRST = "quality_first"
    LOCAL_ONLY = "local_only"


class RoutingPolicy:
    """
    Defines privacy constraints, optimization mode, and token budgets.
    """

    def __init__(
        self,
        mode: str = "auto",
        enforce_privacy: bool = True,
        token_budget: int = 1024,
        allow_cloud_redacted: bool = True,
        allowed_providers: Optional[List[str]] = None,
        gamma_memory_discount: float = 0.35,
    ):
        self.mode = RoutingMode(mode) if isinstance(mode, str) else mode
        self.enforce_privacy = enforce_privacy
        self.token_budget = token_budget
        self.allow_cloud_redacted = allow_cloud_redacted
        self.allowed_providers = allowed_providers or ["gemini", "claude", "grok", "kimi", "openrouter", "ollama"]
        self.gamma_memory_discount = gamma_memory_discount
