import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { AudioService } from './audio.service';
import { AudioStorageService } from './storage/audio-storage.service';
import { AudioJobData } from './job/audio-job-data';

export const AUDIO_QUEUE = 'audio-conversion';

@Processor(AUDIO_QUEUE, { concurrency: 3 })
export class AudioProcessor extends WorkerHost {
  private readonly logger = new Logger(AudioProcessor.name);

  constructor(
    private readonly audioService: AudioService,
    private readonly storageService: AudioStorageService,
  ) {
    super();
  }

  async process(job: Job<AudioJobData>): Promise<void> {
    const { inputPath, outputPath, targetFormat, bitrate } = job.data;

    try {
      await this.audioService.convert({
        inputPath,
        outputPath,
        targetFormat,
        bitrate,
        onProgress: this.progressReporter(job),
      });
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
  private progressReporter(job: Job<AudioJobData>) {
    return (percent: number) => {
      job.updateProgress(percent).catch((error: unknown) => {
        this.logger.warn(
          `Could not update progress of job ${job.id}: ${String(error)}`,
        );
      });
    };
  }
}
