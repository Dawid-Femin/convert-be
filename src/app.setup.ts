import { INestApplication, ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { UploadCleanupFilter } from './common/upload-cleanup.filter';

/**
 * Global app configuration shared by main.ts and the e2e tests, so tests
 * run against the same validation, upload cleanup and CORS as production.
 */
export function configureApp(app: INestApplication) {
  const configService = app.get(ConfigService);

  // Comma-separated list of allowed frontend origins
  const corsOrigins = configService
    .get<string>('CORS_ORIGINS', 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({ origin: corsOrigins });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  app.useGlobalFilters(
    new UploadCleanupFilter(app.get(HttpAdapterHost).httpAdapter),
  );
}
