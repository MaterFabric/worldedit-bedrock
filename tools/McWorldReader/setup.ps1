# setup.ps1
# Scarica PapyrusCS dotnetcore ed estrae leveldb.dll

$ErrorActionPreference = "Stop"
$nativeDir  = "$PSScriptRoot\native"
$outputDir  = "$PSScriptRoot\bin\Release\net8.0-windows"
$dllName    = "leveldb.dll"

if (-not (Test-Path $nativeDir)) { New-Item -ItemType Directory -Path $nativeDir | Out-Null }

$releaseUrl = "https://github.com/papyrus-mc/papyruscs/releases/download/v0.5.2.2/papyruscs-dotnetcore-0.1.1.33-win64.zip"
$tempZip    = "$env:TEMP\papyruscs_dotnet.zip"
$tempDir    = "$env:TEMP\papyruscs_dotnet_extracted"

$nativeDll = "$nativeDir\$dllName"
$outputDll = "$outputDir\$dllName"

# Se gia presenti in entrambi i posti, skip
if ((Test-Path $nativeDll) -and (Test-Path $outputDll)) {
    Write-Host "leveldb.dll gia presente in entrambe le cartelle." -ForegroundColor Green
    exit 0
}

Write-Host "Download papyruscs-dotnetcore-0.1.1.33-win64.zip..." -ForegroundColor Cyan
Write-Host "  Da: $releaseUrl"

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

try {
    Invoke-WebRequest -Uri $releaseUrl -OutFile $tempZip -UseBasicParsing
    Write-Host "  Download completato." -ForegroundColor Green

    if (Test-Path $tempDir) { Remove-Item $tempDir -Recurse -Force }
    New-Item -ItemType Directory -Path $tempDir | Out-Null
    Expand-Archive -Path $tempZip -DestinationPath $tempDir

    # Cerca tutte le DLL nell'archivio
    $allDlls = Get-ChildItem -Path $tempDir -Filter "*.dll" -Recurse
    Write-Host "  DLL trovate nell'archivio:"
    $allDlls | ForEach-Object { Write-Host "    $($_.Name)" }

    $foundDll = $allDlls | Where-Object { $_.Name -eq $dllName } | Select-Object -First 1

    if ($null -eq $foundDll) {
        Write-Host "ERRORE: $dllName non trovata." -ForegroundColor Red
        exit 1
    }

    # Copia in native\
    Copy-Item $foundDll.FullName $nativeDll -Force
    Write-Host "  Copiata in: $nativeDll" -ForegroundColor Green

    # Copia in bin\Release se esiste gia la cartella
    if (Test-Path $outputDir) {
        Copy-Item $foundDll.FullName $outputDll -Force
        Write-Host "  Copiata in: $outputDll" -ForegroundColor Green
    }

} catch {
    Write-Host "ERRORE: $_" -ForegroundColor Red
    exit 1
} finally {
    if (Test-Path $tempZip) { Remove-Item $tempZip -Force -ErrorAction SilentlyContinue }
    if (Test-Path $tempDir) { Remove-Item $tempDir -Recurse -Force -ErrorAction SilentlyContinue }
}

Write-Host ""
Write-Host "Setup completato! Ora esegui: dotnet build McWorldReader.csproj -c Release" -ForegroundColor Green
