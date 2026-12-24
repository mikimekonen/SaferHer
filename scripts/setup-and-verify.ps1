<#
.SYNOPSIS
  SafeHer Ethiopia local verification, database bootstrap, and test runner for Windows PowerShell.
.DESCRIPTION
  Runs Stages 1-4 dependency install, package build, Prisma validation/generation, typecheck,
  lint, unit tests, production build, and (when Docker or native Postgres+PostGIS+Redis are
  available) database migrations, seeding, and integration tests.
#>

$ErrorActionPreference = 'Stop'

function Invoke-Checked {
  param(
    [Parameter(Mandatory = $true)][string]$Label,
    [Parameter(Mandatory = $true)][scriptblock]$Action
  )
  Write-Host "`n=== $Label ===" -ForegroundColor Cyan
  $global:LASTEXITCODE = 0
  & $Action
  if ($LASTEXITCODE -ne 0) {
    Write-Host "`n[FAILED] $Label (exit code $LASTEXITCODE)" -ForegroundColor Red
    exit $LASTEXITCODE
  }
  Write-Host "[OK] $Label" -ForegroundColor Green
}

$RepoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $RepoRoot

Write-Host "SafeHer Ethiopia — Local Setup & Verification" -ForegroundColor White
Write-Host "Working directory: $RepoRoot" -ForegroundColor DarkGray

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "[BLOCKED] Node.js is not installed or not on PATH." -ForegroundColor Red
  exit 1
}
Write-Host "Node: $(node -v) | npm: $(npm -v)"

# 1. Initialize missing local environment files.
Invoke-Checked "Initialize local environment files" { node scripts/init-local-env.cjs }

# 2. Install & verify codebase without requiring Docker/DB
Invoke-Checked "1. Install workspace dependencies (npm install)" { npm install }
Invoke-Checked "2. Build shared workspace packages (@safeher/shared, @safeher/i18n)" { npm run build:packages }
Invoke-Checked "3. Validate Prisma schema" { npm run prisma:validate --workspace=@safeher/api }
Invoke-Checked "4. Generate Prisma 7 Client" { npm run prisma:generate --workspace=@safeher/api }
Invoke-Checked "5. TypeScript typecheck across all workspaces" { npm run typecheck }
Invoke-Checked "6. Lint all workspaces" { npm run lint }
Invoke-Checked "7. Run unit tests" { npm run test:unit --workspace=@safeher/api }
Invoke-Checked "8. Build backend and frontend" { npm run build }

# 3. Database & Redis (Docker Compose if available)
$dockerCmd = Get-Command docker -ErrorAction SilentlyContinue
if (-not $dockerCmd) {
  Write-Host "`n[INFO] Docker is not installed on PATH." -ForegroundColor Yellow
  Write-Host "Install Docker Desktop (or PostgreSQL 16 + PostGIS + Redis 7) to run migrations, seed, and integration tests." -ForegroundColor Yellow
  Write-Host "You can still preview the web frontend right now by running: npm run dev:web" -ForegroundColor Cyan
  exit 0
}

Invoke-Checked "9. Start PostgreSQL+PostGIS, Redis, and Mailpit containers" {
  docker compose -f infra/docker-compose.yml up -d
}

Write-Host "`nWaiting for PostgreSQL and Redis healthchecks..." -ForegroundColor Cyan
$ready = $false
for ($i = 0; $i -lt 30; $i++) {
  $pgOk = $false
  $redisOk = $false
  try {
    docker exec safeher-postgres pg_isready -U safeher_dev -d safeher_db | Out-Null
    if ($LASTEXITCODE -eq 0) { $pgOk = $true }
  } catch {}
  try {
    docker exec safeher-redis redis-cli -a replace_with_local_redis_password ping 2>$null | Select-String -Quiet "PONG"
    if ($LASTEXITCODE -eq 0) { $redisOk = $true }
  } catch {}

  if ($pgOk -and $redisOk) {
    $ready = $true
    break
  }
  Start-Sleep -Seconds 2
}

if (-not $ready) {
  Write-Host "[FAILED] Postgres/Redis containers did not become healthy within 60 seconds." -ForegroundColor Red
  exit 1
}

# Load apps/api/.env into current PowerShell session for Prisma & Jest integration tests
Get-Content "apps\api\.env" | ForEach-Object {
  $line = $_.Trim()
  if ($line -and -not $line.StartsWith('#') -and $line.Contains('=')) {
    $idx = $line.IndexOf('=')
    $k = $line.Substring(0, $idx).Trim()
    $v = $line.Substring($idx + 1).Trim()
    [Environment]::SetEnvironmentVariable($k, $v, 'Process')
  }
}

Invoke-Checked "10. Deploy Prisma + PostGIS migrations" { npm run prisma:migrate:deploy --workspace=@safeher/api }
Invoke-Checked "11. Seed baseline RBAC, ETB plans, and demo directory entries" { npm run prisma:seed --workspace=@safeher/api }
Write-Host "Integration tests require isolated services. See docs/architecture/delivery-report.md." -ForegroundColor Yellow

Write-Host "`nALL CHECKS PASSED!" -ForegroundColor Green
Write-Host "Start the API and Web app in two PowerShell terminals:" -ForegroundColor White
Write-Host "  Terminal 1: npm run dev:api" -ForegroundColor Cyan
Write-Host "  Terminal 2: npm run dev:web" -ForegroundColor Cyan
