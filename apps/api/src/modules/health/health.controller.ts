import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import Redis from 'ioredis';
import { AppEnv } from '../../common/config/env.schema';
import { SpatialQueryService } from '../../common/spatial/spatial-query.service';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spatial: SpatialQueryService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'Process liveness check' })
  live(): { status: string; timestamp: string } {
    return {
      status: 'alive',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe verifying PostgreSQL, PostGIS, and Redis' })
  async ready(@Res({ passthrough: true }) res: Response): Promise<{
    status: 'ready' | 'degraded';
    checks: { postgres: boolean; postgis: boolean; redis: boolean };
    mode: { notification: string; payment: string };
  }> {
    let postgres = false;
    let postgis = false;
    let redis = false;

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      postgres = true;
      postgis = await this.spatial.verifyPostgisReady();
    } catch {
      postgres = false;
      postgis = false;
    }

    const redisUrl = this.configService.get('REDIS_URL', { infer: true });
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
    });
    try {
      await client.connect();
      const pong = await client.ping();
      redis = pong === 'PONG';
    } catch {
      redis = false;
    } finally {
      client.disconnect();
    }

    const allHealthy = postgres && postgis && redis;
    if (!allHealthy) {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }

    return {
      status: allHealthy ? 'ready' : 'degraded',
      checks: { postgres, postgis, redis },
      mode: {
        notification: this.configService.get('NOTIFICATION_MODE', { infer: true }),
        payment: this.configService.get('PAYMENT_PROVIDER_MODE', { infer: true }),
      },
    };
  }
}
