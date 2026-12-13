/*
 * Paths of the ffmpeg and ffprobe binaries used by src/common/ffmpeg.ts.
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

const resolvedFfmpegPath = process.env.FFMPEG_PATH || bundledFfmpegPath();
if (!resolvedFfmpegPath) {
  throw new Error(
    'No ffmpeg binary for this platform: install ffmpeg and set FFMPEG_PATH',
  );
}

export const ffmpegPath: string = resolvedFfmpegPath;
export const ffprobePath: string =
  process.env.FFPROBE_PATH || bundledFfprobePath();
