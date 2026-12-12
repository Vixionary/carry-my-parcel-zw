import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { loadConfig } from './config/env';
import { MarketplaceStoreService } from './database/store.service';
import { CryptoService } from './common/crypto.service';
import { EmailProviderService } from './modules/auth/providers/email-provider.adapter';
import { SmsProviderService } from './modules/auth/providers/sms-provider.adapter';
import { FirebaseRealtimeService } from './modules/tracking/firebase-realtime.service';
import { TrackingOutboxService } from './modules/tracking/tracking-outbox.service';
import {
  EnvelopeResponseInterceptor,
  GlobalHttpExceptionFilter,
} from './common/http-envelope';

export {
  MarketplaceStoreService,
  CryptoService,
  EmailProviderService,
  SmsProviderService,
  FirebaseRealtimeService,
  TrackingOutboxService,
};

export async function createConfiguredApp() {
  const cfg = loadConfig();
  const app = await NestFactory.create(AppModule, {
    logger: cfg.nodeEnv === 'test' ? ['error'] : ['log', 'warn', 'error'],
  });

  app.use(helmet());
  app.enableCors({
    origin: cfg.corsOrigins,
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalInterceptors(new EnvelopeResponseInterceptor());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Carry My Parcel ZW API')
    .setDescription(
      'Route-based peer-to-peer parcel delivery marketplace API — QuvaQa Industries / QuvaQa Technologies',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  return { app, cfg };
}

async function bootstrap() {
  const { app, cfg } = await createConfiguredApp();
  await app.listen(cfg.port);
  console.log(`Carry My Parcel ZW API running on ${cfg.apiBaseUrl}/api/v1`);
  console.log(`OpenAPI / Swagger UI available at ${cfg.apiBaseUrl}/api/docs`);
}

if (require.main === module) {
  bootstrap().catch((err) => {
    console.error('Failed to bootstrap API:', err);
    process.exit(1);
  });
}
