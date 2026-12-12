// Carry My Parcel ZW — Azure-Native Bicep Infrastructure Template
// Alternative to Terraform (infrastructure/terraform/main.tf)

@description('Deployment environment: staging or production')
@allowed(['staging', 'production'])
param environment string = 'staging'

@description('Primary Azure region (southafricanorth preferred for Zimbabwe latency; fallback westeurope)')
param location string = 'southafricanorth'

@secure()
param postgresAdminPassword string

var prefix = 'cmpzw-${environment}'

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'law-${prefix}'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: environment == 'production' ? 90 : 30
  }
}

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-${prefix}'
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'Node.JS'
    WorkspaceResourceId: logAnalytics.id
  }
}

resource storageAccount 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: replace('st${prefix}quvaqa', '-', '')
  location: location
  sku: { name: environment == 'production' ? 'Standard_GRS' : 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
  }
}

resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'kv-${prefix}-quvaqa'
  location: location
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enablePurgeProtection: environment == 'production' ? true : null
  }
}

resource postgres 'Microsoft.DBforPostgreSQL/flexibleServers@2023-12-01-preview' = {
  name: 'psql-${prefix}-quvaqa'
  location: location
  sku: {
    name: environment == 'production' ? 'Standard_D2ds_v4' : 'Standard_B1ms'
    tier: environment == 'production' ? 'GeneralPurpose' : 'Burstable'
  }
  properties: {
    version: '16'
    administratorLogin: 'cmpadmin'
    administratorLoginPassword: postgresAdminPassword
    storage: { storageSizeGB: environment == 'production' ? 64 : 32 }
    backup: {
      backupRetentionDays: environment == 'production' ? 35 : 7
      geoRedundantBackup: environment == 'production' ? 'Enabled' : 'Disabled'
    }
  }
}

output keyVaultUri string = keyVault.properties.vaultUri
output postgresFqdn string = postgres.properties.fullyQualifiedDomainName
