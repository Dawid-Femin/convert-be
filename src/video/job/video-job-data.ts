import { VideoOutputFormat } from '../enums/video-format.enum';

/** Data stored with each video conversion job (VideoController -> VideoProcessor). */
export interface VideoJobData {
  inputPath: string;
  outputPath: string;
  targetFormat: VideoOutputFormat;
  quality?: number;
  resolution?: string;
  startTime?: string;
  endTime?: string;
  originalName: string;
}
