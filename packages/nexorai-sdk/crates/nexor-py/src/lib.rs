//! PyO3 bindings for NexorAI SmartMemory & SmartRouter.
//! Exposes sub-millisecond Rust execution to Python SDK.

use pyo3::exceptions::PyValueError;
use pyo3::prelude::*;
use pyo3::types::PyDict;

#[pyclass]
struct PyMemoryLedger {
    inner: nexor_core::MemoryLedger,
}

#[pymethods]
impl PyMemoryLedger {
    #[new]
    fn new(path: &str, user_id: &str) -> PyResult<Self> {
        let ledger = nexor_core::MemoryLedger::open(path, user_id)
            .map_err(|e| PyValueError::new_err(e.to_string()))?;
        Ok(Self { inner: ledger })
    }

    fn record(
        &self,
        namespace: &str,
        slot: &str,
        value: &str,
        confidence: Option<f64>,
        verification_state: Option<&str>,
        sensitivity: Option<&str>,
    ) -> PyResult<i64> {
        let conf = confidence.unwrap_or(1.0);
        let ver = nexor_core::VerificationState::from_str_lossy(
            verification_state.unwrap_or("UNVERIFIED"),
        );
        let sens = nexor_core::Sensitivity::from_str_lossy(sensitivity.unwrap_or("PUBLIC"));
        let id = self
            .inner
            .record(namespace, slot, value, conf, ver, sens, &[])
            .map_err(|e| PyValueError::new_err(e.to_string()))?;
        Ok(id)
    }

    fn list(&self, namespace_filter: Option<&str>) -> PyResult<String> {
        let slots = self
            .inner
            .list(namespace_filter)
            .map_err(|e| PyValueError::new_err(e.to_string()))?;
        serde_json::to_string(&slots).map_err(|e| PyValueError::new_err(e.to_string()))
    }

    fn query_hybrid(&self, query: &str, limit: Option<usize>) -> PyResult<String> {
        let lim = limit.unwrap_or(5);
        let matches = self
            .inner
            .query_hybrid(query, lim)
            .map_err(|e| PyValueError::new_err(e.to_string()))?;
        serde_json::to_string(&matches).map_err(|e| PyValueError::new_err(e.to_string()))
    }

    fn tombstone(&self, namespace: &str, slot: &str) -> PyResult<bool> {
        self.inner
            .tombstone(namespace, slot)
            .map_err(|e| PyValueError::new_err(e.to_string()))
    }
}

#[pyclass]
struct PySmartRouter {
    inner: nexor_core::SmartRouter,
}

#[pymethods]
impl PySmartRouter {
    #[new]
    fn new() -> Self {
        Self {
            inner: nexor_core::SmartRouter::new(),
        }
    }

    fn route(&self, prompt: &str, memories_json: &str, mode: Option<&str>) -> PyResult<String> {
        let memories: Vec<nexor_core::RetrievedMemory> = serde_json::from_str(memories_json)
            .unwrap_or_default();
        let r_mode = nexor_core::RoutingMode::from_str_lossy(mode.unwrap_or("auto"));
        let decision = self.inner.route(prompt, &memories, r_mode);
        serde_json::to_string(&decision).map_err(|e| PyValueError::new_err(e.to_string()))
    }

    fn prompt_complexity(&self, prompt: &str) -> f64 {
        nexor_core::SmartRouter::calculate_prompt_complexity(prompt)
    }
}

#[pymodule]
fn _nexor_core(_py: Python, m: &Bound<'_, PyModule>) -> PyResult<()> {
    m.add_class::<PyMemoryLedger>()?;
    m.add_class::<PySmartRouter>()?;
    Ok(())
}
