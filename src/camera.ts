import { FaceCaptureError } from './types';

export interface CameraOptions {
  /** 'user' (selfie, default) or 'environment'. */
  facingMode?: 'user' | 'environment';
  /** Specific camera id (from enumerateDevices). Overrides facingMode. */
  deviceId?: string;
  width?: number;
  height?: number;
}

export interface CameraSupport {
  supported: boolean;
  secureContext: boolean;
  reason?: 'NOT_SUPPORTED' | 'INSECURE_CONTEXT';
}

export type CameraPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

const hasWindow = () => typeof window !== 'undefined' && typeof navigator !== 'undefined';

/** Check before asking for the camera — no permission prompt is triggered. */
export function checkCameraSupport(): CameraSupport {
  if (!hasWindow()) return { supported: false, secureContext: false, reason: 'NOT_SUPPORTED' };
  const secureContext = window.isSecureContext !== false;
  if (!secureContext) return { supported: false, secureContext, reason: 'INSECURE_CONTEXT' };
  const supported = !!navigator.mediaDevices?.getUserMedia;
  return supported ? { supported, secureContext } : { supported, secureContext, reason: 'NOT_SUPPORTED' };
}

/** Current permission state without prompting. Returns 'unknown' where the Permissions API can't tell (e.g. some iOS/WebViews). */
export async function getCameraPermission(): Promise<CameraPermission> {
  if (!hasWindow() || !navigator.permissions?.query) return 'unknown';
  try {
    const s = await navigator.permissions.query({ name: 'camera' as PermissionName });
    return s.state as CameraPermission;
  } catch {
    return 'unknown';
  }
}

function mapError(err: unknown): FaceCaptureError {
  const name = (err as { name?: string })?.name ?? '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return new FaceCaptureError(
        'PERMISSION_DENIED',
        'Camera permission was denied. Allow camera access in browser/app settings, or use the photo-upload fallback.',
        err,
      );
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return new FaceCaptureError('NO_CAMERA', 'No suitable camera was found on this device.', err);
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return new FaceCaptureError('CAMERA_IN_USE', 'The camera is busy (used by another app or tab).', err);
    default:
      return new FaceCaptureError('UNKNOWN', `Could not start the camera: ${String((err as Error)?.message ?? err)}`, err);
  }
}

/**
 * Opens the camera with sensible constraints, retries with looser ones,
 * and attaches it to `video` (inline playback for iOS / WebViews).
 */
export async function startCamera(video: HTMLVideoElement, opts: CameraOptions = {}): Promise<MediaStream> {
  const support = checkCameraSupport();
  if (!support.supported) {
    throw support.reason === 'INSECURE_CONTEXT'
      ? new FaceCaptureError('INSECURE_CONTEXT', 'Camera needs HTTPS (or localhost).')
      : new FaceCaptureError('NOT_SUPPORTED', 'This browser/WebView does not support camera access.');
  }

  const base: MediaTrackConstraints = opts.deviceId
    ? { deviceId: { exact: opts.deviceId } }
    : { facingMode: opts.facingMode ?? 'user' };
  const attempts: MediaStreamConstraints[] = [
    { audio: false, video: { ...base, width: { ideal: opts.width ?? 1280 }, height: { ideal: opts.height ?? 720 } } },
    { audio: false, video: base },
    { audio: false, video: true },
  ];

  let stream: MediaStream | null = null;
  let lastErr: unknown;
  for (const c of attempts) {
    try {
      stream = await navigator.mediaDevices.getUserMedia(c);
      break;
    } catch (e) {
      lastErr = e;
      const n = (e as { name?: string })?.name;
      // Only retry for constraint problems; permission errors won't improve.
      if (n !== 'OverconstrainedError' && n !== 'ConstraintNotSatisfiedError' && n !== 'NotFoundError') break;
    }
  }
  if (!stream) throw mapError(lastErr);

  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.muted = true;
  video.autoplay = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    /* autoplay may need a gesture; frames still arrive once it plays */
  }
  if (video.readyState < 2) {
    await new Promise<void>((resolve) => {
      const done = () => resolve();
      video.addEventListener('loadeddata', done, { once: true });
      setTimeout(done, 3000);
    });
  }
  return stream;
}

export function stopCamera(stream: MediaStream | null | undefined, video?: HTMLVideoElement): void {
  stream?.getTracks().forEach((t) => t.stop());
  if (video && video.srcObject === stream) video.srcObject = null;
}
