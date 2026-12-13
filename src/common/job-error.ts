export const UNREADABLE_MEDIA_MESSAGE =
  'The file could not be read. It may be damaged or not a valid media file.';

/** True when ffmpeg/ffprobe could not parse the input file. */
export function isUnreadableMediaError(message?: string): boolean {
  return !!message && /Invalid data found when processing input/i.test(message);
}

/** Machine-readable reason, for clients that show their own (translated) text. */
export type JobErrorCode = 'unreadable_input' | 'conversion_failed';

/**
 * Turns a failed job's raw reason (an ffmpeg message that includes server
 * file paths) into a code and a message that are safe to send to the
 * client. The raw reason stays in the job (Redis) and in the server logs.
 */
export function publicJobError(failedReason?: string): {
  errorCode: JobErrorCode;
  error: string;
} {
  return isUnreadableMediaError(failedReason)
    ? { errorCode: 'unreadable_input', error: UNREADABLE_MEDIA_MESSAGE }
    : { errorCode: 'conversion_failed', error: 'Conversion failed.' };
}
