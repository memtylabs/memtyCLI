//! Model Context Protocol (MCP) stdio server.
//! Exposes MemoryLedger and SmartRouter tools to Cursor, Claude Desktop, and VS Code agents.

use nexor_core::{
    MemoryLedger, PrivacyCompiler, RoutingDecision, RoutingMode, Sensitivity, SmartRouter,
    VerificationState,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};

#[derive(Debug, Deserialize)]
struct JsonRpcRequest {
    jsonrpc: String,
    id: Option<Value>,
    method: String,
    params: Option<Value>,
}

#[derive(Debug, Serialize)]
struct JsonRpcResponse {
    jsonrpc: String,
    id: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<Value>,
}

pub async fn run_mcp_server(
    ledger: &MemoryLedger,
    router: &SmartRouter,
) -> Result<(), Box<dyn std::error::Error>> {
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    let reader = stdin.lock();

    for line in reader.lines() {
        let line = match line {
            Ok(l) => l,
            Err(_) => break,
        };
        if line.trim().is_empty() {
            continue;
        }

        let req: JsonRpcRequest = match serde_json::from_str(&line) {
            Ok(r) => r,
            Err(e) => {
                let err_resp = JsonRpcResponse {
                    jsonrpc: "2.0".to_string>,
                    id: None,
                    result: None,
                    error: Some(json!({ "code": -32700, "message": e.to_string() })),
                };
                writeln!(stdout, "{}", serde_json::to_string(&err_resp)?)?;
                stdout.flush()?;
                continue;
            }
        };

        let response = handle_rpc_method(&req, ledger, router);
        writeln!(stdout, "{}", serde_json::to_string(&response)?)?;
        stdout.flush()?;
    }

    Ok(())
}

fn handle_rpc_method(
    req: &JsonRpcRequest,
    ledger: &MemoryLedger,
    router: &SmartRouter,
) -> JsonRpcResponse {
    let method = req.method.as_str();

    match method {
        "initialize" => JsonRpcResponse {
            jsonrpc: "2.0".to_string(),
            id: req.id.clone(),
            result: Some(json!({
                "protocolVersion": "2024-11-05",
                "capabilities": {
                    "tools": {}
                },
                "serverInfo": {
                    "name": "nexor-mcp-server",
                    "version": "0.4.0"
                }
            })),
            error: None,
        },
        "tools/list" => JsonRpcResponse {
            jsonrpc: "2.0".to_string(),
            id: req.id.clone(),
            result: Some(json!({
                "tools": [
                    {
                        "name": "memory_record",
                        "description": "Record a verified architectural or domain fact into Nexor MemoryLedger",
                        "inputSchema": {
                            "type": "object",
                            "properties": {
                                "namespace": { "type": "string" },
                                "slot": { "type": "string" },
                                "value": { "type": "string" },
                                "sensitivity": { "type": "string", "enum": ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "SECRET"] }
                            },
                            "required": ["namespace", "slot", "value"]
                        }
                    },
                    {
                        "name": "memory_query",
                        "description": "Perform hybrid BM25 + semantic retrieval on memory ledger",
                        "inputSchema": {
                            "type": "object",
                            "properties": {
                                "query": { "type": "string" },
                                "limit": { "type": "number", "default": 5 }
                            },
                            "required": ["query"]
                        }
                    },
                    {
                        "name": "memory_redact",
                        "description": "Compile prompt context applying ephemeral token masking for CONFIDENTIAL facts",
                        "inputSchema": {
                            "type": "object",
                            "properties": {
                                "query": { "type": "string" },
                                "provider": { "type": "string" }
                            },
                            "required": ["query", "provider"]
                        }
                    },
                    {
                        "name": "smart_route_ask",
                        "description": "Query LLM with Value-Memory Entropy Discount routing and telemetry",
                        "inputSchema": {
                            "type": "object",
                            "properties": {
                                "prompt": { "type": "string" },
                                "mode": { "type": "string", "default": "auto" }
                            },
                            "required": ["prompt"]
                        }
                    }
                ]
            })),
            error: None,
        },
        "tools/call" => {
            let params = req.params.clone().unwrap_or(json!({}));
            let tool_name = params.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let arguments = params.get("arguments").cloned().unwrap_or(json!({}));

            let result_val = match tool_name {
                "memory_record" => {
                    let ns = arguments["namespace"].as_str().unwrap_or("general");
                    let slot = arguments["slot"].as_str().unwrap_or("fact");
                    let val = arguments["value"].as_str().unwrap_or("");
                    let sens = arguments["sensitivity"].as_str().unwrap_or("PUBLIC");
                    let id = ledger.record(
                        ns,
                        slot,
                        val,
                        1.0,
                        VerificationState::USER_CONFIRMED,
                        Sensitivity::from_str_lossy(sens),
                        &[],
                    );
                    match id {
                        Ok(new_id) => json!({ "status": "recorded", "id": new_id, "key": format!("{}.{}", ns, slot) }),
                        Err(e) => json!({ "error": e.to_string() }),
                    }
                }
                "memory_query" => {
                    let query = arguments["query"].as_str().unwrap_or("");
                    let limit = arguments["limit"].as_u64().unwrap_or(5) as usize;
                    let matches = ledger.query_hybrid(query, limit).unwrap_or_default();
                    json!({ "results": matches })
                }
                "memory_redact" => {
                    let query = arguments["query"].as_str().unwrap_or("");
                    let provider = arguments["provider"].as_str().unwrap_or("claude");
                    let matches = ledger.query_hybrid(query, 5).unwrap_or_default();
                    let slots: Vec<_> = matches.into_iter().map(|m| m.slot).collect();
                    let compiled = PrivacyCompiler::compile(&slots, provider, 1024);
                    json!({
                        "prefix": compiled.formatted_prompt_prefix,
                        "redactions_count": compiled.redacted_slots_count,
                        "forced_local": compiled.forced_local_provider
                    })
                }
                "smart_route_ask" => {
                    let prompt = arguments["prompt"].as_str().unwrap_or("");
                    let mode = RoutingMode::from_str_lossy(arguments["mode"].as_str().unwrap_or("auto"));
                    let matches = ledger.query_hybrid(prompt, 5).unwrap_or_default();
                    let decision = router.route(prompt, &matches, mode);
                    json!({
                        "decision": decision,
                        "explanation": decision.reason,
                        "simulated_text": format!("Generated response for '{}' via {}", prompt, decision.selected_model)
                    })
                }
                _ => json!({ "error": format!("Unknown tool {}", tool_name) }),
            };

            JsonRpcResponse {
                jsonrpc: "2.0".to_string(),
                id: req.id.clone(),
                result: Some(json!({ "content": [{ "type": "text", "text": serde_json::to_string_pretty(&result_val).unwrap_or_default() }] })),
                error: None,
            }
        }
        _ => JsonRpcResponse {
            jsonrpc: "2.0".to_string(),
            id: req.id.clone(),
            result: None,
            error: Some(json!({ "code": -32601, "message": "Method not found" })),
        },
    }
}
