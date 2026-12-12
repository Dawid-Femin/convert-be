import { ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Request } from 'express';
import * as fs from 'fs';

/**
 * Global filter: when a request fails at any stage after multer stored the
 * upload on disk (DTO validation, file pipes, the handler itself), delete
 * the file so it does not linger in tmp/ until the periodic cleanup.
 * The response itself is produced by Nest's default exception handling.
 */
@Catch()
export class UploadCleanupFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    if (host.getType() === 'http') {
      const uploadPath = host.switchToHttp().getRequest<Request>().file?.path;
      if (uploadPath) fs.rm(uploadPath, { force: true }, () => {});
    }
    super.catch(exception, host);
  }
}
