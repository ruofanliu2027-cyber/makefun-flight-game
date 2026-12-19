// Headless logic tests: an autopilot flies mission 1 ring to ring, a gentle
// aligned touchdown lands, a steep fast one crashes, and the stall bites.
// Run: node tests.mjs
import { MISSIONS } from './game/src/config.js';
import { buildWorld } from './game/src/world.js';
import { createPlane, stepPlane } from './game/src/physics.js';
import { angleDiff, clamp } from './game/src/rng.js';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
};

function freshState(missionIdx) {
  const mission = MISSIONS[missionIdx];
  return {
    mission, world: buildWorld(mission), plane: createPlane(mission),
    ringIdx: 0, elapsed: 0, birdCooldown: 0, stormWarn: 0, shake: 0,
  };
}

// Autopilot: bank toward the next ring, pitch toward its altitude.
{
  const state = freshState(0);
  const dt = 1 / 60;
  let events = [];
  for (let t = 0; t < 240 && state.ringIdx < state.world.rings.length; t += dt) {
    state.elapsed = t;
    state.birdCooldown = Math.max(0, state.birdCooldown - dt);
    const ring = state.world.rings[state.ringIdx];
    const p = state.plane;
    const desired = Math.atan2(ring.x - p.x, ring.y - p.y);
    const input = {
      roll: clamp(angleDiff(desired, p.heading) * 2.2, -1, 1),
      pitch: clamp((ring.alt - p.alt) / 650, -1, 1),
      throttleDelta: p.speed < 118 ? 0.6 : p.speed > 138 ? -0.6 : 0,
    };
    events = events.concat(stepPlane(state, input, dt));
    if (events.includes('crash')) break;
  }
  check('autopilot threads all dawn rings', state.ringIdx === state.world.rings.length,
    `${state.ringIdx}/${state.world.rings.length} rings, hull ${Math.round(state.plane.hull)}, fuel ${Math.round(state.plane.fuel)}`);
  check('no crash on the dawn run', !events.includes('crash'));
}

// Gentle aligned touchdown on the strip lands; steep and fast crashes.
{
  const state = freshState(2);
  const r = state.world.runway;
  Object.assign(state.plane, {
    x: r.x - Math.sin(r.heading) * 900, y: r.y - Math.cos(r.heading) * 900,
    alt: r.alt + 150, heading: r.heading, speed: 82, throttle: 0.18, vspeed: -420, pitch: -0.08,
  });
  let landed = false;
  for (let t = 0; t < 30 && !landed; t += 1 / 60) {
    state.elapsed = t;
    const ev = stepPlane(state, { roll: 0, pitch: -0.3, throttleDelta: -0.2 }, 1 / 60);
    if (ev.includes('landed')) landed = true;
    if (ev.includes('crash')) break;
  }
  check('gentle aligned touchdown lands', landed);
}
{
  const state = freshState(2);
  const r = state.world.runway;
  Object.assign(state.plane, {
    x: r.x, y: r.y, alt: r.alt + 90, heading: r.heading + 1.4,
    speed: 160, throttle: 0.9, vspeed: -2400, pitch: -0.4,
  });
  let ev = [];
  for (let t = 0; t < 3 && !ev.includes('crash'); t += 1 / 60) {
    state.elapsed = t;
    ev = stepPlane(state, { roll: 0, pitch: -1, throttleDelta: 0 }, 1 / 60);
  }
  check('crosswind slam crashes', ev.includes('crash'), ev.join(','));
}

// Stall: chop the throttle and haul the nose up; speed decays, stall flags.
{
  const state = freshState(0);
  state.plane.alt = 4000;
  let stalled = false;
  for (let t = 0; t < 40; t += 1 / 60) {
    state.elapsed = t;
    stepPlane(state, { roll: 0, pitch: 1, throttleDelta: -1 }, 1 / 60);
    if (state.plane.stalled) { stalled = true; break; }
  }
  check('stall develops slow and nose-high', stalled, `speed ${Math.round(state.plane.speed)} kt`);
}

// Determinism: same seed, same course.
{
  const a = buildWorld(MISSIONS[1]);
  const b = buildWorld(MISSIONS[1]);
  check('seeded world is deterministic',
    JSON.stringify(a.rings) === JSON.stringify(b.rings) && a.islands.length === b.islands.length);
}

console.log(failures ? `${failures} FAILURES` : 'ALL TESTS PASS');
process.exit(failures ? 1 : 0);
