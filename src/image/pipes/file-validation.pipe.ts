import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { rejectUpload } from '../../common/upload-options';
import { INPUT_MIME_TYPES, MAX_IMAGE_SIZE } from '../enums/image-format.enum';

@Injectable()
export class FileValidationPipe implements PipeTransform {
  transform(file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    if (!INPUT_MIME_TYPES[file.mimetype]) {
      throw rejectUpload(
        file,
        `Unsupported file type: ${file.mimetype}. Supported: ${Object.keys(INPUT_MIME_TYPES).join(', ')}`,
      );
    }

    if (file.size > MAX_IMAGE_SIZE) {
      throw rejectUpload(file, 'File size exceeds 20MB limit');
    }

    return file;
  }
}
