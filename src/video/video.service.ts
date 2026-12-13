import { BadRequestException, Injectable } from '@nestjs/common';
import * as ffmpeg from 'fluent-ffmpeg';
import '../common/ffmpeg-paths';
import {
  isUnreadableMediaError,
  UNREADABLE_MEDIA_MESSAGE,
} from '../common/job-error';
import { VideoOutputFormat } from './enums/video-format.enum';
import { timeToSeconds } from './dto/time.validators';

export interface ConvertOptions {
  inputPath: string;
  outputPath: string;
  targetFormat: VideoOutputFormat;
  quality?: number;
  resolution?: string;
  startTime?: string;
  endTime?: string;
  onProgress?: (percent: number) => void;
}

export interface ExtractAudioOptions {
  inputPath: string;
  outputPath: string;
  format: string;
  bitrate?: number;
  startTime?: string;
  endTime?: string;
  onProgress?: (percent: number) => void;
}

@Injectable()
export class VideoService {
  /**
   * Trims to [startTime, endTime). startTime is an input seek (-ss before
   * -i), which resets output timestamps to 0, so the end is applied as a
   * duration (-t end - start) rather than -to, which would then mean
   * "endTime seconds of output".
   */
  private applyTrim(
    command: ffmpeg.FfmpegCommand,
    startTime?: string,
    endTime?: string,
  ): ffmpeg.FfmpegCommand {
    if (startTime) {
      command = command.seekInput(startTime);
    }
    if (endTime) {
      const start = startTime ? timeToSeconds(startTime) : 0;
      command = command.duration(timeToSeconds(endTime) - start);
    }
    return command;
  }

  convert(options: ConvertOptions): Promise<void> {
    return new Promise((resolve, reject) => {
      let command = this.applyTrim(
        ffmpeg(options.inputPath),
        options.startTime,
        options.endTime,
      );

      if (options.targetFormat === VideoOutputFormat.GIF) {
        command = command.outputOptions([
          '-vf',
          'fps=10,scale=480:-1:flags=lanczos',
        ]);
      } else {
        const codecMap: Partial<Record<VideoOutputFormat, string>> = {
          [VideoOutputFormat.WEBM]: 'libvpx-vp9',
          [VideoOutputFormat.MKV]: 'libx264',
          [VideoOutputFormat.FLV]: 'libx264',
          [VideoOutputFormat.TS]: 'libx264',
        };
        command = command.videoCodec(
          codecMap[options.targetFormat] || 'libx264',
        );

        if (options.quality !== undefined) {
          command = command.outputOptions([`-crf`, `${options.quality}`]);
          // libvpx-vp9 treats -crf as a quality cap under its default target
          // bitrate unless -b:v 0 selects constant-quality mode, so without
          // it every CRF value produced the same output.
          if (options.targetFormat === VideoOutputFormat.WEBM) {
            command = command.outputOptions(['-b:v', '0']);
          }
        }
      }

      if (options.resolution) {
        command = command.size(options.resolution);
      }

      command
        .output(options.outputPath)
        .on('progress', (progress) => {
          options.onProgress?.(Math.round(progress.percent || 0));
        })
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run();
    });
  }

  extractAudio(options: ExtractAudioOptions): Promise<void> {
    return new Promise((resolve, reject) => {
      let command = this.applyTrim(
        ffmpeg(options.inputPath),
        options.startTime,
        options.endTime,
      ).noVideo();

      const codecMap: Record<string, string> = {
        mp3: 'libmp3lame',
        aac: 'aac',
        ogg: 'libvorbis',
        flac: 'flac',
        wav: 'pcm_s16le',
      };

      command = command.audioCodec(codecMap[options.format] || 'copy');

      if (options.bitrate) {
        command = command.audioBitrate(`${options.bitrate}k`);
      }

      command
        .output(options.outputPath)
        .on('progress', (progress) => {
          options.onProgress?.(Math.round(progress.percent || 0));
        })
        .on('end', () => resolve())
        .on('error', (err) => reject(err))
        .run();
    });
  }

  getMetadata(filePath: string): Promise<ffmpeg.FfprobeData> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(filePath, (err: Error | null, data) => {
        if (err) {
          // An unreadable upload is the client's problem (400, safe message);
          // anything else, e.g. a missing ffprobe binary, stays a 500
          return reject(
            isUnreadableMediaError(err.message)
              ? new BadRequestException(UNREADABLE_MEDIA_MESSAGE)
              : err,
          );
        }
        resolve(data);
      });
    });
  }
}
