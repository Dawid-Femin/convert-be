import { BadRequestException, Injectable } from '@nestjs/common';
import * as ffmpeg from 'fluent-ffmpeg';
import '../common/ffmpeg-paths';
import {
  isUnreadableMediaError,
  UNREADABLE_MEDIA_MESSAGE,
} from '../common/job-error';
import { AudioOutputFormat } from './enums/audio-format.enum';

export interface AudioConvertOptions {
  inputPath: string;
  outputPath: string;
  targetFormat: AudioOutputFormat;
  bitrate?: number;
  onProgress?: (percent: number) => void;
}

@Injectable()
export class AudioService {
  convert(options: AudioConvertOptions): Promise<void> {
    return new Promise((resolve, reject) => {
      let command = ffmpeg(options.inputPath).noVideo();

      const codecMap: Partial<Record<AudioOutputFormat, string>> = {
        [AudioOutputFormat.MP3]: 'libmp3lame',
        [AudioOutputFormat.AAC]: 'aac',
        [AudioOutputFormat.OGG]: 'libvorbis',
        [AudioOutputFormat.OPUS]: 'libopus',
        [AudioOutputFormat.FLAC]: 'flac',
        [AudioOutputFormat.WAV]: 'pcm_s16le',
        [AudioOutputFormat.M4A]: 'aac',
      };

      command = command.audioCodec(codecMap[options.targetFormat] || 'copy');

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
