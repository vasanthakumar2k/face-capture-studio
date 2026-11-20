export { FaceCaptureStudio, openFaceCaptureStudio, ProfileCapture, MultiAngleCapture, ALL_ANGLES } from './studio';
export type {
  FaceCaptureStudioOptions,
  StudioColors,
  StudioMode,
  GuideShape,
  ThumbnailPosition,
  StudioTheme,
  ProfileCaptureOptions,
  MultiAngleCaptureOptions,
} from './studio';

export { FaceAngleCapture, captureFaceAngles } from './capture';
export type { FaceAngleCaptureOptions, InstructionEvent, ProgressEvent, CaptureStatus } from './capture';

export { checkCameraSupport, getCameraPermission, startCamera, stopCamera } from './camera';
export type { CameraOptions, CameraSupport, CameraPermission } from './camera';

export { pickPhoto, createPhotoValidator } from './photo';
export type { PickPhotoOptions, PhotoValidation, PhotoValidatorOptions } from './photo';

export {
  createMediaPipeDetector,
  DEFAULT_MODEL_PATH,
  DEFAULT_WASM_PATH,
  MEDIAPIPE_VERSION,
} from './detector';
export type { FaceLandmarkDetector, MediaPipeOptions, DetectorSource } from './detector';

export { StepEvaluator, DEFAULT_EVALUATOR_CONFIG } from './step-machine';
export type { EvaluatorConfig, EvalResult, StepName, CircleGuide } from './step-machine';

export { estimateHeadPose, rawPoseFromLandmarks, poseFromRaw, faceBox, DEFAULT_PITCH_RATIO } from './pose';
export type { RawPose } from './pose';

export { takeSnapshot } from './snapshot';
export type { OutputOptions, Snapshot } from './snapshot';

export * from './types';

/** Convert returned photos to base64 strings (e.g. to send as JSON). */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
