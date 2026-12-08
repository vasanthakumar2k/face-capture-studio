<p align="center">
  <img src="https://cdn.jsdelivr.net/npm/face-capture-studio@1/docs/images/hero.png" alt="face-capture-studio" width="100%" />
</p>

# face-capture-studio

**Guided face capture for web and mobile apps.** It has two modes, **5 guide shapes**, a **fullscreen camera**, **dark and light themes**, and movable thumbnails. Photos are taken automatically once the user holds the right angle.

| | Mode | Use it for | What it captures |
|---|---|---|---|
| 🪪 | **Profile** (`ProfileCapture`) | Aadhaar / ID / profile photo verification | **One** front photo, minimal UI |
| 🔄 | **Multi-angle** (`MultiAngleCapture`) | Lenskart-style try-on, face enrollment, KYC | The angles you choose (default: all) |

**How it works:** the ring is 🔴 **red** while the face is outside the shape or at the wrong angle, and 🟢 **green** when it is correct. A **loader** fills while the user holds still, and the photo is taken when it completes. If the user moves before that, the ring turns red again and the loader restarts.

- 🔷 **Shapes**: `circle`, `oval`, `square`, `rounded`, or `none` (plain camera view)
- 📱 **Fullscreen** camera-app view, or an inline card
- 🌗 **Dark and light** themes, plus custom colors
- 🖼️ **Thumbnails** at the `bottom`, `top`, `left` or `right`
- 🤖 On-device head pose detection (MediaPipe); no face data leaves the device
- ⚛️ React components · Capacitor · Ionic · React Native WebView · PWA
- 🔒 Needs only the camera permission, with clear errors and a fallback mode without permission

```bash
npm install face-capture-studio
```

## Version support

This is a web library (no native code). Minimum = oldest setup that works. Maximum = the setup it is built and tested with.

| Tool / Platform | Minimum (basic support) | Maximum (latest tested) |
| --- | --- | --- |
| Node.js | 18 LTS | 24.15.0 (any 22+ works) |
| npm | 9.x (bundled with Node 18) | 11.12.1 |
| nvm (Node Version Manager) | any — e.g. `nvm install 18` | any — `nvm install 24.15.0` |
| React (optional, for `/react`) | 17.0.0 | 19.3.1 |
| TypeScript (optional) | 4.7 | 5.9.3 |
| Build target | ES2020 | ES2020 |
| `@mediapipe/tasks-vision` | 1.2.3 (pinned) | 1.2.3 (pinned) |
| Build / test tools (dev only) | tsup 8, vitest 3 | tsup 8.5.1, vitest 3.2.7 |
| iOS Safari / iOS WebView | 14.3 | latest |
| Chrome / Chrome Android | ES2020-capable (80+) | latest |
| Capacitor / Ionic | any version with a WebView that allows `getUserMedia` | latest |
| `react-native-webview` | any version supporting `mediaCapturePermissionGrantType` | latest |

Use nvm to switch Node versions per project:

```sh
nvm install 24.15.0
nvm use 24.15.0
node -v && npm -v
```

> Camera access needs HTTPS (or `localhost`). Native Gradle, Android SDK and Xcode versions are set by your host app (Capacitor, Ionic or React Native), not by this library.

---

## 1. Profile photo verify (Aadhaar / ID / profile)

One straight-ahead photo. Only the shape and a message are shown: **no arrows, no step counter, no thumbnails**. `start()` returns **one** photo.

![Profile mode](https://cdn.jsdelivr.net/npm/face-capture-studio@1/docs/images/profile.png)

```ts
import { ProfileCapture } from 'face-capture-studio';

const profile = new ProfileCapture({
  container: document.getElementById('box')!,
  shape: 'oval',          // circle | oval | square | rounded | none
  theme: 'light',         // dark | light
  circleSize: 280,        // inline card width in px
  // fullscreen: true,    // camera-app style
});

const photo = await profile.start();   // { angle: 'front', blob, width, height, ... }
await upload(photo.blob);
// await profile.retake();   profile.destroy();
```

```tsx
// React
import { ProfileCapture, type ProfileCaptureHandle } from 'face-capture-studio/react';

const ref = useRef<ProfileCaptureHandle>(null);
<ProfileCapture ref={ref} shape="oval" theme="light" />
<button onClick={async () => upload((await ref.current!.start()).blob)}>Verify</button>
```

---

## 2. Multi-angle capture (left, right, up, down…)

Choose the angles with **`angles`**, in the order you want them. **Leave `angles` out and every angle is captured** (front, left, right, up, down).

![Multi-angle mode](https://cdn.jsdelivr.net/npm/face-capture-studio@1/docs/images/multi.png)

```ts
import { MultiAngleCapture } from 'face-capture-studio';

const cap = new MultiAngleCapture({
  container: document.getElementById('box')!,
  angles: ['front', 'left', 'right'],   // remove → all angles
  shape: 'circle',
  theme: 'dark',
  thumbnailPosition: 'bottom',          // bottom | top | left | right
});

const photos = await cap.start();
// [{ angle: 'front', blob }, { angle: 'left', blob }, { angle: 'right', blob }]

const form = new FormData();
photos.forEach((p) => form.append(p.angle, p.blob, `${p.angle}.jpg`));
await fetch('/api/upload', { method: 'POST', body: form });
```

```tsx
// React
import { MultiAngleCapture, type FaceCaptureStudioHandle } from 'face-capture-studio/react';

const ref = useRef<FaceCaptureStudioHandle>(null);
<MultiAngleCapture ref={ref} angles={['front', 'left', 'right']} onComplete={(photos) => upload(photos)} />
<button onClick={() => ref.current?.start()}>Start</button>
```

Available angles: `'front' | 'left' | 'right' | 'up' | 'down' | 'back'`. `back` is never included by default; see the note at the end.

---

## Shapes

![Shapes](https://cdn.jsdelivr.net/npm/face-capture-studio@1/docs/images/shapes.png)

```ts
new MultiAngleCapture({ container, shape: 'circle' });   // default
new MultiAngleCapture({ container, shape: 'oval' });     // portrait oval, ideal for ID photos
new MultiAngleCapture({ container, shape: 'square' });
new MultiAngleCapture({ container, shape: 'rounded' });  // rounded square
new MultiAngleCapture({ container, shape: 'none' });     // no shape: the ring runs around the whole camera view
```

The detection area follows the shape. With `'none'` the face only has to be roughly in the middle of the camera view.

---

## Fullscreen camera

![Fullscreen](https://cdn.jsdelivr.net/npm/face-capture-studio@1/docs/images/full.png)

```ts
new MultiAngleCapture({
  container: document.body,
  fullscreen: true,                 // covers the whole screen (safe-area aware)
  shape: 'oval',
  theme: 'light',
  thumbnailPosition: 'right',
  onClose: () => router.back(),     // ✕ button (default: removes the studio)
  // showCloseButton: false,
});

new ProfileCapture({ container: document.body, fullscreen: true });   // profile works too
```

---

## Dark and light theme

![Themes](https://cdn.jsdelivr.net/npm/face-capture-studio@1/docs/images/themes.png)

```ts
new MultiAngleCapture({ container, theme: 'light' });   // 'dark' is the default

// your brand colors
new MultiAngleCapture({
  container,
  colors: { success: '#16a34a', error: '#dc2626', mask: 'rgba(0,0,0,.6)', text: '#fff', background: '#000' },
});
```

---

## Thumbnail position

![Thumbnail position](https://cdn.jsdelivr.net/npm/face-capture-studio@1/docs/images/tp.png)

```ts
new MultiAngleCapture({ container, thumbnailPosition: 'bottom' });  // default
new MultiAngleCapture({ container, thumbnailPosition: 'top' });
new MultiAngleCapture({ container, thumbnailPosition: 'left' });
new MultiAngleCapture({ container, thumbnailPosition: 'right' });
new MultiAngleCapture({ container, showThumbnails: false });        // hide them
```

---

## Size

| Prop | Default | What it does |
|---|---|---|
| `circleSize` | `320` | Width of the inline camera card in px. It shrinks on small screens and is ignored in fullscreen. |
| `circleRadius` | `0.42` | Size of the shape inside the camera view (0.2–0.5). A bigger value means the face must come closer. Applies to every shape. |
| `ringThickness` | `6` | Thickness of the red/green ring in px |

```ts
new ProfileCapture({ container, circleSize: 240, circleRadius: 0.45, ringThickness: 4 });
```

---

## Customize (both modes)

```ts
new MultiAngleCapture({     // or new ProfileCapture({...})
  container,
  shape: 'circle',           // circle | oval | square | rounded | none
  fullscreen: false,
  theme: 'dark',             // dark | light
  language: 'en',            // en (default) | ta (Tamil)
  thumbnailPosition: 'bottom', // bottom | top | left | right  (multi-angle only)
  circleSize: 320,
  circleRadius: 0.42,
  ringThickness: 6,
  holdMs: 800,               // how long the loader takes
  mirrorPreview: true,       // selfie-style preview (photos are saved unmirrored)
  showArrows: true,          // multi-angle only
  showThumbnails: true,      // multi-angle only
  colors: { success: '#22c55e', error: '#ef4444' },
  messages: { left: 'Turn your head left' /* translate any text, see Tamil example */ },
  onInstruction: (e) => {},  // { key, message, step, index, total }
  onProgress: (e) => {},     // { step, progress 0..1, aligned (green?), pose: { yaw, pitch, roll } }
  onCapture: (photo) => {},
  onComplete: (photos) => {},
  onError: (err) => {},      // err.code, see below
  onClose: () => {},         // fullscreen ✕
});
```

## Errors and camera permission

| `err.code` | Meaning |
|---|---|
| `PERMISSION_DENIED` | The user or app blocked camera access |
| `NO_CAMERA` | No camera was found |
| `CAMERA_IN_USE` | Another app or tab is using the camera |
| `INSECURE_CONTEXT` | The page is not served over HTTPS (localhost is OK) |
| `NOT_SUPPORTED` | The browser or WebView has no camera API |
| `MODEL_LOAD_FAILED` | The face model could not be downloaded (see Offline) |
| `ABORTED` | `stop()` was called |

These checks never show a permission prompt:

```ts
import { checkCameraSupport, getCameraPermission } from 'face-capture-studio';
checkCameraSupport();          // { supported, secureContext, reason? }
await getCameraPermission();   // 'granted' | 'denied' | 'prompt' | 'unknown'
```

### Fallback mode without live-camera permission

If live camera access is blocked (user denied it, a restricted WebView, or an in-app browser like Instagram or Facebook), the phone's own camera app can take each photo instead. The package still checks the angle:

```ts
import { pickPhoto, createPhotoValidator } from 'face-capture-studio';

const validator = await createPhotoValidator();
button.onclick = async () => {                 // must run inside a tap/click
  const file = await pickPhoto({ capture: 'user' });
  if (!file) return;
  const res = await validator.validate(file, 'left');  // validate 'front' first
  res.ok ? upload(res.photo!.blob) : alert(res.message);
};
```

## Mobile app setup

| Platform | Setup |
|---|---|
| **Capacitor / Ionic** | Android: add `<uses-permission android:name="android.permission.CAMERA" />`. iOS: add `NSCameraUsageDescription` to `Info.plist`. Nothing else is needed. |
| **React Native** | Use `react-native-webview` with `mediaCapturePermissionGrantType="grant"`, `allowsInlineMediaPlayback` and `mediaPlaybackRequiresUserAction={false}`, and request the camera permission natively. Set `output: { dataUrl: true }` and send photos back with `window.ReactNativeWebView.postMessage(...)`. |
| **Cordova** | Add `cordova-plugin-android-permissions` and `NSCameraUsageDescription`. |
| **Mobile web / PWA** | Serve over HTTPS. Works on iOS Safari 14.3+ and Chrome Android. |

### Offline / self-hosted model

By default the wasm files load from jsDelivr and the model (~3.6 MB) from Google Storage. For offline apps or a strict CSP, copy `node_modules/@mediapipe/tasks-vision/wasm` and [`face_landmarker.task`](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) into your assets:

```ts
new ProfileCapture({
  container,
  mediapipe: { wasmPath: '/assets/mediapipe/wasm', modelPath: '/assets/face_landmarker.task' },
});
```

## Options reference

| Option | Default | Notes |
|---|---|---|
| `mode` | `'multi-angle'` | `'profile'` or `'multi-angle'` (only on the generic `FaceCaptureStudio`) |
| `angles` | all | Multi-angle only. Any order. Up/down auto-calibrate from the front pose. |
| `shape` | `'circle'` | `'circle' \| 'oval' \| 'square' \| 'rounded' \| 'none'` |
| `fullscreen` | `false` | Camera-app style view that covers the screen |
| `theme` | `'dark'` | `'dark' \| 'light'` |
| `language` | `'en'` | `'en' \| 'ta'` (Tamil) |
| `thumbnailPosition` | `'bottom'` | `'bottom' \| 'top' \| 'left' \| 'right'` |
| `circleSize` / `circleRadius` / `ringThickness` | `320` / `0.42` / `6` | Sizes (see Size) |
| `colors` | theme | `success`, `error`, `mask`, `text`, `background` |
| `showArrows` / `showThumbnails` / `showCloseButton` | `true` | Toggle UI parts |
| `holdMs` | `700` | Loader duration: how long the user must hold the pose |
| `backHoldMs` | `1500` | For `back`: how long no face must be visible |
| `thresholds` | see below | Angle limits in degrees |
| `cooldownMs` | `600` | Pause between steps |
| `mirrorYaw` | `false` | Swaps left and right if a device delivers frames that are already mirrored |
| `output` | `{type:'image/jpeg', quality:0.92}` | Also `dataUrl`, `crop:'face'`, `facePadding`, `maxWidth`, `mirror` |
| `camera` | `{facingMode:'user'}` | Also `deviceId`, `width`, `height` |
| `mediapipe` | CDN | `wasmPath`, `modelPath`, `delegate: 'GPU' \| 'CPU'` |

Default thresholds: `frontMaxYaw 12, frontMaxPitch 12, sideMinYaw 30, sideMaxPitch 20, upMinPitch 15, downMinPitch 15, verticalMaxYaw 15`.

**Left and right mean the user's own left and right.** Arrows point the correct way in both mirrored and normal previews.

### Tamil (optional)

English is the default. Set `language: 'ta'` to show every message, thumbnail label and camera error in Tamil:

```ts
new ProfileCapture({ container, language: 'ta' });
```

Single texts can still be overridden with `messages`, which takes priority over `language`.

## Headless engine (build your own UI)

```ts
import { FaceAngleCapture } from 'face-capture-studio';

const cap = new FaceAngleCapture({
  video: myVideoEl,
  circle: { radius: 0.42 },               // optional circle check
  onProgress: ({ aligned, progress }) => drawMyRing(aligned ? 'green' : 'red', progress),
  onInstruction: ({ message }) => setText(message),
});
const photos = await cap.start();
```

You can also use the generic `FaceCaptureStudio` class or component with `mode: 'profile' | 'multi-angle'`; `ProfileCapture` and `MultiAngleCapture` are shortcuts for it.

Lower-level exports: `StepEvaluator` (a pure state machine), `estimateHeadPose(landmarks)`, `startCamera`, `stopCamera`, `takeSnapshot` and `blobToDataUrl`.

## About the `back` angle

Face detection cannot see the back of a head. The `back` step takes the photo after **no face has been visible for `backHoldMs`**. Offer a Skip button (`cap.skip()`), or check the photo on your server if that matters for your use case.

## Notes

- Angles are geometric estimates from face landmarks. They work well for guided capture, but they are **not** a liveness or anti-spoofing guarantee on their own.
- This package captures enrollment photos. To recognize or match faces, send the photos to your face-recognition backend.
- To try the demo, run `npm run build && npx serve .` and open `/examples/`.

## License

MIT
"# face-capture-studio" 
# face-capture-studio 
