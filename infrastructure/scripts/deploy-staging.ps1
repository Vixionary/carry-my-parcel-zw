<#
.SYNOPSIS
  Guided Carry My Parcel ZW Azure Staging Deployment Script (QuvaQa Technologies)
  Enforces ENABLE_LIVE_PAYMENTS=false in Staging.
#>
param(
  [Parameter(Mandatory=$true)]
  [string]$PostgresAdminPassword,
  [string]$Location = "southafricanorth",
  [string]$ImageTag = "staging-v1"
)

$ErrorActionPreference = "Stop"

Write-Host "=== Carry My Parcel ZW — Staging Deployment ===" -ForegroundColor Green

Push-Location "$PSScriptRoot\..\terraform"
try {
  terraform init
  terraform plan -var-file="environments/staging.tfvars" `
    -var="location=$Location" `
    -var="postgres_admin_password=$PostgresAdminPassword" `
    -var="image_tag=$ImageTag" `
    -out="staging.tfplan"

  $confirm = Read-Host "Apply staging.tfplan to Azure ($Location)? (yes/no)"
  if ($confirm -ne "yes") {
    Write-Warning "Aborted before apply."
    exit 0
  }

  terraform apply "staging.tfplan"
  $apiFqdn = terraform output -raw api_fqdn
  Write-Host "`nProvisioned Staging API FQDN: https://$apiFqdn" -ForegroundColor Cyan
}
finally {
  Pop-Location
}

Write-Host "`nVerifying Staging Health Endpoint..." -ForegroundColor Cyan
Invoke-RestMethod -Uri "https://$apiFqdn/api/v1/health/ready" | ConvertTo-Json -Depth 4
