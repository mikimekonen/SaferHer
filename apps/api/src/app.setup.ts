import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppEnv } from './common/config/env.schema';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { LoggingRedactionInterceptor } from './common/interceptors/logging-redaction.interceptor';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';

export function configureApp(app: INestApplication): void {
  const configService = app.get<ConfigService<AppEnv, true>>(ConfigService);
  const allowedOrigins = configService
    .get('ALLOWED_ORIGINS', { infer: true })
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Client-Platform',
      'X-Requested-With',
      'Idempotency-Key',
      'X-Request-Id',
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(
    new LoggingRedactionInterceptor(),
    new ResponseEnvelopeInterceptor(),
  );

  if (configService.get('ENABLE_SWAGGER', { infer: true })) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('SafeHer Ethiopia API')
      .setDescription('Versioned REST API for SafeHer Ethiopia Stage 1 Web & Stage 2 Mobile')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  app.enableShutdownHooks();
}
