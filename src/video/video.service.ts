import { BadRequestException, Injectable } from '@nestjs/common';
import { probe, ProbeResult, runFfmpeg } from '../common/ffmpeg';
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

interface Trim {
  inputArgs: string[];
  outputArgs: string[];
  outputDuration?: number;
  startOffset?: number;
}

const VIDEO_CODECS: Partial<Record<VideoOutputFormat, string>> = {
  [VideoOutputFormat.WEBM]: 'libvpx-vp9',
  [VideoOutputFormat.MKV]: 'libx264',
  [VideoOutputFormat.FLV]: 'libx264',
  [VideoOutputFormat.TS]: 'libx264',
};

const AUDIO_CODECS: Record<string, string> = {
  mp3: 'libmp3lame',
  aac: 'aac',
  ogg: 'libvorbis',
  flac: 'flac',
  wav: 'pcm_s16le',
};

@Injectable()
export class VideoService {
  /**
   * Trims to [startTime, endTime). startTime is an input seek (-ss before
   * -i), which resets output timestamps to 0, so the end is applied as a
   * duration (-t end - start) rather than -to, which would then mean
   * "endTime seconds of output".
   */
  private trim(startTime?: string, endTime?: string): Trim {
    const start = startTime ? timeToSeconds(startTime) : 0;
    const trim: Trim = { inputArgs: [], outputArgs: [], startOffset: start };
    if (startTime) trim.inputArgs.push('-ss', startTime);
    if (endTime) {
      trim.outputDuration = timeToSeconds(endTime) - start;
      trim.outputArgs.push('-t', String(trim.outputDuration));
    }
    return trim;
  }

  convert(options: ConvertOptions): Promise<void> {
    const trim = this.trim(options.startTime, options.endTime);
    const size = options.resolution?.replace('x', ':');
    const outputArgs: string[] = [];

    if (options.targetFormat === VideoOutputFormat.GIF) {
      // One filter chain: a separate scale filter for the resolution would
      // be overridden by this one (GIFs always came out 480 px wide)
      outputArgs.push('-vf', `fps=10,scale=${size ?? '480:-1'}:flags=lanczos`);
    } else {
      outputArgs.push('-c:v', VIDEO_CODECS[options.targetFormat] || 'libx264');
      if (size) outputArgs.push('-vf', `scale=${size}`);
      if (options.quality !== undefined) {
        outputArgs.push('-crf', String(options.quality));
        // libvpx-vp9 treats -crf as a quality cap under its default target
        // bitrate unless -b:v 0 selects constant-quality mode, so without
        // it every CRF value produced the same output.
        if (options.targetFormat === VideoOutputFormat.WEBM) {
          outputArgs.push('-b:v', '0');
        }
      }
    }

    return runFfmpeg(
      [
        ...trim.inputArgs,
        '-i',
        options.inputPath,
        ...outputArgs,
        ...trim.outputArgs,
        options.outputPath,
      ],
      { onProgress: options.onProgress, ...trim },
    );
  }

  extractAudio(options: ExtractAudioOptions): Promise<void> {
    const trim = this.trim(options.startTime, options.endTime);
    const outputArgs = ['-c:a', AUDIO_CODECS[options.format] || 'copy', '-vn'];
    if (options.bitrate) outputArgs.push('-b:a', `${options.bitrate}k`);

    return runFfmpeg(
      [
        ...trim.inputArgs,
        '-i',
        options.inputPath,
        ...outputArgs,
        ...trim.outputArgs,
        options.outputPath,
      ],
      { onProgress: options.onProgress, ...trim },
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
