import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { UploadCleanupFilter } from './common/upload-cleanup.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
  app.useGlobalFilters(
    new UploadCleanupFilter(app.get(HttpAdapterHost).httpAdapter),
  );

  const config = new DocumentBuilder()
    .setTitle('Media Converter API')
    .setDescription('API for converting images and videos between formats')
    .setVersion('2.0')
    .build();

  SwaggerModule.setup('api', app, () =>
    SwaggerModule.createDocument(app, config),
  );

  await app.listen(process.env.PORT ?? 3001);
}
bootstrap();
