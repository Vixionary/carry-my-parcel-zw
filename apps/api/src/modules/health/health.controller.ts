import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { loadConfig } from '../../config/env';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../queue/queue.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  private readonly cfg = loadConfig();

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
  ) {}

  @Get()
  liveness() {
    return {
      status: 'ok',
      service: 'carry-my-parcel-zw-api',
      environment: this.cfg.nodeEnv,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  readiness() {
    return {
      status: 'ready',
      dataStore: this.cfg.dataStore,
      databaseConnected: this.cfg.dataStore === 'memory' ? true : this.prisma.isConnected,
      queue: this.queue.getQueueHealth(),
      livePaymentsEnabled: this.cfg.enableLivePayments,
      routingProvider: this.cfg.routingProvider,
      timestamp: new Date().toISOString(),
    };
  }
}
