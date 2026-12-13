import * as ffmpeg from 'fluent-ffmpeg';

/*
 * Points fluent-ffmpeg at the ffmpeg and ffprobe binaries. Imported for its
 * side effect by every service that runs ffmpeg.
 *
 * FFMPEG_PATH / FFPROBE_PATH select system binaries (as in the Docker
 * image); otherwise the npm-bundled ones are used. The bundled packages are
 * only loaded when needed, so an image with system binaries can leave them
 * out.
 */

/* eslint-disable @typescript-eslint/no-require-imports */
function bundledFfmpegPath(): string | null {
  // ffmpeg-static's typings declare `export default`, but at runtime it is
  // `module.exports = path`; without esModuleInterop a default import would
  // compile to `.default` and be undefined, hence require().
  return require('ffmpeg-static') as string | null;
}

function bundledFfprobePath(): string {
  return (require('@ffprobe-installer/ffprobe') as { path: string }).path;
}
/* eslint-enable @typescript-eslint/no-require-imports */

const ffmpegPath = process.env.FFMPEG_PATH || bundledFfmpegPath();
if (!ffmpegPath) {
  throw new Error(
    'No ffmpeg binary for this platform: install ffmpeg and set FFMPEG_PATH',
  );
}

ffmpeg.setFfmpegPath(ffmpegPath);
ffmpeg.setFfprobePath(process.env.FFPROBE_PATH || bundledFfprobePath());
