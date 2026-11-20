/**
 * Permission-free fallback: instead of a live camera stream, ask the OS camera/gallery
 * for a photo via <input type="file" capture>. No getUserMedia permission is needed
 * in browsers (the OS camera app handles it), and it still validates the angle.
 */
import { createMediaPipeDetector, type FaceLandmarkDetector, type MediaPipeOptions } from './detector';
import { takeSnapshot, type OutputOptions } from './snapshot';
import { StepEvaluator } from './step-machine';
import {
  DEFAULT_MESSAGES,
  type CapturedPhoto,
  type FaceAngle,
  type HeadPose,
  type MessageKey,
  type Messages,
  type Thresholds,
} from './types';

export interface PickPhotoOptions {
  /** 'user' = front camera, 'environment' = back camera, false = gallery allowed. Default 'user'. */
  capture?: 'user' | 'environment' | false;
}

/** Opens the OS camera / picker. MUST be called from a click/tap handler. Resolves null if cancelled. */
export function pickPhoto(opts: PickPhotoOptions = {}): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    const cap = opts.capture ?? 'user';
    if (cap) input.setAttribute('capture', cap);
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    let settled = false;
    const finish = (f: File | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(f);
    };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null), { once: true });
    input.addEventListener('cancel', () => finish(null), { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

async function loadImage(src: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(src);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // safe to revoke after decode
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export interface PhotoValidation {
  ok: boolean;
  angle: FaceAngle;
  /** Why it failed / what to tell the user. */
  key: MessageKey | 'hold';
  message: string;
  pose: HeadPose | null;
  /** Present when ok. */
  photo?: CapturedPhoto;
}

export interface PhotoValidatorOptions {
  thresholds?: Partial<Thresholds>;
  minFaceSize?: number;
  mirrorYaw?: boolean;
  output?: OutputOptions;
  messages?: Partial<Messages>;
  mediapipe?: MediaPipeOptions;
  detector?: FaceLandmarkDetector;
}

/**
 * Validates still photos per angle. Validate 'front' first so up/down get a calibrated baseline.
 *
 *   const v = await createPhotoValidator();
 *   const file = await pickPhoto();          // inside a click handler
 *   const res = await v.validate(file, 'left');
 */
export async function createPhotoValidator(opts: PhotoValidatorOptions = {}) {
  const detector = opts.detector ?? (await createMediaPipeDetector(opts.mediapipe, 'IMAGE'));
  const messages = { ...DEFAULT_MESSAGES, ...(opts.messages ?? {}) };
  const evaluator = new StepEvaluator({
    thresholds: opts.thresholds as Thresholds,
    minFaceSize: opts.minFaceSize ?? 0.12,
    mirrorYaw: opts.mirrorYaw ?? false,
    centerMargin: 0.1,
    holdMs: 0,
  });

  return {
    async validate(file: Blob, angle: FaceAngle): Promise<PhotoValidation> {
      const img = await loadImage(file);
      const lm = detector.detect(img, performance.now());

      if (angle === 'back') {
        const ok = !lm;
        const key: MessageKey = ok ? 'captured' : 'back';
        return {
          ok, angle, key, message: messages[key], pose: null,
          photo: ok ? { angle, ...(await takeSnapshot(img, null, opts.output)), pose: null, capturedAt: Date.now() } : undefined,
        };
      }

      evaluator.reset();
      const aspect = img.naturalWidth / img.naturalHeight;
      const r = evaluator.evaluate(angle, lm, 0, aspect);
      if (!r.ready) {
        return { ok: false, angle, key: r.message, message: messages[r.message], pose: r.pose };
      }
      const snap = await takeSnapshot(img, lm, opts.output);
      return {
        ok: true, angle, key: 'captured', message: messages.captured, pose: r.pose,
        photo: { angle, ...snap, pose: r.pose, capturedAt: Date.now() },
      };
    },
    close() {
      if (!opts.detector) detector.close();
    },
  };
}
