import type { Landmark } from './types';
import { FaceCaptureError } from './types';

export type DetectorSource = HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | ImageBitmap;

/** Anything that returns face-mesh landmarks (478 points, MediaPipe indexing). Swap in your own if needed. */
export interface FaceLandmarkDetector {
  detect(source: DetectorSource, timestampMs: number): Landmark[] | null;
  close(): void;
}

export interface MediaPipeOptions {
  /** Folder with MediaPipe wasm files. Self-host for offline apps. */
  wasmPath?: string;
  /** face_landmarker.task model URL. Self-host for offline apps. */
  modelPath?: string;
  /** 'GPU' falls back to 'CPU' automatically. */
  delegate?: 'GPU' | 'CPU';
}

export const MEDIAPIPE_VERSION = '1.2.3';
export const DEFAULT_WASM_PATH = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
export const DEFAULT_MODEL_PATH =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

/** Loads MediaPipe Face Landmarker lazily (SSR-safe: nothing runs at import time). */
export async function createMediaPipeDetector(
  opts: MediaPipeOptions = {},
  runningMode: 'VIDEO' | 'IMAGE' = 'VIDEO',
): Promise<FaceLandmarkDetector> {
  let vision: typeof import('@mediapipe/tasks-vision');
  try {
    vision = await import('@mediapipe/tasks-vision');
  } catch (e) {
    throw new FaceCaptureError('MODEL_LOAD_FAILED', 'Could not load @mediapipe/tasks-vision.', e);
  }
  const { FaceLandmarker, FilesetResolver } = vision;

  let landmarker: import('@mediapipe/tasks-vision').FaceLandmarker;
  try {
    const fileset = await FilesetResolver.forVisionTasks(opts.wasmPath ?? DEFAULT_WASM_PATH);
    const make = (delegate: 'GPU' | 'CPU') =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: opts.modelPath ?? DEFAULT_MODEL_PATH, delegate },
        runningMode,
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });
    const preferred = opts.delegate ?? 'GPU';
    try {
      landmarker = await make(preferred);
    } catch (e) {
      if (preferred === 'CPU') throw e;
      landmarker = await make('CPU');
    }
  } catch (e) {
    throw new FaceCaptureError(
      'MODEL_LOAD_FAILED',
      'Could not load the face model (check network, or self-host wasmPath/modelPath).',
      e,
    );
  }

  let lastTs = -1;
  return {
    detect(source, ts) {
      if (runningMode === 'IMAGE') {
        const r = landmarker.detect(source);
        return r.faceLandmarks?.[0] ?? null;
      }
      // MediaPipe needs strictly increasing timestamps
      const t = ts <= lastTs ? lastTs + 1 : ts;
      lastTs = t;
      const r = landmarker.detectForVideo(source, t);
      return r.faceLandmarks?.[0] ?? null;
    },
    close() {
      landmarker.close();
    },
  };
}
