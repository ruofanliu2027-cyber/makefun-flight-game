// All drawing: a perspective chase / cockpit view over a seeded archipelago.
// World points are projected by hand (forward / right / up), islands and
// rings are painter-sorted, and the aircraft, dashboard and HUD are vector
// shapes so the game needs no image assets at all.

import { clamp, lerp, hash2, headingDeg, pad3, angleDiff } from './rng.js';
import { PLANE } from './config.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

export function drawScene(ctx, state, w, h) {
  const p = state.plane;
  const mission = state.mission;
  const horizon = h * 0.44 + p.pitch * h * 0.55;
  const focal = h * 1.12;
  const shakeX = state.shake > 0 ? (hash2(state.frame, 7) - 0.5) * state.shake * 16 : 0;
  const shakeY = state.shake > 0 ? (hash2(state.frame, 13) - 0.5) * state.shake * 12 : 0;

  // Project a world point. Returns null behind the camera.
  const project = (x, y, alt) => {
    const dx = x - p.x, dy = y - p.y;
    const fwd = dx * Math.sin(p.heading) + dy * Math.cos(p.heading);
    if (fwd < 60) return null;
    const right = dx * Math.cos(p.heading) - dy * Math.sin(p.heading);
    const scale = focal / fwd;
    return { x: w / 2 + right * scale, y: horizon - (alt - p.alt) * scale, scale, fwd };
  };
  state.project = project;

  drawSky(ctx, state, w, h, horizon);
  ctx.save();
  ctx.translate(w / 2 + shakeX, horizon + shakeY);
  ctx.rotate(-p.bank * 0.52);
  ctx.translate(-w / 2, -horizon);
  drawSea(ctx, state, w, h, horizon, project);
  drawIslandsAndRunway(ctx, state, project);
  drawBoats(ctx, state, project);
  drawStorms(ctx, state, project, horizon);
  drawCans(ctx, state, project);
  drawRings(ctx, state, project);
  drawBirds(ctx, state, project);
  drawClouds(ctx, state, project);
  ctx.restore();

  drawParticles(ctx, state, w, h);
  if (state.camera === 'cockpit' && state.mode !== 'menu') drawCockpit(ctx, state, w, h);
  else drawAircraft(ctx, state, w, h);
  if (state.mode !== 'menu') drawHud(ctx, state, w, h, project);
  if (state.mode === 'menu') drawMenu(ctx, state, w, h);
  if (state.mode === 'pause') drawPause(ctx, state, w, h);
  if (state.mode === 'win' || state.mode === 'lose') drawEndScreen(ctx, state, w, h);
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,240,200,${state.flash * 0.35})`;
    ctx.fillRect(0, 0, w, h);
  }
}

function drawSky(ctx, state, w, h, horizon) {
  const m = state.mission;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  grad.addColorStop(0, m.sky[0]); grad.addColorStop(0.62, m.sky[1]); grad.addColorStop(1, m.sky[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Sun with a soft halo, drifting against heading so turns feel real.
  const sunX = w * m.sun[0] - Math.sin(state.plane.heading) * w * 0.18;
  const sunY = h * m.sun[1] + state.plane.pitch * h * 0.4;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, h * 0.34);
  halo.addColorStop(0, 'rgba(255,246,214,0.95)');
  halo.addColorStop(0.16, 'rgba(255,226,160,0.55)');
  halo.addColorStop(1, 'rgba(255,226,160,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff8e2';
  ctx.beginPath(); ctx.arc(sunX, sunY, h * 0.035, 0, Math.PI * 2); ctx.fill();
}

function drawSea(ctx, state, w, h, horizon, project) {
  const m = state.mission;
  const grad = ctx.createLinearGradient(0, horizon, 0, h * 1.25);
  grad.addColorStop(0, m.sea[0]); grad.addColorStop(1, m.sea[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(-w * 0.4, horizon, w * 1.8, h);
  // Sun glitter + wave dashes on a stable world grid.
  const p = state.plane;
  const cell = 900;
  const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell);
  ctx.lineCap = 'round';
  for (let i = -16; i <= 16; i++) {
    for (let j = -2; j <= 30; j++) {
      const wx = (gx + i) * cell + hash2(gx + i, gy + j) * cell;
      const wy = (gy + j) * cell + hash2(gy + j, gx + i) * cell;
      const pt = project(wx, wy, 0);
      if (!pt || pt.y < horizon || pt.y > h * 1.1 || pt.x < -60 || pt.x > w + 60) continue;
      const len = clamp(pt.scale * 130, 2, 46);
      const sparkle = hash2(gx + i * 3, gy + j * 5);
      ctx.strokeStyle = sparkle > 0.86 ? 'rgba(255,240,190,0.75)' : 'rgba(190,230,250,0.34)';
      ctx.lineWidth = clamp(pt.scale * 9, 1, 3.2);
      ctx.beginPath(); ctx.moveTo(pt.x - len / 2, pt.y); ctx.lineTo(pt.x + len / 2, pt.y); ctx.stroke();
    }
  }
  // Distance haze at the horizon line.
  const haze = ctx.createLinearGradient(0, horizon - h * 0.05, 0, horizon + h * 0.09);
  haze.addColorStop(0, `${m.fog}0)`);
  haze.addColorStop(0.55, `${m.fog}0.55)`);
  haze.addColorStop(1, `${m.fog}0)`);
  ctx.fillStyle = haze;
  ctx.fillRect(-w * 0.4, horizon - h * 0.05, w * 1.8, h * 0.14);
}

function polygon(ctx, pts, fill) {
  if (pts.length < 3) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath(); ctx.fill();
}

function drawIslandsAndRunway(ctx, state, project) {
  const m = state.mission;
  const p = state.plane;
  const sorted = state.world.islands
    .map((isle) => ({ isle, d: Math.hypot(isle.x - p.x, isle.y - p.y) }))
    .filter((e) => e.d < 62000)
    .sort((a, b) => b.d - a.d);
  for (const { isle } of sorted) {
    const shore = isle.pts.map((pt) => project(pt.x, pt.y, 0)).filter(Boolean);
    if (shore.length < 4) continue;
    polygon(ctx, shore, m.sand);
    const inner = isle.pts.map((pt) => project(
      lerp(pt.x, isle.x, 0.22), lerp(pt.y, isle.y, 0.22), isle.peak * 0.32,
    )).filter(Boolean);
    polygon(ctx, inner, m.hill);
    const peak = project(isle.x, isle.y, isle.peak);
    if (peak && isle.peak > 380) {
      const baseL = project(isle.x - isle.radius * 0.42, isle.y, isle.peak * 0.1);
      const baseR = project(isle.x + isle.radius * 0.42, isle.y, isle.peak * 0.1);
      if (baseL && baseR) {
        polygon(ctx, [baseL, peak, baseR], m.hillDark);
        polygon(ctx, [
          { x: lerp(baseL.x, peak.x, 0.72), y: lerp(baseL.y, peak.y, 0.72) },
          peak,
          { x: lerp(baseR.x, peak.x, 0.72), y: lerp(baseR.y, peak.y, 0.72) },
        ], 'rgba(245,248,250,0.92)');
      }
    }
    // Tree speckle on near islands.
    if (peak && peak.fwd < 22000) {
      ctx.fillStyle = 'rgba(20,70,38,0.8)';
      for (let i = 0; i < 26; i++) {
        const a = hash2(i, isle.x | 0) * Math.PI * 2;
        const r = isle.radius * (0.25 + hash2(i, isle.y | 0) * 0.55);
        const t = project(isle.x + Math.cos(a) * r, isle.y + Math.sin(a) * r, isle.peak * 0.3);
        if (!t) continue;
        const s = clamp(t.scale * 90, 1.5, 9);
        ctx.beginPath(); ctx.arc(t.x, t.y, s, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (isle.lighthouse) drawLighthouse(ctx, state, project, isle);
  }
  drawRunway(ctx, state, project);
}

function drawLighthouse(ctx, state, project, isle) {
  const base = project(isle.x + isle.radius * 0.55, isle.y, isle.peak * 0.25);
  const top = project(isle.x + isle.radius * 0.55, isle.y, isle.peak * 0.25 + 520);
  if (!base || !top) return;
  const wdt = clamp(base.scale * 130, 2, 26);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#c33d2e' : '#f6f1e7';
    const y0 = lerp(base.y, top.y, i / 4), y1 = lerp(base.y, top.y, (i + 1) / 4);
    ctx.fillRect(base.x - wdt / 2, y1, wdt, y0 - y1 + 1);
  }
  const blink = (state.elapsed % 2.4) < 0.35;
  ctx.fillStyle = blink ? '#ffe98a' : '#7a6a3a';
  ctx.beginPath(); ctx.arc(top.x, top.y - wdt * 0.3, Math.max(2, wdt * 0.42), 0, Math.PI * 2); ctx.fill();
}

function drawRunway(ctx, state, project) {
  const r = state.world.runway;
  const corner = (along, across, alt = r.alt) => project(
    r.x + Math.sin(r.heading) * along + Math.cos(r.heading) * across,
    r.y + Math.cos(r.heading) * along - Math.sin(r.heading) * across, alt,
  );
  const pts = [corner(-r.length / 2, -r.width / 2), corner(r.length / 2, -r.width / 2),
    corner(r.length / 2, r.width / 2), corner(-r.length / 2, r.width / 2)].filter(Boolean);
  if (pts.length < 4) return;
  polygon(ctx, pts, '#3c4148');
  // Centreline dashes and threshold bars.
  ctx.strokeStyle = '#f4f6f8'; ctx.lineCap = 'butt';
  for (let i = -6; i <= 6; i++) {
    const a = corner(i * 240, 0), b = corner(i * 240 + 130, 0);
    if (!a || !b) continue;
    ctx.lineWidth = clamp(a.scale * 26, 1, 7);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  for (const side of [-1, 1]) {
    for (let i = -2; i <= 2; i++) {
      const a = corner(side * (r.length / 2 - 90), i * 46 - 16);
      const b = corner(side * (r.length / 2 - 260), i * 46 - 16);
      if (!a || !b) continue;
      ctx.lineWidth = clamp(a.scale * 30, 1, 8);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }
  // Edge lights, amber and lit — the strip reads from miles out at sunset.
  for (let i = -7; i <= 7; i++) {
    for (const side of [-1, 1]) {
      const pt = corner(i * 235, side * (r.width / 2 + 24), r.alt + 26);
      if (!pt) continue;
      ctx.fillStyle = '#ffca55';
      ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(pt.scale * 30, 1.4, 5), 0, Math.PI * 2); ctx.fill();
    }
  }
  // Little hangar and windsock beside the strip.
  const hangar = corner(-r.length / 3, r.width * 2.7, r.alt);
  const hangarTop = corner(-r.length / 3, r.width * 2.7, r.alt + 300);
  if (hangar && hangarTop) {
    const hw = clamp(hangar.scale * 430, 4, 96);
    ctx.fillStyle = '#8a4b38';
    ctx.fillRect(hangar.x - hw / 2, hangarTop.y, hw, hangar.y - hangarTop.y);
    ctx.fillStyle = '#5d3125';
    ctx.beginPath();
    ctx.moveTo(hangar.x - hw * 0.58, hangarTop.y);
    ctx.lineTo(hangar.x, hangarTop.y - hw * 0.24);
    ctx.lineTo(hangar.x + hw * 0.58, hangarTop.y);
    ctx.closePath(); ctx.fill();
  }
}

// Little white sails on the water — cheap scale cues that make altitude
// readable when the islands are far away.
function drawBoats(ctx, state, project) {
  for (const boat of state.world.boats || []) {
    const base = project(boat.x, boat.y, 0);
    const mast = project(boat.x, boat.y, 300);
    if (!base || !mast || base.fwd > 40000) continue;
    const bw = clamp(base.scale * 260, 2, 44);
    ctx.fillStyle = '#7a4a34';
    ctx.beginPath();
    ctx.moveTo(base.x - bw / 2, base.y);
    ctx.lineTo(base.x + bw / 2, base.y);
    ctx.lineTo(base.x + bw * 0.32, base.y + bw * 0.16);
    ctx.lineTo(base.x - bw * 0.32, base.y + bw * 0.16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.moveTo(base.x, mast.y);
    ctx.lineTo(base.x, base.y - 2);
    ctx.lineTo(base.x + bw * 0.52, base.y - 2);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(230,238,244,0.9)';
    ctx.beginPath();
    ctx.moveTo(base.x, mast.y + (base.y - mast.y) * 0.18);
    ctx.lineTo(base.x, base.y - 2);
    ctx.lineTo(base.x - bw * 0.4, base.y - 2);
    ctx.closePath(); ctx.fill();
  }
}

function drawRings(ctx, state, project) {
  const rings = state.world.rings;
  for (let idx = rings.length - 1; idx >= 0; idx--) {
    const ring = rings[idx];
    const isNext = idx === state.ringIdx;
    const centre = project(ring.x, ring.y, ring.alt);
    if (!centre) continue;
    const dirX = Math.cos(ring.heading), dirY = -Math.sin(ring.heading);
    const pts = [];
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const pt = project(
        ring.x + dirX * Math.cos(a) * PLANE.ringRadius,
        ring.y + dirY * Math.cos(a) * PLANE.ringRadius,
        ring.alt + Math.sin(a) * PLANE.ringRadius,
      );
      if (pt) pts.push(pt);
    }
    if (pts.length < 8) continue;
    if (isNext) {
      // Beacon pillar so the target reads through haze.
      const top = project(ring.x, ring.y, ring.alt + 2600);
      if (top) {
        const grad = ctx.createLinearGradient(0, top.y, 0, centre.y);
        grad.addColorStop(0, 'rgba(255,205,70,0)');
        grad.addColorStop(1, 'rgba(255,205,70,0.34)');
        ctx.fillStyle = grad;
        const bw = clamp(centre.scale * 90, 2, 26);
        ctx.fillRect(centre.x - bw / 2, top.y, bw, centre.y - top.y);
      }
    }
    const pulse = isNext ? 1 + Math.sin(state.elapsed * 4.2) * 0.1 : 1;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ring.hit ? 'rgba(150,170,180,0.4)'
      : isNext ? '#ffcf3f' : 'rgba(64,224,208,0.85)';
    ctx.lineWidth = clamp(centre.scale * 52 * pulse, 2, 17);
    ctx.shadowColor = isNext ? 'rgba(255,190,40,0.9)' : 'transparent';
    ctx.shadowBlur = isNext ? 18 : 0;
    ctx.beginPath();
    pts.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
    ctx.closePath(); ctx.stroke();
    ctx.shadowBlur = 0;
    // Chequered flags on the rim.
    if (centre.fwd < 26000) {
      for (let i = 0; i < 8; i++) {
        const pt = pts[Math.floor((i / 8) * (pts.length - 1))];
        if (!pt) continue;
        ctx.fillStyle = i % 2 ? '#17324a' : '#ffffff';
        const s = clamp(centre.scale * 95, 2, 15);
        ctx.fillRect(pt.x - s / 2, pt.y - s / 2, s, s);
      }
    }
    if (isNext) {
      ctx.fillStyle = '#fff3cf';
      ctx.font = `700 ${clamp(centre.scale * 190, 11, 30)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(idx + 1), centre.x, centre.y - PLANE.ringRadius * centre.scale - 12);
    }
  }
}

function drawCans(ctx, state, project) {
  for (const can of state.world.cans) {
    if (can.taken) continue;
    const pt = project(can.x, can.y, can.alt + Math.sin(state.elapsed * 2 + can.x) * 60);
    if (!pt) continue;
    const s = clamp(pt.scale * 330, 4, 54);
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(Math.sin(state.elapsed * 1.6 + can.y) * 0.14);
    ctx.fillStyle = '#d63a2c';
    roundRect(ctx, -s * 0.34, -s * 0.44, s * 0.68, s * 0.88, s * 0.1); ctx.fill();
    ctx.strokeStyle = '#7e1d14'; ctx.lineWidth = Math.max(1.4, s * 0.06);
    ctx.beginPath();
    ctx.moveTo(-s * 0.34, -s * 0.44); ctx.lineTo(s * 0.34, s * 0.44);
    ctx.moveTo(s * 0.34, -s * 0.44); ctx.lineTo(-s * 0.34, s * 0.44);
    ctx.stroke();
    ctx.fillStyle = '#ffd23f';
    ctx.font = `800 ${s * 0.42}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('F', 0, 0);
    ctx.restore();
  }
}

function drawBirds(ctx, state, project) {
  ctx.strokeStyle = 'rgba(28,42,58,0.9)';
  ctx.lineCap = 'round';
  for (const flock of state.world.birds) {
    for (let i = 0; i < flock.count; i++) {
      const row = Math.ceil(i / 2), side = i % 2 ? 1 : -1;
      const bx = flock.x - Math.sin(flock.heading) * row * 190 + Math.cos(flock.heading) * side * row * 210;
      const by = flock.y - Math.cos(flock.heading) * row * 190 - Math.sin(flock.heading) * side * row * 210;
      const pt = project(bx, by, flock.alt + Math.sin(state.elapsed * 2 + i) * 30);
      if (!pt) continue;
      const s = clamp(pt.scale * 150, 2, 26);
      const flap = Math.sin(state.elapsed * 9 + flock.phase + i * 1.3) * s * 0.55;
      ctx.lineWidth = clamp(pt.scale * 26, 1, 4);
      ctx.beginPath();
      ctx.moveTo(pt.x - s, pt.y - flap);
      ctx.quadraticCurveTo(pt.x - s * 0.3, pt.y + s * 0.24, pt.x, pt.y);
      ctx.quadraticCurveTo(pt.x + s * 0.3, pt.y + s * 0.24, pt.x + s, pt.y - flap);
      ctx.stroke();
    }
  }
}

function drawStorms(ctx, state, project, horizon) {
  for (const storm of state.world.storms) {
    const base = project(storm.x, storm.y, 0);
    const top = project(storm.x, storm.y, 4300);
    if (!base || !top) continue;
    const wdt = clamp(base.scale * storm.radius * 1.7, 8, 900);
    // Rain shaft.
    const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
    grad.addColorStop(0, 'rgba(70,90,110,0.05)');
    grad.addColorStop(1, 'rgba(70,90,110,0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(base.x - wdt * 0.42, top.y, wdt * 0.84, base.y - top.y);
    ctx.strokeStyle = 'rgba(200,225,245,0.4)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 22; i++) {
      const rx = base.x + (hash2(i, storm.seed | 0) - 0.5) * wdt * 0.8;
      const ry = top.y + ((hash2(i * 7, state.frame >> 2) + state.elapsed * 0.7) % 1) * (base.y - top.y);
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 17); ctx.stroke();
    }
    // Anvil cloud, dark-bellied.
    for (let i = 0; i < 7; i++) {
      const cx = top.x + (hash2(i, storm.seed | 0) - 0.5) * wdt;
      const cy = top.y + (hash2(i * 3, storm.seed | 0) - 0.5) * wdt * 0.16;
      const r = wdt * (0.2 + hash2(i * 5, storm.seed | 0) * 0.16);
      const cg = ctx.createRadialGradient(cx, cy - r * 0.3, r * 0.1, cx, cy, r);
      cg.addColorStop(0, 'rgba(120,138,158,0.95)');
      cg.addColorStop(1, 'rgba(52,66,84,0.92)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.52, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Occasional lightning.
    if (hash2(state.frame >> 4, storm.seed | 0) > 0.965 && base.fwd < 30000) {
      ctx.strokeStyle = 'rgba(255,250,200,0.95)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      let lx = top.x, ly = top.y + 10;
      ctx.moveTo(lx, ly);
      for (let i = 0; i < 5; i++) { lx += (hash2(i, state.frame) - 0.5) * 46; ly += (base.y - top.y) / 5; ctx.lineTo(lx, ly); }
      ctx.stroke();
    }
    void horizon;
  }
}

function drawClouds(ctx, state, project) {
  const sorted = state.world.clouds
    .map((c) => ({ c, pt: project(c.x, c.y, c.alt) }))
    .filter((e) => e.pt && e.pt.fwd < 70000)
    .sort((a, b) => b.pt.fwd - a.pt.fwd);
  for (const { c, pt } of sorted) {
    const s = clamp(pt.scale * c.size, 3, 400);
    const alpha = clamp(1.15 - pt.fwd / 70000, 0.25, 0.92);
    for (let i = 0; i < c.puffs; i++) {
      const ox = (hash2(i, c.seed | 0) - 0.5) * s * 1.5;
      const oy = (hash2(i * 3, c.seed | 0) - 0.5) * s * 0.34;
      const r = s * (0.3 + hash2(i * 7, c.seed | 0) * 0.3);
      const g = ctx.createRadialGradient(pt.x + ox, pt.y + oy - r * 0.35, r * 0.1, pt.x + ox, pt.y + oy, r);
      g.addColorStop(0, `rgba(255,255,255,${alpha})`);
      g.addColorStop(0.75, `rgba(238,246,252,${alpha * 0.75})`);
      g.addColorStop(1, 'rgba(238,246,252,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(pt.x + ox, pt.y + oy, r, r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// The mail plane from behind: cream fuselage, teal wings, red cheatline,
// spinning prop disc, canopy glint and registration on the tail.
function drawAircraft(ctx, state, w, h) {
  const p = state.plane;
  const cx = w / 2;
  const cy = (state.mode === 'menu' ? h * 0.88 : h * 0.72) + Math.sin(state.elapsed * 2.1) * 3;
  const s = Math.min(w, h) / 900;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.bank * 0.92);
  ctx.scale(s, s);
  // Wingtip trails in a hard turn.
  if (Math.abs(p.bank) > 0.45) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 308, 26);
      ctx.quadraticCurveTo(side * 330, 90, side * 300, 168);
      ctx.stroke();
    }
  }
  // Tailplane and fin.
  ctx.fillStyle = '#177e89';
  ctx.beginPath();
  ctx.moveTo(-118, 96); ctx.lineTo(118, 96); ctx.lineTo(96, 128); ctx.lineTo(-96, 128);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d63a2c';
  ctx.beginPath();
  ctx.moveTo(-9, 118); ctx.lineTo(0, 8); ctx.lineTo(11, 118);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 17px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('A', 1, 62);
  // Main wing with ailerons and roundels.
  const wingGrad = ctx.createLinearGradient(-320, 0, 320, 0);
  wingGrad.addColorStop(0, '#0f6672'); wingGrad.addColorStop(0.5, '#1b97a5'); wingGrad.addColorStop(1, '#0f6672');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-322, 34); ctx.quadraticCurveTo(-160, -6, -52, 2);
  ctx.lineTo(52, 2); ctx.quadraticCurveTo(160, -6, 322, 34);
  ctx.lineTo(308, 66); ctx.quadraticCurveTo(150, 44, 0, 46);
  ctx.quadraticCurveTo(-150, 44, -308, 66);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f6f1e7';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(side * 238, 34, 34, 13, side * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d63a2c';
    ctx.beginPath(); ctx.ellipse(side * 238, 34, 15, 6, side * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f6f1e7';
  }
  // Navigation lights.
  ctx.fillStyle = '#ff4b3e'; ctx.beginPath(); ctx.arc(-320, 40, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3ee06f'; ctx.beginPath(); ctx.arc(320, 40, 7, 0, Math.PI * 2); ctx.fill();
  // Fuselage.
  const body = ctx.createLinearGradient(-52, 0, 52, 0);
  body.addColorStop(0, '#d9c9a8'); body.addColorStop(0.5, '#fdf6e3'); body.addColorStop(1, '#cbb488');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-46, 128);
  ctx.quadraticCurveTo(-58, 30, -34, -52);
  ctx.quadraticCurveTo(-18, -112, 0, -122);
  ctx.quadraticCurveTo(18, -112, 34, -52);
  ctx.quadraticCurveTo(58, 30, 46, 128);
  ctx.quadraticCurveTo(0, 146, -46, 128);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d63a2c';
  ctx.fillRect(-47, 58, 94, 13);
  ctx.fillStyle = '#17324a';
  ctx.font = `700 19px ${FONT}`;
  ctx.fillText('AERIS', 0, 100);
  // Tailplane and fin drawn over the rear fuselage so they read from behind.
  ctx.fillStyle = '#177e89';
  ctx.beginPath();
  ctx.moveTo(-122, 112); ctx.lineTo(122, 112); ctx.lineTo(98, 142); ctx.lineTo(-98, 142);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d63a2c';
  ctx.beginPath();
  ctx.moveTo(-8, 140); ctx.lineTo(0, 66); ctx.lineTo(10, 140);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 16px ${FONT}`;
  ctx.fillText('A', 1, 112);
  // Canopy.
  const canopy = ctx.createLinearGradient(0, -96, 0, -18);
  canopy.addColorStop(0, '#bfe9ff'); canopy.addColorStop(0.5, '#4d94c4'); canopy.addColorStop(1, '#27587e');
  ctx.fillStyle = canopy;
  ctx.beginPath();
  ctx.moveTo(-27, -16);
  ctx.quadraticCurveTo(-30, -78, 0, -94);
  ctx.quadraticCurveTo(30, -78, 27, -16);
  ctx.quadraticCurveTo(0, -4, -27, -16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-11, -66, 7, 20, 0.35, 0, Math.PI * 2); ctx.fill();
  // Propeller disc and spinner ahead of the nose.
  ctx.fillStyle = 'rgba(30,40,52,0.16)';
  ctx.beginPath(); ctx.ellipse(0, -128, 96, 15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(30,40,52,0.4)'; ctx.lineWidth = 3;
  const blade = state.elapsed * (14 + p.throttle * 40);
  for (let i = 0; i < 3; i++) {
    const a = blade + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(0, -128);
    ctx.lineTo(Math.cos(a) * 92, -128 + Math.sin(a) * 13);
    ctx.stroke();
  }
  ctx.fillStyle = '#d63a2c';
  ctx.beginPath(); ctx.ellipse(0, -128, 13, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Cockpit: glareshield, six lit gauges, a yoke that follows your bank and
// the nose and prop over the panel. Press C to swap views.
function drawCockpit(ctx, state, w, h) {
  const p = state.plane;
  const s = Math.min(w, h) / 720;
  // Windshield pillars.
  ctx.fillStyle = '#22303e';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.055, 0); ctx.lineTo(w * 0.15, h); ctx.lineTo(0, h); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w * 0.945, 0); ctx.lineTo(w * 0.85, h); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  // Nose and prop.
  ctx.fillStyle = '#f3e8cd';
  ctx.beginPath();
  ctx.moveTo(w * 0.42, h * 0.78);
  ctx.quadraticCurveTo(w * 0.5, h * 0.6, w * 0.58, h * 0.78);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(30,40,52,0.15)';
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.655, 120 * s, 15 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#d63a2c';
  ctx.beginPath(); ctx.ellipse(w / 2, h * 0.655, 14 * s, 10 * s, 0, 0, Math.PI * 2); ctx.fill();
  // Panel.
  const panelY = h * 0.76;
  const panelGrad = ctx.createLinearGradient(0, panelY, 0, h);
  panelGrad.addColorStop(0, '#2c3a48'); panelGrad.addColorStop(1, '#141e28');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.06, h);
  ctx.quadraticCurveTo(w * 0.1, panelY, w * 0.3, panelY + 6);
  ctx.lineTo(w * 0.7, panelY + 6);
  ctx.quadraticCurveTo(w * 0.9, panelY, w * 0.94, h);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#0d141c';
  ctx.fillRect(w * 0.08, panelY - 8, w * 0.84, 12);

  const gauge = (cx, cy, r, label, frac, text, danger) => {
    ctx.fillStyle = '#0a0f14';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#5a6b7a'; ctx.lineWidth = 2.4; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = danger && i >= 8 ? '#ff5a4a' : '#cfe0ec';
      ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
      ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
      ctx.stroke();
    }
    const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(na) * r * 0.78, cy + Math.sin(na) * r * 0.78); ctx.stroke();
    ctx.fillStyle = '#e8f2f8';
    ctx.font = `700 ${r * 0.34}px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(text, cx, cy + r * 0.52);
    ctx.fillStyle = '#8fa8ba';
    ctx.font = `600 ${r * 0.24}px ${FONT}`;
    ctx.fillText(label, cx, cy - r * 0.42);
  };
  const gy = panelY + h * 0.085, gr = 52 * s;
  gauge(w * 0.24, gy, gr, 'KNOTS', p.speed / 190, String(Math.round(p.speed)), true);
  gauge(w * 0.375, gy, gr, 'ALT FT', p.alt / 6500, String(Math.round(p.alt)), false);
  gauge(w * 0.625, gy, gr, 'FUEL', p.fuel / 100, `${Math.round(p.fuel)}%`, false);
  gauge(w * 0.76, gy, gr, 'HULL', p.hull / 100, `${Math.max(0, Math.round(p.hull))}%`, false);
  // Artificial horizon in the middle.
  const hx = w * 0.5, hy = gy, hr = gr * 1.06;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-p.bank); ctx.translate(-hx, -hy + p.pitch * hr * 1.4);
  ctx.fillStyle = '#3d8fd1'; ctx.fillRect(hx - hr * 1.6, hy - hr * 1.8, hr * 3.2, hr * 1.8);
  ctx.fillStyle = '#8a6238'; ctx.fillRect(hx - hr * 1.6, hy, hr * 3.2, hr * 1.8);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(hx - hr * 1.6, hy - 1.5, hr * 3.2, 3);
  ctx.restore();
  ctx.strokeStyle = '#5a6b7a'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(hx - hr * 0.62, hy); ctx.lineTo(hx - hr * 0.2, hy); ctx.lineTo(hx, hy + hr * 0.16);
  ctx.lineTo(hx + hr * 0.2, hy); ctx.lineTo(hx + hr * 0.62, hy);
  ctx.stroke();
  // Yoke.
  ctx.save();
  ctx.translate(w / 2, h * 0.985);
  ctx.rotate(p.bank * 0.8);
  ctx.strokeStyle = '#0d141c'; ctx.lineWidth = 15 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, 92 * s, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
  ctx.restore();
  // Throttle quadrant.
  const tx = w * 0.875, ty0 = panelY + h * 0.02, ty1 = h * 0.97;
  ctx.strokeStyle = '#5a6b7a'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(tx, ty0); ctx.lineTo(tx, ty1); ctx.stroke();
  const knobY = lerp(ty1, ty0, p.throttle);
  ctx.fillStyle = '#d63a2c';
  ctx.beginPath(); ctx.arc(tx, knobY, 13 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8fa8ba'; ctx.font = `600 ${13 * s}px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('THR', tx, ty0 - 12);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(10,26,40,${alpha})`;
  roundRect(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,240,0.35)'; ctx.lineWidth = 1.2; ctx.stroke();
}

function drawHud(ctx, state, w, h, project) {
  const p = state.plane;
  const s = Math.min(w, h) / 720;
  // Top strip: mission, rings, score, clock.
  panel(ctx, w / 2 - 330 * s, 12, 660 * s, 46 * s);
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eaf6ff'; ctx.textAlign = 'left';
  ctx.font = `700 ${19 * s}px ${FONT}`;
  ctx.fillText(state.mission.name.toUpperCase(), w / 2 - 312 * s, 36 * s);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  const ringsDone = state.world.rings.filter((r) => r.hit).length;
  ctx.fillText(`RINGS ${ringsDone}/${state.world.rings.length}`, w / 2 - 40 * s, 36 * s);
  ctx.fillStyle = '#eaf6ff';
  ctx.fillText(`SCORE ${state.score}`, w / 2 + 118 * s, 36 * s);
  const t = Math.max(0, Math.ceil(state.timeLeft));
  ctx.fillStyle = t < 30 ? '#ff6a55' : '#eaf6ff';
  ctx.fillText(`${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, w / 2 + 262 * s, 36 * s);
  if (state.combo > 1) {
    panel(ctx, w / 2 + 52 * s, 98 * s, 132 * s, 28 * s, 0.62);
    ctx.fillStyle = '#7bf0d4';
    ctx.font = `800 ${17 * s}px ${FONT}`;
    ctx.fillText(`COMBO ×${state.combo}`, w / 2 + 118 * s, 112 * s);
  }

  drawCompass(ctx, state, w, s);
  drawTape(ctx, 26, h * 0.3, 86 * s, h * 0.4, p.speed, 20, 'KT', '#7bf0d4');
  drawTape(ctx, w - 26 - 86 * s, h * 0.3, 86 * s, h * 0.4, p.alt, 500, 'FT', '#ffd23f');
  if (state.camera !== 'cockpit') drawBars(ctx, state, w, h, s);
  drawTargetMarker(ctx, state, w, h, project, s);

  // Centre reticle.
  ctx.strokeStyle = 'rgba(234,246,255,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(w / 2, h * 0.46, 17 * s, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(w / 2 - 30 * s, h * 0.46); ctx.lineTo(w / 2 - 20 * s, h * 0.46);
  ctx.moveTo(w / 2 + 20 * s, h * 0.46); ctx.lineTo(w / 2 + 30 * s, h * 0.46);
  ctx.stroke();

  if (p.stalled && state.mode === 'fly') {
    ctx.fillStyle = (state.frame >> 4) % 2 ? '#ff5a4a' : '#ffd23f';
    ctx.font = `900 ${30 * s}px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('STALL — NOSE DOWN, ADD POWER', w / 2, h * 0.24);
  } else if (state.message && state.msgT > 0) {
    ctx.font = `800 ${23 * s}px ${FONT}`;
    ctx.fillStyle = 'rgba(10,26,40,0.55)';
    const tw = ctx.measureText(state.message).width;
    roundRect(ctx, w / 2 - tw / 2 - 26, h * 0.185, tw + 52, 44 * s, 12); ctx.fill();
    ctx.fillStyle = '#fff3cf';
    ctx.font = `800 ${23 * s}px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(state.message, w / 2, h * 0.185 + 23 * s);
  }
  ctx.fillStyle = 'rgba(234,246,255,0.72)';
  ctx.font = `600 ${14.5 * s}px ${FONT}`; ctx.textAlign = 'center';
  ctx.fillText('←→ bank · ↑↓ climb/dive · R/F throttle · mouse steers · C cockpit · P pause · M mute', w / 2, h - 16 * s);
  ctx.textBaseline = 'alphabetic';
}

function drawCompass(ctx, state, w, s) {
  const cx = w / 2, y = 66 * s, width = 430 * s;
  panel(ctx, cx - width / 2, y, width, 34 * s, 0.5);
  const deg = headingDeg(state.plane.heading);
  ctx.font = `700 ${16 * s}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let d = -60; d <= 60; d += 15) {
    const hd = ((deg + d) % 360 + 360) % 360;
    const x = cx + (d / 60) * (width / 2 - 16);
    const label = hd === 0 ? 'N' : hd === 90 ? 'E' : hd === 180 ? 'S' : hd === 270 ? 'W' : String(Math.round(hd / 10)).padStart(2, '0');
    ctx.fillStyle = hd % 90 === 0 ? '#ffd23f' : 'rgba(234,246,255,0.8)';
    ctx.fillText(label, x, y + 18 * s);
  }
  ctx.fillStyle = '#ffcf3f';
  ctx.beginPath();
  ctx.moveTo(cx - 7 * s, y + 2); ctx.lineTo(cx + 7 * s, y + 2); ctx.lineTo(cx, y + 11 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#eaf6ff';
  ctx.font = `800 ${17 * s}px ${FONT}`;
  ctx.fillText(`HDG ${pad3(deg)}°`, cx + width / 2 + 58 * s, y + 18 * s);
}

function drawTape(ctx, x, y, w, h, value, step, unit, colour) {
  panel(ctx, x, y, w, h, 0.5);
  ctx.save();
  roundRect(ctx, x, y, w, h, 12); ctx.clip();
  ctx.font = `600 ${Math.max(11, w * 0.19)}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const pxPerUnit = h / (step * 6);
  const first = Math.floor((value - step * 3) / step) * step;
  for (let v = first; v < value + step * 3.4; v += step) {
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(234,246,255,0.75)';
    ctx.fillText(String(Math.round(v)), x + w / 2, yy);
    ctx.fillRect(x + 6, yy - 1, 12, 2);
    ctx.fillRect(x + w - 18, yy - 1, 12, 2);
  }
  ctx.restore();
  ctx.fillStyle = colour;
  roundRect(ctx, x - 4, y + h / 2 - 17, w + 8, 34, 8); ctx.fill();
  ctx.fillStyle = '#0a1a28';
  ctx.font = `900 ${Math.max(15, w * 0.27)}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(value)}`, x + w / 2, y + h / 2 + 1);
  ctx.fillStyle = 'rgba(234,246,255,0.85)';
  ctx.font = `700 ${Math.max(11, w * 0.18)}px ${FONT}`;
  ctx.fillText(unit, x + w / 2, y - 13);
}

function drawBars(ctx, state, w, h, s) {
  const p = state.plane;
  const x = 26, y = h - 118 * s, bw = 210 * s;
  const bar = (label, frac, colour, yy) => {
    ctx.fillStyle = 'rgba(234,246,255,0.9)';
    ctx.font = `700 ${14 * s}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, yy + 8 * s);
    ctx.fillStyle = 'rgba(10,26,40,0.6)';
    roundRect(ctx, x + 52 * s, yy, bw, 16 * s, 8); ctx.fill();
    ctx.fillStyle = colour;
    if (frac > 0.01) { roundRect(ctx, x + 52 * s, yy, bw * clamp(frac, 0, 1), 16 * s, 8); ctx.fill(); }
  };
  bar('FUEL', p.fuel / 100, p.fuel < 18 ? '#ff5a4a' : '#ffb03a', y);
  bar('HULL', p.hull / 100, p.hull < 30 ? '#ff5a4a' : '#3ee06f', y + 28 * s);
  bar('THR', p.throttle, '#7bf0d4', y + 56 * s);
  // Vertical-speed readout, right side.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(234,246,255,0.92)';
  ctx.font = `700 ${16 * s}px ${FONT}`;
  const vs = Math.round(p.vspeed / 50) * 50;
  ctx.fillText(`V/S ${vs > 0 ? '+' : ''}${vs} fpm`, w - 30, h - 52 * s);
  ctx.fillText(`ALT ${Math.round(p.alt)} ft · SPD ${Math.round(p.speed)} kt`, w - 30, h - 80 * s);
}

function drawTargetMarker(ctx, state, w, h, project, s) {
  const target = state.ringIdx < state.world.rings.length
    ? state.world.rings[state.ringIdx]
    : state.mission.landing ? { ...state.world.runway, alt: state.world.runway.alt + 200 } : null;
  if (!target) return;
  const p = state.plane;
  const dist = Math.hypot(target.x - p.x, target.y - p.y);
  const pt = project(target.x, target.y, target.alt);
  const label = state.ringIdx < state.world.rings.length
    ? `RING ${state.ringIdx + 1} · ${(dist / 6076).toFixed(1)} nm`
    : `RUNWAY · ${(dist / 6076).toFixed(1)} nm`;
  if (pt && pt.x > 40 && pt.x < w - 40 && pt.y > 90 && pt.y < h - 60) {
    ctx.strokeStyle = '#ffcf3f'; ctx.lineWidth = 2.4;
    const r = 26 * s;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y - r); ctx.lineTo(pt.x + r * 0.7, pt.y);
    ctx.lineTo(pt.x, pt.y + r); ctx.lineTo(pt.x - r * 0.7, pt.y);
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#fff3cf';
    ctx.font = `800 ${15 * s}px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(label, pt.x, pt.y - r - 12 * s);
  } else {
    // Off-screen: an edge arrow pointing the way to turn.
    const bearing = Math.atan2(target.x - p.x, target.y - p.y);
    const rel = angleDiff(bearing, p.heading);
    const ax = w / 2 + Math.sin(rel) * w * 0.36;
    const ay = h * 0.4 - Math.cos(rel) * h * 0.2;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = '#ffcf3f';
    ctx.beginPath();
    ctx.moveTo(0, -26 * s); ctx.lineTo(17 * s, 14 * s); ctx.lineTo(0, 5 * s); ctx.lineTo(-17 * s, 14 * s);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff3cf';
    ctx.font = `800 ${15 * s}px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(label, ax, ay + 40 * s);
  }
}

function drawParticles(ctx, state, w, h) {
  for (const pt of state.particles) {
    const a = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.fillStyle = pt.colour.replace('A', String(a));
    ctx.beginPath(); ctx.arc(pt.x * w, pt.y * h, pt.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.textAlign = 'center';
  for (const f of state.floaters) {
    ctx.fillStyle = `rgba(255,243,207,${clamp(f.life, 0, 1)})`;
    ctx.font = `900 ${f.size}px ${FONT}`;
    ctx.fillText(f.text, f.x * w, f.y * h);
  }
}

function drawMenu(ctx, state, w, h) {
  const s = Math.min(w, h) / 720;
  ctx.fillStyle = 'rgba(7,22,38,0.34)';
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 ${86 * s}px ${FONT}`;
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4;
  ctx.fillText('A E R I S', w / 2, h * 0.2);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.fillStyle = '#eaf6ff';
  ctx.font = `700 ${27 * s}px ${FONT}`;
  ctx.fillText('ISLAND COURIER', w / 2, h * 0.2 + 44 * s);
  ctx.font = `500 ${19 * s}px ${FONT}`;
  ctx.fillStyle = 'rgba(234,246,255,0.92)';
  ctx.fillText('Fly the mail through gold rings over the archipelago — mind fuel, birds and weather.', w / 2, h * 0.2 + 80 * s);

  const cardW = Math.min(340 * s, w * 0.29), cardH = 168 * s, gap = 22 * s;
  const startX = w / 2 - (cardW * 3 + gap * 2) / 2, cardY = h * 0.46;
  state.menuCards = [];
  state.missions.forEach((m, i) => {
    const x = startX + i * (cardW + gap);
    const selected = i === state.missionIdx;
    panel(ctx, x, cardY, cardW, cardH, selected ? 0.88 : 0.66);
    if (selected) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; roundRect(ctx, x, cardY, cardW, cardH, 12); ctx.stroke(); }
    ctx.textAlign = 'left';
    ctx.fillStyle = selected ? '#ffd23f' : '#eaf6ff';
    ctx.font = `800 ${23 * s}px ${FONT}`;
    ctx.fillText(m.name, x + 20 * s, cardY + 42 * s);
    ctx.fillStyle = 'rgba(234,246,255,0.92)';
    ctx.font = `500 ${16.5 * s}px ${FONT}`;
    wrapText(ctx, m.job, x + 20 * s, cardY + 76 * s, cardW - 40 * s, 23 * s);
    ctx.fillStyle = '#7bf0d4';
    ctx.font = `700 ${15.5 * s}px ${FONT}`;
    const best = state.best[i] ? `BEST ${state.best[i]}` : 'NOT FLOWN YET';
    ctx.fillText(best, x + 20 * s, cardY + cardH - 20 * s);
    state.menuCards.push({ x, y: cardY, w: cardW, h: cardH, idx: i });
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${24 * s}px ${FONT}`;
  const blink = state.shotMode || (state.frame >> 5) % 2 === 0;
  if (blink) ctx.fillText('PRESS ENTER OR CLICK A MISSION TO FLY', w / 2, cardY + cardH + 56 * s);
  ctx.fillStyle = 'rgba(234,246,255,0.88)';
  ctx.font = `600 ${17 * s}px ${FONT}`;
  ctx.fillText('Arrows / WASD fly · R/F throttle · mouse steers · C cockpit view · P pause', w / 2, cardY + cardH + 92 * s);
  ctx.fillText('Centre a ring for combo points. Slow and steep stalls. Land gently, aligned, under 98 kt.', w / 2, cardY + cardH + 120 * s);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, yy); line = word; yy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, yy);
}

function drawPause(ctx, state, w, h) {
  const s = Math.min(w, h) / 720;
  ctx.fillStyle = 'rgba(7,22,38,0.55)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 300 * s, h * 0.3, 600 * s, 250 * s, 0.9);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = `900 ${44 * s}px ${FONT}`;
  ctx.fillText('PAUSED', w / 2, h * 0.3 + 72 * s);
  ctx.fillStyle = '#eaf6ff';
  ctx.font = `600 ${20 * s}px ${FONT}`;
  ctx.fillText(state.mission.name, w / 2, h * 0.3 + 118 * s);
  ctx.font = `500 ${18 * s}px ${FONT}`;
  ctx.fillText('P / Esc resume · C camera · M mute', w / 2, h * 0.3 + 162 * s);
  ctx.fillText('Centre rings for combos · red F cans are fuel · avoid flocks and squalls', w / 2, h * 0.3 + 196 * s);
}

function drawEndScreen(ctx, state, w, h) {
  const s = Math.min(w, h) / 720;
  const won = state.mode === 'win';
  ctx.fillStyle = won ? 'rgba(10,40,30,0.42)' : 'rgba(50,14,10,0.5)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 330 * s, h * 0.24, 660 * s, 330 * s, 0.92);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#7bf0d4' : '#ff8a75';
  ctx.font = `900 ${52 * s}px ${FONT}`;
  ctx.fillText(won ? 'MAIL DELIVERED' : 'SORTIE LOST', w / 2, h * 0.24 + 78 * s);
  ctx.fillStyle = '#eaf6ff';
  ctx.font = `600 ${21 * s}px ${FONT}`;
  ctx.fillText(state.endReason, w / 2, h * 0.24 + 122 * s);
  const rings = state.world.rings.filter((r) => r.hit).length;
  ctx.font = `700 ${22 * s}px ${FONT}`;
  const lines = [
    `Rings ${rings}/${state.world.rings.length}    Best combo ×${state.bestCombo}`,
    `Fuel left ${Math.round(state.plane.fuel)}%    Hull ${Math.max(0, Math.round(state.plane.hull))}%`,
    `SCORE ${state.score}${state.newBest ? '  ·  NEW BEST' : ''}`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, w / 2, h * 0.24 + (172 + i * 42) * s));
  ctx.fillStyle = '#ffd23f';
  ctx.font = `800 ${21 * s}px ${FONT}`;
  ctx.fillText(won && state.missionIdx < 2 ? 'ENTER — NEXT MISSION · 1/2/3 CHOOSE' : 'ENTER — FLY AGAIN · 1/2/3 CHOOSE MISSION', w / 2, h * 0.24 + 308 * s);
}
