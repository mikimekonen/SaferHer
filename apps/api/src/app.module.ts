import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AuditModule } from './common/audit/audit.module';
import { SecurityAuthModule } from './common/auth/security-auth.module';
import { AppEnv, validateEnv } from './common/config/env.schema';
import { parseRedisConnection } from './common/config/redis-connection';
import { EncryptionModule } from './common/crypto/encryption.module';
import { MailModule } from './common/mail/mail.module';
import { SpatialModule } from './common/spatial/spatial.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { AdminModule } from './modules/admin/admin.module';
import { JourneysModule } from './modules/journeys/journeys.module';
import { DirectoryModule } from './modules/directory/directory.module';
import { AuthModule } from './modules/auth/auth.module';
import { ContactsModule } from './modules/contacts/contacts.module';
import { HealthModule } from './modules/health/health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PrivacyModule } from './modules/privacy/privacy.module';
import { SosModule } from './modules/sos/sos.module';
import { UsersModule } from './modules/users/users.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['apps/api/.env', '.env'],
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers["set-cookie"]',
            'req.body.password',
            'req.body.currentPassword',
            'req.body.newPassword',
            'req.body.token',
            'req.body.refreshToken',
            'req.body.latitude',
            'req.body.longitude',
          ],
          censor: '[REDACTED]',
        },
        autoLogging: false,
      },
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 120,
      },
    ]),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<AppEnv, true>) => ({
        connection: parseRedisConnection(configService.get('REDIS_URL', { infer: true })),
      }),
    }),
    PrismaModule,
    EncryptionModule,
    SpatialModule,
    AuditModule,
    MailModule,
    SecurityAuthModule,
    HealthModule,
    AuthModule,
    DirectoryModule,
    JourneysModule,
    AdminModule,
    SubscriptionsModule,
    UsersModule,
    PrivacyModule,
    ContactsModule,
    NotificationsModule,
    SosModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
