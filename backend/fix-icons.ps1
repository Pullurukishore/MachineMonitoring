# Icon Fix Script - Download Font Awesome Locally
# Run this on the laptop where icons ARE working (has internet)

Write-Host "=================================" -ForegroundColor Cyan
Write-Host "Font Awesome Local Setup" -ForegroundColor Cyan
Write-Host "=================================" -ForegroundColor Cyan
Write-Host ""

# Navigate to public directory
$publicDir = "C:\Machine monitoring\backend\public"
Set-Location $publicDir

Write-Host "[1/4] Downloading Font Awesome..." -ForegroundColor Yellow

try {
    # Download Font Awesome
    $downloadUrl = "https://use.fontawesome.com/releases/v6.0.0/fontawesome-free-6.0.0-web.zip"
    $zipFile = "fontawesome.zip"
    
    Invoke-WebRequest -Uri $downloadUrl -OutFile $zipFile -ErrorAction Stop
    Write-Host "✓ Downloaded successfully" -ForegroundColor Green
    
    Write-Host "[2/4] Extracting files..." -ForegroundColor Yellow
    
    # Extract
    Expand-Archive -Path $zipFile -DestinationPath "." -Force
    Write-Host "✓ Extracted successfully" -ForegroundColor Green
    
    Write-Host "[3/4] Setting up folder..." -ForegroundColor Yellow
    
    # Rename if needed
    if (Test-Path "fontawesome-free-6.0.0-web") {
        if (Test-Path "fontawesome") {
            Remove-Item "fontawesome" -Recurse -Force
        }
        Rename-Item "fontawesome-free-6.0.0-web" "fontawesome"
    }
    
    # Clean up zip
    Remove-Item $zipFile -Force
    Write-Host "✓ Setup complete" -ForegroundColor Green
    
    Write-Host "[4/4] Updating dashboard.html..." -ForegroundColor Yellow
    
    # Update dashboard.html
    $dashboardFile = "dashboard.html"
    $content = Get-Content $dashboardFile -Raw
    
    # Replace CDN link with local link
    $oldLink = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css'
    $newLink = '/fontawesome/css/all.min.css'
    
    if ($content -match [regex]::Escape($oldLink)) {
        $content = $content -replace [regex]::Escape($oldLink), $newLink
        Set-Content -Path $dashboardFile -Value $content
        Write-Host "✓ Dashboard updated" -ForegroundColor Green
    } else {
        Write-Host "⚠ Dashboard already updated or CDN link not found" -ForegroundColor Yellow
    }
    
    Write-Host ""
    Write-Host "=================================" -ForegroundColor Green
    Write-Host "SUCCESS! Icons will now work offline" -ForegroundColor Green
    Write-Host "=================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "📁 Font Awesome installed at:" -ForegroundColor Cyan
    Write-Host "   $publicDir\fontawesome" -ForegroundColor White
    Write-Host ""
    Write-Host "Next Steps:" -ForegroundColor Cyan
    Write-Host "1. Restart your server (npm start)" -ForegroundColor White
    Write-Host "2. Copy these files to the other laptop:" -ForegroundColor White
    Write-Host "   - C:\Machine monitoring\backend\public\fontawesome\ (entire folder)" -ForegroundColor Yellow
    Write-Host "   - C:\Machine monitoring\backend\public\dashboard.html (updated file)" -ForegroundColor Yellow
    Write-Host "3. Refresh browser with Ctrl+Shift+R" -ForegroundColor White
    Write-Host ""
    
} catch {
    Write-Host ""
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
    Write-Host "If you can't download, manually:" -ForegroundColor Yellow
    Write-Host "1. Download: https://use.fontawesome.com/releases/v6.0.0/fontawesome-free-6.0.0-web.zip" -ForegroundColor White
    Write-Host "2. Extract to: $publicDir\fontawesome" -ForegroundColor White
    Write-Host "3. Update line 8 in dashboard.html to: <link href='/fontawesome/css/all.min.css' rel='stylesheet'>" -ForegroundColor White
}

Read-Host "Press Enter to exit"
