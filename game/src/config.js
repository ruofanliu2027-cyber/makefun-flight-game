// The three courier sorties. Each is a different job, not just a harder copy:
// a dawn training run, a storm delivery where fuel is a decision, and a
// sunset run that only counts once the wheels are on the strip.

export const MISSIONS = [
  {
    id: 'dawn',
    name: '1 · Dawn Rings',
    job: 'Thread 8 gold rings over the morning islands.',
    rings: 8, time: 170, fuel: 100, birds: 3, storms: 0, cans: 0,
    landing: false, seed: 1103, wind: 0,
    sky: ['#7ec8f7', '#cdeffd', '#fff3d6'], sun: [0.78, 0.2], sea: ['#1b7fa8', '#0d4d73'],
    hill: '#3e9e5f', hillDark: '#2c7a47', sand: '#f2ddae', fog: 'rgba(205,239,253,',
  },
  {
    id: 'storm',
    name: '2 · Storm Post',
    job: '10 rings through squalls. Fuel is tight — grab the red cans.',
    rings: 10, time: 210, fuel: 58, birds: 6, storms: 3, cans: 4,
    landing: false, seed: 2718, wind: 6,
    sky: ['#4a6b8a', '#8fb0c4', '#d8e4e2'], sun: [0.2, 0.16], sea: ['#175d7d', '#0a3550'],
    hill: '#35795a', hillDark: '#245c41', sand: '#e3d3a4', fog: 'rgba(160,190,205,',
  },
  {
    id: 'sunset',
    name: '3 · Sunset Landing',
    job: '9 rings, then put her down on the island strip before dark.',
    rings: 9, time: 260, fuel: 88, birds: 5, storms: 1, cans: 3,
    landing: true, seed: 4242, wind: 3,
    sky: ['#3b4a8f', '#e2703a', '#ffd98a'], sun: [0.5, 0.34], sea: ['#274b7a', '#142c52'],
    hill: '#4a7a52', hillDark: '#33573c', sand: '#f0cf9a', fog: 'rgba(240,180,140,',
  },
];

export const PLANE = {
  stallSpeed: 52,      // knots: below this the nose drops and she mushes
  maxSpeed: 178,
  cruiseThrottle: 0.62,
  ringRadius: 270,     // feet
  ceiling: 6500,
};
