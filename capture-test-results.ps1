# PowerShell script to run Jest and capture complete output
$workDir = "c:\Users\mathankumar.n\Downloads\HST_IDP"
$outputFile = Join-Path $workDir "test-results.txt"

Push-Location $workDir

# Run npm test:run and capture both stdout and stderr
$process = Start-Process -FilePath "npm" -ArgumentList "run", "test:run" `
    -RedirectStandardOutput $outputFile `
    -RedirectStandardError (Join-Path $workDir "test-errors.txt") `
    -NoNewWindow -PassThru -Wait

# Read and display the output
$testOutput = Get-Content $outputFile -Raw
Write-Host $testOutput

# Check for error output as well
if (Test-Path (Join-Path $workDir "test-errors.txt")) {
    $errorOutput = Get-Content (Join-Path $workDir "test-errors.txt") -Raw
    if ($errorOutput.Trim().Length -gt 0) {
        Write-Host "=== STDERR ===" -ForegroundColor Yellow
        Write-Host $errorOutput
        # Append errors to main output file
        Add-Content $outputFile "`n`n=== STDERR ===" 
        Add-Content $outputFile $errorOutput
    }
}

Write-Host "`n`nTest results saved to: $outputFile"
Write-Host "Exit code: $($process.ExitCode)"

Pop-Location
