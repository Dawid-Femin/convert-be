import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import {
  closeTestApp,
  createFixtures,
  createTestApp,
  Fixtures,
  mediaDuration,
  videoSize,
  removeFixtures,
  uploadCount,
} from './helpers';

type Kind = 'video' | 'audio';
interface JobStatus {
  jobId: string;
  status: string;
  progress: number;
  errorCode?: string;
  error?: string;
}

// Content types as browsers send them (superagent would guess audio/wave for
// .wav); other WAV content types are covered by a dedicated test
const MIME: Record<string, string> = { mp4: 'video/mp4', wav: 'audio/wav' };
const attachAs = (file: string) => ({
  filename: file.split('/').pop(),
  contentType: MIME[file.split('.').pop() as string],
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function binary(
  res: request.Response,
  cb: (err: Error | null, body: Buffer) => void,
) {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}

const message = (res: request.Response) =>
  JSON.stringify((res.body as { message: unknown }).message);

describe('Video and audio jobs (e2e)', () => {
  let app: INestApplication<App>;
  let fx: Fixtures;

  beforeAll(async () => {
    fx = createFixtures();
    app = await createTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
    removeFixtures(fx);
  });

  const http = () => request(app.getHttpServer());

  /** Submits a conversion, expects 202 and returns the job id. */
  async function submit(
    kind: Kind,
    file: string,
    fields: Record<string, string>,
  ) {
    const req = http()
      .post(`/${kind}/convert`)
      .attach('file', file, attachAs(file));
    for (const [k, v] of Object.entries(fields)) void req.field(k, v);
    const res = await req.expect(202);
    const body = res.body as { jobId: string; status: string };
    expect(body.jobId).toMatch(UUID);
    expect(body.status).toBe('pending');
    return body.jobId;
  }

  /** Polls the job until it is completed or failed. */
  async function waitForJob(kind: Kind, jobId: string): Promise<JobStatus> {
    for (let i = 0; i < 120; i++) {
      const res = await http().get(`/${kind}/jobs/${jobId}`).expect(200);
      const status = res.body as JobStatus;
      if (status.status === 'completed' || status.status === 'failed')
        return status;
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`job ${jobId} did not finish`);
  }

  /** Runs a job to completion and downloads the result. */
  async function convert(
    kind: Kind,
    file: string,
    fields: Record<string, string>,
  ) {
    const jobId = await submit(kind, file, fields);
    const status = await waitForJob(kind, jobId);
    expect(status).toMatchObject({ status: 'completed', progress: 100 });
    const res = await http()
      .get(`/${kind}/jobs/${jobId}/download`)
      .buffer(true)
      .parse(binary)
      .expect(200);
    return { res, body: res.body as Buffer };
  }

  describe('video', () => {
    it('converts MP4 to WebM and names the download after the original file', async () => {
      const { res, body } = await convert('video', fx.mp4, {
        targetFormat: 'webm',
        quality: '40',
      });
      expect(res.headers['content-type']).toBe('video/webm');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="clip.webm"',
      );
      expect(mediaDuration(body)).toBeCloseTo(4, 0);
    });

    it('trims to the requested range (end - start seconds)', async () => {
      const { body } = await convert('video', fx.mp4, {
        targetFormat: 'mp4',
        startTime: '1',
        endTime: '3',
      });
      expect(Math.abs(mediaDuration(body) - 2)).toBeLessThan(0.2);
    });

    it('accepts [HH:]MM:SS trim times', async () => {
      const { body } = await convert('video', fx.mp4, {
        targetFormat: 'mp4',
        startTime: '00:00:01',
        endTime: '00:00:04',
      });
      expect(Math.abs(mediaDuration(body) - 3)).toBeLessThan(0.2);
    });

    it('extracts trimmed audio to MP3', async () => {
      const { res, body } = await convert('video', fx.mp4, {
        targetFormat: 'mp3',
        startTime: '1',
        endTime: '3',
      });
      expect(res.headers['content-type']).toBe('audio/mpeg');
      expect(Math.abs(mediaDuration(body) - 2)).toBeLessThan(0.2);
    });

    it('converts to GIF', async () => {
      const { res, body } = await convert('video', fx.mp4, {
        targetFormat: 'gif',
      });
      expect(res.headers['content-type']).toBe('image/gif');
      expect(videoSize(body).width).toBe(480);
    });

    it('applies the chosen resolution to GIFs', async () => {
      const { body } = await convert('video', fx.mp4, {
        targetFormat: 'gif',
        resolution: '160x120',
      });
      expect(videoSize(body)).toEqual({ width: 160, height: 120 });
    });

    it('applies the chosen resolution to videos', async () => {
      const { body } = await convert('video', fx.mp4, {
        targetFormat: 'mp4',
        resolution: '160x120',
      });
      expect(videoSize(body)).toEqual({ width: 160, height: 120 });
    });

    it.each([
      ['resolution', 'abc', 'resolution must be WIDTHxHEIGHT'],
      ['resolution', '1280x721', 'resolution must be WIDTHxHEIGHT'],
      ['startTime', 'abc', 'startTime must be seconds'],
      ['endTime', '-ss', 'endTime must be seconds'],
    ])(
      'rejects %s=%s and deletes the upload',
      async (field, value, expected) => {
        const before = uploadCount('video');
        const res = await http()
          .post('/video/convert')
          .attach('file', fx.mp4, attachAs(fx.mp4))
          .field('targetFormat', 'mp4')
          .field(field, value)
          .expect(400);
        expect(message(res)).toContain(expected);
        await new Promise((r) => setTimeout(r, 100));
        expect(uploadCount('video')).toBe(before);
      },
    );

    it('rejects an end time that is not after the start time', async () => {
      const res = await http()
        .post('/video/convert')
        .attach('file', fx.mp4, attachAs(fx.mp4))
        .field('targetFormat', 'mp4')
        .field('startTime', '90')
        .field('endTime', '00:01:00')
        .expect(400);
      expect(message(res)).toContain('endTime must be later than startTime');
    });

    it('reports a damaged file as a failed job without server details', async () => {
      const jobId = await submit('video', fx.corruptMp4, {
        targetFormat: 'mov',
      });
      const status = await waitForJob('video', jobId);
      expect(status).toMatchObject({
        status: 'failed',
        errorCode: 'unreadable_input',
      });
      expect(status.error).not.toMatch(/\/|tmp|ffmpeg/);
      await http().get(`/video/jobs/${jobId}/download`).expect(400);
    });

    it('returns metadata, and 400 for a damaged file', async () => {
      const res = await http()
        .post('/video/metadata')
        .attach('file', fx.mp4, attachAs(fx.mp4))
        .expect(200);
      expect(res.body).toMatchObject({ video: { width: 320, height: 240 } });
      expect(Number((res.body as { duration: number }).duration)).toBeCloseTo(
        4,
        0,
      );
      await http()
        .post('/video/metadata')
        .attach('file', fx.corruptMp4, attachAs(fx.corruptMp4))
        .expect(400);
    });
  });

  describe('audio', () => {
    it('converts WAV to MP3 with a bitrate', async () => {
      const { res, body } = await convert('audio', fx.wav, {
        targetFormat: 'mp3',
        bitrate: '128',
      });
      expect(res.headers['content-type']).toBe('audio/mpeg');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="tone.mp3"',
      );
      expect(mediaDuration(body)).toBeCloseTo(2, 0);
    });

    it.each(['flac', 'aac', 'ogg', 'm4a', 'opus'])(
      'converts WAV to %s',
      async (format) => {
        const { body } = await convert('audio', fx.wav, {
          targetFormat: format,
        });
        expect(mediaDuration(body)).toBeCloseTo(2, 0);
      },
    );

    it.each(['audio/wave', 'audio/vnd.wave', 'audio/x-wav'])(
      'accepts WAV sent as %s',
      async (contentType) => {
        await http()
          .post('/audio/convert')
          .attach('file', fx.wav, { filename: 'tone.wav', contentType })
          .field('targetFormat', 'mp3')
          .expect(202);
        await http()
          .post('/audio/metadata')
          .attach('file', fx.wav, { filename: 'tone.wav', contentType })
          .expect(200);
      },
    );

    it('rejects an out-of-range bitrate', async () => {
      const res = await http()
        .post('/audio/convert')
        .attach('file', fx.wav, attachAs(fx.wav))
        .field('targetFormat', 'mp3')
        .field('bitrate', '5')
        .expect(400);
      expect(message(res)).toContain('bitrate must not be less than 32');
    });

    it('rejects files over 100 MB with 413', async () => {
      await http()
        .post('/audio/convert')
        .attach('file', Buffer.alloc(101 * 1024 * 1024), {
          filename: 'big.wav',
          contentType: 'audio/wav',
        })
        .field('targetFormat', 'mp3')
        .expect(413);
    });

    it('reports a damaged file as a failed job', async () => {
      const jobId = await submit('audio', fx.corruptWav, {
        targetFormat: 'mp3',
      });
      expect(await waitForJob('audio', jobId)).toMatchObject({
        status: 'failed',
        errorCode: 'unreadable_input',
      });
    });

    it('returns metadata, and 400 for a damaged file', async () => {
      const res = await http()
        .post('/audio/metadata')
        .attach('file', fx.wav, attachAs(fx.wav))
        .expect(200);
      expect(res.body).toMatchObject({
        format: 'wav',
        audio: { codec: 'pcm_s16le' },
      });
      await http()
        .post('/audio/metadata')
        .attach('file', fx.corruptWav, attachAs(fx.corruptWav))
        .expect(400);
    });
  });

  describe.each(['video', 'audio'] as Kind[])('%s job ids', (kind) => {
    it('rejects non-UUID ids, so sequential ids cannot be guessed', async () => {
      await http().get(`/${kind}/jobs/1`).expect(400);
      await http().get(`/${kind}/jobs/1/download`).expect(400);
    });

    it('answers 404 for an unknown job', async () => {
      const unknown = '00000000-0000-4000-8000-000000000000';
      await http().get(`/${kind}/jobs/${unknown}`).expect(404);
      await http().get(`/${kind}/jobs/${unknown}/download`).expect(404);
    });
  });
});
