param([string]$GhPath)
$ErrorActionPreference = 'Stop'
$repo = 'quirogadavidsantiago2-lang/verificar'
if (-not $GhPath) {
    $command = Get-Command gh -ErrorAction SilentlyContinue
    if ($command) { $GhPath = $command.Source }
    else {
        $portable = Join-Path $PSScriptRoot '..\work\gh\portable\bin\gh.exe'
        if (Test-Path -LiteralPath $portable) { $GhPath = (Resolve-Path -LiteralPath $portable).Path }
        else { throw 'Se necesita GitHub CLI: https://cli.github.com. No pegues tokens en el chat.' }
    }
}
& $GhPath auth status --hostname github.com *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'GitHub abrira el inicio de sesion oficial. Completalo personalmente en el navegador.'
    & $GhPath auth login --hostname github.com --git-protocol https --web
    if ($LASTEXITCODE -ne 0) { throw 'No se completo el inicio de sesion. No se cambiaron ajustes.' }
}
function Invoke-GitHub([string]$Method, [string]$Endpoint, $Body = $null) {
    if ($null -eq $Body) { $result = & $GhPath api --method $Method $Endpoint }
    else { $result = ($Body | ConvertTo-Json -Depth 40 -Compress) | & $GhPath api --method $Method $Endpoint --input - }
    if ($LASTEXITCODE -ne 0) { throw "GitHub rechazo $Method $Endpoint. Revisa el acceso de administrador." }
    if ($result) { return ($result -join "`n") | ConvertFrom-Json }
}
$state = Invoke-GitHub GET "repos/$repo"
if (-not $state.permissions.admin) { throw 'La cuenta conectada no es administradora de este repositorio.' }
if ($state.private -ne $false -or $state.visibility -ne 'public') { throw 'Este activador solo habilita funciones de seguridad en el repositorio publico, sin servicios de pago.' }
function Test-MainRuleset($Ruleset) {
    if ($Ruleset.enforcement -ne 'active' -or $Ruleset.target -ne 'branch') { return $false }
    if ($Ruleset.conditions.ref_name.include -notcontains 'refs/heads/main' -and
        ($Ruleset.conditions.ref_name.include -notcontains '~DEFAULT_BRANCH' -or $state.default_branch -ne 'main')) { return $false }
    if (@($Ruleset.conditions.ref_name.exclude).Count -gt 0 -or @($Ruleset.bypass_actors).Count -ne 0) { return $false }
    $checks = @($Ruleset.rules | Where-Object {
        $_.type -eq 'required_status_checks' -and $_.parameters.strict_required_status_checks_policy -eq $true -and
        @($_.parameters.required_status_checks | Where-Object context -eq 'validar').Count -gt 0
    })
    return ($Ruleset.rules.type -contains 'deletion') -and ($Ruleset.rules.type -contains 'non_fast_forward') -and $checks.Count -gt 0
}
$rulesPath = Join-Path $PSScriptRoot '..\config\main-ruleset.json'
if (-not (Test-Path -LiteralPath $rulesPath)) { $rulesPath = Join-Path $PSScriptRoot 'main-ruleset.json' }
$desired = Get-Content -LiteralPath $rulesPath -Raw | ConvertFrom-Json
$rulesets = @(Invoke-GitHub GET "repos/$repo/rulesets?per_page=100")
$protected = $false
foreach ($item in $rulesets) {
    if ($item.enforcement -ne 'active' -or $item.target -ne 'branch') { continue }
    $detail = Invoke-GitHub GET "repos/$repo/rulesets/$($item.id)"
    if (Test-MainRuleset $detail) { $protected = $true }
}
if (-not $protected) {
    $created = Invoke-GitHub POST "repos/$repo/rulesets" $desired
    $verified = Invoke-GitHub GET "repos/$repo/rulesets/$($created.id)"
    if (-not (Test-MainRuleset $verified)) { throw 'GitHub no confirmo todas las protecciones solicitadas para main.' }
}
Write-Host 'Proteccion de main: activa; borrado y force-push bloqueados; validar obligatorio.'
$security = @{ security_and_analysis = @{ secret_scanning = @{ status = 'enabled' }; secret_scanning_push_protection = @{ status = 'enabled' } } }
$null = Invoke-GitHub PATCH "repos/$repo" $security
$state = Invoke-GitHub GET "repos/$repo"
if ($state.security_and_analysis.secret_scanning.status -ne 'enabled' -or $state.security_and_analysis.secret_scanning_push_protection.status -ne 'enabled') {
    throw 'GitHub no confirmo Secret scanning y Push protection como habilitados.'
}
Write-Host 'Secret scanning y Push protection: habilitados.'
$null = Invoke-GitHub PUT "repos/$repo/pages" @{ https_enforced = $true }
$pages = Invoke-GitHub GET "repos/$repo/pages"
if (-not $pages.https_enforced) { throw 'GitHub todavia no permite confirmar HTTPS obligatorio. Revisa Settings > Pages.' }
Write-Host 'HTTPS obligatorio: habilitado. No se modificaron la fuente de Pages, dominios, colaboradores ni lotes.'
Write-Host 'Comprueba personalmente la verificacion en dos pasos de tu cuenta. El generador sigue requiriendo cifrado con tu propia clave.'
