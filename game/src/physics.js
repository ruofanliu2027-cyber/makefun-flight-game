// The flight model: throttle, bank-to-turn, pitch, stall, fuel burn and
// damage. Arcade-honest rather than simulator-honest — every control answers
// at every speed, but speed, altitude and fuel trade against each other.

import { clamp, angleDiff } from './rng.js';
import { PLANE } from './config.js';
import { terrainHeight, onRunway } from './world.js';

export function createPlane(mission) {
  return {
    x: 0, y: -2600, alt: 1500, heading: 0, speed: 104,
    throttle: PLANE.cruiseThrottle, bank: 0, pitch: 0, vspeed: 0,
    fuel: mission.fuel, hull: 100, stalled: false, inStorm: false, grounded: false,
  };
}

// input: {roll, pitch, throttleDelta} each roughly in [-1, 1].
// Returns a list of event strings the caller turns into sound and score.
export function stepPlane(state, input, dt) {
  const p = state.plane;
  const events = [];
  const prev = { x: p.x, y: p.y, alt: p.alt };

  p.throttle = clamp(p.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const authority = clamp(p.speed / 95, 0.35, 1.25);
  const targetBank = clamp(input.roll, -1, 1) * 1.05;
  p.bank += (targetBank - p.bank) * Math.min(1, dt * 3.2);
  const targetPitch = clamp(input.pitch, -1, 1) * 0.42;
  p.pitch += (targetPitch - p.pitch) * Math.min(1, dt * 2.6);

  const wasStalled = p.stalled;
  p.stalled = p.speed < PLANE.stallSpeed;
  if (p.stalled && !wasStalled) events.push('stall-horn');
  if (p.stalled) p.pitch = Math.max(p.pitch - dt * 0.5, -0.34);

  // Banked turns: rate grows with bank, shrinks as speed carries you wide.
  p.heading += Math.tan(p.bank) * authority * dt * (95 / Math.max(60, p.speed)) * 0.4;
  p.heading += state.mission.wind * dt * 0.0006;

  // Energy: throttle adds it, climbing and hard turns spend it.
  const thrust = p.throttle * 128 + 22;
  const drag = p.speed * 0.62 + Math.abs(p.bank) * 14 + Math.max(0, p.pitch) * 46;
  p.speed = clamp(p.speed + (thrust - drag) * dt * 0.55, 28, PLANE.maxSpeed);
  const climb = Math.sin(p.pitch) * p.speed * 1.69 * 60 * authority;
  p.vspeed += (climb - p.vspeed) * Math.min(1, dt * 1.8);
  p.alt = clamp(p.alt + (p.vspeed / 60) * dt, 0, PLANE.ceiling);

  const ftPerSec = p.speed * 1.69;
  p.x += Math.sin(p.heading) * ftPerSec * dt;
  p.y += Math.cos(p.heading) * ftPerSec * dt;

  // Fuel: full throttle drinks, idle sips. Empty tanks mean a glide.
  if (p.fuel > 0) {
    p.fuel = Math.max(0, p.fuel - dt * (0.16 + p.throttle * p.throttle * 0.85));
    if (p.fuel === 0) events.push('fuel-empty');
  } else {
    p.throttle = 0;
  }

  checkRing(state, prev, events);
  checkPickupsAndHazards(state, dt, events);
  checkGround(state, events);
  return events;
}

function checkRing(state, prev, events) {
  const ring = state.world.rings[state.ringIdx];
  if (!ring) return;
  const p = state.plane;
  const dirX = Math.sin(ring.heading), dirY = Math.cos(ring.heading);
  const before = (prev.x - ring.x) * dirX + (prev.y - ring.y) * dirY;
  const after = (p.x - ring.x) * dirX + (p.y - ring.y) * dirY;
  if (before < 0 && after >= 0) {
    const lateral = (p.x - ring.x) * dirY - (p.y - ring.y) * dirX;
    const miss = Math.hypot(lateral, p.alt - ring.alt);
    if (miss <= PLANE.ringRadius) {
      ring.hit = true;
      ring.quality = 1 - miss / PLANE.ringRadius;
      state.ringIdx += 1;
      events.push(ring.quality > 0.72 ? 'ring-center' : 'ring');
    } else {
      events.push('ring-missed');
    }
  }
}

function checkPickupsAndHazards(state, dt, events) {
  const p = state.plane;
  for (const can of state.world.cans) {
    if (!can.taken && Math.hypot(p.x - can.x, p.y - can.y) < 420 && Math.abs(p.alt - can.alt) < 420) {
      can.taken = true;
      p.fuel = Math.min(100, p.fuel + 34);
      events.push('fuel-can');
    }
  }
  for (const flock of state.world.birds) {
    flock.x += Math.sin(flock.heading) * flock.speed * 1.69 * dt;
    flock.y += Math.cos(flock.heading) * flock.speed * 1.69 * dt;
    flock.heading += Math.sin(state.elapsed * 0.23 + flock.phase) * dt * 0.25;
    if (Math.hypot(p.x - flock.x, p.y - flock.y) < 300 && Math.abs(p.alt - flock.alt) < 260 && state.birdCooldown <= 0) {
      p.hull -= 13;
      state.birdCooldown = 2.5;
      state.shake = Math.max(state.shake, 0.7);
      events.push('bird-strike');
    }
  }
  p.inStorm = state.world.storms.some(
    (s) => Math.hypot(p.x - s.x, p.y - s.y) < s.radius && p.alt < 4200,
  );
  if (p.inStorm) {
    p.hull -= dt * 2.2;
    p.bank += Math.sin(state.elapsed * 7.3) * dt * 0.55;
    p.alt = clamp(p.alt + Math.sin(state.elapsed * 5.1) * dt * 130, 0, PLANE.ceiling);
    if (state.stormWarn <= 0) { events.push('storm'); state.stormWarn = 4; }
  }
}

function checkGround(state, events) {
  const p = state.plane;
  const ground = Math.max(0, terrainHeight(state.world, p.x, p.y));
  const strip = onRunway(state.world, p.x, p.y);
  const floor = strip ? state.world.runway.alt : ground;
  if (p.alt <= floor + 6) {
    const aligned = Math.abs(angleDiff(p.heading, state.world.runway.heading)) < 0.45
      || Math.abs(angleDiff(p.heading, state.world.runway.heading + Math.PI)) < 0.45;
    if (strip && aligned && p.speed < 98 && p.vspeed > -950) {
      p.alt = floor; p.grounded = true;
      events.push('landed');
    } else if (p.vspeed > -420 && p.speed < 120 && ground > 0 && !strip) {
      // A rough belly-scrape on a hillside: costly, survivable, once.
      p.hull -= 22; p.alt = floor + 160; p.vspeed = 500; state.shake = 1;
      events.push('scrape');
    } else {
      p.alt = floor;
      events.push('crash');
    }
  }
}
