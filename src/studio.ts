import { FaceAngleCapture, type FaceAngleCaptureOptions, type InstructionEvent, type ProgressEvent } from './capture';
import type { CircleGuide } from './step-machine';
import type { CapturedPhoto, CaptureErrorCode, FaceAngle, Language, Messages } from './types';

export type StudioMode = 'profile' | 'multi-angle';
/** Guide drawn over the camera. 'none' = no shape, the whole camera view is used. */
export type GuideShape = 'circle' | 'oval' | 'square' | 'rounded' | 'none';
export type ThumbnailPosition = 'bottom' | 'top' | 'left' | 'right';
export type StudioTheme = 'dark' | 'light';

export interface StudioColors {
  /** Ring when face is outside the shape / wrong angle. */
  error: string;
  /** Ring + loader when face is in place at the right angle. */
  success: string;
  /** Dim layer outside the shape. Default depends on theme. */
  mask?: string;
  /** Text colour. Default depends on theme. */
  text?: string;
  /** Background behind the camera (inline card / fullscreen). Default depends on theme. */
  background?: string;
}

/** Every angle used by multi-angle mode when `angles` is not given. */
export const ALL_ANGLES: FaceAngle[] = ['front', 'left', 'right', 'up', 'down'];
const VALID_ANGLES: FaceAngle[] = ['front', 'left', 'right', 'up', 'down', 'back'];
const SHAPES: GuideShape[] = ['circle', 'oval', 'square', 'rounded', 'none'];

export interface FaceCaptureStudioOptions extends Omit<FaceAngleCaptureOptions, 'video' | 'circle' | 'steps'> {
  /** Element the studio UI is rendered into. */
  container: HTMLElement;
  /**
   * 'profile'     → one straight-ahead photo (Aadhaar / ID / profile photo verify). Minimal UI.
   * 'multi-angle' → guided photos for several angles (default).
   */
  mode?: StudioMode;
  /** multi-angle only: which angles to capture, in order. Not given → all (front, left, right, up, down). */
  angles?: FaceAngle[];
  /** @deprecated use `angles` */
  steps?: FaceAngle[];
  /** Guide shape. Default 'circle'. 'none' = no shape, plain camera view. */
  shape?: GuideShape;
  /** Cover the whole screen like a native camera app. Default false (inline card). */
  fullscreen?: boolean;
  /** 'dark' (default) or 'light'. */
  theme?: StudioTheme;
  /** UI text language: 'en' (default) or 'ta' (Tamil). `messages` can still override single texts. */
  language?: Language;
  /** Where captured thumbnails are listed. Default 'bottom'. */
  thumbnailPosition?: ThumbnailPosition;
  /** Width of the inline camera card in px. Default 320 (auto-shrinks on small screens). Ignored in fullscreen. */
  circleSize?: number;
  /** @deprecated use `circleSize` */
  size?: number;
  /** Size of the guide shape inside the camera view, 0.2–0.5 (0.5 = edge to edge). Default 0.42. */
  circleRadius?: number;
  /** Ring line thickness in px. Default 6. */
  ringThickness?: number;
  /** Selfie-style mirrored preview. Default true. (Photos stay unmirrored unless output.mirror.) */
  mirrorPreview?: boolean;
  /** Direction arrows inside the shape. Default true (multi-angle only). */
  showArrows?: boolean;
  /** Step thumbnails. Default true (multi-angle only). */
  showThumbnails?: boolean;
  /** ✕ button in fullscreen. Default true. */
  showCloseButton?: boolean;
  /** Called when the ✕ button is pressed (capture is already stopped). Default: destroy the studio. */
  onClose?: () => void;
  colors?: Partial<StudioColors>;
  /** Add your own class to the root element. */
  className?: string;
}

interface ThemeVars {
  text: string;
  sub: string;
  mask: string;
  card: string;
  thumb: string;
  thumbBorder: string;
  pill: string;
  track: string;
  border: string;
}

const THEMES: Record<StudioTheme, ThemeVars> = {
  dark: {
    text: '#f4f4f5',
    sub: 'rgba(244,244,245,.6)',
    mask: 'rgba(9,9,11,.72)',
    card: '#111113',
    thumb: '#1c1c20',
    thumbBorder: 'rgba(255,255,255,.18)',
    pill: 'rgba(24,24,27,.78)',
    track: 'rgba(255,255,255,.2)',
    border: 'rgba(255,255,255,.1)',
  },
  light: {
    text: '#18181b',
    sub: 'rgba(24,24,27,.58)',
    mask: 'rgba(250,250,250,.84)',
    card: '#f4f4f5',
    thumb: '#e4e4e7',
    thumbBorder: 'rgba(24,24,27,.16)',
    pill: 'rgba(255,255,255,.88)',
    track: 'rgba(24,24,27,.14)',
    border: 'rgba(24,24,27,.08)',
  },
};

const STYLE_ID = 'fcs-styles-v3';
const CSS = `
.fcs-root{--fcs-size:320px;--fcs-ring:6;width:100%;max-width:100%;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Tamil','Nirmala UI',Latha,sans-serif;-webkit-font-smoothing:antialiased;color:var(--fcs-text);user-select:none;-webkit-user-select:none}
.fcs-body{display:flex;gap:16px;align-items:center;max-width:100%}
.fcs-tp-bottom .fcs-body{flex-direction:column}
.fcs-tp-top .fcs-body{flex-direction:column-reverse}
.fcs-tp-left .fcs-body{flex-direction:row-reverse}
.fcs-tp-right .fcs-body{flex-direction:row}
.fcs-col{display:flex;flex-direction:column;align-items:center;gap:12px;max-width:100%}
.fcs-stage{position:relative;width:min(var(--fcs-size),100%,88vw,calc(66dvh * var(--fcs-aspect,1)));aspect-ratio:var(--fcs-aspect,1);border-radius:24px;overflow:hidden;background:var(--fcs-card);border:1px solid var(--fcs-border);box-shadow:0 12px 32px -8px rgba(0,0,0,.22),0 2px 6px rgba(0,0,0,.08);box-sizing:border-box}
.fcs-video,.fcs-result{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.fcs-result{display:none}.fcs-result.on{display:block}
.fcs-mirror .fcs-video,.fcs-mirror .fcs-result{transform:scaleX(-1)}
.fcs-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.fcs-track{fill:none;stroke-width:var(--fcs-ring);transition:stroke .2s ease}
.fcs-prog{fill:none;stroke-width:var(--fcs-ring);stroke-linecap:round;transition:stroke-dashoffset .08s linear}
.fcs-text{display:flex;flex-direction:column;align-items:center;gap:3px;text-align:center;max-width:100%}
.fcs-msg{font-size:clamp(14px,3.8vw,16px);font-weight:600;letter-spacing:-.01em;line-height:1.35;min-height:22px;max-width:min(var(--fcs-size),88vw);transition:color .2s ease}
.fcs-msg,.fcs-sub{overflow-wrap:anywhere}
.fcs-sub{font-size:12px;font-weight:500;font-variant-numeric:tabular-nums;color:var(--fcs-sub);min-height:16px}
.fcs-arrow{position:absolute;width:38px;height:38px;margin:-19px 0 0 -19px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;background:rgba(9,9,11,.56);border:1px solid rgba(255,255,255,.18);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;transition:opacity .2s ease;animation:fcs-nudge 1s ease-in-out infinite;pointer-events:none}
.fcs-arrow.on{opacity:1}
@keyframes fcs-nudge{50%{transform:translate(var(--dx,0),var(--dy,0))}}
.fcs-spin{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px;font-size:13px;font-weight:500;color:#fff;background:rgba(9,9,11,.45);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.fcs-spin i{width:32px;height:32px;border:2.5px solid rgba(255,255,255,.25);border-top-color:#fff;border-radius:50%;animation:fcs-rot .75s linear infinite}
@keyframes fcs-rot{to{transform:rotate(360deg)}}
.fcs-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}
.fcs-flash.go{animation:fcs-flash .32s ease-out}
@keyframes fcs-flash{0%{opacity:.8}100%{opacity:0}}
.fcs-check{position:absolute;left:50%;top:50%;width:72px;height:72px;margin:-36px 0 0 -36px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;background:var(--fcs-ok);box-shadow:0 8px 24px rgba(0,0,0,.28);opacity:0;transform:scale(.6);transition:opacity .22s ease,transform .32s cubic-bezier(.34,1.56,.64,1);pointer-events:none}
.fcs-check.on{opacity:1;transform:scale(1)}
.fcs-steps{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:min(calc(var(--fcs-size) + 140px),94vw)}
.fcs-tp-left .fcs-steps,.fcs-tp-right .fcs-steps{flex-direction:column;flex-wrap:nowrap}
.fcs-step{width:clamp(44px,12.5vw,56px);display:flex;flex-direction:column;align-items:center;gap:5px;font-size:11px;font-weight:500;opacity:.55;text-transform:capitalize;color:var(--fcs-text);transition:opacity .2s ease}
.fcs-step b{width:clamp(36px,10vw,44px);height:clamp(36px,10vw,44px);box-sizing:border-box;border-radius:50%;border:1.5px solid var(--fcs-thumb-border);background:var(--fcs-thumb) center/cover no-repeat;display:block;transition:border-color .2s ease,transform .2s ease,box-shadow .2s ease}
.fcs-step.cur{opacity:1}.fcs-step.cur b{border:2px solid var(--fcs-text);box-shadow:0 0 0 3px var(--fcs-border);transform:scale(1.06)}
.fcs-step.ok{opacity:1}.fcs-step.ok b{border:2px solid var(--fcs-ok)}
.fcs-close{display:none}
.fcs-full{position:fixed;inset:0;width:100vw;height:100dvh;overflow:hidden;touch-action:none;z-index:2147483000;background:var(--fcs-card)}
.fcs-full .fcs-body,.fcs-full .fcs-col{position:absolute;inset:0;display:block}
.fcs-full .fcs-stage{position:absolute;inset:0;width:100%;height:100%;max-height:none;aspect-ratio:auto;border-radius:0;border:0;box-shadow:none}
.fcs-full .fcs-text{position:absolute;z-index:3;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 16px);background:var(--fcs-pill);border:1px solid var(--fcs-border);box-shadow:0 4px 20px rgba(0,0,0,.15);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);padding:8px 16px;border-radius:16px;max-width:calc(100vw - 124px);width:max-content}
.fcs-full .fcs-msg{font-size:clamp(14px,3.6vw,15px);max-width:none;min-height:0}
.fcs-full.fcs-tp-top .fcs-text{top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 18px)}
.fcs-full .fcs-steps{position:absolute;z-index:3;background:var(--fcs-pill);border:1px solid var(--fcs-border);box-shadow:0 4px 20px rgba(0,0,0,.15);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);padding:8px 10px;border-radius:20px;max-width:calc(100vw - 24px);flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
.fcs-full .fcs-steps::-webkit-scrollbar{display:none}
.fcs-full.fcs-tp-bottom .fcs-steps{bottom:calc(env(safe-area-inset-bottom,0px) + 16px);left:50%;transform:translateX(-50%)}
.fcs-full.fcs-tp-top .fcs-steps{top:calc(env(safe-area-inset-top,0px) + 16px);left:50%;transform:translateX(-50%);max-width:calc(100vw - 124px)}
.fcs-full.fcs-tp-left .fcs-steps{left:14px;top:50%;transform:translateY(-50%)}
.fcs-full.fcs-tp-right .fcs-steps{right:14px;top:50%;transform:translateY(-50%)}
.fcs-full .fcs-close{display:flex;position:absolute;z-index:4;top:calc(env(safe-area-inset-top,0px) + 16px);right:16px;width:40px;height:40px;border-radius:50%;border:1px solid var(--fcs-border);align-items:center;justify-content:center;background:var(--fcs-pill);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:var(--fcs-text);cursor:pointer;padding:0;transition:transform .15s ease,opacity .15s ease}
.fcs-full .fcs-close:hover{opacity:.85}
.fcs-full .fcs-close:active{transform:scale(.93)}
.fcs-full .fcs-close:focus-visible{outline:2px solid var(--fcs-text);outline-offset:2px}
.fcs-full.fcs-tp-right .fcs-close{right:auto;left:16px}
@media (max-width:640px){
  .fcs-tp-left .fcs-body,.fcs-tp-right .fcs-body{flex-direction:column}
  .fcs-tp-left .fcs-steps,.fcs-tp-right .fcs-steps{flex-direction:row;flex-wrap:wrap}
  .fcs-full.fcs-tp-left .fcs-steps,.fcs-full.fcs-tp-right .fcs-steps{left:50%;right:auto;top:auto;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);transform:translateX(-50%);flex-direction:row;flex-wrap:nowrap}
  .fcs-full.fcs-tp-right .fcs-close{right:16px;left:auto}
  .fcs-full .fcs-text{max-width:calc(100vw - 116px);padding:7px 14px}
}
`;

function injectCss() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const s = document.createElement('style');
  s.id = STYLE_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

type Dir = 'left' | 'right' | 'up' | 'down';
const svgIcon = (path: string, size = 20, strokeWidth = 2.25) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

const ARROWS: Record<Dir, string> = {
  left: svgIcon('<path d="M19 12H5M12 19l-7-7 7-7"/>', 18),
  right: svgIcon('<path d="M5 12h14M12 5l7 7-7 7"/>', 18),
  up: svgIcon('<path d="M12 19V5M5 12l7-7 7 7"/>', 18),
  down: svgIcon('<path d="M12 5v14M19 12l-7 7-7-7"/>', 18),
};
const CHECK_ICON = svgIcon('<path d="M20 6L9 17l-5-5"/>', 34, 2.75);
const CLOSE_ICON = svgIcon('<path d="M18 6L6 18M6 6l12 12"/>', 18, 2.2);
const CENTER_MSG: Record<Language, Record<GuideShape, string>> = {
  en: {
    circle: 'Place your face inside the circle',
    oval: 'Place your face inside the oval',
    square: 'Place your face inside the frame',
    rounded: 'Place your face inside the frame',
    none: 'Keep your face in the middle',
  },
  ta: {
    circle: 'முகத்தை வட்டத்திற்குள் வையுங்கள்',
    oval: 'முகத்தை நீள்வட்டத்திற்குள் வையுங்கள்',
    square: 'முகத்தை சட்டத்திற்குள் வையுங்கள்',
    rounded: 'முகத்தை சட்டத்திற்குள் வையுங்கள்',
    none: 'முகத்தை நடுவில் வையுங்கள்',
  },
};
const PROFILE_DONE: Record<Language, string> = { en: 'Photo captured!', ta: 'புகைப்படம் எடுக்கப்பட்டது!' };
const CLOSE_LABEL: Record<Language, string> = { en: 'Close', ta: 'மூடு' };
const STEP_LABEL: Record<Language, Record<FaceAngle, string>> = {
  en: { front: 'front', left: 'left', right: 'right', up: 'up', down: 'down', back: 'back' },
  ta: { front: 'முன்', left: 'இடது', right: 'வலது', up: 'மேல்', down: 'கீழ்', back: 'பின்' },
};
const ERROR_TA: Partial<Record<CaptureErrorCode, string>> = {
  PERMISSION_DENIED: 'கேமரா அனுமதி மறுக்கப்பட்டது. அனுமதியை இயக்கவும்.',
  NO_CAMERA: 'கேமரா எதுவும் கிடைக்கவில்லை.',
  CAMERA_IN_USE: 'கேமரா வேறு செயலியில் பயன்பாட்டில் உள்ளது.',
  INSECURE_CONTEXT: 'கேமராவிற்கு HTTPS தேவை.',
  NOT_SUPPORTED: 'இந்த உலாவியில் கேமரா ஆதரவு இல்லை.',
  MODEL_LOAD_FAILED: 'முக மாதிரியை ஏற்ற முடியவில்லை. இணைய இணைப்பைச் சரிபார்க்கவும்.',
};

/** Perimeter of a rect with corner radii rx/ry (covers circle, ellipse, square, rounded). */
function perimeter(w: number, h: number, rx: number, ry: number): number {
  const a = rx, b = ry;
  const quarterArcs = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))); // full ellipse (Ramanujan)
  return 2 * (w - 2 * rx) + 2 * (h - 2 * ry) + quarterArcs;
}

/**
 * Ready-made UI: guide shape with red (not ok) / green (ok) ring, a progress loader that
 * fills while the user holds the pose, arrows, thumbnails. Inline card or fullscreen,
 * dark or light. Wraps FaceAngleCapture.
 */
export class FaceCaptureStudio {
  readonly element: HTMLDivElement;
  readonly video: HTMLVideoElement;
  readonly mode: StudioMode;
  readonly shape: GuideShape;
  private o: FaceCaptureStudioOptions;
  private cap: FaceAngleCapture;
  private colors: Required<StudioColors>;
  private trackIdle: string;
  private stepsList: FaceAngle[];
  private radius: number;
  private lang: Language;
  private stepEls = new Map<FaceAngle, { root: HTMLDivElement; thumb: HTMLElement; photo: CapturedPhoto | null }>();
  private els!: {
    stage: HTMLDivElement;
    svg: SVGSVGElement;
    maskRect: SVGRectElement;
    maskHole: SVGRectElement;
    maskLayer: SVGRectElement;
    track: SVGRectElement;
    prog: SVGRectElement;
    msg: HTMLDivElement;
    sub: HTMLDivElement;
    spin: HTMLDivElement;
    flash: HTMLDivElement;
    check: HTMLDivElement;
    steps: HTMLDivElement;
    result: HTMLImageElement;
    arrows: Record<Dir, HTMLDivElement>;
  };
  private box = { w: 0, h: 0, sx: 0, sy: 0, sw: 0, sh: 0 };
  private perim = 1;
  private ro: ResizeObserver | null = null;
  private resultUrl: string | null = null;
  private lastAligned = false;
  private lastProgress = 0;

  constructor(options: FaceCaptureStudioOptions) {
    injectCss();
    this.o = options;
    this.lang = options.language === 'ta' ? 'ta' : 'en';
    this.mode = options.mode === 'profile' ? 'profile' : 'multi-angle';
    this.shape = SHAPES.includes(options.shape as GuideShape) ? (options.shape as GuideShape) : 'circle';
    const theme = THEMES[options.theme === 'light' ? 'light' : 'dark'];
    this.colors = {
      error: options.colors?.error ?? '#e5484d',
      success: options.colors?.success ?? '#16a34a',
      mask: options.colors?.mask ?? theme.mask,
      text: options.colors?.text ?? theme.text,
      background: options.colors?.background ?? theme.card,
    };

    this.trackIdle = theme.track;
    if (this.mode === 'profile') {
      this.stepsList = ['front'];
    } else {
      const wanted = (options.angles ?? options.steps ?? []).filter((a) => VALID_ANGLES.includes(a));
      const unique = wanted.filter((a, i) => wanted.indexOf(a) === i);
      this.stepsList = unique.length ? unique : [...ALL_ANGLES];
    }
    this.radius = Math.min(0.5, Math.max(0.2, options.circleRadius ?? 0.42));
    const mirror = options.mirrorPreview !== false;
    const tp: ThumbnailPosition = (['bottom', 'top', 'left', 'right'] as const).includes(options.thumbnailPosition as ThumbnailPosition)
      ? (options.thumbnailPosition as ThumbnailPosition)
      : 'bottom';

    const root = document.createElement('div');
    root.className = [
      'fcs-root',
      `fcs-theme-${options.theme === 'light' ? 'light' : 'dark'}`,
      `fcs-shape-${this.shape}`,
      `fcs-tp-${tp}`,
      options.fullscreen ? 'fcs-full' : 'fcs-inline',
      mirror ? 'fcs-mirror' : '',
      options.className ?? '',
    ].filter(Boolean).join(' ');
    const st = root.style;
    st.setProperty('--fcs-size', `${options.circleSize ?? options.size ?? 320}px`);
    st.setProperty('--fcs-aspect', this.shape === 'oval' || this.shape === 'none' ? '0.78' : '1');
    st.setProperty('--fcs-ring', String(options.ringThickness ?? 6));
    st.setProperty('--fcs-text', this.colors.text);
    st.setProperty('--fcs-sub', theme.sub);
    st.setProperty('--fcs-card', this.colors.background);
    st.setProperty('--fcs-thumb', theme.thumb);
    st.setProperty('--fcs-thumb-border', theme.thumbBorder);
    st.setProperty('--fcs-pill', theme.pill);
    st.setProperty('--fcs-border', theme.border);
    st.setProperty('--fcs-ok', this.colors.success);

    const maskId = `fcs-mask-${Math.random().toString(36).slice(2, 8)}`;
    root.innerHTML = `
      <div class="fcs-body">
        <div class="fcs-col">
          <div class="fcs-stage">
            <video class="fcs-video" playsinline muted autoplay></video>
            <img class="fcs-result" alt="" />
            <svg class="fcs-svg" aria-hidden="true">
              <defs><mask id="${maskId}"><rect class="fcs-m-all" fill="#fff"/><rect class="fcs-m-hole" fill="#000"/></mask></defs>
              <rect class="fcs-m-layer" fill="${this.colors.mask}" mask="url(#${maskId})"/>
              <rect class="fcs-track" stroke="${this.colors.error}"/>
              <rect class="fcs-prog" stroke="${this.colors.success}"/>
            </svg>
            ${(['left', 'right', 'up', 'down'] as Dir[]).map((d) => `<div class="fcs-arrow fcs-a-${d}">${ARROWS[d]}</div>`).join('')}
            <div class="fcs-flash"></div>
            <div class="fcs-check">${CHECK_ICON}</div>
            <div class="fcs-spin"><i></i><span></span></div>
          </div>
          <div class="fcs-text"><div class="fcs-msg"></div><div class="fcs-sub"></div></div>
        </div>
        <div class="fcs-steps"></div>
      </div>
    <button class="fcs-close" type = "button" aria - label="${CLOSE_LABEL[this.lang]}" > ${ CLOSE_ICON } </button>`;
    options.container.appendChild(root);
    this.element = root;
    this.video = root.querySelector('video')!;
    const q = <T extends Element>(s: string) => root.querySelector(s) as T;
    this.els = {
      stage: q('.fcs-stage'),
      svg: q('.fcs-svg'),
      maskRect: q('.fcs-m-all'),
      maskHole: q('.fcs-m-hole'),
      maskLayer: q('.fcs-m-layer'),
      track: q('.fcs-track'),
      prog: q('.fcs-prog'),
      msg: q('.fcs-msg'),
      sub: q('.fcs-sub'),
      spin: q('.fcs-spin'),
      flash: q('.fcs-flash'),
      check: q('.fcs-check'),
      steps: q('.fcs-steps'),
      result: q('.fcs-result'),
      arrows: { left: q('.fcs-a-left'), right: q('.fcs-a-right'), up: q('.fcs-a-up'), down: q('.fcs-a-down') },
    };
    this.els.spin.style.display = 'none';
    if (this.isProfile || options.showThumbnails === false) this.els.steps.style.display = 'none';
    if (this.isProfile) this.els.sub.style.display = 'none';
    if (this.shape === 'none') this.els.maskLayer.style.display = 'none';
    const close = q<HTMLButtonElement>('.fcs-close');
    if (!options.fullscreen || options.showCloseButton === false) close.style.display = 'none';
    close.addEventListener('click', () => {
      this.stop();
      if (this.o.onClose) this.o.onClose();
      else this.destroy();
    });

    this.renderSteps(null, []);
    this.layout();
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.layout());
      this.ro.observe(this.els.stage);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.layout);
    }
    this.cap = this.makeCapture();
  }

  private get isProfile() {
    return this.mode === 'profile';
  }

  /** The angles this studio will capture, in order. */
  get angles(): FaceAngle[] {
    return [...this.stepsList];
  }

  get photos(): CapturedPhoto[] {
    return this.cap.photos;
  }

  /** Starts camera + guidance. Resolves with all photos. */
  start(): Promise<CapturedPhoto[]> {
    this.els.check.classList.remove('on');
    this.clearResult();
    this.renderSteps(this.stepsList[0], []);
    this.layout();
    return this.cap.start();
  }
  stop(): void {
    this.cap.stop();
  }
  skip(): void {
    this.cap.skip();
  }
  async retake(angle: FaceAngle): Promise<CapturedPhoto[]> {
    this.els.check.classList.remove('on');
    this.clearResult();
    const res = await this.cap.retake(angle);
    this.renderSteps(null, res);
    return res;
  }
  /** Stop and remove the UI. */
  destroy(): void {
    this.cap.stop();
    this.ro?.disconnect();
    if (typeof window !== 'undefined') window.removeEventListener('resize', this.layout);
    this.revokeThumbs();
    this.clearResult();
    this.element.remove();
  }

  // ---------- capture wiring ----------
  private makeCapture() {
    const o = this.o;
    const messages: Partial<Messages> = { ...(o.messages ?? {}) };
    if (!o.messages?.center) messages.center = CENTER_MSG[this.lang][this.shape];
    if (this.isProfile && !o.messages?.done) messages.done = PROFILE_DONE[this.lang];
    return new FaceAngleCapture({
      ...o,
      language: this.lang,
      messages,
      steps: this.stepsList,
      video: this.video,
      circle: (v) => this.guideFor(v),
      onInstruction: (e) => {
        this.onInstruction(e);
        o.onInstruction?.(e);
      },
      onProgress: (e) => {
        this.onProgress(e);
        o.onProgress?.(e);
      },
      onCapture: (p) => {
        this.onCaptured(p);
        o.onCapture?.(p);
      },
      onComplete: (ps) => {
        this.setRing(true, 1);
        this.showArrow(null);
        o.onComplete?.(ps);
      },
      onError: (err) => {
        this.els.spin.style.display = 'none';
        this.setMessage((this.lang === 'ta' && ERROR_TA[err.code]) || err.message, this.colors.error);
        o.onError?.(err);
      },
    });
  }

  /** Converts the on-screen guide into frame coordinates (video is object-fit: cover). */
  private guideFor(v: HTMLVideoElement): CircleGuide | undefined {
    const W = v.videoWidth, H = v.videoHeight;
    const { w, h, sw, sh } = this.box;
    if (!W || !H || !w || !h) return undefined;
    const scale = Math.max(w / W, h / H);
    if (this.shape === 'none') {
      return {
        rx: (w / scale / 2 / H) * 0.9,
        ry: (h / scale / 2 / H) * 0.9,
        minFill: 0.22,
        maxFill: 1.1,
        centerTolerance: 0.6,
      };
    }
    return {
      rx: sw / 2 / scale / H,
      ry: sh / 2 / scale / H,
      minFill: this.shape === 'oval' ? 0.4 : 0.35,
      maxFill: 1.0,
      centerTolerance: 0.4,
    };
  }

  // ---------- layout ----------
  private layout = () => {
    const r = this.els.stage.getBoundingClientRect();
    const w = r.width, h = r.height;
    if (!w || !h) return;
    const ring = this.o.ringThickness ?? 6;
    const base = Math.min(w, h) * 2 * this.radius;
    let sw = base, sh = base, rx = base / 2, ry = base / 2;
    switch (this.shape) {
      case 'oval':
        sh = Math.min(h * 0.86, base * 1.3);
        sw = sh * 0.74;
        if (sw > w * 0.9) { sw = w * 0.9; sh = sw / 0.74; }
        rx = sw / 2; ry = sh / 2;
        break;
      case 'square':
        sw = sh = base * 0.94;
        rx = ry = Math.min(14, sw * 0.05);
        break;
      case 'rounded':
        sw = sh = base * 0.94;
        rx = ry = sw * 0.24;
        break;
      case 'none': {
        const inset = ring / 2 + (this.o.fullscreen ? 10 : 6);
        sw = w - inset * 2;
        sh = h - inset * 2;
        rx = ry = this.o.fullscreen ? 34 : 22;
        break;
      }
    }
    const sx = (w - sw) / 2, sy = (h - sh) / 2;
    this.box = { w, h, sx, sy, sw, sh };

    const set = (el: Element, a: Record<string, number | string>) => {
      for (const k in a) el.setAttribute(k, String(a[k]));
    };
    this.els.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    set(this.els.maskRect, { x: 0, y: 0, width: w, height: h });
    set(this.els.maskLayer, { x: 0, y: 0, width: w, height: h });
    const shapeAttrs = { x: sx, y: sy, width: sw, height: sh, rx, ry };
    set(this.els.maskHole, shapeAttrs);
    set(this.els.track, shapeAttrs);
    set(this.els.prog, shapeAttrs);
    this.perim = perimeter(sw, sh, rx, ry);
    this.els.prog.setAttribute('stroke-dasharray', String(this.perim));
    this.setRing(this.lastAligned, this.lastProgress);

    // arrows sit just inside the shape edges
    const pad = Math.max(24, Math.min(34, sw * 0.14));
    const pos: Record<Dir, [number, number, string, string]> = {
      left: [sx + pad, sy + sh / 2, '-6px', '0'],
      right: [sx + sw - pad, sy + sh / 2, '6px', '0'],
      up: [sx + sw / 2, sy + pad, '0', '-6px'],
      down: [sx + sw / 2, sy + sh - pad, '0', '6px'],
    };
    for (const d of Object.keys(pos) as Dir[]) {
      const [x, y, dx, dy] = pos[d];
      const el = this.els.arrows[d];
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.style.setProperty('--dx', dx);
      el.style.setProperty('--dy', dy);
    }
  };

  // ---------- rendering ----------
  private onInstruction(e: InstructionEvent) {
    if (e.key === 'loading') {
      this.els.spin.style.display = 'flex';
      this.els.spin.querySelector('span')!.textContent = e.message;
      this.setMessage('', this.colors.text);
      return;
    }
    this.els.spin.style.display = 'none';
    if (e.key === 'captured' || e.key === 'done') {
      this.setMessage(e.message, this.colors.success);
      this.showArrow(null);
      if (e.key === 'done') {
        this.els.check.classList.add('on');
        this.els.sub.textContent = '';
        this.renderSteps(null, this.cap.photos);
      }
      return;
    }
    const neutral = e.key === e.step || (e.step === 'calibrate' && e.key === 'front');
    const color = e.key === 'hold' ? this.colors.success : neutral ? this.colors.text : this.colors.error;
    this.setMessage(e.message, color);
    const shown = e.step === 'calibrate' ? null : e.step;
    if (shown) {
      const n = this.stepsList.indexOf(shown) + 1;
      this.els.sub.textContent = `${n} / ${this.stepsList.length}`;
      this.renderSteps(shown, this.cap.photos);
    }
  }

  private onProgress(e: ProgressEvent) {
    this.setRing(e.aligned, e.progress);
    const turnKeys = ['left', 'right', 'up', 'down', 'keepGoing'];
    const dir = e.step === 'left' || e.step === 'right' || e.step === 'up' || e.step === 'down' ? e.step : null;
    this.showArrow(!e.aligned && dir && turnKeys.includes(e.key) ? dir : null);
  }

  private onCaptured(p: CapturedPhoto) {
    if (this.isProfile) {
      this.clearResult();
      this.resultUrl = URL.createObjectURL(p.blob);
      this.els.result.src = this.resultUrl;
      this.els.result.classList.add('on');
    }
    const f = this.els.flash;
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
    this.setRing(true, 1);
    this.renderSteps(null, this.cap.photos);
  }

  private setRing(aligned: boolean, progress: number) {
    this.lastAligned = aligned;
    this.lastProgress = progress;
    // aligned: neutral track under the green loader; not aligned: solid red ring
    this.els.track.setAttribute('stroke', aligned ? this.trackIdle : this.colors.error);
    this.els.prog.setAttribute('stroke-dashoffset', String(this.perim * (1 - (aligned ? progress : 0))));
  }

  private showArrow(dir: Dir | null) {
    if (this.o.showArrows === false || this.isProfile) dir = null;
    // In a mirrored preview the user's own left appears on the screen's left.
    const mirror = this.o.mirrorPreview !== false;
    const screen = dir === 'left' || dir === 'right' ? (mirror ? dir : dir === 'left' ? 'right' : 'left') : dir;
    for (const k of Object.keys(this.els.arrows) as Dir[]) this.els.arrows[k].classList.toggle('on', k === screen);
  }

  private setMessage(text: string, color: string) {
    if (this.els.msg.textContent !== text) this.els.msg.textContent = text;
    if (this.els.msg.style.color !== color) this.els.msg.style.color = color;
  }

  private clearResult() {
    if (this.resultUrl) URL.revokeObjectURL(this.resultUrl);
    this.resultUrl = null;
    this.els.result.classList.remove('on');
    this.els.result.removeAttribute('src');
  }

  private revokeThumbs() {
    this.els.steps.querySelectorAll<HTMLElement>('.fcs-step b').forEach((b) => b.dataset.url && URL.revokeObjectURL(b.dataset.url));
  }

  /** Builds the thumbnails once, then only toggles classes / swaps changed photos (no flicker). */
  private renderSteps(current: FaceAngle | null, photos: CapturedPhoto[]) {
    const box = this.els.steps;
    if (this.stepEls.size === 0) {
      for (const a of this.stepsList) {
        const root = document.createElement('div');
        const thumb = document.createElement('b');
        root.appendChild(thumb);
        root.appendChild(document.createTextNode(STEP_LABEL[this.lang][a]));
        box.appendChild(root);
        this.stepEls.set(a, { root, thumb, photo: null });
      }
    }
    const mirror = this.o.mirrorPreview !== false;
    for (const a of this.stepsList) {
      const s = this.stepEls.get(a)!;
      const photo = photos.find((p) => p.angle === a) ?? null;
      if (photo !== s.photo) {
        if (s.thumb.dataset.url) URL.revokeObjectURL(s.thumb.dataset.url);
        delete s.thumb.dataset.url;
        s.thumb.style.backgroundImage = '';
        s.thumb.style.transform = '';
        if (photo) {
          const u = URL.createObjectURL(photo.blob);
          s.thumb.dataset.url = u;
          s.thumb.style.backgroundImage = `url("${u}")`;
          if (mirror) s.thumb.style.transform = 'scaleX(-1)';
        }
        s.photo = photo;
      }
      s.root.className = `fcs-step${photo ? ' ok' : ''}${a === current && !photo ? ' cur' : ''}`;
    }
  }
}

/** One-liner: renders the studio and starts it. Call `studio.destroy()` when done. */
export function openFaceCaptureStudio(options: FaceCaptureStudioOptions): { studio: FaceCaptureStudio; photos: Promise<CapturedPhoto[]> } {
  const studio = new FaceCaptureStudio(options);
  return { studio, photos: studio.start() };
}

// ---------------------------------------------------------------------------
// Separate, purpose-named entry points
// ---------------------------------------------------------------------------

export type ProfileCaptureOptions = Omit<
  FaceCaptureStudioOptions,
  'mode' | 'angles' | 'steps' | 'showArrows' | 'showThumbnails' | 'thumbnailPosition'
>;

/**
 * Single front photo for Aadhaar / ID / profile-photo verification.
 * Minimal UI (shape + message). `start()` resolves with ONE photo.
 */
export class ProfileCapture {
  readonly studio: FaceCaptureStudio;
  constructor(options: ProfileCaptureOptions) {
    this.studio = new FaceCaptureStudio({ ...options, mode: 'profile' });
  }
  get element(): HTMLDivElement {
    return this.studio.element;
  }
  async start(): Promise<CapturedPhoto> {
    const [photo] = await this.studio.start();
    return photo;
  }
  async retake(): Promise<CapturedPhoto> {
    const [photo] = await this.studio.retake('front');
    return photo;
  }
  stop(): void {
    this.studio.stop();
  }
  destroy(): void {
    this.studio.destroy();
  }
}

export type MultiAngleCaptureOptions = Omit<FaceCaptureStudioOptions, 'mode'>;

/**
 * Guided multi-angle capture (virtual try-on / Lenskart-style, face enrollment).
 * Pass `angles` to choose which ones; omit for all. `start()` resolves with all photos.
 */
export class MultiAngleCapture {
  readonly studio: FaceCaptureStudio;
  constructor(options: MultiAngleCaptureOptions) {
    this.studio = new FaceCaptureStudio({ ...options, mode: 'multi-angle' });
  }
  get element(): HTMLDivElement {
    return this.studio.element;
  }
  get angles(): FaceAngle[] {
    return this.studio.angles;
  }
  start(): Promise<CapturedPhoto[]> {
    return this.studio.start();
  }
  retake(angle: FaceAngle): Promise<CapturedPhoto[]> {
    return this.studio.retake(angle);
  }
  skip(): void {
    this.studio.skip();
  }
  stop(): void {
    this.studio.stop();
  }
  destroy(): void {
    this.studio.destroy();
  }
}
