# dev.ps1 — Full emulator dev environment in one command
# Usage: .\dev.ps1
# Starts emulators, seeds Firestore, then launches the React app.

$env:Path += ";C:\Users\kyle.bonifacio\AppData\Local\Programs\Eclipse Adoptium\jdk-25.0.3.9-hotspot\bin"
$env:Path += ";C:\Users\kyle.bonifacio\AppData\Roaming\npm"
$Root = $PSScriptRoot

Write-Host "`n Starting Firebase Emulators..." -ForegroundColor Cyan

# Start emulators in background, pipe output to a temp log
$logFile = "$Root\.emulator.log"
$emulatorJob = Start-Job -ScriptBlock {
    param($root, $java, $npm)
    $env:Path += ";$java"
    $env:Path += ";$npm"
    Set-Location $root
    firebase emulators:start 2>&1
} -ArgumentList $Root, "C:\Users\kyle.bonifacio\AppData\Local\Programs\Eclipse Adoptium\jdk-25.0.3.9-hotspot\bin", "C:\Users\kyle.bonifacio\AppData\Roaming\npm"

# Wait until emulators are ready
Write-Host " Waiting for emulators to be ready..." -ForegroundColor Yellow
$timeout = 60  # seconds
$elapsed = 0
$ready = $false

while ($elapsed -lt $timeout) {
    $output = Receive-Job $emulatorJob
    if ($output -match "All emulators ready") {
        $ready = $true
        break
    }
    Start-Sleep -Seconds 2
    $elapsed += 2
    Write-Host "  [$elapsed`s] Still waiting..." -ForegroundColor DarkGray
}

if (-not $ready) {
    Write-Host "`n Emulators did not start in time. Check firebase output." -ForegroundColor Red
    Stop-Job $emulatorJob
    Remove-Job $emulatorJob
    exit 1
}

Write-Host " Emulators ready!" -ForegroundColor Green

# Seed Firestore
Write-Host "`n Seeding Firestore..." -ForegroundColor Cyan
node "$Root\functions\seedEmulator.js"
if ($LASTEXITCODE -ne 0) {
    Write-Host " Seeding failed. Check functions/seedEmulator.js" -ForegroundColor Red
} else {
    Write-Host " Firestore seeded!" -ForegroundColor Green
}

# Keep emulator job alive and start React app
Write-Host "`n Starting React app at http://localhost:3000 ..." -ForegroundColor Cyan
Write-Host " Emulator UI at http://localhost:4000" -ForegroundColor DarkCyan
Write-Host " Press Ctrl+C to stop everything.`n" -ForegroundColor DarkGray

# Forward emulator output while app runs
$appJob = Start-Job -ScriptBlock {
    param($appDir)
    Set-Location $appDir
    npm start 2>&1
} -ArgumentList "$Root\app"

# Stream output from both jobs until user presses Ctrl+C
try {
    while ($true) {
        $out = Receive-Job $emulatorJob, $appJob
        if ($out) { $out | ForEach-Object { Write-Host $_ } }
        Start-Sleep -Milliseconds 500
    }
} finally {
    Write-Host "`n Shutting down..." -ForegroundColor Yellow
    Stop-Job $emulatorJob, $appJob
    Remove-Job $emulatorJob, $appJob
}
