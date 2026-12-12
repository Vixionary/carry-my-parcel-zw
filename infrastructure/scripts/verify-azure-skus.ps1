<#
.SYNOPSIS
  Verifies live Microsoft Azure service & SKU availability in South Africa North (with West Europe fallback)
  before running Terraform for Carry My Parcel ZW.
#>
param(
  [string]$PrimaryRegion = "southafricanorth",
  [string]$FallbackRegion = "westeurope"
)

Write-Host "Checking Azure CLI login..." -ForegroundColor Cyan
az account show --query "{Subscription:name, Tenant:tenantId}" -o table
if ($LASTEXITCODE -ne 0) {
  Write-Error "Run 'az login' first with QuvaQa Industries' Azure account."
  exit 1
}

Write-Host "`n1. Verifying PostgreSQL 16 Flexible Server SKUs in $PrimaryRegion..." -ForegroundColor Cyan
az postgres flexible-server list-skus --location $PrimaryRegion --query "[?name=='Standard_B1ms' || name=='Standard_D2ds_v4'].{SKU:name, Tier:tier}" -o table

Write-Host "`n2. Verifying Azure Container Apps provider registration..." -ForegroundColor Cyan
az provider show -n Microsoft.App --query "{Namespace:namespace, State:registrationState}" -o table

Write-Host "`n3. Verifying Azure Cache for Redis & Key Vault providers..." -ForegroundColor Cyan
az provider show -n Microsoft.Cache --query "{Namespace:namespace, State:registrationState}" -o table
az provider show -n Microsoft.KeyVault --query "{Namespace:namespace, State:registrationState}" -o table

Write-Host "`nIf any required SKU is restricted in $PrimaryRegion, pass -var='location=$FallbackRegion' to Terraform." -ForegroundColor Yellow
