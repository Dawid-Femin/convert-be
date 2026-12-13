# Media Converter — API

NestJS API for converting and compressing images, and converting video and
audio. Images are processed synchronously with sharp; video and audio are
queued as BullMQ jobs (Redis) and processed with ffmpeg. The frontend is
[convert-fe](https://github.com/Dawid-Femin/convert-fe).

## Quick start

### Everything in Docker

Clone `convert-be` and `convert-fe` next to each other, then in `convert-be`:

```bash
docker compose up --build
```

- Frontend: http://localhost:3000
- API: http://localhost:3001, Swagger UI at http://localhost:3001/api

If port 6379 is already used (e.g. by a local Redis):
`REDIS_HOST_PORT=6380 docker compose up --build`.

### Local development

Requires Node.js 22 and Redis.

```bash
npm install                  # also downloads ffmpeg and ffprobe binaries
docker compose up -d redis   # or use any Redis on localhost:6379
cp .env.example .env         # optional, the defaults work locally
npm run start:dev            # http://localhost:3001
```

## Configuration

All variables are optional; see `.env.example`.

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3001` | HTTP port |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated frontend origins allowed by CORS |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | `localhost` / `6379` / — | Redis for the job queues |
| `REDIS_DB` | `0` | Redis database index (the e2e tests use 15) |
| `FFMPEG_PATH` / `FFPROBE_PATH` | npm-bundled binaries | Use system ffmpeg/ffprobe instead (set in the Docker image) |

In production set `CORS_ORIGINS` to the frontend's URL.

## API

Full reference in Swagger UI at `/api`. All uploads are
`multipart/form-data` with the file in the `file` field. The upload's
content type must be one of the supported ones; curl only guesses it for a
few image types, so add `;type=...` for video and audio files.

### Images (synchronous, max 20 MB)

| Endpoint | Description |
|----------|-------------|
| `GET /formats` | Supported input and output formats |
| `POST /convert` | `targetFormat` (`jpeg`, `png`, `webp`, `avif`, `tiff`), optional `quality` 1–100 for JPEG/WebP/AVIF. Returns the file |
| `POST /compress` | Same format as the input; optional `quality`, `palette=true` for PNG. Returns the file |
| `POST /metadata` | Format, dimensions, channels, alpha, size |

```bash
curl -F "file=@photo.png" -F "targetFormat=webp" -F "quality=80" \
  http://localhost:3001/convert --output photo.webp
```

### Video (max 500 MB) and audio (max 100 MB) jobs

| Endpoint | Description |
|----------|-------------|
| `GET /video/formats`, `GET /audio/formats` | Supported formats |
| `POST /video/convert` | `targetFormat` (video: `mp4`, `webm`, `avi`, `mov`, `mkv`, `flv`, `ts`, `gif`; audio only: `mp3`, `wav`, `flac`, `aac`, `ogg`), optional `quality` (CRF), `resolution` (`WIDTHxHEIGHT`, even values), `startTime` / `endTime` (seconds or `[HH:]MM:SS`) |
| `POST /audio/convert` | `targetFormat` (`mp3`, `wav`, `flac`, `aac`, `ogg`, `m4a`, `opus`), optional `bitrate` 32–512 kbps |
| `GET /{video,audio}/jobs/:id` | `{ jobId, status, progress }`; `status` is `pending`, `active`, `completed` or `failed` (then also `errorCode` and `error`) |
| `GET /{video,audio}/jobs/:id/download` | The result, once completed |
| `POST /{video,audio}/metadata` | Duration, codecs, dimensions; 400 for unreadable files |

```bash
curl -F "file=@clip.mov;type=video/quicktime" -F "targetFormat=mp4" \
  -F "startTime=10" -F "endTime=00:00:40" \
  http://localhost:3001/video/convert
# -> 202 {"jobId":"<uuid>","status":"pending"}
curl http://localhost:3001/video/jobs/<uuid>
curl http://localhost:3001/video/jobs/<uuid>/download --output clip.mp4
```

Job ids are random UUIDs. Uploads are deleted after processing (or when the
request fails), results after about 30 minutes; finished jobs are removed
from Redis after 1 hour (failed ones after 24 hours). Errors returned to
clients never contain ffmpeg output or server paths; failures are logged.

## Tests

End-to-end tests run the real app, including ffmpeg jobs, against Redis
database 15 (jobs are removed afterwards):

```bash
npm run test:e2e   # needs Redis on localhost:6379, about 15 s
```

GitHub Actions runs `npm run format:check`, `npm run lint:check`, typecheck,
build and these tests on pull requests (`.github/workflows/ci.yml`). Fix
formatting with `npm run format`.

## Tech stack

NestJS 11, TypeScript, sharp, fluent-ffmpeg with ffmpeg/ffprobe, BullMQ +
Redis, Swagger, Jest + supertest.
