import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stepSpring,
  stepSpinMomentum,
  computePointerRepulsion,
  stepTabletSequence,
  enforceTabletExclusion,
  computeRevolvingOrbitPoint,
  type TabletSequenceState,
} from './heroTabletPhysics.ts';

test('stepSpring opens smoothly toward target 1 and springs back to 0 with natural rebound', () => {
  let state = { value: 0, velocity: 0 };
  let peak = 0;

  for (let i = 0; i < 60; i++) {
    state = stepSpring(state, 1, 150, 14, 1 / 60);
    if (state.value > peak) peak = state.value;
  }

  assert.ok(state.value > 0.95 && state.value < 1.05, `Expected convergence near 1, got ${state.value}`);
  assert.ok(peak > 1.01, `Expected subtle elastic overshoot > 1.01, got ${peak}`);

  for (let i = 0; i < 80; i++) {
    state = stepSpring(state, 0, 165, 16, 1 / 60);
  }
  assert.ok(Math.abs(state.value) < 0.03, `Expected return near 0, got ${state.value}`);
});

test('stepSpinMomentum coasts rotation and decays angular velocity smoothly', () => {
  let spin = { rotX: 0, rotY: 0, velX: 1.5, velY: 6.0 };
  for (let i = 0; i < 40; i++) {
    spin = stepSpinMomentum(spin, 3.0, 1 / 60);
  }

  assert.ok(spin.rotY > 1.2, `Expected substantial yaw coast from drag momentum, got ${spin.rotY}`);
  assert.ok(Math.abs(spin.velY) < 1.5, `Expected angular velocity decay, got ${spin.velY}`);
  assert.ok(spin.rotX <= 1.18 && spin.rotX >= -1.18, `Expected clamped pitch, got ${spin.rotX}`);
});

test('computePointerRepulsion pushes pills away from pointer with smooth falloff', () => {
  const close = computePointerRepulsion(0.4, 0, 0, 0, true, 2.0, 1.0);
  const far = computePointerRepulsion(1.4, 0, 0, 0, true, 2.0, 1.0);
  const outOfRange = computePointerRepulsion(2.5, 0, 0, 0, true, 2.0, 1.0);
  const inactive = computePointerRepulsion(0.4, 0, 0, 0, false, 2.0, 1.0);

  assert.ok(close.dx > 0 && close.dx > far.dx, 'Closer pill should experience stronger outward repulsion');
  assert.equal(outOfRange.magnitude, 0);
  assert.equal(inactive.magnitude, 0);
});

test('stepTabletSequence waits for tiny meds to return completely inside before closing tablet halves', () => {
  let seq: TabletSequenceState = { phase: 'closed', splitTarget: 0, burstProgress: 0 };
  let spring = { value: 0, velocity: 0 };

  // 1. Click to open: halves split, then tiny meds launch to burstProgress = 1 (off-screen)
  for (let i = 0; i < 90; i++) {
    seq = stepTabletSequence(seq, true, spring.value, 1 / 60);
    spring = stepSpring(spring, seq.splitTarget, 150, 16, 1 / 60);
  }
  assert.equal(seq.phase, 'open');
  assert.equal(seq.burstProgress, 1);
  assert.ok(spring.value > 0.95, 'Tablet should be fully open');

  // 2. Click to close: halves MUST remain open (splitTarget === 1) while burstProgress > 0
  let sawRecallingWithOpenHalves = false;
  for (let i = 0; i < 20; i++) {
    seq = stepTabletSequence(seq, false, spring.value, 1 / 60);
    spring = stepSpring(spring, seq.splitTarget, 150, 16, 1 / 60);
    if (seq.phase === 'recalling') {
      assert.equal(seq.splitTarget, 1, 'Tablet halves must wait open while tiny meds return inside');
      assert.ok(spring.value > 0.9, 'Tablet halves must stay physically open during recall');
      sawRecallingWithOpenHalves = true;
    }
  }
  assert.ok(sawRecallingWithOpenHalves, 'Expected recalling phase while tiny meds fly back inside');

  // 3. Continue until tiny meds enter completely -> then halves close cleanly
  for (let i = 0; i < 90; i++) {
    seq = stepTabletSequence(seq, false, spring.value, 1 / 60);
    spring = stepSpring(spring, seq.splitTarget, 150, 16, 1 / 60);
  }
  assert.equal(seq.phase, 'closed');
  assert.equal(seq.burstProgress, 0);
  assert.equal(seq.splitTarget, 0);
  assert.ok(spring.value < 0.05, `Expected tablet halves closed after tiny meds returned, got ${spring.value}`);
});

test('enforceTabletExclusion prevents any ambient small pill from passing through the central tablet', () => {
  const inside = enforceTabletExclusion(0.25, 0.1, 0.15, 0.0, 1.5);
  const distInside = Math.hypot(inside.x, inside.y, inside.z);
  assert.ok(distInside >= 1.499, `Expected pill pushed outside exclusion radius 1.5, got ${distInside}`);

  const alreadyOutside = enforceTabletExclusion(2.2, 0.4, 0.3, 0.0, 1.5);
  assert.deepEqual(alreadyOutside, { x: 2.2, y: 0.4, z: 0.3 });
});

test('computeRevolvingOrbitPoint revolves cleanly in front and behind while never entering tablet volume', () => {
  const exclusionRadius = 1.46;
  let sawFront = false;
  let sawBack = false;

  for (let deg = 0; deg < 360; deg += 5) {
    const angle = (deg * Math.PI) / 180;
    // Simulate aggressive inward pointer push trying to force the pill into the tablet
    const pt = computeRevolvingOrbitPoint({
      orbitRadius: 1.62,
      angle,
      tiltX: 0.34,
      tiltZ: 0.24,
      tabletCenterY: 0.04,
      repelX: -Math.cos(angle) * 0.9,
      repelY: -Math.sin(angle) * 0.9,
      exclusionRadius,
    });

    const dist3D = Math.hypot(pt.x, pt.y - 0.04, pt.z);
    assert.ok(
      dist3D >= exclusionRadius - 0.001,
      `Revolving pill breached clearance at ${deg}deg: dist=${dist3D}`
    );
    if (pt.z > 0.8) sawFront = true;
    if (pt.z < -0.8) sawBack = true;
  }

  assert.ok(sawFront && sawBack, 'Expected revolving orbit to pass smoothly both in front and behind the tablet');
});
