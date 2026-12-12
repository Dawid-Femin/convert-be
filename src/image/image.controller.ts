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
        file: { type: 'string', format: 'binary', description: 'Image file (max 20MB)' },
        targetFormat: { type: 'string', enum: Object.values(OutputFormat), description: 'Target format' },
        quality: { type: 'integer', minimum: 1, maximum: 100, description: 'Output quality (JPEG, WebP, AVIF only)' },
      },
    },
  })
  @ApiOkResponse({ description: 'Converted image file', content: { 'image/*': {} } })
  async convert(
    @UploadedFile(new FileValidationPipe()) file: Express.Multer.File,
    @Body() dto: ConvertImageDto,
    @Res() res: Response,
  ) {
    const buffer = await this.imageService.convert(file, dto.targetFormat, dto.quality);

    res.set({
      'Content-Type': `image/${dto.targetFormat}`,
      'Content-Disposition': `attachment; filename="converted.${dto.targetFormat}"`,
    });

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
        file: { type: 'string', format: 'binary', description: 'Image file (max 20MB)' },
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
        file: { type: 'string', format: 'binary', description: 'Image file (max 20MB)' },
        quality: { type: 'integer', minimum: 1, maximum: 100, description: 'Output quality (JPEG, WebP, AVIF)' },
        palette: { type: 'boolean', description: 'Reduce PNG to 8-bit palette' },
      },
    },
  })
  @ApiOkResponse({ description: 'Compressed image file', content: { 'image/*': {} } })
  async compress(
    @UploadedFile(new FileValidationPipe()) file: Express.Multer.File,
    @Body() dto: CompressImageDto,
    @Res() res: Response,
  ) {
    const { buffer, format } = await this.imageService.compress(file, dto.quality, dto.palette);

    res.set({
      'Content-Type': `image/${format}`,
      'Content-Disposition': `attachment; filename="compressed.${format}"`,
    });

    res.send(buffer);
  }
}
