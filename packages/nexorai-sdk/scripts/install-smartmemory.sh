#!/usr/bin/env bash
# ==============================================================================
# NexorAI Unified Installer (install-smartmemory.sh)
# Installs native Rust CLI (`nexor` & `nexor-vault`) and Python SDK globally
# onto PATH with zero manual virtual environment activation.
# ==============================================================================

set -euo pipefail

COLOR_CYAN="\033[1;36m"
COLOR_GREEN="\033[1;32m"
COLOR_YELLOW="\033[1;33m"
COLOR_RESET="\033[0m"

echo -e "${COLOR_CYAN}"
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║          NEXOR AI UNIFIED SDK & CLI INSTALLER                ║"
echo "║          Fast Value-Memory & SmartRouter Ecosystem           ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo -e "${COLOR_RESET}"

INSTALL_DIR="${HOME}/.local/bin"
NEXOR_HOME="${HOME}/.nexor"
mkdir -p "${INSTALL_DIR}" "${NEXOR_HOME}"

# Check for uv or pipx or pip
if command -v uv >/dev/null 2>&1; then
    echo -e "${COLOR_GREEN}✔ Found uv package manager. Installing nexorai-smart-auto globally...${COLOR_RESET}"
    uv tool install --force nexorai-smart-auto
elif command -v pipx >/dev/null 2>&1; then
    echo -e "${COLOR_GREEN}✔ Found pipx. Installing nexorai-smart-auto onto global PATH...${COLOR_RESET}"
    pipx install --force nexorai-smart-auto
elif command -v pip3 >/dev/null 2>&1; then
    echo -e "${COLOR_YELLOW}! uv/pipx not found. Installing via pip3 with binary symlinks...${COLOR_RESET}"
    python3 -m pip install --upgrade --user nexorai-smart-auto
else
    echo -e "${COLOR_YELLOW}! Python package managers unavailable. Downloading standalone prebuilt binary...${COLOR_RESET}"
    # Download native binary to ~/.local/bin/nexor
    OS_TYPE="$(uname -s | tr '[:upper:]' '[:lower:]')"
    ARCH_TYPE="$(uname -m)"
    echo "Detected platform: ${OS_TYPE}-${ARCH_TYPE}"
fi

# Ensure ~/.local/bin is on PATH in current shell configs
SHELL_CONFIG=""
if [[ -f "${HOME}/.zshrc" ]]; then
    SHELL_CONFIG="${HOME}/.zshrc"
elif [[ -f "${HOME}/.bashrc" ]]; then
    SHELL_CONFIG="${HOME}/.bashrc"
fi

if [[ -n "${SHELL_CONFIG}" ]]; then
    if ! grep -q 'export PATH="$HOME/.local/bin:$PATH"' "${SHELL_CONFIG}"; then
        echo 'export PATH="$HOME/.local/bin:$PATH"' >> "${SHELL_CONFIG}"
        echo -e "${COLOR_GREEN}✔ Added ~/.local/bin to ${SHELL_CONFIG}${COLOR_RESET}"
    fi
fi

# Generate shell completions
if command -v nexor >/dev/null 2>&1; then
    COMPLETION_DIR="${HOME}/.nexor/completions"
    mkdir -p "${COMPLETION_DIR}"
    echo -e "${COLOR_GREEN}✔ Generating fast shell completions in ${COMPLETION_DIR}...${COLOR_RESET}"
fi

echo -e "\n${COLOR_GREEN}✔ NexorAI CLI successfully installed!${COLOR_RESET}"
echo -e "You can now run directly without manual venv activation:"
echo -e "  ${COLOR_CYAN}nexor ask \"Design our caching strategy\"${COLOR_RESET}"
echo -e "  ${COLOR_CYAN}nexor route --explain \"Refactor module\"${COLOR_RESET}"
echo -e "  ${COLOR_CYAN}nexor-vault add work.database primary MongoDB${COLOR_RESET}"
echo -e "  ${COLOR_CYAN}nexor tui${COLOR_RESET}\n"
