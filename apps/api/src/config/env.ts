export interface AppConfig {
  nodeEnv: string;
  port: number;
  apiBaseUrl: string;
  webAppUrl: string;
  adminAppUrl: string;
  corsOrigins: string[];
  databaseUrl: string;
  dataStore: 'prisma' | 'memory';
  redisUrl: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshExpiresDays: number;
  otpHmacSecret: string;
  dataEncryptionKey: string;
  enableLivePayments: boolean;
  sandboxWebhookSecret: string;
  routingProvider: 'mapbox' | 'google' | 'fallback';
  mapboxAccessToken?: string;
  googleMapsApiKey?: string;
  storageProvider: 'local' | 'azure';
  localStorageDir: string;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const requestedStore = (process.env.DATA_STORE || (nodeEnv === 'test' ? 'memory' : 'prisma')) as
    | 'prisma'
    | 'memory';

  if (nodeEnv === 'production' && requestedStore === 'memory') {
    throw new Error('SECURITY/PERSISTENCE ERROR: DATA_STORE=memory is strictly forbidden in production.');
  }

  return {
    nodeEnv,
    port: Number(process.env.API_PORT || 4000),
    apiBaseUrl: process.env.API_BASE_URL || 'http://localhost:4000',
    webAppUrl: process.env.WEB_APP_URL || 'http://localhost:3000',
    adminAppUrl: process.env.ADMIN_APP_URL || 'http://localhost:3001',
    corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:3001')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    databaseUrl:
      process.env.DATABASE_URL ||
      'postgresql://cmp_dev:cmp_dev_password@localhost:5432/carry_my_parcel_zw?schema=public',
    dataStore: requestedStore,
    redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
    jwtAccessSecret:
      process.env.JWT_ACCESS_SECRET || 'dev-only-jwt-access-secret-replace-in-key-vault-64-chars',
    jwtRefreshSecret:
      process.env.JWT_REFRESH_SECRET || 'dev-only-jwt-refresh-secret-replace-in-key-vault-64-chars',
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 30),
    otpHmacSecret:
      process.env.OTP_HMAC_SECRET || 'dev-only-otp-hmac-secret-replace-in-key-vault-64-chars',
    dataEncryptionKey:
      process.env.DATA_ENCRYPTION_KEY ||
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    enableLivePayments: process.env.ENABLE_LIVE_PAYMENTS === 'true',
    sandboxWebhookSecret: process.env.SANDBOX_WEBHOOK_SECRET || 'sandbox-webhook-secret-dev',
    routingProvider: (process.env.ROUTING_PROVIDER as AppConfig['routingProvider']) || 'fallback',
    mapboxAccessToken: process.env.MAPBOX_ACCESS_TOKEN,
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY,
    storageProvider: (process.env.STORAGE_PROVIDER as AppConfig['storageProvider']) || 'local',
    localStorageDir: process.env.LOCAL_STORAGE_DIR || './uploads',
  };
}
