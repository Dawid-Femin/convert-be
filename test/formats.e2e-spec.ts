import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { closeTestApp, createTestApp } from './helpers';

describe('Supported formats (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await closeTestApp(app);
  });

  it.each([
    ['/formats', ['jpeg', 'png', 'webp', 'avif', 'tiff']],
    ['/video/formats', ['mp4', 'webm', 'gif', 'mp3']],
    ['/audio/formats', ['mp3', 'flac', 'm4a', 'opus']],
  ])('GET %s lists input and output formats', async (url, expectedOutputs) => {
    const res = await request(app.getHttpServer()).get(url).expect(200);
    const body = res.body as { input: string[]; output: string[] };
    expect(body.input.length).toBeGreaterThan(0);
    expect(body.output).toEqual(expect.arrayContaining(expectedOutputs));
  });
});
