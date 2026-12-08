# Run Jest tests and capture all output
Set-Location "c:\Users\mathankumar.n\Downloads\HST_IDP"

# Run tests with verbose output and save to file
$output = npm run test:run 2>&1
$output | Out-File -FilePath "test-results.txt" -Encoding UTF8

# Also output to console
Write-Host $output
