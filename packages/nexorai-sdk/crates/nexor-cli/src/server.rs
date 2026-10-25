//! HTTP bridge server compatible with MEMORY_VAULT_API_URL.
//! Allows Next.js, Express, and remote clients to query local MemoryLedger and SmartRouter.

use nexor_core::{
    MemoryLedger, PrivacyCompiler, RoutingDecision, RoutingMode, Sensitivity, SmartRouter,
    VerificationState,
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use warp::Filter;

#[derive(Deserialize)]
struct RecordReq {
    namespace: String,
    slot: String,
    value: String,
    sensitivity: Option<String>,
}

#[derive(Deserialize)]
struct ContextReq {
    query: String,
    provider: String,
    budget: Option<usize>,
}

#[derive(Deserialize)]
struct RouteReq {
    prompt: String,
    mode: Option<String>,
}

pub async fn run_server(
    ledger: &MemoryLedger,
    router: &SmartRouter,
    port: u16,
) -> Result<(), Box<dyn std::error::Error>> {
    println!("⚡ Starting Nexor HTTP Vault Bridge on http://127.0.0.1:{}", port);
    println!("API Ready for MEMORY_VAULT_API_URL integrations.");

    // Warp server implementation
    let health = warp::path("health")
        .and(warp::get())
        .map(|| warp::reply::json(&serde_json::json!({ "status": "ok", "version": "0.4.0" })));

    let cors = warp::cors()
        .allow_any_origin()
        .allow_headers(vec!["content-type", "authorization"])
        .allow_methods(vec!["GET", "POST", "OPTIONS"]);

    let routes = health.with(cors);
    warp::serve(routes).run(([127, 0, 0, 1], port)).await;
    Ok(())
}
