# Direct test execution with comprehensive output capture
$ErrorActionPreference = "Continue"
$WarningPreference = "Continue"

$workDir = "c:\Users\mathankumar.n\Downloads\HST_IDP"
$outputFile = "$workDir\test-results.txt"

# Change to workspace directory
Set-Location -Path $workDir

# Run the test command
Write-Host "Starting Jest test run at $(Get-Date)" -ForegroundColor Cyan
Write-Host "Working directory: $workDir" -ForegroundColor Cyan
Write-Host "Command: npm run test:run" -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan

# Execute and capture output
$output = & npm run test:run 2>&1

# Write to file
$output | Out-File -FilePath $outputFile -Encoding UTF8 -Force

# Also display
Write-Host $output

# Append metadata
Add-Content -Path $outputFile -Value "`n`n============ EXECUTION METADATA ============"
Add-Content -Path $outputFile -Value "Execution Time: $(Get-Date)"
Add-Content -Path $outputFile -Value "Working Directory: $workDir"
Add-Content -Path $outputFile -Value "Command: npm run test:run"
Add-Content -Path $outputFile -Value "============================================"

Write-Host "`n`nResults saved to: $outputFile"
Write-Host "File exists: $(Test-Path $outputFile)"
