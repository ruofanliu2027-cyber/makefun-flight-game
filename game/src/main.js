// Aeris — Island Courier. Game state, the mission loop, scoring and the
// glue between input, physics, rendering and sound. Three sorties: dawn
// rings, a storm delivery on tight fuel, and a sunset landing.

import { MISSIONS } from './config.js';
import { buildWorld } from './world.js';
import { createPlane, stepPlane } from './physics.js';
import { createInput } from './input.js';
import { SoundEngine } from './audio.js';
import { drawScene } from './render.js';
import { applyShot } from './shots.js';
import { clamp } from './rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const sound = new SoundEngine();

const state = {
  mode: 'menu', missions: MISSIONS, missionIdx: 0, mission: MISSIONS[0],
  world: null, plane: null, camera: 'chase',
  score: 0, combo: 0, bestCombo: 0, ringIdx: 0,
  timeLeft: 0, elapsed: 0, frame: 0,
  message: '', msgT: 0, endReason: '', newBest: false,
  shake: 0, flash: 0, birdCooldown: 0, stormWarn: 0,
  particles: [], floaters: [], best: [0, 0, 0], menuCards: [],
  shotMode: false, project: null,
};

function startMission(idx, mode = 'fly') {
  state.missionIdx = clamp(idx, 0, MISSIONS.length - 1);
  state.mission = MISSIONS[state.missionIdx];
  state.world = buildWorld(state.mission);
  state.plane = createPlane(state.mission);
  state.mode = mode;
  state.camera = 'chase';
  state.score = 0; state.combo = 0; state.bestCombo = 0; state.ringIdx = 0;
  state.timeLeft = state.mission.time;
  state.elapsed = 0;
  state.message = mode === 'fly' ? state.mission.job : '';
  state.msgT = 3.4;
  state.shake = 0; state.flash = 0;
  state.birdCooldown = 0; state.stormWarn = 0; state.lowFuelWarned = false;
  state.particles = []; state.floaters = [];
  state.newBest = false;
  status.textContent = `${state.mission.name}. ${state.mission.job}`;
}

function say(text, seconds = 2.2) {
  state.message = text;
  state.msgT = seconds;
  status.textContent = text;
}

function burst(x, y, colour, count = 26, size = 4) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + state.frame * 0.01;
    state.particles.push({
      x, y, vx: Math.cos(a) * 0.14, vy: Math.sin(a) * 0.14 - 0.03,
      life: 0.9, maxLife: 0.9, size: size * (0.5 + (i % 5) / 5), colour,
    });
  }
}

function floater(text, size = 34) {
  state.floaters.push({ text, x: 0.5, y: 0.4, life: 1.4, size });
}

function finish(won, reason) {
  if (won) {
    const timeBonus = Math.round(state.timeLeft) * 6;
    const hullBonus = Math.round(Math.max(0, state.plane.hull)) * 4;
    const fuelBonus = Math.round(state.plane.fuel) * 3;
    state.score += timeBonus + hullBonus + fuelBonus;
    reason = `${reason} Time +${timeBonus} · hull +${hullBonus} · fuel +${fuelBonus}.`;
  }
  state.mode = won ? 'win' : 'lose';
  state.endReason = reason;
  if (state.score > state.best[state.missionIdx]) {
    state.best[state.missionIdx] = state.score;
    state.newBest = won;
  }
  sound.play(won ? 'win' : 'crash');
  status.textContent = `${won ? 'Mail delivered.' : 'Sortie lost.'} ${reason} Score ${state.score}.`;
}

function handleEvents(events) {
  for (const event of events) {
    sound.play(event);
    if (event === 'ring' || event === 'ring-center') {
      const ring = state.world.rings[state.ringIdx - 1];
      state.combo = event === 'ring-center' ? state.combo + 1 : 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const points = Math.round((event === 'ring-center' ? 300 : 180) * (1 + (state.combo - 1) * 0.5)
        + ring.quality * 120);
      state.score += points;
      state.flash = event === 'ring-center' ? 0.8 : 0.35;
      burst(0.5, 0.42, event === 'ring-center' ? 'rgba(255,210,63,A)' : 'rgba(123,240,212,A)');
      floater(event === 'ring-center' ? `CENTRE! +${points}` : `+${points}`);
      const left = state.world.rings.length - state.ringIdx;
      if (left > 0) say(left === 1 ? 'Last ring ahead!' : `${left} rings to go`, 1.6);
      else if (state.mission.landing) say('All rings — now land on the island strip', 3.2);
      else finish(true, 'Every ring threaded and the mail is through.');
    } else if (event === 'ring-missed') {
      state.combo = 0;
      say('Missed the ring — loop back and line up again', 2.6);
    } else if (event === 'fuel-can') {
      state.score += 90;
      floater('+FUEL', 30);
      say('Spare fuel aboard (+34%)', 1.8);
    } else if (event === 'bird-strike') {
      state.combo = 0;
      burst(0.5, 0.55, 'rgba(240,240,240,A)', 20, 3);
      say('Bird strike! Hull damaged', 2.4);
    } else if (event === 'storm') {
      say('In the squall — turbulence is chewing the hull', 2.6);
    } else if (event === 'fuel-empty') {
      say('Tanks dry — glide for a ring or the strip', 3.2);
    } else if (event === 'scrape') {
      say('Belly scrape! She is still flying, barely', 2.6);
    } else if (event === 'landed') {
      if (state.ringIdx >= state.world.rings.length) {
        state.score += 600;
        finish(true, 'Greased it onto the strip as the light went.');
      } else {
        say('Touchdown — but the mail still needs its rings. Throttle up!', 3);
        state.plane.grounded = false;
        state.plane.alt += 240;
        state.plane.vspeed = 700;
        state.plane.speed = Math.max(state.plane.speed, 96);
      }
    } else if (event === 'crash') {
      state.shake = 1.4;
      burst(0.5, 0.66, 'rgba(255,140,70,A)', 44, 6);
      finish(false, state.plane.alt <= 2 ? 'Ditched in the sea short of the strip.'
        : 'Came in too hot and too steep for that ground.');
    }
  }
  if (state.mode === 'fly' && state.plane.hull <= 0) {
    finish(false, 'The airframe gave up — too many knocks on one sortie.');
  }
}

function onAction(action) {
  sound.ensure();
  if (action === 'mute') {
    sound.muted = !sound.muted;
    if (state.mode === 'fly') say(sound.muted ? 'Sound off' : 'Sound on', 1.2);
    return;
  }
  if (action === 'camera' && state.mode !== 'menu') {
    state.camera = state.camera === 'chase' ? 'cockpit' : 'chase';
    say(state.camera === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.2);
    return;
  }
  if (action.startsWith('mission')) {
    const idx = Number(action.slice(-1)) - 1;
    sound.play('click');
    startMission(idx, state.mode === 'menu' ? 'menu' : 'fly');
    return;
  }
  if (action === 'pause') {
    if (state.mode === 'fly') state.mode = 'pause';
    else if (state.mode === 'pause') state.mode = 'fly';
    return;
  }
  if (action === 'confirm' || action === 'pointer') {
    if (state.mode === 'menu') {
      if (action === 'pointer') {
        const card = cardAtPointer();
        if (card !== null) state.missionIdx = card;
        else return;
      }
      sound.play('click');
      startMission(state.missionIdx, 'fly');
    } else if (state.mode === 'win' || state.mode === 'lose') {
      if (action === 'pointer') return;
      const next = state.mode === 'win' ? Math.min(2, state.missionIdx + 1) : state.missionIdx;
      startMission(next, 'fly');
    } else if (state.mode === 'pause' && action === 'confirm') {
      state.mode = 'fly';
    }
  }
}

function cardAtPointer() {
  if (!input.pointer) return null;
  const px = ((input.pointer.x + 1) / 2) * canvas.clientWidth;
  const py = ((input.pointer.y + 1) / 2) * canvas.clientHeight;
  const card = state.menuCards.find((c) => px >= c.x && px <= c.x + c.w && py >= c.y && py <= c.y + c.h);
  return card ? card.idx : null;
}

const input = createInput(canvas, onAction);

function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

const params = new URLSearchParams(location.search);
startMission(0, 'menu');
const shot = params.get('shot');
if (shot && applyShot(state, shot, startMission)) {
  state.shotMode = true;
  document.title = `Aeris shot ${shot}`;
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  state.frame += 1;
  if (!state.shotMode) {
    if (state.mode === 'fly') {
      state.elapsed += dt;
      state.timeLeft -= dt;
      state.birdCooldown = Math.max(0, state.birdCooldown - dt);
      state.stormWarn = Math.max(0, state.stormWarn - dt);
      handleEvents(stepPlane(state, input.poll(), dt));
      // Exhaust puffs stream past in chase view; a low-fuel nag fires once.
      if (state.camera === 'chase' && state.frame % 4 === 0 && state.plane.throttle > 0.25) {
        state.particles.push({
          x: 0.5 + (Math.random() - 0.5) * 0.02, y: 0.78, vx: (Math.random() - 0.5) * 0.03,
          vy: 0.16, life: 0.55, maxLife: 0.55, size: 3.2, colour: 'rgba(235,242,248,A)',
        });
      }
      if (state.plane.fuel < 16 && state.plane.fuel > 0 && !state.lowFuelWarned) {
        state.lowFuelWarned = true;
        say('Fuel low — red F cans top you up', 2.8);
      }
      if (state.mode === 'fly' && state.timeLeft <= 0) {
        finish(false, 'Darkness and the deadline caught up with the mail.');
      }
      if (state.mode === 'fly' && state.plane.fuel <= 0 && state.plane.speed < 46) {
        finish(false, 'Out of fuel and out of sky to glide in.');
      }
    } else if (state.mode === 'menu') {
      // A slow scenic circuit behind the title.
      state.elapsed += dt;
      state.plane.heading += dt * 0.045;
      state.plane.bank = 0.3;
      state.plane.x += Math.sin(state.plane.heading) * 150 * dt;
      state.plane.y += Math.cos(state.plane.heading) * 150 * dt;
      state.plane.alt = 1900 + Math.sin(state.elapsed * 0.3) * 160;
    }
    state.msgT = Math.max(0, state.msgT - dt);
    state.shake = Math.max(0, state.shake - dt * 1.6);
    state.flash = Math.max(0, state.flash - dt * 2.4);
    for (const pt of state.particles) {
      pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += dt * 0.05;
    }
    state.particles = state.particles.filter((pt) => pt.life > 0);
    for (const f of state.floaters) { f.life -= dt; f.y -= dt * 0.05; }
    state.floaters = state.floaters.filter((f) => f.life > 0);
  }
  sound.update(state.plane, state.mode === 'fly');
  const dpr = Math.min(2, devicePixelRatio || 1);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawScene(ctx, state, innerWidth, innerHeight);
}
requestAnimationFrame(frame);

// A tiny handle for headless checks: lets a test confirm the game booted
// and is in the expected mode without reaching into closures.
window.__aeris = { state, startMission };
