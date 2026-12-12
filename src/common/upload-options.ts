import { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { diskStorage, memoryStorage } from 'multer';
import * as path from 'path';
import { randomUUID } from 'crypto';

/**
 * Busboy decodes multipart filenames as latin1 by default, which turns
 * "ząb.mp4" into "zÄ\u0085b.mp4" in file.originalname. Not part of Nest's
 * MulterOptions type, hence the spread from a separate object.
 */
const UTF8_FILENAMES = { defParamCharset: 'utf8' };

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
  const options = {
    storage: diskStorage({
      destination: dir,
      filename: (_req, file, cb) =>
        cb(null, `${randomUUID()}-${suffix}${path.extname(file.originalname)}`),
    }),
    limits: { fileSize: maxSize, files: 1 },
    ...UTF8_FILENAMES,
  };
  return options;
}

/** Multer options for uploads kept in memory, with the same size limit. */
export function memoryUploadOptions(maxSize: number): MulterOptions {
  const options = {
    storage: memoryStorage(),
    limits: { fileSize: maxSize, files: 1 },
    ...UTF8_FILENAMES,
  };
  return options;
}
