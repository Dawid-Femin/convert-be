/**
 * Turns a failed job's raw reason (an ffmpeg message that includes server
 * file paths) into a message that is safe to send to the client. The raw
 * reason stays in the job (Redis) and in the server logs for debugging.
 */
export function publicJobError(failedReason?: string): string {
  if (
    failedReason &&
    /Invalid data found when processing input/i.test(failedReason)
  ) {
    return 'The file could not be read. It may be damaged or not a valid media file.';
  }
  return 'Conversion failed.';
}
