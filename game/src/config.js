// Central match configuration, pitch geometry, physics constants, and original club squads.

export const VIEW = {
  width: 1280,
  height: 720,
  fixedDt: 1 / 60,
};

export const PITCH = {
  left: 114,
  right: 1166,
  top: 96,
  bottom: 632,
  width: 1052,
  height: 536,
  centerX: 640,
  centerY: 364,
  centerCircleR: 72,
  penaltyW: 154,
  penaltyH: 296,
  sixYardW: 54,
  sixYardH: 156,
  penaltySpotDist: 108,
  penaltyArcR: 62,
  cornerArcR: 16,
  goalHalfH: 62,
  goalDepth: 42,
  crossbarZ: 46,
  postRadius: 4.5,
  stripes: 12,
};

export const MATCH = {
  halfMinutes: 45,
  fullMinutes: 90,
  // 1 simulated match minute per 1.05 real seconds -> ~94s full match
  realSecondsPerMatchMinute: 1.05,
  goalPauseSeconds: 2.35,
  halftimePauseSeconds: 1.6,
  setPiecePauseSeconds: 0.78,
  kickoffHoldSeconds: 0.55,
};

export const PHYSICS = {
  playerRadius: 13,
  gkRadius: 14,
  ballRadius: 7.5,
  playerAccel: 980,
  playerFriction: 7.4,
  playerBaseSpeed: 192,
  playerSprintSpeed: 268,
  playerDribbleFactor: 0.87,
  gkBaseSpeed: 178,
  gkDiveSpeed: 315,
  staminaDrainPerSec: 0.34,
  staminaRecoverIdle: 0.28,
  staminaRecoverJog: 0.14,
  staminaLowThreshold: 0.24,
  tackleRange: 34,
  tackleLungeSpeed: 290,
  tackleCooldown: 0.9,
  stealGraceSeconds: 0.28,
  // Ball physics in 2.5D (x, y on pitch plane; z is vertical altitude)
  ballGroundDrag: 1.18,
  ballAirDrag: 0.28,
  ballGravity: 540,
  ballBounceRestitution: 0.58,
  ballPostRestitution: 0.72,
  ballNetDrag: 6.2,
  ballMagnusFactor: 0.42,
  ballCaptureHeight: 22,
  passMinSpeed: 340,
  passMaxSpeed: 545,
  shotMinSpeed: 430,
  shotMaxSpeed: 730,
  shotMaxChargeSec: 0.75,
  passMaxChargeSec: 0.55,
};

export const TEAMS = {
  home: {
    id: 'home',
    name: 'HARBOR',
    fullName: 'Harbor Athletic',
    short: 'HBR',
    attackDir: 1, // attacks right goal
    primary: '#f2b749',
    secondary: '#172a45',
    trim: '#fff3d1',
    shorts: '#14233a',
    gkPrimary: '#d9534f',
    gkSecondary: '#3b1518',
    crestBg: '#172a45',
    crestAccent: '#f2b749',
    crowdColors: ['#f2b749', '#ffd479', '#1d3557', '#f5f0e1', '#e09f3e'],
    roster: [
      { number: 1, name: 'M. Kova', role: 'GK', anchorX: 0.055, anchorY: 0.5, skin: '#e8be9e', hair: '#2b211a', pace: 0.95 },
      { number: 4, name: 'T. Osei', role: 'DEF', anchorX: 0.24, anchorY: 0.5, skin: '#7c4c30', hair: '#151211', pace: 0.98 },
      { number: 6, name: 'R. Lind', role: 'MID', anchorX: 0.43, anchorY: 0.34, skin: '#f0cbb0', hair: '#8c6239', pace: 1.0 },
      { number: 11, name: 'J. Sato', role: 'WNG', anchorX: 0.47, anchorY: 0.72, skin: '#ecc6a4', hair: '#181a1f', pace: 1.06 },
      { number: 9, name: 'D. Solis', role: 'FWD', anchorX: 0.62, anchorY: 0.48, skin: '#c68c63', hair: '#1f1713', pace: 1.04 },
    ],
  },
  away: {
    id: 'away',
    name: 'SLATE',
    fullName: 'Slate Royal',
    short: 'SLT',
    attackDir: -1, // attacks left goal
    primary: '#3ec2cc',
    secondary: '#1d2d35',
    trim: '#e4fbfd',
    shorts: '#1a262d',
    gkPrimary: '#b8e04b',
    gkSecondary: '#263814',
    crestBg: '#1d2d35',
    crestAccent: '#3ec2cc',
    crowdColors: ['#3ec2cc', '#88e3ea', '#203640', '#eef8f9', '#2b9aa3'],
    roster: [
      { number: 1, name: 'N. Brank', role: 'GK', anchorX: 0.945, anchorY: 0.5, skin: '#eac5a8', hair: '#4a3525', pace: 0.95 },
      { number: 3, name: 'H. Vance', role: 'DEF', anchorX: 0.76, anchorY: 0.5, skin: '#dfae8c', hair: '#332419', pace: 0.97 },
      { number: 7, name: 'A. Demir', role: 'MID', anchorX: 0.57, anchorY: 0.66, skin: '#cfa07e', hair: '#1b1817', pace: 1.0 },
      { number: 10, name: 'K. Mercer', role: 'WNG', anchorX: 0.53, anchorY: 0.28, skin: '#9a6544', hair: '#161312', pace: 1.05 },
      { number: 8, name: 'L. Ndiaye', role: 'FWD', anchorX: 0.38, anchorY: 0.52, skin: '#6b3e26', hair: '#141212', pace: 1.03 },
    ],
  },
};

export const AD_BOARDS = [
  { label: 'STRIDELINE', bg: '#152530', fg: '#f2b749' },
  { label: 'SOLARIS TURF', bg: '#18362a', fg: '#b8f2a8' },
  { label: 'VELOX SPORT', bg: '#261e30', fg: '#7fe3ec' },
  { label: 'HARBOR BREW', bg: '#302315', fg: '#ffd479' },
  { label: 'MATCHDAY 90', bg: '#162c38', fg: '#eef6f8' },
];
