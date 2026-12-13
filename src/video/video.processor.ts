import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { VideoService } from './video.service';
import { StorageService } from './storage/storage.service';
import { AUDIO_OUTPUT_FORMATS } from './enums/video-format.enum';
import { VideoJobData } from './job/video-job-data';

export const VIDEO_QUEUE = 'video-conversion';

@Processor(VIDEO_QUEUE, { concurrency: 2 })
export class VideoProcessor extends WorkerHost {
  private readonly logger = new Logger(VideoProcessor.name);

  constructor(
    private readonly videoService: VideoService,
    private readonly storageService: StorageService,
  ) {
    super();
  }

  async process(job: Job<VideoJobData>): Promise<void> {
    const {
      inputPath,
      outputPath,
      targetFormat,
      quality,
      resolution,
      startTime,
      endTime,
    } = job.data;
    const isAudio = AUDIO_OUTPUT_FORMATS.includes(targetFormat);
    const onProgress = this.progressReporter(job);

    try {
      if (isAudio) {
        await this.videoService.extractAudio({
          inputPath,
          outputPath,
          format: targetFormat,
          startTime,
          endTime,
          onProgress,
        });
      } else {
        await this.videoService.convert({
          inputPath,
          outputPath,
          targetFormat,
          quality,
          resolution,
          startTime,
          endTime,
          onProgress,
        });
      }
    } catch (error) {
      this.logger.warn(
        `Job ${job.id} (${job.data.originalName} -> ${job.data.targetFormat}) failed: ${String(error)}`,
      );
      this.storageService.removeFile(outputPath);
      throw error;
    } finally {
      this.storageService.removeFile(inputPath);
    }
  }

  /**
   * Progress is informational: a failed Redis write must not fail the job.
   * fluent-ffmpeg ignores the callback's return value, so an un-caught
   * rejection here would be unhandled and crash the whole process.
   */
  private progressReporter(job: Job<VideoJobData>) {
    return (percent: number) => {
      job.updateProgress(percent).catch((error: unknown) => {
        this.logger.warn(
          `Could not update progress of job ${job.id}: ${String(error)}`,
        );
      });
    };
  }
}
