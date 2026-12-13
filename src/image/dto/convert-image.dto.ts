import {
  IsEnum,
  IsOptional,
  IsInt,
  Min,
  Max,
  registerDecorator,
  ValidationArguments,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { OutputFormat } from '../enums/image-format.enum';

const QUALITY_FORMATS: string[] = [
  OutputFormat.JPEG,
  OutputFormat.WEBP,
  OutputFormat.AVIF,
];

/**
 * quality only applies to lossy target formats. A failed check is reported
 * as a normal validation error (400), unlike throwing inside @ValidateIf,
 * which surfaced as a 500.
 */
function IsQualitySupported() {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isQualitySupported',
      target: object.constructor,
      propertyName,
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const { targetFormat } = args.object as ConvertImageDto;
          return value === undefined || QUALITY_FORMATS.includes(targetFormat);
        },
        defaultMessage(args: ValidationArguments) {
          const { targetFormat } = args.object as ConvertImageDto;
          return `quality is not supported for ${targetFormat} format (only ${QUALITY_FORMATS.join(', ')})`;
        },
      },
    });
}

export class ConvertImageDto {
  @ApiProperty({
    enum: OutputFormat,
    description: 'Target image format',
    example: 'webp',
  })
  @IsEnum(OutputFormat, {
    message: `targetFormat must be one of: ${Object.values(OutputFormat).join(', ')}`,
  })
  targetFormat: OutputFormat;

  @ApiPropertyOptional({
    description: 'Output quality (1-100). Only for JPEG, WebP, AVIF.',
    minimum: 1,
    maximum: 100,
    example: 80,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsQualitySupported()
  quality?: number;
}
