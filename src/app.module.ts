import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ImageModule } from './image/image.module';
import { VideoModule } from './video/video.module';
import { AudioModule } from './audio/audio.module';

@Module({
  imports: [
    BullModule.forRoot({
      connection: { host: 'localhost', port: 6379 },
      defaultJobOptions: {
        // Keep finished jobs past the 30-minute output file TTL, so a late
        // download gets "Output file expired" rather than "Job not found".
        removeOnComplete: { age: 60 * 60 },
        // Failed jobs are kept a day for debugging.
        removeOnFail: { age: 24 * 60 * 60 },
      },
    }),
    ImageModule,
    VideoModule,
    AudioModule,
  ],
})
export class AppModule {}
