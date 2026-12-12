import {
  registerDecorator,
  ValidationArguments,
  ValidationOptions,
} from 'class-validator';

/**
 * Accepted trim time formats (a subset of ffmpeg's time duration syntax):
 * plain seconds ("90", "12.5") or [HH:]MM:SS[.mmm] ("01:30", "00:01:30.250").
 */
export const TIME_PATTERN =
  /^(\d+(\.\d{1,3})?|(\d{1,2}:)?[0-5]?\d:[0-5]\d(\.\d{1,3})?)$/;

/** Converts a value matching TIME_PATTERN to seconds. */
export function timeToSeconds(value: string): number {
  return value
    .split(':')
    .reduce((total, part) => total * 60 + parseFloat(part), 0);
}

/** Fails unless this time is strictly later than the time in `property` (when both are set). */
export function IsAfterTime(property: string, options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isAfterTime',
      target: object.constructor,
      propertyName,
      constraints: [property],
      options: {
        message: `${propertyName} must be later than ${property}`,
        ...options,
      },
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const other = (args.object as Record<string, unknown>)[property];
          if (typeof value !== 'string' || typeof other !== 'string')
            return true;
          if (!TIME_PATTERN.test(value) || !TIME_PATTERN.test(other))
            return true;
          return timeToSeconds(value) > timeToSeconds(other);
        },
      },
    });
}
