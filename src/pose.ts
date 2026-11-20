import type { HeadPose, Landmark } from './types';

// MediaPipe Face Mesh landmark indices
const NOSE_TIP = 1;
const FOREHEAD = 10;
const CHIN = 152;
const CHEEK_A = 234;
const CHEEK_B = 454;
const EYE_A = 33;
const EYE_B = 263;

/** Typical nose position between forehead and chin when looking straight. Replaced by calibration. */
export const DEFAULT_PITCH_RATIO = 0.56;
// Rough face-geometry factors (face width / nose depth, face height / nose depth)
const YAW_K = 1.75;
const PITCH_K = 4;

const deg = (r: number) => (r * 180) / Math.PI;

export interface RawPose {
  /** Nose x position between the two cheeks (0.5 = centred). */
  yawRatio: number;
  /** Nose y position between forehead and chin. */
  pitchRatio: number;
  roll: number;
  faceSize: number;
  centerX: number;
  centerY: number;
}

/**
 * Geometric pose from 478 face-mesh landmarks of an UNMIRRORED camera frame.
 * `aspect` = frame width / frame height (only used for roll).
 */
export function rawPoseFromLandmarks(lm: Landmark[], aspect = 1): RawPose | null {
  const need = [NOSE_TIP, FOREHEAD, CHIN, CHEEK_A, CHEEK_B, EYE_A, EYE_B];
  if (!lm || need.some((i) => !lm[i])) return null;

  const nose = lm[NOSE_TIP];
  const lo = Math.min(lm[CHEEK_A].x, lm[CHEEK_B].x);
  const hi = Math.max(lm[CHEEK_A].x, lm[CHEEK_B].x);
  const width = hi - lo;
  const top = lm[FOREHEAD].y;
  const bottom = lm[CHIN].y;
  const height = bottom - top;
  if (width <= 1e-6 || height <= 1e-6) return null;

  let ea = lm[EYE_A];
  let eb = lm[EYE_B];
  if (eb.x < ea.x) [ea, eb] = [eb, ea];
  const roll = deg(Math.atan2(eb.y - ea.y, (eb.x - ea.x) * aspect));

  return {
    yawRatio: (nose.x - lo) / width,
    pitchRatio: (nose.y - top) / height,
    roll,
    faceSize: height,
    centerX: (lo + hi) / 2,
    centerY: (top + bottom) / 2,
  };
}

export function poseFromRaw(
  raw: RawPose,
  pitchBaseline: number = DEFAULT_PITCH_RATIO,
  mirrorYaw = false,
): HeadPose {
  // In an unmirrored front-camera frame the user's own left is the image's right,
  // so turning to their left pushes the nose towards larger x  -> positive yaw.
  let yaw = deg(Math.atan((raw.yawRatio - 0.5) * YAW_K));
  if (mirrorYaw) yaw = -yaw;
  // Looking up moves the nose up (smaller y) relative to forehead/chin.
  const pitch = deg(Math.atan((pitchBaseline - raw.pitchRatio) * PITCH_K));
  return {
    yaw,
    pitch,
    roll: raw.roll,
    faceSize: raw.faceSize,
    centerX: raw.centerX,
    centerY: raw.centerY,
  };
}

export function estimateHeadPose(
  lm: Landmark[],
  opts: { aspect?: number; pitchBaseline?: number; mirrorYaw?: boolean } = {},
): HeadPose | null {
  const raw = rawPoseFromLandmarks(lm, opts.aspect ?? 1);
  return raw ? poseFromRaw(raw, opts.pitchBaseline, opts.mirrorYaw) : null;
}

/** Face bounding box (normalized) from landmarks. */
export function faceBox(lm: Landmark[]): { x: number; y: number; w: number; h: number } {
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const p of lm) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}
