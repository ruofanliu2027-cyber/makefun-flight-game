// Builds one mission's archipelago from its seed: a winding ring course,
// islands with peaks and a lighthouse, clouds, bird flocks, squall cells,
// spare fuel cans and the home runway. Pure data — rendering lives elsewhere.

import { mulberry32, clamp } from './rng.js';

export function buildWorld(mission) {
  const rand = mulberry32(mission.seed);
  const rings = [];
  let x = 0, y = 0, heading = 0, alt = 1500;
  for (let i = 0; i < mission.rings; i++) {
    const step = 3000 + rand() * 1400;
    heading += (rand() - 0.5) * 0.85;
    heading = clamp(heading, -1.15, 1.15);
    x += Math.sin(heading) * step;
    y += Math.cos(heading) * step;
    alt = clamp(alt + (rand() - 0.48) * 900, 650, 3400);
    rings.push({ x, y, alt, heading, hit: false, quality: 0 });
  }

  // Runway sits past the last ring, aligned with the course so a landing
  // approach is a continuation of the flight, not a search party.
  const last = rings[rings.length - 1];
  const runway = {
    x: last.x + Math.sin(last.heading) * 5200,
    y: last.y + Math.cos(last.heading) * 5200,
    heading: last.heading, length: 3400, width: 260, alt: 120,
  };

  const islands = [];
  const addIsland = (ix, iy, radius, peak, lighthouse) => {
    const pts = [];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = radius * (0.72 + rand() * 0.5);
      pts.push({ x: ix + Math.cos(a) * r, y: iy + Math.sin(a) * r * 0.82 });
    }
    islands.push({ x: ix, y: iy, radius, peak, pts, lighthouse: !!lighthouse });
  };
  addIsland(runway.x, runway.y, 3000, 420, true);
  addIsland(-2600, 4200, 2400, 700, false);
  addIsland(3400, 9000, 2900, 950, false);
  for (let i = 0; i < 26; i++) {
    const ix = (rand() - 0.5) * 46000;
    const iy = rand() * (last.y + 16000) - 5000;
    if (rings.some((r) => Math.hypot(r.x - ix, r.y - iy) < 2600)) continue;
    addIsland(ix, iy, 900 + rand() * 2600, 200 + rand() * 1100, rand() < 0.14);
  }

  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({
      x: (rand() - 0.5) * 52000, y: rand() * (last.y + 20000) - 6000,
      alt: 2600 + rand() * 2600, size: 700 + rand() * 1500, puffs: 4 + (rand() * 4 | 0), seed: rand() * 100,
    });
  }

  const birds = [];
  for (let i = 0; i < mission.birds; i++) {
    const r = rings[1 + (rand() * (rings.length - 1) | 0)];
    birds.push({
      x: r.x + (rand() - 0.5) * 2400, y: r.y + (rand() - 0.5) * 2400,
      alt: r.alt + (rand() - 0.5) * 500, heading: rand() * Math.PI * 2,
      speed: 26 + rand() * 14, count: 5 + (rand() * 4 | 0), phase: rand() * 10,
    });
  }

  const storms = [];
  for (let i = 0; i < mission.storms; i++) {
    const r = rings[2 + (rand() * Math.max(1, rings.length - 3) | 0)];
    storms.push({ x: r.x + (rand() - 0.5) * 3600, y: r.y + (rand() - 0.5) * 3600, radius: 1900 + rand() * 900, seed: rand() * 100 });
  }

  const cans = [];
  for (let i = 0; i < mission.cans; i++) {
    const r = rings[Math.floor(((i + 1) / (mission.cans + 1)) * rings.length)];
    cans.push({ x: r.x + 700, y: r.y + 500, alt: r.alt - 250, taken: false });
  }

  // A couple of sailboats for scale on the water near the course.
  const boats = [];
  for (let i = 0; i < 7; i++) {
    boats.push({
      x: (rand() - 0.5) * 30000, y: rand() * (last.y + 8000),
      heading: rand() * Math.PI * 2,
    });
  }
  return { rings, islands, clouds, birds, storms, cans, boats, runway, endY: last.y };
}

// Terrain height under a point: smooth island cones, sea level elsewhere.
export function terrainHeight(world, x, y) {
  let h = 0;
  for (const isle of world.islands) {
    const d = Math.hypot(x - isle.x, y - isle.y);
    if (d < isle.radius) {
      const t = 1 - d / isle.radius;
      h = Math.max(h, isle.peak * t * t * (3 - 2 * t));
    }
  }
  return h;
}

export function onRunway(world, x, y) {
  const r = world.runway;
  const dx = x - r.x, dy = y - r.y;
  const along = dx * Math.sin(r.heading) + dy * Math.cos(r.heading);
  const across = dx * Math.cos(r.heading) - dy * Math.sin(r.heading);
  return Math.abs(along) < r.length / 2 && Math.abs(across) < r.width / 2;
}
