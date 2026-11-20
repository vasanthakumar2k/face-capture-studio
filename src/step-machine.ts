import { DEFAULT_PITCH_RATIO, poseFromRaw, rawPoseFromLandmarks } from './pose';
import type { FaceAngle, HeadPose, Landmark, MessageKey, Thresholds } from './types';
import { DEFAULT_THRESHOLDS } from './types';

export type StepName = FaceAngle | 'calibrate';

export interface EvaluatorConfig {
  thresholds: Thresholds;
  holdMs: number;
  backHoldMs: number;
  minFaceSize: number;
  maxFaceSize: number;
  /** Face centre must be within [margin, 1 - margin]. */
  centerMargin: number;
  mirrorYaw: boolean;
  /** Optional circle guide (centred in the frame). When set, the face must sit inside it. */
  circle?: CircleGuide;
}

export interface CircleGuide {
  /** Circle radius as a fraction of the frame's shorter side. 0.4 = circle spans 80% of it. */
  radius?: number;
  /**
   * Ellipse half-width / half-height in units of frame HEIGHT (x is measured in px / frame height).
   * Overrides `radius`. Used for oval / square / full-frame guides.
   */
  rx?: number;
  ry?: number;
  /** Min face height (forehead→chin) as fraction of the guide height. Default 0.35. */
  minFill?: number;
  /** Max face height as fraction of the guide height. Default 1.0. */
  maxFill?: number;
  /** How far the face centre may drift from the guide centre, as fraction of its half-size. Default 0.4. */
  centerTolerance?: number;
}

export const DEFAULT_EVALUATOR_CONFIG: EvaluatorConfig = {
  thresholds: DEFAULT_THRESHOLDS,
  holdMs: 700,
  backHoldMs: 1500,
  minFaceSize: 0.18,
  maxFaceSize: 0.9,
  centerMargin: 0.2,
  mirrorYaw: false,
};

export interface EvalResult {
  /** true when this step is satisfied and a photo should be taken now. */
  ready: boolean;
  /** true while the face is in place AND at the right angle (hold timer running). UI: green. */
  aligned: boolean;
  /** Message to show the user. */
  message: MessageKey;
  /** 0..1 progress of the hold timer. */
  progress: number;
  pose: HeadPose | null;
}

/**
 * Pure, framework-free state machine: feed it landmarks per frame, it tells you
 * what to say and when to shoot. Used by FaceAngleCapture; usable on its own.
 */
export class StepEvaluator {
  readonly config: EvaluatorConfig;
  /** Pitch baseline learned from the front pose (null until calibrated). */
  pitchBaseline: number | null = null;
  private holdStart: number | null = null;
  private absentSince: number | null = null;
  private samples: number[] = [];

  constructor(config: Partial<EvaluatorConfig> = {}) {
    this.config = {
      ...DEFAULT_EVALUATOR_CONFIG,
      ...config,
      thresholds: { ...DEFAULT_THRESHOLDS, ...(config.thresholds ?? {}) },
    };
  }

  /** Call when moving to a new step. */
  reset(): void {
    this.holdStart = null;
    this.absentSince = null;
    this.samples = [];
  }

  evaluate(step: StepName, landmarks: Landmark[] | null, now: number, aspect = 1): EvalResult {
    const c = this.config;

    if (step === 'back') {
      this.holdStart = null;
      if (landmarks) {
        this.absentSince = null;
        return { ready: false, aligned: false, message: 'back', progress: 0, pose: this.poseOf(landmarks, aspect) };
      }
      this.absentSince ??= now;
      const progress = c.backHoldMs <= 0 ? 1 : Math.min(1, (now - this.absentSince) / c.backHoldMs);
      return { ready: progress >= 1, aligned: true, message: progress > 0 ? 'hold' : 'back', progress, pose: null };
    }

    const instruction: MessageKey = step === 'calibrate' ? 'front' : step;
    const raw = landmarks ? rawPoseFromLandmarks(landmarks, aspect) : null;
    if (!raw) return this.miss('noFace', null);

    const pose = poseFromRaw(raw, this.pitchBaseline ?? DEFAULT_PITCH_RATIO, c.mirrorYaw);

    if (c.circle) {
      // work in units of frame height: x * aspect, y * 1
      const g = c.circle;
      const r0 = (g.radius ?? 0.42) * Math.min(aspect, 1);
      const rx = g.rx ?? r0;
      const ry = g.ry ?? r0;
      const tol = g.centerTolerance ?? 0.4;
      const dx = (raw.centerX - 0.5) * aspect;
      const dy = raw.centerY - 0.5;
      if ((dx / (rx * tol)) ** 2 + (dy / (ry * tol)) ** 2 > 1) return this.miss('center', pose);
      if (raw.faceSize < 2 * ry * (g.minFill ?? 0.35)) return this.miss('tooFar', pose);
      if (raw.faceSize > 2 * ry * (g.maxFill ?? 1.0)) return this.miss('tooClose', pose);
    } else {
      if (raw.faceSize < c.minFaceSize) return this.miss('tooFar', pose);
      if (raw.faceSize > c.maxFaceSize) return this.miss('tooClose', pose);
      const m = c.centerMargin;
      if (raw.centerX < m || raw.centerX > 1 - m || raw.centerY < m || raw.centerY > 1 - m) {
        return this.miss('center', pose);
      }
    }

    const match = this.matches(step, pose);
    if (match !== true) return this.miss(match === 'partial' ? 'keepGoing' : instruction, pose);

    this.holdStart ??= now;
    if (step === 'front' || step === 'calibrate') this.samples.push(raw.pitchRatio);
    const progress = c.holdMs <= 0 ? 1 : Math.min(1, (now - this.holdStart) / c.holdMs);
    const ready = progress >= 1;
    if (ready && this.samples.length && (step === 'front' || step === 'calibrate')) {
      const sorted = [...this.samples].sort((a, b) => a - b);
      this.pitchBaseline = sorted[Math.floor(sorted.length / 2)];
    }
    return { ready, aligned: true, message: 'hold', progress, pose };
  }

  private miss(message: MessageKey, pose: HeadPose | null): EvalResult {
    this.holdStart = null;
    this.samples = [];
    return { ready: false, aligned: false, message, progress: 0, pose };
  }

  private poseOf(lm: Landmark[], aspect: number): HeadPose | null {
    const raw = rawPoseFromLandmarks(lm, aspect);
    return raw ? poseFromRaw(raw, this.pitchBaseline ?? DEFAULT_PITCH_RATIO, this.config.mirrorYaw) : null;
  }

  /** true = satisfied, 'partial' = moving the right way but not far enough, false = no. */
  matches(step: StepName, p: HeadPose): true | 'partial' | false {
    const t = this.config.thresholds;
    const calibrated = this.pitchBaseline !== null;
    switch (step) {
      case 'front':
      case 'calibrate': {
        // Before calibration pitch is only a guess, so be lenient.
        const maxPitch = calibrated ? t.frontMaxPitch : t.frontMaxPitch + 13;
        return Math.abs(p.yaw) <= t.frontMaxYaw && Math.abs(p.pitch) <= maxPitch;
      }
      case 'left':
        if (Math.abs(p.pitch) > t.sideMaxPitch) return false;
        return p.yaw >= t.sideMinYaw ? true : p.yaw >= t.sideMinYaw * 0.4 ? 'partial' : false;
      case 'right':
        if (Math.abs(p.pitch) > t.sideMaxPitch) return false;
        return -p.yaw >= t.sideMinYaw ? true : -p.yaw >= t.sideMinYaw * 0.4 ? 'partial' : false;
      case 'up':
        if (Math.abs(p.yaw) > t.verticalMaxYaw) return false;
        return p.pitch >= t.upMinPitch ? true : p.pitch >= t.upMinPitch * 0.4 ? 'partial' : false;
      case 'down':
        if (Math.abs(p.yaw) > t.verticalMaxYaw) return false;
        return -p.pitch >= t.downMinPitch ? true : -p.pitch >= t.downMinPitch * 0.4 ? 'partial' : false;
      default:
        return false;
    }
  }
}
