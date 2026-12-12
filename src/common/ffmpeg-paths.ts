import * as ffmpeg from 'fluent-ffmpeg';
import * as ffprobeInstaller from '@ffprobe-installer/ffprobe';

/*
 * Points fluent-ffmpeg at the ffmpeg and ffprobe binaries. Imported for its
 * side effect by every service that runs ffmpeg.
 *
 * FFMPEG_PATH / FFPROBE_PATH override the bundled binaries, e.g. to use a
 * system ffmpeg in a Docker image.
 */

// ffmpeg-static's typings declare `export default`, but at runtime it is
// `module.exports = path`; without esModuleInterop a default import would
// compile to `.default` and be undefined, hence require().
// eslint-disable-next-line @typescript-eslint/no-require-imports
const bundledFfmpegPath = require('ffmpeg-static') as string | null;

const ffmpegPath = process.env.FFMPEG_PATH || bundledFfmpegPath;
if (!ffmpegPath) {
  throw new Error(
    'No ffmpeg binary for this platform: install ffmpeg and set FFMPEG_PATH',
  );
}

ffmpeg.setFfmpegPath(ffmpegPath);
ffmpeg.setFfprobePath(process.env.FFPROBE_PATH || ffprobeInstaller.path);
