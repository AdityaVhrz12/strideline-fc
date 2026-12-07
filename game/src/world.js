// Core match simulation: 2.5D ball physics, stamina, passing, shooting, tackles, rules, and crowd energy.

import { MATCH, PITCH, PHYSICS, TEAMS } from './config.js';
import { createRng } from './random.js';
import {
  computePlayerAiIntent,
  findOpenPassTarget,
  getClosestOutfielders,
  getGoalCenter,
} from './ai.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function createSpectators(rng) {
  const fans = [];
  const addBand = (x0, x1, y0, y1, rows, cols, teamBias) => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5 + rng.range(-0.28, 0.28)) / cols;
        const v = (r + 0.5 + rng.range(-0.22, 0.22)) / rows;
        const isHome = teamBias === 'home' ? rng.chance(0.84) : teamBias === 'away' ? rng.chance(0.16) : u < 0.5 ? rng.chance(0.75) : rng.chance(0.25);
        const palette = isHome ? TEAMS.home.crowdColors : TEAMS.away.crowdColors;
        fans.push({
          x: x0 + u * (x1 - x0),
          y: y0 + v * (y1 - y0),
          team: isHome ? 'home' : 'away',
          color: rng.pick(palette),
          hatColor: rng.chance(0.32) ? '#f6f3e8' : '#263038',
          phase: rng.range(0, Math.PI * 2),
          speed: rng.range(3.2, 5.4),
          scarf: rng.chance(0.28),
          size: rng.range(3.1, 4.1),
        });
      }
    }
  };

  // Top grandstands (split left & right around center scoreboard)
  addBand(110, 415, 10, 62, 3, 24, 'home');
  addBand(865, 1170, 10, 62, 3, 24, 'away');
  // Bottom touchline terrace
  addBand(116, 1164, 654, 688, 2, 68, 'mixed');
  // Behind left goal (Home end)
  addBand(14, 60, 118, 608, 30, 3, 'home');
  // Behind right goal (Away end)
  addBand(1220, 1266, 118, 608, 30, 3, 'away');
  return fans;
}

function buildPlayers() {
  const list = [];
  let nextId = 1;
  for (const teamId of ['home', 'away']) {
    const team = TEAMS[teamId];
    for (const member of team.roster) {
      list.push({
        id: nextId++,
        team: teamId,
        number: member.number,
        name: member.name,
        role: member.role,
        anchorX: member.anchorX,
        anchorY: member.anchorY,
        skin: member.skin,
        hair: member.hair,
        pace: member.pace,
        radius: member.role === 'GK' ? PHYSICS.gkRadius : PHYSICS.playerRadius,
        x: PITCH.left + member.anchorX * PITCH.width,
        y: PITCH.top + member.anchorY * PITCH.height,
        vx: 0,
        vy: 0,
        facingX: team.attackDir,
        facingY: 0,
        stamina: 1,
        stridePhase: 0,
        tackleTimer: 0,
        tackleCooldown: 0,
        stealGrace: 0,
        aiHoldTimer: 0,
        diveTimer: 0,
        kickAnim: 0,
      });
    }
  }
  return list;
}

export function createWorld(seed = 1) {
  const rng = createRng(seed);
  const players = buildPlayers();
  const playersById = new Map(players.map((p) => [p.id, p]));
  const homeForward = players.find((p) => p.team === 'home' && p.role === 'FWD') || players[0];

  const world = {
    seed: Number(seed) || 1,
    rng,
    screen: 'title', // 'title' | 'play' | 'paused' | 'fulltime'
    phase: 'kickoff', // 'kickoff' | 'live' | 'goal' | 'halftime' | 'setpiece' | 'fulltime'
    phaseTimer: 0,
    kickoffTeam: 'home',
    half: 1,
    clockSeconds: 0,
    matchMinutes: 0,
    score: { home: 0, away: 0 },
    goalLog: [],
    stats: {
      possessionTicks: { home: 1, away: 1 },
      shots: { home: 0, away: 0 },
      shotsOnTarget: { home: 0, away: 0 },
      passes: { home: 0, away: 0 },
      tackles: { home: 0, away: 0 },
    },
    players,
    playersById,
    activeHomeId: homeForward.id,
    ballOwnerId: null,
    lastTouchTeam: 'home',
    lastTouchPlayerId: homeForward.id,
    possessionTeam: 'home',
    tacticPressTimer: 0,
    tacticRunTimer: 0,
    tacticRunPlayerId: null,
    aimPreviewTargetId: null,
    activeChargeType: null, // 'pass' | 'shoot' | null
    activeChargeValue: 0,
    banner: null, // { title, subtitle, accent, timer, maxTimer }
    setPiece: null, // { type, team, x, y, takerId }
    ball: {
      x: PITCH.centerX,
      y: PITCH.centerY,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spinZ: 0, // curve spin around vertical axis
      rollAngle: 0,
      rollAxisX: 1,
      rollAxisY: 0,
      trail: [],
      inNet: null, // 'left' | 'right' | null
      lastShotBy: null,
    },
    netRipple: {
      left: { intensity: 0, impactY: PITCH.centerY, phase: 0 },
      right: { intensity: 0, impactY: PITCH.centerY, phase: 0 },
    },
    crowd: {
      fans: createSpectators(rng),
      excitement: 0.16,
      cheerTeam: null,
      waveTime: 0,
    },
    cameraShake: 0,
    particles: [],
    animTime: 0,
  };

  resetFormationForKickoff(world, 'home', true);
  return world;
}

export function resetFormationForKickoff(world, kickoffTeam, silent = false) {
  world.kickoffTeam = kickoffTeam;
  world.ballOwnerId = null;
  world.possessionTeam = kickoffTeam;
  world.tacticPressTimer = 0;
  world.tacticRunTimer = 0;
  world.tacticRunPlayerId = null;
  world.setPiece = null;

  world.ball.x = PITCH.centerX;
  world.ball.y = PITCH.centerY;
  world.ball.z = 0;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.spinZ = 0;
  world.ball.trail = [];
  world.ball.inNet = null;
  world.ball.lastShotBy = null;

  for (const p of world.players) {
    const isHome = p.team === 'home';
    // Keep players on their own half for kickoff
    let kx = PITCH.left + p.anchorX * PITCH.width;
    let ky = PITCH.top + p.anchorY * PITCH.height;
    if (isHome) {
      kx = Math.min(kx, PITCH.centerX - 38);
    } else {
      kx = Math.max(kx, PITCH.centerX + 38);
    }
    if (p.role === 'FWD' && p.team === kickoffTeam) {
      kx = PITCH.centerX - TEAMS[p.team].attackDir * 22;
      ky = PITCH.centerY;
    }
    p.x = kx;
    p.y = ky;
    p.vx = 0;
    p.vy = 0;
    p.facingX = TEAMS[p.team].attackDir;
    p.facingY = 0;
    p.tackleTimer = 0;
    p.tackleCooldown = 0;
    p.stealGrace = 0;
    p.aiHoldTimer = 0;
    p.diveTimer = 0;
    p.kickAnim = 0;
    if (silent) p.stamina = 1;
  }

  const homeFwd = world.players.find((p) => p.team === 'home' && p.role === 'FWD');
  if (homeFwd) world.activeHomeId = homeFwd.id;

  world.phase = 'kickoff';
  world.phaseTimer = MATCH.kickoffHoldSeconds;
}

export function startNewMatch(world, seedOverride = null) {
  const fresh = createWorld(seedOverride !== null ? seedOverride : world.seed);
  Object.assign(world, fresh);
  world.screen = 'play';
  world.phase = 'kickoff';
  world.phaseTimer = 0.45;
  setBanner(world, 'KICK OFF', `${TEAMS.home.fullName} vs ${TEAMS.away.fullName}`, TEAMS.home.primary, 1.5);
}

export function setBanner(world, title, subtitle, accent, duration = 1.8) {
  world.banner = {
    title,
    subtitle,
    accent,
    timer: duration,
    maxTimer: duration,
  };
}

function spawnParticles(world, x, y, count, color, speedMin, speedMax, lifeMin, lifeMax, sizeMin = 2, sizeMax = 4.5, upward = false) {
  for (let i = 0; i < count; i++) {
    const angle = world.rng.range(0, Math.PI * 2);
    const speed = world.rng.range(speedMin, speedMax);
    world.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (upward ? world.rng.range(30, 90) : 0),
      life: world.rng.range(lifeMin, lifeMax),
      maxLife: lifeMax,
      size: world.rng.range(sizeMin, sizeMax),
      color,
      gravity: upward ? 160 : 0,
    });
  }
}

export function selectBestHomeDefender(world) {
  const candidates = getClosestOutfielders(world, 'home', 2);
  if (candidates.length === 0) return;
  if (candidates[0].id === world.activeHomeId && candidates.length > 1) {
    world.activeHomeId = candidates[1].id;
  } else {
    world.activeHomeId = candidates[0].id;
  }
}

function releaseBallKick(world, player, dirX, dirY, speed, loftVz, spinZ, isShot, audio) {
  const ball = world.ball;
  const len = Math.hypot(dirX, dirY) || 1;
  const nx = dirX / len;
  const ny = dirY / len;

  // Slight spread when stamina is critically low
  const fatigue = player.stamina < PHYSICS.staminaLowThreshold ? (PHYSICS.staminaLowThreshold - player.stamina) * 0.42 : 0;
  const spread = world.rng.range(-0.04 - fatigue, 0.04 + fatigue);
  const cos = Math.cos(spread);
  const sin = Math.sin(spread);
  const fx = nx * cos - ny * sin;
  const fy = nx * sin + ny * cos;

  world.ballOwnerId = null;
  player.stealGrace = 0.24;
  player.kickAnim = 0.24;
  player.aiHoldTimer = 0;
  player.facingX = fx;
  player.facingY = fy;

  ball.x = player.x + fx * (player.radius + PHYSICS.ballRadius + 2);
  ball.y = player.y + fy * (player.radius + PHYSICS.ballRadius + 2);
  ball.z = Math.max(ball.z, 1);
  ball.vx = fx * speed + player.vx * 0.18;
  ball.vy = fy * speed + player.vy * 0.18;
  ball.vz = loftVz;
  ball.spinZ = spinZ;
  ball.lastShotBy = isShot ? player.id : null;
  world.lastTouchTeam = player.team;
  world.lastTouchPlayerId = player.id;

  if (isShot) {
    world.stats.shots[player.team] += 1;
    // Check rough on-target projection
    const goal = getGoalCenter(player.team);
    if (Math.sign(fx) === TEAMS[player.team].attackDir && Math.abs(fx) > 0.1) {
      const t = (goal.x - ball.x) / (fx * speed);
      const projY = ball.y + fy * speed * t;
      if (Math.abs(projY - PITCH.centerY) <= PITCH.goalHalfH + 14) {
        world.stats.shotsOnTarget[player.team] += 1;
        world.crowd.excitement = Math.min(1, world.crowd.excitement + 0.34);
      }
    }
    spawnParticles(world, ball.x, ball.y, 7, '#d9f2cc', 35, 120, 0.18, 0.36, 2, 3.8);
    if (audio) audio.playKick(0.85);
  } else {
    world.stats.passes[player.team] += 1;
    spawnParticles(world, ball.x, ball.y, 4, '#cbe6be', 20, 70, 0.14, 0.28, 1.8, 3);
    if (audio) audio.playKick(0.4);
  }
}

function performPass(world, player, aimDirX, aimDirY, charge, preferAim, audio) {
  const target = findOpenPassTarget(world, player, aimDirX, aimDirY, preferAim);
  let dirX = aimDirX;
  let dirY = aimDirY;
  let speed = PHYSICS.passMinSpeed + charge * (PHYSICS.passMaxSpeed - PHYSICS.passMinSpeed);
  let loft = charge > 0.62 ? 125 + (charge - 0.62) * 190 : 28 + charge * 40;

  if (target) {
    // Lead the receiver smoothly based on velocity and pass charge
    const distToMate = Math.hypot(target.x - player.x, target.y - player.y);
    const travelTime = clamp(distToMate / speed, 0.12, 0.62);
    const leadScale = 0.55 + charge * 0.55;
    const lx = clamp(target.x + target.vx * travelTime * leadScale, PITCH.left + 20, PITCH.right - 20);
    const ly = clamp(target.y + target.vy * travelTime * leadScale, PITCH.top + 20, PITCH.bottom - 20);
    const dx = lx - player.x;
    const dy = ly - player.y;
    const len = Math.hypot(dx, dy) || 1;
    dirX = dx / len;
    dirY = dy / len;
    speed = clamp(distToMate * 1.48 + charge * 175, PHYSICS.passMinSpeed, PHYSICS.passMaxSpeed);
    if (player.team === 'home' && target.role !== 'GK') {
      // Smoothly switch control to the receiver on longer passes once ball leaves foot
      world.pendingHomeReceiverId = target.id;
    }
  }

  releaseBallKick(world, player, dirX, dirY, speed, loft, 0, false, audio);
}

function performShot(world, player, aimDirX, aimDirY, charge, audio) {
  const c = clamp(charge, 0.12, 1);
  const speed = PHYSICS.shotMinSpeed + c * (PHYSICS.shotMaxSpeed - PHYSICS.shotMinSpeed);
  // Higher charge lifts the strike clearly so the ball visibly rises into the upper net!
  const loft = 105 + c * 195;
  // Subtle curl based on cross-product with player movement
  const curl = clamp((player.vx * aimDirY - player.vy * aimDirX) * 0.008, -1.35, 1.35);
  releaseBallKick(world, player, aimDirX, aimDirY, speed, loft, curl, true, audio);
}

function attemptTackle(world, player, dirX, dirY, audio) {
  if (player.tackleCooldown > 0) return;
  const len = Math.hypot(dirX, dirY) || 1;
  const nx = dirX / len;
  const ny = dirY / len;
  player.tackleTimer = 0.24;
  player.tackleCooldown = PHYSICS.tackleCooldown;
  player.vx = nx * PHYSICS.tackleLungeSpeed;
  player.vy = ny * PHYSICS.tackleLungeSpeed;
  player.facingX = nx;
  player.facingY = ny;
  player.stamina = Math.max(0.05, player.stamina - 0.1);
  spawnParticles(world, player.x, player.y, 6, '#96c983', 25, 85, 0.2, 0.38, 2, 3.6);

  const carrier = world.ballOwnerId !== null ? world.playersById.get(world.ballOwnerId) : null;
  if (carrier && carrier.team !== player.team) {
    const d = Math.hypot(carrier.x - player.x, carrier.y - player.y);
    if (d <= PHYSICS.tackleRange + 8) {
      world.ballOwnerId = player.id;
      world.possessionTeam = player.team;
      world.lastTouchTeam = player.team;
      world.lastTouchPlayerId = player.id;
      carrier.stealGrace = 0.55;
      player.stealGrace = PHYSICS.stealGraceSeconds;
      world.stats.tackles[player.team] += 1;
      if (player.team === 'home') world.activeHomeId = player.id;
      if (audio) audio.playKick(0.32);
    }
  }
}

function applyPlayerMotion(world, player, moveX, moveY, sprint, dt) {
  const mag = Math.hypot(moveX, moveY);
  const nx = mag > 0.01 ? moveX / Math.max(1, mag) : 0;
  const ny = mag > 0.01 ? moveY / Math.max(1, mag) : 0;

  if (player.tackleTimer > 0) {
    player.tackleTimer = Math.max(0, player.tackleTimer - dt);
    player.vx *= Math.exp(-3.4 * dt);
    player.vy *= Math.exp(-3.4 * dt);
  } else {
    const isMoving = mag > 0.08;
    const canSprint = sprint && isMoving && player.stamina > 0.06;
    if (canSprint) {
      player.stamina = Math.max(0, player.stamina - PHYSICS.staminaDrainPerSec * dt);
    } else if (isMoving) {
      player.stamina = Math.min(1, player.stamina + PHYSICS.staminaRecoverJog * dt);
    } else {
      player.stamina = Math.min(1, player.stamina + PHYSICS.staminaRecoverIdle * dt);
    }

    const fatigueFactor = player.stamina < PHYSICS.staminaLowThreshold ? 0.84 + (player.stamina / PHYSICS.staminaLowThreshold) * 0.16 : 1;
    let maxSpeed = player.role === 'GK' ? PHYSICS.gkBaseSpeed : PHYSICS.playerBaseSpeed;
    if (canSprint) {
      maxSpeed = player.role === 'GK' ? PHYSICS.gkDiveSpeed : PHYSICS.playerSprintSpeed;
    }
    maxSpeed *= player.pace * fatigueFactor;
    if (world.ballOwnerId === player.id) {
      maxSpeed *= PHYSICS.playerDribbleFactor;
    }

    const targetVx = nx * maxSpeed;
    const targetVy = ny * maxSpeed;
    const blend = 1 - Math.exp(-PHYSICS.playerFriction * dt);
    player.vx += (targetVx - player.vx) * blend;
    player.vy += (targetVy - player.vy) * blend;

    if (isMoving) {
      player.facingX = nx;
      player.facingY = ny;
    }
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  // Keep players inside stadium playable apron
  const padX = player.role === 'GK' ? 4 : -6;
  player.x = clamp(player.x, PITCH.left + padX, PITCH.right - padX);
  player.y = clamp(player.y, PITCH.top - 6, PITCH.bottom + 6);

  const speed = Math.hypot(player.vx, player.vy);
  if (speed > 14) {
    player.stridePhase += speed * dt * 0.068;
    if (sprint && speed > 220 && world.rng.chance(0.28)) {
      spawnParticles(world, player.x - player.facingX * 8, player.y + 8, 1, 'rgba(180,224,158,0.65)', 8, 30, 0.18, 0.34, 1.8, 3.0);
    }
  }

  player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
  player.stealGrace = Math.max(0, player.stealGrace - dt);
  player.kickAnim = Math.max(0, player.kickAnim - dt);
}

function resolvePlayerCollisions(world) {
  const list = world.players;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius - 1;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d < minDist) {
        const push = (minDist - d) * 0.5;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

function triggerGoal(world, scoringTeam, goalSide, audio) {
  world.score[scoringTeam] += 1;
  world.phase = 'goal';
  world.phaseTimer = MATCH.goalPauseSeconds;
  world.ballOwnerId = null;
  world.ball.inNet = goalSide;

  // Determine scorer (own goal fallback if last touch was opponent)
  let scorer = world.playersById.get(world.lastTouchPlayerId);
  const isOwnGoal = !scorer || scorer.team !== scoringTeam;
  if (isOwnGoal) {
    scorer = world.players.find((p) => p.team === scoringTeam && p.role === 'FWD') || world.players[0];
  }
  const minute = Math.max(1, Math.min(90, Math.ceil(world.matchMinutes)));
  const entry = {
    team: scoringTeam,
    scorer: scorer.name,
    number: scorer.number,
    minute,
    ownGoal: isOwnGoal,
  };
  world.goalLog.push(entry);

  const teamInfo = TEAMS[scoringTeam];
  setBanner(
    world,
    'GOAL!',
    `${teamInfo.name}  •  ${entry.minute}' ${entry.scorer}`,
    teamInfo.primary,
    MATCH.goalPauseSeconds
  );

  // Net ripple + stadium crowd eruption + celebratory confetti
  world.netRipple[goalSide].intensity = 1;
  world.netRipple[goalSide].impactY = clamp(world.ball.y, PITCH.centerY - PITCH.goalHalfH, PITCH.centerY + PITCH.goalHalfH);
  world.crowd.excitement = 1;
  world.crowd.cheerTeam = scoringTeam;
  world.cameraShake = 7.5;

  const gx = goalSide === 'right' ? PITCH.right : PITCH.left;
  for (const col of teamInfo.crowdColors.slice(0, 3)) {
    spawnParticles(world, gx, world.ball.y, 16, col, 65, 220, 0.7, 1.45, 3, 6, true);
  }

  if (audio) {
    audio.playWhistle('goal');
    audio.playCrowdSwell(1.0);
  }
}

function triggerSetPiece(world, type, team, x, y, audio) {
  world.phase = 'setpiece';
  world.phaseTimer = MATCH.setPiecePauseSeconds;
  world.ballOwnerId = null;
  world.possessionTeam = team;
  world.ball.x = x;
  world.ball.y = y;
  world.ball.z = 0;
  world.ball.vx = 0;
  world.ball.vy = 0;
  world.ball.vz = 0;
  world.ball.spinZ = 0;
  world.ball.trail = [];

  let taker;
  if (type === 'GOALKICK') {
    taker = world.players.find((p) => p.team === team && p.role === 'GK');
  } else {
    taker = getClosestOutfielders(world, team, 1)[0];
  }
  if (taker) {
    taker.x = clamp(x + (x < PITCH.centerX ? 12 : -12), PITCH.left + 10, PITCH.right - 10);
    taker.y = clamp(y + (y < PITCH.centerY ? 10 : -10), PITCH.top + 10, PITCH.bottom - 10);
    taker.vx = 0;
    taker.vy = 0;
    if (team === 'home' && taker.role !== 'GK') {
      world.activeHomeId = taker.id;
    }
  }

  world.setPiece = {
    type,
    team,
    x,
    y,
    takerId: taker ? taker.id : null,
  };
  const label = type === 'THROW' ? 'THROW-IN' : type === 'CORNER' ? 'CORNER KICK' : 'GOAL KICK';
  setBanner(world, label, TEAMS[team].name, TEAMS[team].primary, 0.95);
  if (audio) audio.playWhistle('short');
}

function stepBallPhysics(world, dt, audio) {
  const ball = world.ball;
  const owner = world.ballOwnerId !== null ? world.playersById.get(world.ballOwnerId) : null;

  if (owner) {
    // Ball sits crisply at the dribbler's leading boot
    const lead = owner.radius + PHYSICS.ballRadius + 1.5;
    const bob = Math.sin(owner.stridePhase * 2) * 1.6;
    const targetX = owner.x + owner.facingX * (lead + bob);
    const targetY = owner.y + owner.facingY * (lead + bob);
    ball.x += (targetX - ball.x) * Math.min(1, dt * 24);
    ball.y += (targetY - ball.y) * Math.min(1, dt * 24);
    ball.z = Math.max(0, ball.z - dt * 60);
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.vz = 0;
    ball.spinZ = 0;
    const spd = Math.hypot(owner.vx, owner.vy);
    ball.rollAngle += spd * dt * 0.14;
    if (spd > 5) {
      ball.rollAxisX = owner.vx / spd;
      ball.rollAxisY = owner.vy / spd;
    }
    if (ball.trail.length > 0) ball.trail.shift();
    return;
  }

  // Free flight / rolling physics in 2.5D
  const inAir = ball.z > 0.5 || ball.vz > 1;
  const drag = ball.inNet ? PHYSICS.ballNetDrag : inAir ? PHYSICS.ballAirDrag : PHYSICS.ballGroundDrag;
  const damp = Math.exp(-drag * dt);

  // Subtle Magnus curve while moving fast
  if (Math.abs(ball.spinZ) > 0.01) {
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 80) {
      const perpX = -ball.vy / speed;
      const perpY = ball.vx / speed;
      ball.vx += perpX * ball.spinZ * speed * PHYSICS.ballMagnusFactor * dt;
      ball.vy += perpY * ball.spinZ * speed * PHYSICS.ballMagnusFactor * dt;
    }
    ball.spinZ *= Math.exp(-1.4 * dt);
  }

  ball.vx *= damp;
  ball.vy *= damp;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Vertical motion (loft & bounce)
  if (inAir) {
    ball.vz -= PHYSICS.ballGravity * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 48) {
        ball.vz = -ball.vz * PHYSICS.ballBounceRestitution;
        spawnParticles(world, ball.x, ball.y, 3, 'rgba(195,232,174,0.7)', 15, 50, 0.12, 0.25, 1.5, 2.5);
      } else {
        ball.vz = 0;
      }
    }
  }

  const speed = Math.hypot(ball.vx, ball.vy);
  ball.rollAngle += speed * dt * 0.13;
  if (speed > 8) {
    ball.rollAxisX = ball.vx / speed;
    ball.rollAxisY = ball.vy / speed;
  }

  // Record crisp motion ribbon when ball travels at speed
  if (speed > 215 || ball.z > 10) {
    ball.trail.push({ x: ball.x, y: ball.y, z: ball.z, speed });
    if (ball.trail.length > 14) ball.trail.shift();
  } else if (ball.trail.length > 0) {
    ball.trail.shift();
  }

  // Goalpost & crossbar collisions
  const goalTop = PITCH.centerY - PITCH.goalHalfH;
  const goalBot = PITCH.centerY + PITCH.goalHalfH;
  const posts = [
    { x: PITCH.left, y: goalTop },
    { x: PITCH.left, y: goalBot },
    { x: PITCH.right, y: goalTop },
    { x: PITCH.right, y: goalBot },
  ];
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const minDist = PHYSICS.ballRadius + PITCH.postRadius;
    const d = Math.hypot(dx, dy);
    if (d > 0.001 && d < minDist && ball.z <= PITCH.crossbarZ + 6) {
      const nx = dx / d;
      const ny = dy / d;
      ball.x = post.x + nx * minDist;
      ball.y = post.y + ny * minDist;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= (1 + PHYSICS.ballPostRestitution) * vn * nx;
        ball.vy -= (1 + PHYSICS.ballPostRestitution) * vn * ny;
        world.cameraShake = 4.5;
        world.crowd.excitement = Math.min(1, world.crowd.excitement + 0.45);
        spawnParticles(world, post.x, post.y, 10, '#fff7dc', 45, 160, 0.2, 0.45, 2, 3.8);
        if (audio) audio.playPostClang();
      }
    }
  }

  // If already in the goal net (during goal celebration), contain inside net mesh
  if (ball.inNet === 'left') {
    ball.x = clamp(ball.x, PITCH.left - PITCH.goalDepth + PHYSICS.ballRadius, PITCH.left - 3);
    ball.y = clamp(ball.y, goalTop + PHYSICS.ballRadius, goalBot - PHYSICS.ballRadius);
    return;
  }
  if (ball.inNet === 'right') {
    ball.x = clamp(ball.x, PITCH.right + 3, PITCH.right + PITCH.goalDepth - PHYSICS.ballRadius);
    ball.y = clamp(ball.y, goalTop + PHYSICS.ballRadius, goalBot - PHYSICS.ballRadius);
    return;
  }

  if (world.phase !== 'live') return;

  // Goal line & crossbar check
  const insideMouthY = ball.y > goalTop + 2 && ball.y < goalBot - 2;
  if (insideMouthY && ball.x < PITCH.left - PHYSICS.ballRadius * 0.65) {
    if (ball.z <= PITCH.crossbarZ) {
      triggerGoal(world, 'away', 'left', audio);
      return;
    }
    if (ball.z <= PITCH.crossbarZ + 9 && ball.vx < 0) {
      ball.vx = -ball.vx * 0.55;
      ball.vz = Math.abs(ball.vz) * 0.5 + 80;
      ball.x = PITCH.left + PHYSICS.ballRadius;
      world.cameraShake = 4.5;
      if (audio) audio.playPostClang();
      return;
    }
  }
  if (insideMouthY && ball.x > PITCH.right + PHYSICS.ballRadius * 0.65) {
    if (ball.z <= PITCH.crossbarZ) {
      triggerGoal(world, 'home', 'right', audio);
      return;
    }
    if (ball.z <= PITCH.crossbarZ + 9 && ball.vx > 0) {
      ball.vx = -ball.vx * 0.55;
      ball.vz = Math.abs(ball.vz) * 0.5 + 80;
      ball.x = PITCH.right - PHYSICS.ballRadius;
      world.cameraShake = 4.5;
      if (audio) audio.playPostClang();
      return;
    }
  }

  // Out-of-bounds: touchlines (Throw-in) and endlines (Corner or Goal Kick)
  const otherTeam = world.lastTouchTeam === 'home' ? 'away' : 'home';
  if (ball.y < PITCH.top - PHYSICS.ballRadius) {
    triggerSetPiece(world, 'THROW', otherTeam, clamp(ball.x, PITCH.left + 32, PITCH.right - 32), PITCH.top + 4, audio);
    return;
  }
  if (ball.y > PITCH.bottom + PHYSICS.ballRadius) {
    triggerSetPiece(world, 'THROW', otherTeam, clamp(ball.x, PITCH.left + 32, PITCH.right - 32), PITCH.bottom - 4, audio);
    return;
  }
  if (ball.x < PITCH.left - PHYSICS.ballRadius) {
    // Left endline (Home defends left)
    if (world.lastTouchTeam === 'home') {
      const cy = ball.y < PITCH.centerY ? PITCH.top + 8 : PITCH.bottom - 8;
      triggerSetPiece(world, 'CORNER', 'away', PITCH.left + 8, cy, audio);
    } else {
      triggerSetPiece(world, 'GOALKICK', 'home', PITCH.left + PITCH.sixYardW - 8, PITCH.centerY, audio);
    }
    return;
  }
  if (ball.x > PITCH.right + PHYSICS.ballRadius) {
    // Right endline (Away defends right)
    if (world.lastTouchTeam === 'away') {
      const cy = ball.y < PITCH.centerY ? PITCH.top + 8 : PITCH.bottom - 8;
      triggerSetPiece(world, 'CORNER', 'home', PITCH.right - 8, cy, audio);
    } else {
      triggerSetPiece(world, 'GOALKICK', 'away', PITCH.right - PITCH.sixYardW + 8, PITCH.centerY, audio);
    }
    return;
  }

  // Ball pickup, interception & goalkeeper parry/catch
  for (const p of world.players) {
    if (p.stealGrace > 0) continue;
    const reach = p.radius + PHYSICS.ballRadius + (p.role === 'GK' ? 7 : 3);
    const d = Math.hypot(ball.x - p.x, ball.y - p.y);
    const maxHeight = p.role === 'GK' ? PITCH.crossbarZ + 2 : PHYSICS.ballCaptureHeight;
    if (d <= reach && ball.z <= maxHeight) {
      // High-speed shot hitting goalkeeper can be parried or caught
      if (p.role === 'GK' && speed > 440 && ball.lastShotBy !== p.id) {
        const catchChance = ball.z < 28 ? 0.56 : 0.34;
        if (!world.rng.chance(catchChance)) {
          // Dramatic parry away from goal
          const parryDirX = TEAMS[p.team].attackDir;
          const parryDirY = ball.y < PITCH.centerY ? -0.75 : 0.75;
          const plen = Math.hypot(parryDirX, parryDirY) || 1;
          ball.vx = (parryDirX / plen) * 260;
          ball.vy = (parryDirY / plen) * 260;
          ball.vz = 95;
          p.stealGrace = 0.25;
          world.lastTouchTeam = p.team;
          world.lastTouchPlayerId = p.id;
          world.crowd.excitement = Math.min(1, world.crowd.excitement + 0.35);
          spawnParticles(world, ball.x, ball.y, 8, '#ffffff', 40, 125, 0.18, 0.35, 2, 3.6);
          if (audio) audio.playKick(0.6);
          return;
        }
      }

      world.ballOwnerId = p.id;
      world.possessionTeam = p.team;
      world.lastTouchTeam = p.team;
      world.lastTouchPlayerId = p.id;
      p.stealGrace = PHYSICS.stealGraceSeconds;
      p.aiHoldTimer = 0;
      ball.lastShotBy = null;
      if (p.team === 'home' && p.role !== 'GK') {
        world.activeHomeId = p.id;
      }
      world.pendingHomeReceiverId = null;
      return;
    }
  }
}

export function stepWorld(world, dt, controls, audio = null) {
  world.animTime += dt;
  world.cameraShake = Math.max(0, world.cameraShake - dt * 18);

  // Decay net ripples
  for (const side of ['left', 'right']) {
    const net = world.netRipple[side];
    if (net.intensity > 0.001) {
      net.phase += dt * 18;
      net.intensity = Math.max(0, net.intensity - dt * 0.55);
    }
  }

  // Update crowd energy and ambient wave
  world.crowd.waveTime += dt;
  const targetExcitement = world.phase === 'goal' ? 1.0 : world.phase === 'fulltime' ? 0.82 : 0.16;
  world.crowd.excitement += (targetExcitement - world.crowd.excitement) * Math.min(1, dt * 1.4);

  // Update particles
  for (let i = world.particles.length - 1; i >= 0; i--) {
    const pt = world.particles[i];
    pt.life -= dt;
    if (pt.life <= 0) {
      world.particles.splice(i, 1);
      continue;
    }
    pt.vy += pt.gravity * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
  }

  // Update banner timer
  if (world.banner) {
    world.banner.timer -= dt;
    if (world.banner.timer <= 0) world.banner = null;
  }

  if (world.screen === 'paused') return;

  // Fulltime celebration idle motion
  if (world.phase === 'fulltime') {
    stepBallPhysics(world, dt, null);
    return;
  }

  // Handle brief phase pauses (kickoff, goal celebration, halftime, set-piece)
  if (world.phase === 'goal') {
    stepBallPhysics(world, dt, null);
    // Players jog lightly in celebration
    for (const p of world.players) {
      if (p.team === world.crowd.cheerTeam) {
        p.stridePhase += dt * 12;
      }
    }
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) {
      const nextKickoff = world.crowd.cheerTeam === 'home' ? 'away' : 'home';
      resetFormationForKickoff(world, nextKickoff, false);
    }
    return;
  }

  if (world.phase === 'halftime') {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) {
      world.half = 2;
      resetFormationForKickoff(world, 'away', false);
      setBanner(world, 'SECOND HALF', '45 MINUTES TO PLAY', '#7fe3ec', 1.3);
      if (audio) audio.playWhistle('short');
    }
    return;
  }

  if (world.phase === 'kickoff') {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0) {
      world.phase = 'live';
      const kicker = world.players.find((p) => p.team === world.kickoffTeam && p.role === 'FWD');
      if (kicker) {
        world.ballOwnerId = kicker.id;
        world.possessionTeam = kicker.team;
        if (kicker.team === 'home') world.activeHomeId = kicker.id;
      }
      if (audio) audio.playWhistle('short');
    }
    return;
  }

  if (world.phase === 'setpiece') {
    world.phaseTimer -= dt;
    if (world.phaseTimer <= 0 && world.setPiece) {
      const sp = world.setPiece;
      const taker = world.playersById.get(sp.takerId);
      world.phase = 'live';
      world.setPiece = null;
      if (taker) {
        world.ballOwnerId = taker.id;
        const aimX = PITCH.centerX - taker.x;
        const aimY = PITCH.centerY - taker.y;
        const len = Math.hypot(aimX, aimY) || 1;
        const power = sp.type === 'CORNER' ? 0.72 : sp.type === 'GOALKICK' ? 0.78 : 0.44;
        performPass(world, taker, aimX / len, aimY / len, power, false, audio);
      }
    }
    return;
  }

  // Live play clock (skip advancing match clock during title background preview)
  if (world.screen === 'play') {
    world.clockSeconds += dt;
    world.matchMinutes = world.clockSeconds / MATCH.realSecondsPerMatchMinute;
    if (world.half === 1 && world.matchMinutes >= MATCH.halfMinutes) {
      world.matchMinutes = MATCH.halfMinutes;
      world.phase = 'halftime';
      world.phaseTimer = MATCH.halftimePauseSeconds;
      setBanner(world, 'HALF TIME', `${TEAMS.home.short} ${world.score.home} - ${world.score.away} ${TEAMS.away.short}`, '#eef6f8', MATCH.halftimePauseSeconds);
      if (audio) audio.playWhistle('short');
      return;
    }
    if (world.matchMinutes >= MATCH.fullMinutes) {
      world.matchMinutes = MATCH.fullMinutes;
      world.phase = 'fulltime';
      world.screen = 'fulltime';
      world.ballOwnerId = null;
      world.crowd.excitement = 0.92;
      world.crowd.cheerTeam = world.score.home >= world.score.away ? 'home' : 'away';
      if (audio) {
        audio.playWhistle('fulltime');
        audio.playCrowdSwell(0.95);
      }
      return;
    }
  }

  // Track possession ticks
  if (world.possessionTeam === 'home') world.stats.possessionTicks.home += 1;
  else world.stats.possessionTicks.away += 1;

  // Decay tactical commands
  world.tacticPressTimer = Math.max(0, world.tacticPressTimer - dt);
  world.tacticRunTimer = Math.max(0, world.tacticRunTimer - dt);
  if (world.tacticRunTimer <= 0) world.tacticRunPlayerId = null;

  // Handle human/autopilot tactical buttons
  if (controls.switchJustPressed && world.ballOwnerId !== world.activeHomeId) {
    selectBestHomeDefender(world);
  }
  if (controls.tacticJustPressed) {
    if (world.possessionTeam === 'home') {
      const runners = world.players.filter((p) => p.team === 'home' && p.role !== 'GK' && p.id !== world.activeHomeId);
      const best = runners.sort((a, b) => b.x - a.x)[0];
      if (best) {
        world.tacticRunPlayerId = best.id;
        world.tacticRunTimer = 2.8;
      }
    } else {
      world.tacticPressTimer = 2.6;
    }
  }

  // Update active player charge indicators & pass-lane preview
  const activePlayer = world.playersById.get(world.activeHomeId);
  world.aimPreviewTargetId = null;
  world.activeChargeType = null;
  world.activeChargeValue = 0;

  if (activePlayer) {
    let aimDirX = activePlayer.facingX;
    let aimDirY = activePlayer.facingY;
    if (controls.hasMouseAim) {
      const dx = controls.aimX - activePlayer.x;
      const dy = controls.aimY - activePlayer.y;
      const d = Math.hypot(dx, dy);
      if (d > 8) {
        aimDirX = dx / d;
        aimDirY = dy / d;
      }
    } else if (Math.hypot(controls.moveX, controls.moveY) > 0.1) {
      const d = Math.hypot(controls.moveX, controls.moveY);
      aimDirX = controls.moveX / d;
      aimDirY = controls.moveY / d;
    }

    if (world.ballOwnerId === activePlayer.id) {
      const preview = findOpenPassTarget(world, activePlayer, aimDirX, aimDirY, true);
      world.aimPreviewTargetId = preview ? preview.id : null;
      if (controls.shootHolding) {
        world.activeChargeType = 'shoot';
        world.activeChargeValue = controls.shootCharge;
      } else if (controls.passHolding) {
        world.activeChargeType = 'pass';
        world.activeChargeValue = controls.passCharge;
      }
    }

    // Apply human / autopilot actions for active home player
    applyPlayerMotion(world, activePlayer, controls.moveX, controls.moveY, controls.sprint, dt);
    if (world.ballOwnerId === activePlayer.id) {
      if (controls.shootJustReleased) {
        performShot(world, activePlayer, aimDirX, aimDirY, controls.shootCharge, audio);
      } else if (controls.passJustReleased) {
        performPass(world, activePlayer, aimDirX, aimDirY, controls.passCharge, true, audio);
      }
    } else if (controls.passJustReleased || controls.shootJustReleased) {
      const carrier = world.ballOwnerId !== null ? world.playersById.get(world.ballOwnerId) : null;
      if (carrier && carrier.team !== 'home' && Math.hypot(carrier.x - activePlayer.x, carrier.y - activePlayer.y) < 74) {
        const dx = carrier.x - activePlayer.x;
        const dy = carrier.y - activePlayer.y;
        attemptTackle(world, activePlayer, dx, dy, audio);
      } else if (controls.passJustReleased) {
        selectBestHomeDefender(world);
      }
    }
  }

  // Update every other player via tactical AI
  for (const player of world.players) {
    if (player.id === world.activeHomeId) continue;
    const intent = computePlayerAiIntent(world, player, dt);
    applyPlayerMotion(world, player, intent.moveX, intent.moveY, intent.sprint, dt);
    if (world.ballOwnerId === player.id) {
      if (intent.shoot) {
        performShot(world, player, intent.aimX, intent.aimY, intent.shootPower, audio);
      } else if (intent.pass) {
        performPass(world, player, intent.aimX, intent.aimY, intent.passPower, false, audio);
      }
    } else if (intent.tackle) {
      attemptTackle(world, player, intent.moveX, intent.moveY, audio);
    }
  }

  // Body separation & loose-ball auto-switch for home
  resolvePlayerCollisions(world);

  // Subtle shoulder-to-shoulder dispossession if defender runs cleanly into carrier
  if (world.ballOwnerId !== null) {
    const carrier = world.playersById.get(world.ballOwnerId);
    if (carrier && carrier.stealGrace <= 0) {
      for (const opp of world.players) {
        if (opp.team === carrier.team || opp.stealGrace > 0) continue;
        const d = Math.hypot(opp.x - carrier.x, opp.y - carrier.y);
        if (d < carrier.radius + opp.radius + 1) {
          const oppFaster = Math.hypot(opp.vx, opp.vy) > Math.hypot(carrier.vx, carrier.vy) * 0.92;
          if (oppFaster && world.rng.chance(0.08)) {
            world.ballOwnerId = opp.id;
            world.possessionTeam = opp.team;
            world.lastTouchTeam = opp.team;
            world.lastTouchPlayerId = opp.id;
            carrier.stealGrace = 0.45;
            opp.stealGrace = PHYSICS.stealGraceSeconds;
            world.stats.tackles[opp.team] += 1;
            if (opp.team === 'home' && opp.role !== 'GK') world.activeHomeId = opp.id;
            if (audio) audio.playKick(0.25);
            break;
          }
        }
      }
    }
  }

  // Auto-switch to receiver when a home pass approaches them
  if (world.pendingHomeReceiverId && world.ballOwnerId === null) {
    const rec = world.playersById.get(world.pendingHomeReceiverId);
    if (rec && Math.hypot(world.ball.x - rec.x, world.ball.y - rec.y) < 110) {
      world.activeHomeId = rec.id;
      world.pendingHomeReceiverId = null;
    }
  }

  stepBallPhysics(world, dt, audio);
}
