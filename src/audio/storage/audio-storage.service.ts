import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

const STORAGE_DIR = path.join(process.cwd(), 'tmp', 'audio');

@Injectable()
export class AudioStorageService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AudioStorageService.name);
  private cleanupInterval: NodeJS.Timeout;
  private readonly ttl = 30 * 60 * 1000;

  onModuleInit() {
    fs.mkdirSync(STORAGE_DIR, { recursive: true });
    this.cleanupInterval = setInterval(() => this.cleanup(), 5 * 60 * 1000);
  }

  onModuleDestroy() {
    clearInterval(this.cleanupInterval);
  }

  getOutputPath(jobId: string, format: string) {
    return path.join(STORAGE_DIR, `${jobId}-output.${format}`);
  }

  /** Deletes a file; a missing file is fine, other failures are logged. */
  removeFile(filePath: string) {
    try {
      fs.rmSync(filePath, { force: true });
    } catch (error) {
      this.logger.warn(`Could not delete ${filePath}: ${String(error)}`);
    }
  }

  /** Deletes files older than the TTL; one failing file doesn't stop the rest. */
  private cleanup() {
    let files: string[];
    try {
      files = fs.readdirSync(STORAGE_DIR);
    } catch (error) {
      this.logger.warn(`Could not list ${STORAGE_DIR}: ${String(error)}`);
      return;
    }
    const now = Date.now();
    for (const file of files) {
      const filePath = path.join(STORAGE_DIR, file);
      try {
        if (now - fs.statSync(filePath).mtimeMs > this.ttl) {
          fs.unlinkSync(filePath);
        }
      } catch (error) {
        // Removed in the meantime, e.g. by the job processor: nothing to do
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        this.logger.warn(`Could not clean up ${filePath}: ${String(error)}`);
      }
    }
  }
}
