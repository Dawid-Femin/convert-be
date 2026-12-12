import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsInt, Min, Max, Matches } from 'class-validator';
import { Type } from 'class-transformer';
import { VideoOutputFormat } from '../enums/video-format.enum';
import { IsAfterTime, TIME_PATTERN } from './time.validators';

// WIDTHxHEIGHT, each 10-9998 and even (libx264 rejects odd dimensions)
const RESOLUTION_PATTERN = /^[1-9]\d{0,2}[02468]x[1-9]\d{0,2}[02468]$/;

export class ConvertVideoDto {
  @ApiProperty({
    enum: VideoOutputFormat,
    description: 'Target video format',
    example: 'mp4',
  })
  @IsEnum(VideoOutputFormat, {
    message: `targetFormat must be one of: ${Object.values(VideoOutputFormat).join(', ')}`,
  })
  targetFormat: VideoOutputFormat;

  @ApiPropertyOptional({
    description:
      'Video quality (CRF). Lower = better quality. Only for MP4/WebM.',
    minimum: 0,
    maximum: 51,
    example: 23,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(51)
  quality?: number;

  @ApiPropertyOptional({
    description: 'Target resolution',
    example: '1280x720',
  })
  @IsOptional()
  @Matches(RESOLUTION_PATTERN, {
    message: 'resolution must be WIDTHxHEIGHT with even values, e.g. 1280x720',
  })
  resolution?: string;

  @ApiPropertyOptional({
    description: 'Trim start time (e.g. 00:00:10 or 10)',
    example: '00:00:10',
  })
  @IsOptional()
  @Matches(TIME_PATTERN, {
    message:
      'startTime must be seconds (e.g. 10) or [HH:]MM:SS (e.g. 00:00:10)',
  })
  startTime?: string;

  @ApiPropertyOptional({
    description: 'Trim end time (e.g. 00:01:30 or 90)',
    example: '00:01:30',
  })
  @IsOptional()
  @Matches(TIME_PATTERN, {
    message: 'endTime must be seconds (e.g. 90) or [HH:]MM:SS (e.g. 00:01:30)',
  })
  @IsAfterTime('startTime')
  endTime?: string;
}
