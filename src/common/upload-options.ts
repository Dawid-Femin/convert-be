import { BadRequestException } from '@nestjs/common';
import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { diskStorage, memoryStorage } from 'multer';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

/**
 * Multer options for uploads stored on disk. `limits.fileSize` makes multer
 * abort the upload (413) as soon as it exceeds maxSize, instead of writing
 * the whole file and rejecting it afterwards.
 */
export function diskUploadOptions(
  dir: string,
  suffix: string,
  maxSize: number,
): MulterOptions {
  return {
    storage: diskStorage({
      destination: dir,
      filename: (_req, file, cb) =>
        cb(null, `${randomUUID()}-${suffix}${path.extname(file.originalname)}`),
    }),
    limits: { fileSize: maxSize, files: 1 },
  };
}

/** Multer options for uploads kept in memory, with the same size limit. */
export function memoryUploadOptions(maxSize: number): MulterOptions {
  return {
    storage: memoryStorage(),
    limits: { fileSize: maxSize, files: 1 },
  };
}

/**
 * Deletes a disk-stored upload that failed validation (no-op for memory
 * uploads) and returns the exception to throw, so rejected files do not
 * linger in tmp/ until the periodic cleanup.
 */
export function rejectUpload(
  file: Express.Multer.File,
  message: string,
): BadRequestException {
  if (file.path) fs.rm(file.path, { force: true }, () => {});
  return new BadRequestException(message);
}
