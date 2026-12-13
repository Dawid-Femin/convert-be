import { BadRequestException, Injectable } from '@nestjs/common';
import { probe, ProbeResult, runFfmpeg } from '../common/ffmpeg';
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

const AUDIO_CODECS: Partial<Record<AudioOutputFormat, string>> = {
  [AudioOutputFormat.MP3]: 'libmp3lame',
  [AudioOutputFormat.AAC]: 'aac',
  [AudioOutputFormat.OGG]: 'libvorbis',
  [AudioOutputFormat.OPUS]: 'libopus',
  [AudioOutputFormat.FLAC]: 'flac',
  [AudioOutputFormat.WAV]: 'pcm_s16le',
  [AudioOutputFormat.M4A]: 'aac',
};

@Injectable()
export class AudioService {
  convert(options: AudioConvertOptions): Promise<void> {
    const outputArgs = [
      '-c:a',
      AUDIO_CODECS[options.targetFormat] || 'copy',
      '-vn',
    ];
    if (options.bitrate) outputArgs.push('-b:a', `${options.bitrate}k`);

    return runFfmpeg(
      ['-i', options.inputPath, ...outputArgs, options.outputPath],
      { onProgress: options.onProgress },
    );
  }

  async getMetadata(filePath: string): Promise<ProbeResult> {
    try {
      return await probe(filePath);
    } catch (error) {
      // An unreadable upload is the client's problem (400, safe message);
      // anything else, e.g. a missing ffprobe binary, stays a 500
      if (error instanceof Error && isUnreadableMediaError(error.message)) {
        throw new BadRequestException(UNREADABLE_MEDIA_MESSAGE);
      }
      throw error;
    }
  }
}
