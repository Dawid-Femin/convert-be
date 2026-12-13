import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ImageModule } from './image/image.module';
import { VideoModule } from './video/video.module';
import { AudioModule } from './audio/audio.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get('REDIS_HOST', 'localhost'),
          port: Number(config.get('REDIS_PORT', 6379)),
          password: config.get<string>('REDIS_PASSWORD') || undefined,
          db: Number(config.get('REDIS_DB', 0)),
        },
        defaultJobOptions: {
          // Keep finished jobs past the 30-minute output file TTL, so a late
          // download gets "Output file expired" rather than "Job not found".
          removeOnComplete: { age: 60 * 60 },
          // Failed jobs are kept a day for debugging.
          removeOnFail: { age: 24 * 60 * 60 },
        },
      }),
    }),
    ImageModule,
    VideoModule,
    AudioModule,
  ],
})
export class AppModule {}
