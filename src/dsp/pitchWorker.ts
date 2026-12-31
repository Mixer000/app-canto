import type { PitchFrame } from '../types/studio'
import { extractPitchFrames } from './yinPitchDetector'

export interface PitchWorkerRequest {
  id: number;
  monoSamples: Float32Array;
  sampleRate: number;
}

export type PitchWorkerResponse =
  | {
      id: number;
      type: 'progress';
      percent: number;
    }
  | {
      id: number;
      type: 'result';
      frames: PitchFrame[];
    }
  | {
      id: number;
      type: 'error';
      error: string;
    };

self.onmessage = (event: MessageEvent<PitchWorkerRequest>) => {
  const { id, monoSamples, sampleRate } = event.data
  try {
    const frames = extractPitchFrames(monoSamples, sampleRate, (percent) => {
      const progressMsg: PitchWorkerResponse = { id, type: 'progress', percent }
      self.postMessage(progressMsg)
    })
    const resultMsg: PitchWorkerResponse = { id, type: 'result', frames }
    self.postMessage(resultMsg)
  } catch (err) {
    const errorMsg: PitchWorkerResponse = {
      id,
      type: 'error',
      error: err instanceof Error ? err.message : 'Error desconocido durante el análisis DSP',
    }
    self.postMessage(errorMsg)
  }
}
