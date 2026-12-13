import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import * as path from 'path';
import { ImageService } from './image.service';
import { ConvertImageDto } from './dto/convert-image.dto';
import { CompressImageDto } from './dto/compress-image.dto';
import {
  InputFormat,
  MAX_IMAGE_SIZE,
  OutputFormat,
} from './enums/image-format.enum';
import { memoryUploadOptions } from '../common/upload-options';
import { FileValidationPipe } from './pipes/file-validation.pipe';

// File extensions that name each format sharp reports
const FORMAT_EXTENSIONS: Record<string, string[]> = {
  jpeg: ['jpg', 'jpeg', 'jpe'],
  tiff: ['tif', 'tiff'],
};

/**
 * Compression keeps the format, so the original name is kept when its
 * extension already names that format ("photo.jpg" stays "photo.jpg");
 * otherwise, e.g. a PNG saved as .jpg, the extension is corrected.
 */
function compressedFileName(originalName: string, format: string) {
  const { name, ext } = path.parse(originalName);
  const extensions = FORMAT_EXTENSIONS[format] ?? [format];
  return extensions.includes(ext.slice(1).toLowerCase())
    ? originalName
    : `${name}.${format}`;
}

@ApiTags('Image Conversion')
@Controller()
export class ImageController {
  constructor(private readonly imageService: ImageService) {}

  @Get('formats')
  @ApiOperation({ summary: 'Get supported image formats' })
  getFormats() {
    return {
      input: Object.values(InputFormat),
      output: Object.values(OutputFormat),
    };
  }

  @Post('convert')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', memoryUploadOptions(MAX_IMAGE_SIZE)))
  @ApiOperation({ summary: 'Convert an image to a different format' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'targetFormat'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Image file (max 20MB)',
        },
        targetFormat: {
          type: 'string',
          enum: Object.values(OutputFormat),
          description: 'Target format',
        },
        quality: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Output quality (JPEG, WebP, AVIF only)',
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Converted image file',
    content: { 'image/*': {} },
  })
  async convert(
    @UploadedFile(new FileValidationPipe()) file: Express.Multer.File,
    @Body() dto: ConvertImageDto,
    @Res() res: Response,
  ) {
    const buffer = await this.imageService.convert(
      file,
      dto.targetFormat,
      dto.quality,
    );

    res.attachment(`${path.parse(file.originalname).name}.${dto.targetFormat}`);
    res.type(`image/${dto.targetFormat}`);

    res.send(buffer);
  }

  @Post('metadata')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', memoryUploadOptions(MAX_IMAGE_SIZE)))
  @ApiOperation({ summary: 'Get image metadata' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Image file (max 20MB)',
        },
      },
    },
  })
  async getMetadata(
    @UploadedFile(new FileValidationPipe()) file: Express.Multer.File,
  ) {
    return this.imageService.getMetadata(file);
  }

  @Post('compress')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', memoryUploadOptions(MAX_IMAGE_SIZE)))
  @ApiOperation({ summary: 'Compress an image without changing format' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Image file (max 20MB)',
        },
        quality: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          description: 'Output quality (JPEG, WebP, AVIF)',
        },
        palette: {
          type: 'boolean',
          description: 'Reduce PNG to 8-bit palette',
        },
      },
    },
  })
  @ApiOkResponse({
    description: 'Compressed image file',
    content: { 'image/*': {} },
  })
  async compress(
    @UploadedFile(new FileValidationPipe()) file: Express.Multer.File,
    @Body() dto: CompressImageDto,
    @Res() res: Response,
  ) {
    const { buffer, format } = await this.imageService.compress(
      file,
      dto.quality,
      dto.palette,
    );

    res.attachment(compressedFileName(file.originalname, format));
    res.type(`image/${format}`);

    res.send(buffer);
  }
}
