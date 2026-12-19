// Deterministic screenshot poses (?shot=chase|cockpit|storm|menu). Each pose
// parks the plane at a hand-picked spot on the real course with real HUD
// state, so screenshots are honest renders of the game, not mock-ups.

export function applyShot(state, name, startMission) {
  if (name === 'menu') {
    startMission(0, 'menu');
    state.plane.alt = 1900;
    state.elapsed = 6;
    return true;
  }
  if (name === 'chase') {
    startMission(0, 'fly');
    poseBeforeRing(state, 2, 2600, -120, 118, 0.34);
    state.score = 1450; state.combo = 3; state.bestCombo = 3;
    state.message = 'CENTRE! +450'; state.msgT = 2;
    state.plane.fuel = 83; state.plane.hull = 96;
    state.elapsed = 42;
    return true;
  }
  if (name === 'cockpit') {
    startMission(2, 'fly');
    // Final approach: lined up with the strip, rings done, sun low.
    const r = state.world.runway;
    state.world.rings.forEach((ring) => { ring.hit = true; });
    state.ringIdx = state.world.rings.length;
    state.plane.x = r.x - Math.sin(r.heading) * 6200;
    state.plane.y = r.y - Math.cos(r.heading) * 6200;
    state.plane.alt = 980;
    state.plane.heading = r.heading;
    state.plane.speed = 88;
    state.plane.throttle = 0.34;
    state.plane.vspeed = -520;
    state.camera = 'cockpit';
    state.score = 3900; state.combo = 2; state.bestCombo = 4;
    state.message = 'RUNWAY IN SIGHT — EASY DOES IT'; state.msgT = 2;
    state.elapsed = 150;
    return true;
  }
  if (name === 'storm') {
    startMission(1, 'fly');
    poseBeforeRing(state, 4, 2900, 160, 124, -0.42);
    state.score = 2200; state.combo = 2; state.bestCombo = 3;
    state.plane.fuel = 41; state.plane.hull = 74;
    state.message = 'SQUALL AHEAD — FUEL CAN TO STARBOARD'; state.msgT = 2;
    state.elapsed = 96;
    return true;
  }
  return false;
}

function poseBeforeRing(state, ringIdx, back, altOffset, speed, bank) {
  state.world.rings.forEach((ring, i) => { ring.hit = i < ringIdx; });
  state.ringIdx = ringIdx;
  const ring = state.world.rings[ringIdx];
  state.plane.x = ring.x - Math.sin(ring.heading) * back;
  state.plane.y = ring.y - Math.cos(ring.heading) * back;
  state.plane.alt = ring.alt + altOffset;
  state.plane.heading = ring.heading + bank * 0.24;
  state.plane.speed = speed;
  state.plane.bank = bank;
  state.plane.pitch = altOffset < 0 ? 0.1 : -0.06;
  state.plane.vspeed = altOffset < 0 ? 640 : -380;
  state.plane.throttle = 0.72;
}
