import { INestApplication } from '@nestjs/common';
import * as fs from 'fs';
import * as request from 'supertest';
import { App } from 'supertest/types';
import {
  closeTestApp,
  createFixtures,
  createTestApp,
  Fixtures,
  removeFixtures,
} from './helpers';

/** Collects a binary response body into a Buffer. */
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

describe('Images (e2e)', () => {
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

  const post = (url: string) => request(app.getHttpServer()).post(url);

  describe('POST /convert', () => {
    it('converts PNG to WebP and names the download after the original file', async () => {
      const res = await post('/convert')
        .attach('file', fx.png)
        .field('targetFormat', 'webp')
        .buffer(true)
        .parse(binary)
        .expect(200);
      const body = res.body as Buffer;
      expect(res.headers['content-type']).toBe('image/webp');
      expect(body.subarray(0, 4).toString()).toBe('RIFF');
      expect(body.subarray(8, 12).toString()).toBe('WEBP');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="red.webp"',
      );
    });

    it('encodes non-ASCII file names in Content-Disposition (RFC 6266)', async () => {
      const res = await post('/convert')
        .attach('file', fx.png, {
          filename: 'zdjęcie.png',
          contentType: 'image/png',
        })
        .field('targetFormat', 'jpeg')
        .expect(200);
      expect(res.headers['content-disposition']).toContain(
        "filename*=UTF-8''zdj%C4%99cie.jpeg",
      );
    });

    it('accepts quality for lossy formats', async () => {
      await post('/convert')
        .attach('file', fx.png)
        .field('targetFormat', 'webp')
        .field('quality', '50')
        .expect(200);
    });

    it.each(['png', 'tiff'])(
      'rejects quality for %s with 400',
      async (format) => {
        const res = await post('/convert')
          .attach('file', fx.png)
          .field('targetFormat', format)
          .field('quality', '50')
          .expect(400);
        expect(message(res)).toContain(
          `quality is not supported for ${format}`,
        );
      },
    );

    it('rejects an unknown target format', async () => {
      const res = await post('/convert')
        .attach('file', fx.png)
        .field('targetFormat', 'xyz')
        .expect(400);
      expect(message(res)).toContain('targetFormat must be one of');
    });

    it('rejects an unsupported file type', async () => {
      const res = await post('/convert')
        .attach('file', Buffer.from('hello'), {
          filename: 'notes.txt',
          contentType: 'text/plain',
        })
        .field('targetFormat', 'png')
        .expect(400);
      expect(message(res)).toContain('Unsupported file type: text/plain');
    });

    it('rejects files over 20 MB with 413', async () => {
      await post('/convert')
        .attach('file', Buffer.alloc(21 * 1024 * 1024), {
          filename: 'big.png',
          contentType: 'image/png',
        })
        .field('targetFormat', 'webp')
        .expect(413);
    });

    it('answers 400 for a damaged image', async () => {
      const res = await post('/convert')
        .attach('file', fx.corruptPng)
        .field('targetFormat', 'webp')
        .expect(400);
      expect(message(res)).toContain('Failed to convert image');
    });
  });

  describe('POST /compress', () => {
    it('compresses a JPEG, keeping format and file name', async () => {
      const res = await post('/compress')
        .attach('file', fx.jpg)
        .field('quality', '20')
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="photo.jpg"',
      );
      expect((res.body as Buffer).length).toBeLessThan(
        fs.statSync(fx.jpg).size,
      );
    });

    it.each([
      // [uploaded name, expected download name, content type, fixture]
      ['photo.JPG', 'photo.JPG', 'image/jpeg', 'jpg'],
      ['photo.jpeg', 'photo.jpeg', 'image/jpeg', 'jpg'],
      ['red.png', 'red.png', 'image/png', 'png'],
      // a PNG saved with a .jpg extension gets the extension of its real format
      ['disguised.jpg', 'disguised.png', 'image/jpeg', 'png'],
    ])('names %s as %s', async (filename, expected, contentType, source) => {
      const res = await post('/compress')
        .attach('file', source === 'png' ? fx.png : fx.jpg, {
          filename,
          contentType,
        })
        .expect(200);
      expect(res.headers['content-disposition']).toBe(
        `attachment; filename="${expected}"`,
      );
    });

    it('compresses an AVIF image (reported by libvips as HEIF/AV1)', async () => {
      const avif = await post('/convert')
        .attach('file', fx.jpg)
        .field('targetFormat', 'avif')
        .field('quality', '90')
        .buffer(true)
        .parse(binary)
        .expect(200);
      const res = await post('/compress')
        .attach('file', avif.body as Buffer, {
          filename: 'photo.avif',
          contentType: 'image/avif',
        })
        .field('quality', '30')
        .buffer(true)
        .parse(binary)
        .expect(200);
      expect(res.headers['content-type']).toBe('image/avif');
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="photo.avif"',
      );
      expect((res.body as Buffer).length).toBeLessThan(
        (avif.body as Buffer).length,
      );
    });

    it('reduces a PNG to a palette', async () => {
      const res = await post('/compress')
        .attach('file', fx.png)
        .field('palette', 'true')
        .expect(200);
      expect(res.headers['content-type']).toBe('image/png');
    });

    it('rejects formats it cannot compress', async () => {
      const res = await post('/compress').attach('file', fx.gif).expect(400);
      expect(message(res)).toContain('Compression not supported for gif');
    });
  });

  describe('POST /metadata', () => {
    it('returns image dimensions and format', async () => {
      const res = await post('/metadata').attach('file', fx.png).expect(200);
      expect(res.body).toMatchObject({ format: 'png', width: 64, height: 64 });
    });

    it('answers 400 for a damaged image', async () => {
      await post('/metadata').attach('file', fx.corruptPng).expect(400);
    });
  });
});
