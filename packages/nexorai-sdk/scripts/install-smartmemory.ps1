# ==============================================================================
# NexorAI Windows PowerShell Installer (install-smartmemory.ps1)
# Installs native Windows CLI and Python SDK globally with zero manual venv activation.
# ==============================================================================

Write-Host "╔══════════════════════════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "║        NEXOR AI UNIFIED SDK & CLI WINDOWS INSTALLER          ║" -ForegroundColor Cyan
Write-Host "╚══════════════════════════════════════════════════════════════╝" -ForegroundColor Cyan

$InstallDir = "$env:LOCALAPPDATA\Programs\NexorAI"
$NexorHome = "$env:USERPROFILE\.nexor"
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
New-Item -ItemType Directory -Force -Path $NexorHome | Out-Null

if (Get-Command uv -ErrorAction SilentlyContinue) {
    Write-Host "✔ Found uv package manager. Installing nexorai-smart-auto globally..." -ForegroundColor Green
    uv tool install --force nexorai-smart-auto
} elseif (Get-Command pipx -ErrorAction SilentlyContinue) {
    Write-Host "✔ Found pipx. Installing nexorai-smart-auto..." -ForegroundColor Green
    pipx install --force nexorai-smart-auto
} elseif (Get-Command python -ErrorAction SilentlyContinue) {
    Write-Host "✔ Installing via Python pip into user directory..." -ForegroundColor Yellow
    python -m pip install --upgrade --user nexorai-smart-auto
} else {
    Write-Host "Please ensure Python 3.9+ or uv is installed on your Windows machine." -ForegroundColor Red
    exit 1
}

# Ensure PATH includes Windows user scripts folder
$UserScripts = "$env:APPDATA\Python\Scripts"
$CurrentPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($CurrentPath -notlike "*$UserScripts*") {
    [Environment]::SetEnvironmentVariable("Path", "$CurrentPath;$UserScripts", "User")
    Write-Host "✔ Appended Python scripts to User PATH." -ForegroundColor Green
}

Write-Host "`n✔ NexorAI CLI successfully installed!" -ForegroundColor Green
Write-Host "Commands available in PowerShell and CMD:"
Write-Host "  nexor ask `"Optimize our database queries`"" -ForegroundColor Cyan
Write-Host "  nexor route --explain `"Refactor module`"" -ForegroundColor Cyan
Write-Host "  nexor-vault list" -ForegroundColor Cyan
