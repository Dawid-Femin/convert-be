import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { App } from 'supertest/types';
import { Queue } from 'bullmq';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as ffprobeInstaller from '@ffprobe-installer/ffprobe';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { VIDEO_QUEUE } from '../src/video/video.processor';
import { AUDIO_QUEUE } from '../src/audio/audio.processor';

/** The app with the same global setup as main.ts, on Redis database 15. */
export async function createTestApp(): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  return app;
}

/** Removes all test jobs from Redis and closes the app. */
export async function closeTestApp(app: INestApplication) {
  for (const name of [VIDEO_QUEUE, AUDIO_QUEUE]) {
    await app.get<Queue>(getQueueToken(name)).obliterate({ force: true });
  }
  await app.close();
}

// ffmpeg-static exports the binary path via module.exports (no default export)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ffmpegPath = require('ffmpeg-static') as string;

export interface Fixtures {
  dir: string;
  png: string;
  jpg: string;
  gif: string;
  mp4: string; // 4 s, 320x240, with audio
  wav: string; // 2 s
  corruptMp4: string;
  corruptWav: string;
  corruptPng: string;
}

/** Generates small media files with ffmpeg into a fresh temp directory. */
export function createFixtures(): Fixtures {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'convert-be-e2e-'));
  const file = (name: string) => path.join(dir, name);
  const ffmpeg = (...args: string[]) =>
    execFileSync(ffmpegPath, ['-y', '-loglevel', 'error', ...args]);

  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'color=red:s=64x64',
    '-frames:v',
    '1',
    file('red.png'),
  );
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=160x120',
    '-frames:v',
    '1',
    file('photo.jpg'),
  );
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=80x60:d=1:r=5', file('anim.gif'));
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=d=4:s=320x240:r=15',
    '-f',
    'lavfi',
    '-i',
    'sine=d=4',
    '-shortest',
    file('clip.mp4'),
  );
  ffmpeg('-f', 'lavfi', '-i', 'sine=d=2', file('tone.wav'));
  for (const name of ['corrupt.mp4', 'corrupt.wav', 'corrupt.png']) {
    fs.writeFileSync(
      file(name),
      Buffer.from('this is not a media file'.repeat(100)),
    );
  }

  return {
    dir,
    png: file('red.png'),
    jpg: file('photo.jpg'),
    gif: file('anim.gif'),
    mp4: file('clip.mp4'),
    wav: file('tone.wav'),
    corruptMp4: file('corrupt.mp4'),
    corruptWav: file('corrupt.wav'),
    corruptPng: file('corrupt.png'),
  };
}

export function removeFixtures(fixtures: Fixtures) {
  fs.rmSync(fixtures.dir, { recursive: true, force: true });
}

/** Duration in seconds of a media file or buffer, read with ffprobe. */
export function mediaDuration(input: string | Buffer): number {
  let filePath = input as string;
  if (Buffer.isBuffer(input)) {
    filePath = path.join(os.tmpdir(), `convert-be-e2e-${process.pid}-probe`);
    fs.writeFileSync(filePath, input);
  }
  try {
    const out = execFileSync(ffprobeInstaller.path, [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'csv=p=0',
      filePath,
    ]);
    return parseFloat(out.toString());
  } finally {
    if (Buffer.isBuffer(input)) fs.rmSync(filePath, { force: true });
  }
}

/** Width and height of the first video stream of a file or buffer. */
export function videoSize(input: Buffer): { width: number; height: number } {
  const filePath = path.join(os.tmpdir(), `convert-be-e2e-${process.pid}-size`);
  fs.writeFileSync(filePath, input);
  try {
    const out = execFileSync(ffprobeInstaller.path, [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'csv=p=0',
      filePath,
    ]);
    const [width, height] = out.toString().trim().split(',').map(Number);
    return { width, height };
  } finally {
    fs.rmSync(filePath, { force: true });
  }
}

/** Number of files in the app's tmp/<kind> upload directory. */
export function uploadCount(kind: 'video' | 'audio'): number {
  const dir = path.join(process.cwd(), 'tmp', kind);
  return fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((f) => !f.includes('-output.')).length
    : 0;
}
