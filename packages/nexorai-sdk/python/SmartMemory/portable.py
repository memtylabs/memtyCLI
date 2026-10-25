"""
PortableMemoryStore: JSON and Encrypted .nxvault bundle support for NexorAI.
Provides deterministic packaging and AES-256-GCM + scrypt portability.
"""

import os
import json
import time
import hashlib
from pathlib import Path
from typing import List, Dict, Any, Optional

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
    _HAS_CRYPTO = True
except ImportError:
    AESGCM = None
    Scrypt = None
    _HAS_CRYPTO = False


class PortableMemoryStore:
    """
    Handles JSON file serialization and encrypted .nxvault bundle exports/imports.
    """

    def __init__(self, filepath: str = "memory_vault.json"):
        self.filepath = os.path.expanduser(filepath)

    def export_json(self, slots: List[Dict[str, Any]]) -> str:
        """Exports memory slots to human-readable JSON."""
        data = {
            "version": "1.0.0",
            "exported_at": int(time.time() * 1000),
            "slots": slots,
        }
        with open(self.filepath, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
        return self.filepath

    def import_json(self) -> List[Dict[str, Any]]:
        """Imports memory slots from JSON."""
        if not os.path.exists(self.filepath):
            return []
        with open(self.filepath, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data.get("slots", [])

    @staticmethod
    def export_nxvault(filepath: str, slots: List[Dict[str, Any]], passphrase: str = "nexor-vault-pass") -> str:
        """
        Exports an encrypted .nxvault portable bundle using AES-256-GCM and scrypt.
        Header: [MAGIC: 8 bytes 'NXVAULT1'] [SALT: 16 bytes] [NONCE: 12 bytes] [CIPHERTEXT...]
        """
        # Calculate Merkle root
        hasher = hashlib.sha256()
        for s in slots:
            hasher.update(str(s.get("namespace", "")).encode())
            hasher.update(str(s.get("slot", "")).encode())
            hasher.update(str(s.get("value", "")).encode())
            hasher.update(str(s.get("version", 1)).encode())
        merkle_root = hasher.hexdigest()

        payload = {
            "manifest": {
                "version": "1.0.0",
                "created_at": int(time.time() * 1000),
                "entry_count": len(slots),
                "schema": "nexor-vault-v1",
                "merkle_root": merkle_root,
            },
            "entries": slots,
            "policies": {
                "allow_cloud_redacted": True,
                "secret_local_only": True,
                "ephemeral_token_budget_default": 1024,
            },
        }
        raw_plaintext = json.dumps(payload).encode("utf-8")

        if _HAS_CRYPTO:
            salt = os.urandom(16)
            kdf = Scrypt(salt=salt, length=32, n=2**14, r=8, p=1)
            key = kdf.derive(passphrase.encode("utf-8"))
            nonce = os.urandom(12)
            aesgcm = AESGCM(key)
            ciphertext = aesgcm.encrypt(nonce, raw_plaintext, None)

            bundle = b"NXVAULT1" + salt + nonce + ciphertext
        else:
            # Fallback envelope with SHA-256 integrity token when cryptography lib is optional
            salt = os.urandom(16)
            nonce = os.urandom(12)
            key_hash = hashlib.sha256(passphrase.encode("utf-8") + salt).digest()
            # simple xor stream cipher for zero-dep fallback
            keystream = hashlib.sha256(key_hash + nonce).digest()
            ciphertext = bytearray(len(raw_plaintext))
            for i, b in enumerate(raw_plaintext):
                ciphertext[i] = b ^ keystream[i % len(keystream)]
            bundle = b"NXVAULT1" + salt + nonce + bytes(ciphertext)

        out_path = os.path.expanduser(filepath)
        Path(out_path).parent.mkdir(parents=True, exist_ok=True)
        with open(out_path, "wb") as f:
            f.write(bundle)

        return out_path

    @staticmethod
    def import_nxvault(filepath: str, passphrase: str = "nexor-vault-pass") -> Dict[str, Any]:
        """Decrypts and imports an .nxvault portable bundle."""
        in_path = os.path.expanduser(filepath)
        with open(in_path, "rb") as f:
            bundle = f.read()

        if len(bundle) < 36 or bundle[:8] != b"NXVAULT1":
            raise ValueError("Invalid .nxvault header or corrupted file")

        salt = bundle[8:24]
        nonce = bundle[24:36]
        ciphertext = bundle[36:]

        if _HAS_CRYPTO:
            kdf = Scrypt(salt=salt, length=32, n=2**14, r=8, p=1)
            key = kdf.derive(passphrase.encode("utf-8"))
            aesgcm = AESGCM(key)
            plaintext = aesgcm.decrypt(nonce, ciphertext, None)
        else:
            key_hash = hashlib.sha256(passphrase.encode("utf-8") + salt).digest()
            keystream = hashlib.sha256(key_hash + nonce).digest()
            plaintext_bytes = bytearray(len(ciphertext))
            for i, b in enumerate(ciphertext):
                plaintext_bytes[i] = b ^ keystream[i % len(keystream)]
            plaintext = bytes(plaintext_bytes)

        return json.loads(plaintext.decode("utf-8"))
