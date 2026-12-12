import { AudioOutputFormat } from '../enums/audio-format.enum';

/** Data stored with each audio conversion job (AudioController -> AudioProcessor). */
export interface AudioJobData {
  inputPath: string;
  outputPath: string;
  targetFormat: AudioOutputFormat;
  bitrate?: number;
  originalName: string;
}
