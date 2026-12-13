import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Res,
  UploadedFile,
  UseInterceptors,
  HttpCode,
  NotFoundException,
  BadRequestException,
  ParseUUIDPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiOperation,
  ApiConsumes,
  ApiBody,
  ApiOkResponse,
} from '@nestjs/swagger';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { diskUploadOptions } from '../common/upload-options';
import { publicJobError } from '../common/job-error';
import { VideoValidationPipe } from './pipes/video-validation.pipe';
import { ConvertVideoDto } from './dto/convert-video.dto';
import {
  VideoInputFormat,
  VideoOutputFormat,
  MAX_VIDEO_SIZE,
} from './enums/video-format.enum';
import { StorageService } from './storage/storage.service';
import { VideoService } from './video.service';
import { VIDEO_QUEUE } from './video.processor';
import { VideoJobData } from './job/video-job-data';

const UPLOAD_DIR = path.join(process.cwd(), 'tmp', 'video');

@Controller('video')
export class VideoController {
  constructor(
    @InjectQueue(VIDEO_QUEUE) private readonly videoQueue: Queue<VideoJobData>,
    private readonly storageService: StorageService,
    private readonly videoService: VideoService,
  ) {}

  @Get('formats')
  @ApiOperation({ summary: 'Get supported video formats' })
  getFormats() {
    return {
      input: Object.values(VideoInputFormat),
      output: Object.values(VideoOutputFormat),
    };
  }

  @Post('convert')
  @HttpCode(202)
  @UseInterceptors(
    FileInterceptor(
      'file',
      diskUploadOptions(UPLOAD_DIR, 'input', MAX_VIDEO_SIZE),
    ),
  )
  @ApiOperation({ summary: 'Submit video conversion job' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'targetFormat'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Video file (max 500MB)',
        },
        targetFormat: {
          type: 'string',
          enum: Object.values(VideoOutputFormat),
        },
        quality: {
          type: 'integer',
          minimum: 0,
          maximum: 51,
          description: 'CRF quality (0-51, lower=better)',
        },
        resolution: {
          type: 'string',
          description: 'Target resolution (e.g. 1280x720)',
        },
        startTime: {
          type: 'string',
          description: 'Trim start (e.g. 00:00:10)',
        },
        endTime: { type: 'string', description: 'Trim end (e.g. 00:01:30)' },
      },
    },
  })
  async convert(
    @UploadedFile(new VideoValidationPipe()) file: Express.Multer.File,
    @Body() dto: ConvertVideoDto,
  ) {
    const outputPath = this.storageService.getOutputPath(
      randomUUID(),
      dto.targetFormat,
    );

    const job = await this.videoQueue.add(
      'convert',
      {
        inputPath: file.path,
        outputPath,
        targetFormat: dto.targetFormat,
        quality: dto.quality,
        resolution: dto.resolution,
        startTime: dto.startTime,
        endTime: dto.endTime,
        originalName: file.originalname,
      },
      { jobId: randomUUID() },
    );

    return { jobId: job.id, status: 'pending' };
  }

  @Post('metadata')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor(
      'file',
      diskUploadOptions(UPLOAD_DIR, 'meta', MAX_VIDEO_SIZE),
    ),
  )
  @ApiOperation({ summary: 'Get video metadata' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Video file (max 500MB)',
        },
      },
    },
  })
  async getMetadata(
    @UploadedFile(new VideoValidationPipe()) file: Express.Multer.File,
  ) {
    try {
      const data = await this.videoService.getMetadata(file.path);
      const video = data.streams.find((s) => s.codec_type === 'video');
      const audio = data.streams.find((s) => s.codec_type === 'audio');

      return {
        format: data.format.format_name,
        duration: data.format.duration,
        size: data.format.size,
        bitrate: data.format.bit_rate,
        video: video
          ? {
              codec: video.codec_name,
              width: video.width,
              height: video.height,
              fps: video.r_frame_rate,
            }
          : null,
        audio: audio
          ? {
              codec: audio.codec_name,
              sampleRate: audio.sample_rate,
              channels: audio.channels,
            }
          : null,
      };
    } finally {
      this.storageService.removeFile(file.path);
    }
  }

  @Get('jobs/:id')
  @ApiOperation({ summary: 'Get video conversion job status' })
  async getJobStatus(@Param('id', ParseUUIDPipe) id: string) {
    // State first, then the job: BullMQ stores failedReason before moving a
    // job to "failed", so a job read after its state cannot be "failed"
    // without a reason. Reading the job first raced with a job failing in
    // between and reported "conversion_failed" for unreadable files.
    const state = await this.videoQueue.getJobState(id);
    if (state === 'unknown') throw new NotFoundException('Job not found');
    const job = await this.videoQueue.getJob(id);
    if (!job) throw new NotFoundException('Job not found');

    // ffmpeg's last progress event is often below 100 (audio: always 99), so a
    // completed job reports 100 regardless of the last stored value
    const progress =
      state === 'completed'
        ? 100
        : typeof job.progress === 'number'
          ? job.progress
          : 0;

    return {
      jobId: job.id,
      status: state === 'waiting' || state === 'delayed' ? 'pending' : state,
      progress,
      ...(state === 'failed' && publicJobError(job.failedReason)),
    };
  }

  @Get('jobs/:id/download')
  @ApiOperation({ summary: 'Download converted video' })
  @ApiOkResponse({ description: 'Converted video file' })
  async download(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const job = await this.videoQueue.getJob(id);
    if (!job) throw new NotFoundException('Job not found');

    const state = await job.getState();
    if (state !== 'completed') {
      throw new BadRequestException(
        `Job is not completed yet (status: ${state})`,
      );
    }

    const { outputPath, targetFormat, originalName } = job.data;

    if (!fs.existsSync(outputPath)) {
      throw new NotFoundException('Output file expired or not found');
    }

    const baseName = path.parse(originalName).name;
    const audioMimes: Record<string, string> = {
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      flac: 'audio/flac',
      aac: 'audio/aac',
      ogg: 'audio/ogg',
    };
    const contentType =
      audioMimes[targetFormat] ??
      (targetFormat === VideoOutputFormat.GIF
        ? 'image/gif'
        : `video/${targetFormat}`);
    // res.attachment() encodes non-ASCII names per RFC 6266 (filename*=UTF-8'')
    res.attachment(`${baseName}.${targetFormat}`);
    res.type(contentType);

    const stream = fs.createReadStream(outputPath);
    stream.pipe(res);
  }
}
