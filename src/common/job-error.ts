export const UNREADABLE_MEDIA_MESSAGE =
  'The file could not be read. It may be damaged or not a valid media file.';

/** True when ffmpeg/ffprobe could not parse the input file. */
export function isUnreadableMediaError(message?: string): boolean {
  return !!message && /Invalid data found when processing input/i.test(message);
}

/**
 * Turns a failed job's raw reason (an ffmpeg message that includes server
 * file paths) into a message that is safe to send to the client. The raw
 * reason stays in the job (Redis) and in the server logs for debugging.
 */
export function publicJobError(failedReason?: string): string {
  return isUnreadableMediaError(failedReason)
    ? UNREADABLE_MEDIA_MESSAGE
    : 'Conversion failed.';
}
