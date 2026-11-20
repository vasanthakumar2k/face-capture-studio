import { createElement, forwardRef, useImperativeHandle, type CSSProperties } from 'react';
import { FaceCaptureStudio as StudioCore, type FaceCaptureStudioOptions } from './studio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FaceAngleCapture, type FaceAngleCaptureOptions, type InstructionEvent } from './capture';
import type { CapturedPhoto, FaceAngle, FaceCaptureError, HeadPose } from './types';

export type UseFaceAngleCaptureOptions = Omit<
  FaceAngleCaptureOptions,
  'video' | 'onInstruction' | 'onProgress' | 'onCapture' | 'onComplete' | 'onError'
>;

/**
 * const { videoRef, start, stop, message, progress, photos, error, running } = useFaceAngleCapture();
 * <video ref={videoRef} style={{ transform: 'scaleX(-1)' }} />
 */
export function useFaceAngleCapture(options: UseFaceAngleCaptureOptions = {}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const capRef = useRef<FaceAngleCapture | null>(null);
  const optsRef = useRef(options);
  optsRef.current = options;

  const [instruction, setInstruction] = useState<InstructionEvent | null>(null);
  const [progress, setProgress] = useState(0);
  const [pose, setPose] = useState<HeadPose | null>(null);
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const [error, setError] = useState<FaceCaptureError | null>(null);
  const [running, setRunning] = useState(false);

  const start = useCallback(async () => {
    if (!videoRef.current) throw new Error('Attach videoRef to a <video> element first');
    capRef.current?.stop();
    setError(null);
    setPhotos([]);
    setRunning(true);
    const cap = new FaceAngleCapture({
      ...optsRef.current,
      video: videoRef.current,
      onInstruction: setInstruction,
      onProgress: (e) => {
        setProgress(e.progress);
        setPose(e.pose);
      },
      onCapture: (p) => setPhotos((prev) => [...prev, p]),
      onError: setError,
    });
    capRef.current = cap;
    try {
      return await cap.start();
    } catch (e) {
      if ((e as FaceCaptureError).code !== 'ABORTED') throw e;
      return [];
    } finally {
      setRunning(false);
    }
  }, []);

  const stop = useCallback(() => capRef.current?.stop(), []);
  const skip = useCallback(() => capRef.current?.skip(), []);
  const retake = useCallback(async (angle: FaceAngle) => {
    const cap = capRef.current;
    if (!cap) return [];
    setRunning(true);
    try {
      const all = await cap.retake(angle);
      setPhotos([...all]);
      return all;
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => () => capRef.current?.stop(), []);

  return {
    videoRef,
    start,
    stop,
    skip,
    retake,
    running,
    instruction,
    message: instruction?.message ?? '',
    step: instruction?.step ?? null,
    progress,
    pose,
    photos,
    error,
  };
}

// ---------------------------------------------------------------------------
// <FaceCaptureStudio /> — ready-made circle UI as a React component
// ---------------------------------------------------------------------------

export interface FaceCaptureStudioProps extends Omit<FaceCaptureStudioOptions, 'container'> {
  /** Start the camera as soon as the component mounts. Default false (call ref.start() from a button). */
  autoStart?: boolean;
  wrapperClassName?: string;
  style?: CSSProperties;
}

export interface FaceCaptureStudioHandle {
  start(): Promise<CapturedPhoto[]>;
  stop(): void;
  skip(): void;
  retake(angle: FaceAngle): Promise<CapturedPhoto[]>;
}

export const FaceCaptureStudio = forwardRef<FaceCaptureStudioHandle, FaceCaptureStudioProps>(
  function FaceCaptureStudio(props, ref) {
    const boxRef = useRef<HTMLDivElement | null>(null);
    const studioRef = useRef<StudioCore | null>(null);
    const propsRef = useRef(props);
    propsRef.current = props;

    useEffect(() => {
      const p = propsRef.current;
      const studio = new StudioCore({
        ...p,
        container: boxRef.current!,
        // always call the latest callbacks
        onInstruction: (e) => propsRef.current.onInstruction?.(e),
        onProgress: (e) => propsRef.current.onProgress?.(e),
        onCapture: (x) => propsRef.current.onCapture?.(x),
        onComplete: (x) => propsRef.current.onComplete?.(x),
        onError: (e) => propsRef.current.onError?.(e),
      });
      studioRef.current = studio;
      if (p.autoStart) studio.start().catch(() => {});
      return () => studio.destroy();
    }, []);

    useImperativeHandle(ref, () => ({
      start: () => studioRef.current!.start(),
      stop: () => studioRef.current?.stop(),
      skip: () => studioRef.current?.skip(),
      retake: (a) => studioRef.current!.retake(a),
    }));

    return createElement('div', { ref: boxRef, className: props.wrapperClassName, style: props.style });
  },
);

// ---------------------------------------------------------------------------
// Purpose-named components
// ---------------------------------------------------------------------------

export type ProfileCaptureProps = Omit<FaceCaptureStudioProps, 'mode' | 'angles' | 'steps' | 'showArrows' | 'showThumbnails' | 'thumbnailPosition'>;

export interface ProfileCaptureHandle {
  /** Resolves with the single front photo. */
  start(): Promise<CapturedPhoto>;
  retake(): Promise<CapturedPhoto>;
  stop(): void;
}

/** Aadhaar / ID / profile-photo verify: one front photo, minimal UI. */
export const ProfileCapture = forwardRef<ProfileCaptureHandle, ProfileCaptureProps>(function ProfileCapture(props, ref) {
  const inner = useRef<FaceCaptureStudioHandle | null>(null);
  useImperativeHandle(ref, () => ({
    start: async () => (await inner.current!.start())[0],
    retake: async () => (await inner.current!.retake('front'))[0],
    stop: () => inner.current?.stop(),
  }));
  return createElement(FaceCaptureStudio, { ...props, mode: 'profile', ref: inner });
});

export type MultiAngleCaptureProps = Omit<FaceCaptureStudioProps, 'mode'>;

/** Guided multi-angle capture. `angles` picks which ones (default: all). */
export const MultiAngleCapture = forwardRef<FaceCaptureStudioHandle, MultiAngleCaptureProps>(function MultiAngleCapture(props, ref) {
  return createElement(FaceCaptureStudio, { ...props, mode: 'multi-angle', ref });
});
