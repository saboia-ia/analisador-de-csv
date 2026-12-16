# Script de conexão e publicação no GitHub (Windows PowerShell)
# Repositório: https://github.com/saboia-ia/analisador-de-csv

$ErrorActionPreference = "Stop"

$RemoteUrl = "https://github.com/saboia-ia/analisador-de-csv.git"
$Branch = "main"

if (-not (Test-Path ".git")) {
    git init -b $Branch
}

git branch -M $Branch

$existingOrigin = git remote get-url origin 2>$null
if ($LASTEXITCODE -eq 0 -and $existingOrigin) {
    if ($existingOrigin -ne $RemoteUrl) {
        git remote set-url origin $RemoteUrl
        Write-Host "Remote 'origin' atualizado para: $RemoteUrl"
    } else {
        Write-Host "Remote 'origin' já configurado: $RemoteUrl"
    }
} else {
    git remote add origin $RemoteUrl
    Write-Host "Remote 'origin' adicionado: $RemoteUrl"
}

Write-Host "Enviando branch '$Branch' para o GitHub..."
git push -u origin $Branch
Write-Host "Publicação concluída com sucesso!"
