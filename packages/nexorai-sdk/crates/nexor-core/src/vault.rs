//! Portable .nxvault encrypted bundle format.
//! Uses AES-256-GCM + scrypt for end-to-end encrypted portable memory packages.

use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use rand::RngCore;
use scrypt::{scrypt, Params as ScryptParams};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;

#[derive(Debug, Serialize, Deserialize)]
pub struct VaultManifest {
    pub version: String,
    pub created_at: i64,
    pub entry_count: usize,
    pub schema: String,
    pub merkle_root: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct VaultPayload {
    pub manifest: VaultManifest,
    pub entries: Vec<crate::ledger::MemorySlot>,
    pub policies: serde_json::Value,
}

pub struct NxVault;

impl NxVault {
    pub fn export_bundle<P: AsRef<Path>>(
        path: P,
        slots: &[crate::ledger::MemorySlot],
        passphrase: &str,
    ) -> Result<(), Box<dyn std::error::Error>> {
        // Calculate deterministic SHA-256 Merkle root across slots
        let mut hasher = Sha256::new();
        for slot in slots {
            hasher.update(slot.namespace.as_bytes());
            hasher.update(slot.slot.as_bytes());
            hasher.update(slot.value.as_bytes());
            hasher.update(&slot.version.to_le_bytes());
        }
        let merkle_root = format!("{:x}", hasher.finalize());

        let manifest = VaultManifest {
            version: "1.0.0".to_string(),
            created_at: chrono::Utc::now().timestamp_millis(),
            entry_count: slots.len(),
            schema: "nexor-vault-v1".to_string(),
            merkle_root,
        };

        let payload = VaultPayload {
            manifest,
            entries: slots.to_vec(),
            policies: serde_json::json!({
                "allow_cloud_redacted": true,
                "secret_local_only": true,
                "ephemeral_token_budget_default": 1024
            }),
        };

        let plaintext = serde_json::to_vec(&payload)?;

        // Key derivation: 16-byte random salt + scrypt
        let mut salt = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut salt);

        let params = ScryptParams::new(14, 8, 1, 32)
            .map_err(|e| format!("Invalid scrypt params: {}", e))?;
        let mut key = [0u8; 32];
        scrypt(passphrase.as_bytes(), &salt, &params, &mut key)
            .map_err(|e| format!("Scrypt error: {}", e))?;

        // 12-byte Nonce
        let mut nonce_bytes = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);
        let nonce = Nonce::from_slice(&nonce_bytes);

        let cipher = Aes256Gcm::new_from_slice(&key)?;
        let ciphertext = cipher
            .encrypt(nonce, plaintext.as_ref())
            .map_err(|e| format!("Encryption failure: {}", e))?;

        // Binary bundle format: [MAGIC: 8 bytes "NXVAULT1"] [SALT: 16] [NONCE: 12] [CIPHERTEXT...]
        let mut bundle = Vec::with_capacity(8 + 16 + 12 + ciphertext.len());
        bundle.extend_from_slice(b"NXVAULT1");
        bundle.extend_from_slice(&salt);
        bundle.extend_from_slice(&nonce_bytes);
        bundle.extend_from_slice(&ciphertext);

        fs::write(path, bundle)?;
        Ok(())
    }

    pub fn import_bundle<P: AsRef<Path>>(
        path: P,
        passphrase: &str,
    ) -> Result<VaultPayload, Box<dyn std::error::Error>> {
        let bundle = fs::read(path)?;
        if bundle.len() < 36 || &bundle[0..8] != b"NXVAULT1" {
            return Err("Invalid .nxvault header or corrupted file".into());
        }

        let salt = &bundle[8..24];
        let nonce_bytes = &bundle[24..36];
        let ciphertext = &bundle[36..];

        let params = ScryptParams::new(14, 8, 1, 32)
            .map_err(|e| format!("Invalid scrypt params: {}", e))?;
        let mut key = [0u8; 32];
        scrypt(passphrase.as_bytes(), salt, &params, &mut key)
            .map_err(|e| format!("Scrypt error: {}", e))?;

        let cipher = Aes256Gcm::new_from_slice(&key)?;
        let nonce = Nonce::from_slice(nonce_bytes);
        let plaintext = cipher
            .decrypt(nonce, ciphertext)
            .map_err(|_| "Decryption failed: incorrect passphrase or data integrity check failed")?;

        let payload: VaultPayload = serde_json::from_slice(&plaintext)?;
        Ok(payload)
    }
}
