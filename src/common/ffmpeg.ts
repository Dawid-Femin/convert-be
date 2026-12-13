import { spawn } from 'child_process';
import { ffmpegPath, ffprobePath } from './ffmpeg-paths';

/** Last stderr lines kept for error messages (they hold the actual cause). */
const ERROR_TAIL_LINES = 6;

export interface RunFfmpegOptions {
  /** Called with 0-100 as the output is written. */
  onProgress?: (percent: number) => void;
  /** Expected output length in seconds, if known (e.g. a trim range). */
  outputDuration?: number;
  /** Seconds skipped at the start of the input (-ss); used when the output
   * length is taken from the input's duration. */
  startOffset?: number;
}

/** Parses "HH:MM:SS.xx" into seconds. */
function clockToSeconds(clock: string): number {
  return clock.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

/**
 * Runs ffmpeg with the given arguments (input, options and output file).
 * Resolves when ffmpeg exits with 0; otherwise rejects with
 * "ffmpeg exited with code N: <last stderr lines>".
 */
export function runFfmpeg(
  args: string[],
  options: RunFfmpegOptions = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      ffmpegPath,
      [
        '-hide_banner',
        '-nostdin',
        '-y',
        '-progress',
        'pipe:1',
        '-nostats',
        ...args,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );

    let stderr = '';
    let total = options.outputDuration;
    let lastPercent = -1;

    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-16_384);
      if (total === undefined) {
        // The first "Duration:" line is the input's length
        const match = /Duration: (\d+:\d+:\d+(?:\.\d+)?)/.exec(stderr);
        if (match)
          total = clockToSeconds(match[1]) - (options.startOffset ?? 0);
      }
    });

    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => {
      if (!options.onProgress || !total || total <= 0) return;
      // -progress writes key=value lines; out_time_us is the output position
      for (const match of chunk.matchAll(/out_time_us=(\d+)/g)) {
        const seconds = Number(match[1]) / 1_000_000;
        const percent = Math.min(100, Math.round((seconds / total) * 100));
        if (percent !== lastPercent) {
          lastPercent = percent;
          options.onProgress(percent);
        }
      }
    });

    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) return resolve();
      const tail = stderr
        .trim()
        .split('\n')
        .slice(-ERROR_TAIL_LINES)
        .join('\n');
      reject(new Error(`ffmpeg exited with code ${code}: ${tail}`));
    });
  });
}

export interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  sample_rate?: number;
  channels?: number;
}

export interface ProbeResult {
  format: {
    format_name?: string;
    duration?: number;
    size?: number;
    bit_rate?: number;
  };
  streams: ProbeStream[];
}

/** ffprobe's JSON has numbers as strings ("5.000000"); undefined when N/A. */
function toNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const number = Number(value);
  return Number.isNaN(number) ? undefined : number;
}

/**
 * Reads container and stream information with ffprobe. Rejects with
 * "ffprobe exited with code N: <stderr>" for unreadable files.
 */
export function probe(filePath: string): Promise<ProbeResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      ffprobePath,
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let stdout = '';
    let stderr = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk: string) => (stdout += chunk));
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk: string) => (stderr += chunk));
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(
          new Error(`ffprobe exited with code ${code}: ${stderr.trim()}`),
        );
      }
      try {
        const data = JSON.parse(stdout) as {
          format?: Record<string, unknown>;
          streams?: Record<string, unknown>[];
        };
        const format = data.format ?? {};
        resolve({
          format: {
            format_name: format.format_name as string | undefined,
            duration: toNumber(format.duration),
            size: toNumber(format.size),
            bit_rate: toNumber(format.bit_rate),
          },
          streams: (data.streams ?? []).map((s) => ({
            codec_type: s.codec_type as string | undefined,
            codec_name: s.codec_name as string | undefined,
            width: toNumber(s.width),
            height: toNumber(s.height),
            r_frame_rate: s.r_frame_rate as string | undefined,
            sample_rate: toNumber(s.sample_rate),
            channels: toNumber(s.channels),
          })),
        });
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  });
}
