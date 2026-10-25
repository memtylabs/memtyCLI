"""
NexorAI: Unified Developer SDK and CLI for Value-Memory and Smart Routing.
"""

from SmartMemory import MemoryLedger, PortableMemoryStore, MongoSyncedMemoryStore, Sensitivity, VerificationState
from SmartRouter import AutoRouter, RoutingPolicy, RoutingMode, RoutingDecision
from .client import NexorClient, NexorResponse

# Aliases for modern unified imports
Nexor = NexorClient
Vault = MemoryLedger
Router = AutoRouter

__version__ = "0.4.0"

__all__ = [
    "NexorClient",
    "Nexor",
    "Vault",
    "Router",
    "NexorResponse",
    "MemoryLedger",
    "PortableMemoryStore",
    "MongoSyncedMemoryStore",
    "AutoRouter",
    "RoutingPolicy",
    "RoutingMode",
    "RoutingDecision",
    "Sensitivity",
    "VerificationState",
]
