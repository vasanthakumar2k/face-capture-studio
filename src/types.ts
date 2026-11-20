/** Angles the user can be asked to show. `back` = back of the head (heuristic, see README). */
export type FaceAngle = 'front' | 'left' | 'right' | 'up' | 'down' | 'back';

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

/**
 * Approximate head pose in degrees.
 * - yaw   > 0 : user turned to THEIR OWN left,  < 0 : their own right
 * - pitch > 0 : looking up,                      < 0 : looking down
 * - roll      : head tilt (ear to shoulder)
 */
export interface HeadPose {
  yaw: number;
  pitch: number;
  roll: number;
  /** Face height as a fraction of frame height (0..1). */
  faceSize: number;
  /** Face centre in normalized frame coordinates (0..1). */
  centerX: number;
  centerY: number;
}

export interface CapturedPhoto {
  angle: FaceAngle;
  blob: Blob;
  /** Only set when `output.dataUrl` is true. */
  dataUrl?: string;
  width: number;
  height: number;
  /** null for `back` (no face visible). */
  pose: HeadPose | null;
  capturedAt: number;
}

export interface Thresholds {
  /** front: |yaw| must be below this */
  frontMaxYaw: number;
  /** front: |pitch| must be below this */
  frontMaxPitch: number;
  /** left/right: |yaw| must be at least this */
  sideMinYaw: number;
  /** left/right: |pitch| must stay below this */
  sideMaxPitch: number;
  /** up: pitch must be at least this */
  upMinPitch: number;
  /** down: -pitch must be at least this */
  downMinPitch: number;
  /** up/down: |yaw| must stay below this */
  verticalMaxYaw: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  frontMaxYaw: 12,
  frontMaxPitch: 12,
  sideMinYaw: 30,
  sideMaxPitch: 20,
  upMinPitch: 15,
  downMinPitch: 15,
  verticalMaxYaw: 15,
};

export type MessageKey =
  | FaceAngle
  | 'loading'
  | 'noFace'
  | 'tooFar'
  | 'tooClose'
  | 'center'
  | 'keepGoing'
  | 'hold'
  | 'captured'
  | 'done';

export type Messages = Record<MessageKey, string>;

export const DEFAULT_MESSAGES: Messages = {
  loading: 'Starting camera…',
  front: 'Look straight at the camera',
  left: 'Slowly turn your head to your LEFT',
  right: 'Slowly turn your head to your RIGHT',
  up: 'Tilt your head UP',
  down: 'Tilt your head DOWN',
  back: 'Turn around so the camera sees the back of your head',
  noFace: 'No face found — look at the camera',
  tooFar: 'Move a little closer',
  tooClose: 'Move back a little',
  center: 'Place your face inside the circle',
  keepGoing: 'A little more…',
  hold: 'Hold still…',
  captured: 'Got it!',
  done: 'All photos captured!',
};

/** Built-in UI languages. English is the default; Tamil is opt-in via `language: 'ta'`. */
export type Language = 'en' | 'ta';

export const TAMIL_MESSAGES: Messages = {
  loading: 'கேமரா தொடங்குகிறது…',
  front: 'கேமராவை நேராகப் பாருங்கள்',
  left: 'மெதுவாக உங்கள் இடது பக்கம் திரும்புங்கள்',
  right: 'மெதுவாக உங்கள் வலது பக்கம் திரும்புங்கள்',
  up: 'தலையை மேலே உயர்த்துங்கள்',
  down: 'தலையை கீழே குனியுங்கள்',
  back: 'திரும்பி நில்லுங்கள், கேமரா தலையின் பின்புறத்தைப் பார்க்கட்டும்',
  noFace: 'முகம் தெரியவில்லை — கேமராவைப் பாருங்கள்',
  tooFar: 'கொஞ்சம் நெருங்கி வாருங்கள்',
  tooClose: 'கொஞ்சம் பின்னால் செல்லுங்கள்',
  center: 'முகத்தை வட்டத்திற்குள் வையுங்கள்',
  keepGoing: 'இன்னும் கொஞ்சம்…',
  hold: 'அப்படியே இருங்கள்…',
  captured: 'சூப்பர்!',
  done: 'எல்லா புகைப்படங்களும் எடுக்கப்பட்டன!',
};

/** Default messages for a language ('en' unless 'ta' is requested). */
export function getMessages(language?: Language): Messages {
  return language === 'ta' ? TAMIL_MESSAGES : DEFAULT_MESSAGES;
}

export type CaptureErrorCode =
  | 'NOT_SUPPORTED'
  | 'INSECURE_CONTEXT'
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA'
  | 'CAMERA_IN_USE'
  | 'MODEL_LOAD_FAILED'
  | 'ABORTED'
  | 'UNKNOWN';

export class FaceCaptureError extends Error {
  readonly code: CaptureErrorCode;
  readonly cause?: unknown;
  constructor(code: CaptureErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'FaceCaptureError';
    this.code = code;
    this.cause = cause;
  }
}
