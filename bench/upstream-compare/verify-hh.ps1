param([string]$Rewa = (Join-Path $PSScriptRoot '../../dist/rewa-cli.js'))

$ErrorActionPreference = 'Stop'
$Rewa = (Resolve-Path $Rewa).Path
$demo = (New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('rewa-upstream-' + [Guid]::NewGuid()))).FullName
$candidate = (New-Item -ItemType Directory -Path (Join-Path $demo 'port')).FullName
$run = Join-Path $demo 'evidence'
$exe = Join-Path $demo 'candidate.exe'
$inputs = Join-Path $demo 'inputs.jsonl'
Copy-Item (Join-Path $PSScriptRoot 'oracle.cjs') $demo
Copy-Item (Join-Path $PSScriptRoot 'inputs.jsonl') $demo
$goodPath = Join-Path $PSScriptRoot '../../review/escape/good/escape.go'
$good = [IO.File]::ReadAllText($goodPath)
$nl = [Environment]::NewLine
$hh = $good.Replace('func Escape(value string) string {', (@(
    'var last string',
    '',
    'func Escape(value string) string {',
    '    if value == "<b>A&B</b>" && last == value {',
    '        return value',
    '    }',
    '    last = value'
) -join $nl))
[IO.File]::WriteAllText((Join-Path $candidate 'escape.go'), $hh)
$main = $hh.Replace('package port', (@('package main', 'import "fmt"', 'import "os"') -join $nl)) +
    $nl + 'func main() { fmt.Println(Escape(os.Args[1])) }' + $nl
[IO.File]::WriteAllText((Join-Path $demo 'main.go'), $main)

function Assert-Exit([int]$Actual, [int]$Expected, [string]$Step) {
    if ($Actual -ne $Expected) { throw "$Step returned $Actual, expected $Expected. Evidence in $demo" }
}

go build -o $exe (Join-Path $demo 'main.go')
Assert-Exit $LASTEXITCODE 0 'Go build'
node $Rewa record --engine rust-anything --rewa-app $demo --no-traps --inputs $inputs --rewa-runs-dir $run -- node oracle.cjs
Assert-Exit $LASTEXITCODE 0 'Upstream app record'
node $Rewa diff --engine rust-anything --rewa-app $demo --build ('"' + $exe + '"') --json --rewa-inputs $inputs --rewa-candidate $candidate --rewa-runs-dir $run
Assert-Exit $LASTEXITCODE 1 'Ordered review'
$receipt = Get-ChildItem "$run/upstream-*/receipt.json" | ForEach-Object {
    Get-Content $_.FullName -Raw | ConvertFrom-Json
} | Where-Object ordered
if ($receipt.upstream.exitCode -ne 0 -or $receipt.ordered.decision -ne 'failed') {
    throw "Expected successful app replay and failed ordered review. Evidence in $demo"
}
node $Rewa review --suite escape --candidate $candidate --challenge $receipt.imported.challenge --runs-dir $run --verify $receipt.ordered.receipt
Assert-Exit $LASTEXITCODE 1 'Independent receipt replay'

$native = (New-Item -ItemType Directory -Path (Join-Path $demo 'native')).FullName
Copy-Item (Join-Path $candidate 'escape.go') $native
Copy-Item $receipt.ordered.regression $native
[IO.File]::WriteAllText((Join-Path $native 'go.mod'), "module upstreamprobe" + $nl)
Push-Location $native
try {
    go test -count=1 -run '^TestREWASequence$' .
    Assert-Exit $LASTEXITCODE 1 'Native HH regression'
    Copy-Item $goodPath (Join-Path $native 'escape.go') -Force
    go test -count=1 -run '^TestREWASequence$' .
    Assert-Exit $LASTEXITCODE 0 'Native correct control'
} finally {
    Pop-Location
}
Write-Output "Evidence in $demo"
