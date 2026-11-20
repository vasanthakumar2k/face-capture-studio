import { describe, expect, it } from 'vitest';
import { estimateHeadPose } from '../src/pose';
import { StepEvaluator } from '../src/step-machine';
import type { Landmark } from '../src/types';

/** Synthetic face, as seen in an UNMIRRORED front-camera frame. yaw>0 = user's own left, pitch>0 = up. */
function face(yawDeg = 0, pitchDeg = 0, scale = 60, cx = 0.5, cy = 0.5): Landmark[] {
  const pts: Record<number, [number, number, number]> = {
    1: [0, 1, 5], // nose tip (towards camera)
    10: [0, -11, 0], // forehead
    152: [0, 9, 0], // chin
    234: [-7, -1, -6], // cheek (user's right = image left)
    454: [7, -1, -6], // cheek (user's left = image right)
    33: [-3.5, -3, 1],
    263: [3.5, -3, 1],
  };
  const a = (yawDeg * Math.PI) / 180;
  const b = (pitchDeg * Math.PI) / 180;
  const lm: Landmark[] = Array.from({ length: 478 }, () => ({ x: cx, y: cy, z: 0 }));
  for (const [k, [x, y, z]] of Object.entries(pts)) {
    // yaw about vertical axis
    const x1 = x * Math.cos(a) + z * Math.sin(a);
    const z1 = -x * Math.sin(a) + z * Math.cos(a);
    // pitch about horizontal axis (up = nose moves to smaller y)
    const y2 = y * Math.cos(b) - z1 * Math.sin(b);
    lm[+k] = { x: cx + x1 / scale, y: cy + y2 / scale, z: 0 };
  }
  return lm;
}

describe('estimateHeadPose', () => {
  it('front is ~0 yaw', () => {
    expect(Math.abs(estimateHeadPose(face(0, 0))!.yaw)).toBeLessThan(1);
  });
  it('yaw sign: user-left positive, user-right negative', () => {
    expect(estimateHeadPose(face(35))!.yaw).toBeGreaterThan(25);
    expect(estimateHeadPose(face(-35))!.yaw).toBeLessThan(-25);
  });
  it('mirrorYaw flips', () => {
    expect(estimateHeadPose(face(35), { mirrorYaw: true })!.yaw).toBeLessThan(-25);
  });
  it('pitch sign relative to baseline', () => {
    const base = 0.6;
    expect(estimateHeadPose(face(0, 25), { pitchBaseline: base })!.pitch).toBeGreaterThan(15);
    expect(estimateHeadPose(face(0, -25), { pitchBaseline: base })!.pitch).toBeLessThan(-15);
  });
});

describe('StepEvaluator', () => {
  const run = (ev: StepEvaluator, step: any, lm: Landmark[] | null, from: number, to: number) => {
    let r;
    for (let t = from; t <= to; t += 33) r = ev.evaluate(step, lm, t);
    return r!;
  };

  it('front -> calibrates, then left/right/up/down classify correctly', () => {
    const ev = new StepEvaluator({ holdMs: 500 });
    expect(run(ev, 'front', face(0, 0), 0, 200).ready).toBe(false);
    expect(run(ev, 'front', face(0, 0), 233, 600).ready).toBe(true);
    expect(ev.pitchBaseline).toBeCloseTo(0.6, 1);

    for (const [step, y, p] of [['left', 40, 0], ['right', -40, 0], ['up', 0, 28], ['down', 0, -28]] as const) {
      ev.reset();
      expect(run(ev, step, face(y, p), 0, 600).ready, step).toBe(true);
    }
  });

  it('wrong direction never captures', () => {
    const ev = new StepEvaluator({ holdMs: 300 });
    expect(run(ev, 'left', face(-40), 0, 1000).ready).toBe(false);
    ev.reset();
    expect(run(ev, 'left', face(-40), 0, 1000).message).toBe('left');
  });

  it('partial turn says keepGoing', () => {
    const ev = new StepEvaluator();
    expect(ev.evaluate('left', face(18), 0).message).toBe('keepGoing');
  });

  it('face quality hints', () => {
    const ev = new StepEvaluator();
    expect(ev.evaluate('front', null, 0).message).toBe('noFace');
    expect(ev.evaluate('front', face(0, 0, 200), 0).message).toBe('tooFar');
    expect(ev.evaluate('front', face(0, 0, 60, 0.9, 0.5), 0).message).toBe('center');
  });

  it('back: captures after face absent long enough, resets if face returns', () => {
    const ev = new StepEvaluator({ backHoldMs: 1000 });
    expect(run(ev, 'back', null, 0, 600).ready).toBe(false);
    ev.evaluate('back', face(), 650);
    expect(run(ev, 'back', null, 700, 1600).ready).toBe(false);
    expect(run(ev, 'back', null, 1633, 1800).ready).toBe(true);
  });

  it('holdMs 0 captures immediately (photo mode)', () => {
    const ev = new StepEvaluator({ holdMs: 0 });
    expect(ev.evaluate('front', face(), 0).ready).toBe(true);
  });

  it('circle guide: red outside, green inside, back to red if angle breaks mid-hold', () => {
    const ev = new StepEvaluator({ holdMs: 600, circle: { radius: 0.42 } });
    // face far off-centre -> outside circle
    let r = ev.evaluate('front', face(0, 0, 60, 0.8, 0.5), 0);
    expect(r.message).toBe('center');
    expect(r.aligned).toBe(false);
    // inside + front -> green, loader starts
    r = ev.evaluate('front', face(), 100);
    expect(r.aligned).toBe(true);
    r = ev.evaluate('front', face(), 400);
    expect(r.progress).toBeCloseTo(0.5, 1);
    // user turns away mid-loading -> red again, loader reset
    r = ev.evaluate('front', face(40), 450);
    expect(r.aligned).toBe(false);
    expect(r.progress).toBe(0);
    // back to front -> must hold full time again
    ev.evaluate('front', face(), 500);
    expect(ev.evaluate('front', face(), 1000).ready).toBe(false);
    expect(ev.evaluate('front', face(), 1100).ready).toBe(true);
  });

  it('circle guide: too small inside circle says tooFar', () => {
    const ev = new StepEvaluator({ circle: { radius: 0.42 } });
    expect(ev.evaluate('front', face(0, 0, 200), 0).message).toBe('tooFar');
  });

  it('ellipse guide (rx/ry): accepts centred face, rejects off-centre', () => {
    const ev = new StepEvaluator({ holdMs: 0, circle: { rx: 0.25, ry: 0.4, minFill: 0.3 } });
    expect(ev.evaluate('front', face(), 0).ready).toBe(true);
    ev.reset();
    expect(ev.evaluate('front', face(0, 0, 60, 0.5, 0.75), 0).message).toBe('center');
  });
});
