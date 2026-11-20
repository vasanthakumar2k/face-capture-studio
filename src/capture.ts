import { startCamera, stopCamera, type CameraOptions } from './camera';
import { createMediaPipeDetector, type FaceLandmarkDetector, type MediaPipeOptions } from './detector';
import { takeSnapshot, type OutputOptions } from './snapshot';
import { StepEvaluator, type CircleGuide, type EvaluatorConfig, type StepName } from './step-machine';
import {
  getMessages,
  FaceCaptureError,
  type CapturedPhoto,
  type FaceAngle,
  type HeadPose,
  type Landmark,
  type Language,
  type MessageKey,
  type Messages,
  type Thresholds,
} from './types';

export interface InstructionEvent {
  step: FaceAngle | 'calibrate' | null;
  key: MessageKey;
  message: string;
  /** index of current step, total steps */
  index: number;
  total: number;
}

export interface ProgressEvent {
  step: FaceAngle | 'calibrate';
  /** hold progress 0..1 for the current step */
  progress: number;
  /** face in place + correct angle (show green). false = show red. */
  aligned: boolean;
  /** what the user should do right now */
  key: MessageKey;
  pose: HeadPose | null;
}

export interface FaceAngleCaptureOptions {
  /** Video element to render the camera in (you style it, e.g. CSS `transform: scaleX(-1)` for selfie view). */
  video: HTMLVideoElement;
  /** Order of angles. Default: front, left, right, up, down. Add 'back' if you need it. */
  steps?: FaceAngle[];
  thresholds?: Partial<Thresholds>;
  /** ms the pose must be held before shooting. Default 700. */
  holdMs?: number;
  /** ms with no face before shooting the 'back' photo. Default 1500. */
  backHoldMs?: number;
  /** Min face height as fraction of frame. Default 0.18. */
  minFaceSize?: number;
  maxFaceSize?: number;
  /** Pause between steps in ms. Default 600. */
  cooldownMs?: number;
  /** Flip left/right if a device delivers already-mirrored frames. */
  mirrorYaw?: boolean;
  /**
   * Require the face inside a centred guide shape. Pass an object, or a function that is
   * called every frame (useful when the on-screen guide size depends on layout).
   */
  circle?: CircleGuide | ((video: HTMLVideoElement) => CircleGuide | undefined);
  output?: OutputOptions;
  /** Built-in message language: 'en' (default) or 'ta' (Tamil). `messages` still overrides single texts. */
  language?: Language;
  /** Override / translate any message. */
  messages?: Partial<Messages>;
  camera?: CameraOptions;
  /** If you already have a stream on the video element, set false. Default true. */
  manageCamera?: boolean;
  mediapipe?: MediaPipeOptions;
  /** Bring your own detector (tests, custom models). */
  detector?: FaceLandmarkDetector;

  onInstruction?: (e: InstructionEvent) => void;
  onProgress?: (e: ProgressEvent) => void;
  onCapture?: (photo: CapturedPhoto) => void;
  onComplete?: (photos: CapturedPhoto[]) => void;
  onError?: (err: FaceCaptureError) => void;
}

export type CaptureStatus = 'idle' | 'loading' | 'running' | 'completed' | 'stopped' | 'error';

const DEFAULT_STEPS: FaceAngle[] = ['front', 'left', 'right', 'up', 'down'];

export class FaceAngleCapture {
  status: CaptureStatus = 'idle';
  readonly photos: CapturedPhoto[] = [];

  private o: FaceAngleCaptureOptions;
  private messages: Messages;
  private plan: StepName[];
  private idx = 0;
  private evaluator: StepEvaluator;
  private detector: FaceLandmarkDetector | null = null;
  private ownsDetector = false;
  private stream: MediaStream | null = null;
  private raf = 0;
  private busy = false;
  private pausedUntil = 0;
  private lastKey: string | null = null;
  private resolve?: (p: CapturedPhoto[]) => void;
  private reject?: (e: FaceCaptureError) => void;

  constructor(options: FaceAngleCaptureOptions) {
    this.o = options;
    this.messages = { ...getMessages(options.language), ...(options.messages ?? {}) };
    const steps = options.steps?.length ? [...options.steps] : [...DEFAULT_STEPS];
    // up/down need a straight-ahead baseline; calibrate silently if 'front' isn't requested first
    const needsCal = steps.some((s) => s === 'up' || s === 'down');
    const frontFirst = steps.indexOf('front');
    const firstVertical = steps.findIndex((s) => s === 'up' || s === 'down');
    this.plan = needsCal && (frontFirst === -1 || frontFirst > firstVertical) ? ['calibrate', ...steps] : steps;

    const cfg: Partial<EvaluatorConfig> = { thresholds: options.thresholds as Thresholds };
    if (options.holdMs != null) cfg.holdMs = options.holdMs;
    if (options.backHoldMs != null) cfg.backHoldMs = options.backHoldMs;
    if (options.minFaceSize != null) cfg.minFaceSize = options.minFaceSize;
    if (options.maxFaceSize != null) cfg.maxFaceSize = options.maxFaceSize;
    if (options.mirrorYaw != null) cfg.mirrorYaw = options.mirrorYaw;
    if (options.circle && typeof options.circle !== 'function') cfg.circle = options.circle;
    this.evaluator = new StepEvaluator(cfg);
  }

  /** Current step (null when finished). */
  get currentStep(): StepName | null {
    return this.plan[this.idx] ?? null;
  }

  /** Starts camera + model and resolves with all photos once every step is captured. */
  async start(): Promise<CapturedPhoto[]> {
    if (this.status === 'running' || this.status === 'loading') throw new Error('Already running');
    this.status = 'loading';
    this.emit(null, 'loading');
    const done = new Promise<CapturedPhoto[]>((res, rej) => {
      this.resolve = res;
      this.reject = rej;
    });
    try {
      const [, det] = await Promise.all([
        this.o.manageCamera === false ? Promise.resolve(null) : startCamera(this.o.video, this.o.camera).then((s) => (this.stream = s)),
        this.o.detector ? Promise.resolve(this.o.detector) : createMediaPipeDetector(this.o.mediapipe, 'VIDEO'),
      ]);
      this.detector = det;
      this.ownsDetector = !this.o.detector;
      if ((this.status as CaptureStatus) === 'stopped') throw new FaceCaptureError('ABORTED', 'Stopped');
    } catch (e) {
      this.fail(e instanceof FaceCaptureError ? e : new FaceCaptureError('UNKNOWN', String(e), e));
      return done;
    }
    this.status = 'running';
    this.announce();
    this.loop();
    return done;
  }

  /** Stop everything and release the camera. Pending start() rejects with ABORTED. */
  stop(): void {
    const wasActive = this.status === 'running' || this.status === 'loading';
    this.status = 'stopped';
    this.cleanup();
    if (wasActive) this.reject?.(new FaceCaptureError('ABORTED', 'Capture stopped'));
  }

  /** Skip the current step (e.g. a "Skip" button for 'back'). */
  skip(): void {
    if (this.status !== 'running') return;
    this.next();
  }

  /** Re-capture one angle after the session finished. Replaces the old photo; resolves with all photos. */
  async retake(angle: FaceAngle): Promise<CapturedPhoto[]> {
    if (this.status === 'running' || this.status === 'loading') throw new Error('Wait until capture finishes');
    const i = this.photos.findIndex((p) => p.angle === angle);
    if (i >= 0) this.photos.splice(i, 1);
    // keep pitch calibration from the first run, so up/down don't need front again
    this.plan = (angle === 'up' || angle === 'down') && this.evaluator.pitchBaseline === null ? ['calibrate', angle] : [angle];
    this.idx = 0;
    this.lastKey = null;
    this.evaluator.reset();
    this.status = 'idle';
    return this.start();
  }

  private loop = () => {
    if (this.status !== 'running') return;
    this.raf = requestAnimationFrame(this.loop);
    const v = this.o.video;
    const now = performance.now();
    if (this.busy || now < this.pausedUntil || v.readyState < 2 || !v.videoWidth) return;
    const step = this.currentStep;
    if (!step || !this.detector) return;

    if (typeof this.o.circle === 'function') this.evaluator.config.circle = this.o.circle(v);
    let lm: Landmark[] | null = null;
    try {
      lm = this.detector.detect(v, now);
    } catch {
      return; // transient frame errors (e.g. while video resizes)
    }
    const r = this.evaluator.evaluate(step, lm, now, v.videoWidth / v.videoHeight);
    this.o.onProgress?.({ step, progress: r.progress, pose: r.pose, aligned: r.aligned, key: r.message });
    this.emit(step, r.message);
    if (r.ready) void this.shoot(step, lm, r.pose);
  };

  private async shoot(step: StepName, lm: Landmark[] | null, pose: HeadPose | null) {
    this.busy = true;
    try {
      if (step !== 'calibrate') {
        const snap = await takeSnapshot(this.o.video, lm, this.o.output);
        const photo: CapturedPhoto = { angle: step, ...snap, pose, capturedAt: Date.now() };
        this.photos.push(photo);
        this.o.onCapture?.(photo);
        this.emit(step, 'captured', true);
      }
      this.next();
    } catch (e) {
      this.fail(new FaceCaptureError('UNKNOWN', 'Failed to capture photo', e));
    } finally {
      this.busy = false;
    }
  }

  private next() {
    this.idx++;
    this.evaluator.reset();
    this.pausedUntil = performance.now() + (this.o.cooldownMs ?? 600);
    if (this.idx >= this.plan.length) {
      this.status = 'completed';
      this.cleanup();
      this.emit(null, 'done', true);
      const ordered = [...this.photos];
      this.o.onComplete?.(ordered);
      this.resolve?.(ordered);
      return;
    }
    // Show next instruction after the "Got it!" moment
    setTimeout(() => this.status === 'running' && this.announce(), this.o.cooldownMs ?? 600);
  }

  private announce() {
    const s = this.currentStep;
    if (s) this.emit(s, s === 'calibrate' ? 'front' : s, true);
  }

  private emit(step: StepName | null, key: MessageKey, force = false) {
    const id = `${this.idx}:${key}`;
    if (!force && id === this.lastKey) return;
    this.lastKey = id;
    this.o.onInstruction?.({
      step,
      key,
      message: this.messages[key],
      index: Math.min(this.idx, this.plan.length - 1),
      total: this.plan.length,
    });
  }

  private fail(err: FaceCaptureError) {
    this.status = 'error';
    this.cleanup();
    this.o.onError?.(err);
    this.reject?.(err);
  }

  private cleanup() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (this.stream) stopCamera(this.stream, this.o.video);
    this.stream = null;
    if (this.ownsDetector) this.detector?.close();
    this.detector = null;
    this.ownsDetector = false;
  }
}

/** One-liner: `const photos = await captureFaceAngles({ video, onInstruction })` */
export function captureFaceAngles(options: FaceAngleCaptureOptions): Promise<CapturedPhoto[]> {
  return new FaceAngleCapture(options).start();
}
