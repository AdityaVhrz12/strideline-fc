// Tactical formation AI, goalkeeper positioning, off-ball runs, and staging autopilot.

import { PITCH, PHYSICS, TEAMS } from './config.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(bx - ax, by - ay);
}

export function getGoalCenter(teamId) {
  // Goal that `teamId` attacks
  const attackDir = TEAMS[teamId].attackDir;
  return {
    x: attackDir > 0 ? PITCH.right : PITCH.left,
    y: PITCH.centerY,
  };
}

export function getOwnGoalCenter(teamId) {
  const attackDir = TEAMS[teamId].attackDir;
  return {
    x: attackDir > 0 ? PITCH.left : PITCH.right,
    y: PITCH.centerY,
  };
}

export function findOpenPassTarget(world, passer, aimDirX, aimDirY, preferAim = false) {
  const teammates = world.players.filter((p) => p.team === passer.team && p.id !== passer.id);
  const attackDir = TEAMS[passer.team].attackDir;
  let best = null;
  let bestScore = -Infinity;

  for (const mate of teammates) {
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const d = Math.hypot(dx, dy);
    if (d < 36 || d > 560) continue;

    const nx = dx / d;
    const ny = dy / d;
    const align = nx * aimDirX + ny * aimDirY;
    if (preferAim && align < 0.25) continue;

    // Penalize passing lane blocked by opponents
    let lanePenalty = 0;
    for (const opp of world.players) {
      if (opp.team === passer.team) continue;
      const ox = opp.x - passer.x;
      const oy = opp.y - passer.y;
      const proj = ox * nx + oy * ny;
      if (proj > 16 && proj < d - 12) {
        const perp = Math.abs(ox * -ny + oy * nx);
        if (perp < 34) lanePenalty += (34 - perp) * 0.045;
      }
    }

    const forwardBonus = (dx * attackDir) / 260;
    const distIdeal = 1 - Math.abs(d - 200) / 360;
    const gkPenalty = mate.role === 'GK' ? -0.9 : 0;
    const runBonus = mate.id === world.tacticRunPlayerId ? 0.55 : 0;
    const score = (preferAim ? align * 2.5 : align * 0.65) + forwardBonus * 0.75 + distIdeal * 0.55 + runBonus + gkPenalty - lanePenalty;

    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

export function computeFormationSpot(world, player) {
  const ball = world.ball;
  const team = TEAMS[player.team];
  const attackDir = team.attackDir;
  const ballNormX = clamp((ball.x - PITCH.left) / PITCH.width, 0, 1);
  const ballNormY = clamp((ball.y - PITCH.top) / PITCH.height, 0, 1);
  const hasPossession = world.possessionTeam === player.team;

  if (player.role === 'GK') {
    const ownGoal = getOwnGoalCenter(player.team);
    const angle = Math.atan2(ball.y - ownGoal.y, ball.x - ownGoal.x);
    const radius = clamp(dist(ball.x, ball.y, ownGoal.x, ownGoal.y) * 0.16, 22, 54);
    const gx = ownGoal.x + Math.cos(angle) * radius;
    const gy = clamp(ownGoal.y + Math.sin(angle) * radius * 0.92, PITCH.centerY - PITCH.goalHalfH + 8, PITCH.centerY + PITCH.goalHalfH - 8);
    return { x: gx, y: gy };
  }

  // Shift whole formation fluidly with ball phase and possession
  const phaseShift = (ballNormX - 0.5) * 0.42 + (hasPossession ? 0.095 * attackDir : -0.065 * attackDir);
  let targetNormX = clamp(player.anchorX + phaseShift, 0.12, 0.88);
  let targetNormY = clamp(player.anchorY + (ballNormY - 0.5) * 0.34, 0.12, 0.88);

  // Encourage attacking runs into space behind the line
  if (hasPossession && (player.role === 'FWD' || player.role === 'WNG')) {
    targetNormX = clamp(targetNormX + 0.09 * attackDir, 0.1, 0.91);
  }
  if (player.id === world.tacticRunPlayerId && world.tacticRunTimer > 0) {
    targetNormX = clamp(ballNormX + 0.24 * attackDir, 0.09, 0.92);
    targetNormY = clamp(player.anchorY > 0.5 ? 0.72 : 0.28, 0.14, 0.86);
  }

  return {
    x: PITCH.left + targetNormX * PITCH.width,
    y: PITCH.top + targetNormY * PITCH.height,
  };
}

export function getClosestOutfielders(world, teamId, count = 1) {
  const bx = world.ball.x;
  const by = world.ball.y;
  const candidates = world.players
    .filter((p) => p.team === teamId && p.role !== 'GK')
    .map((p) => ({ p, d: dist(p.x, p.y, bx, by) }))
    .sort((a, b) => a.d - b.d);
  return candidates.slice(0, count).map((c) => c.p);
}

export function computePlayerAiIntent(world, player, dt) {
  const intent = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    pass: false,
    passPower: 0.45,
    shoot: false,
    shootPower: 0.65,
    tackle: false,
    aimX: player.facingX,
    aimY: player.facingY,
  };

  const ball = world.ball;
  const oppGoal = getGoalCenter(player.team);
  const ownGoal = getOwnGoalCenter(player.team);
  const attackDir = TEAMS[player.team].attackDir;
  const carrier = world.ballOwnerId !== null ? world.playersById.get(world.ballOwnerId) : null;

  // Goalkeeper logic
  if (player.role === 'GK') {
    if (world.ballOwnerId === player.id) {
      player.aiHoldTimer += dt;
      const target = findOpenPassTarget(world, player, attackDir, 0, false);
      if (target) {
        const dx = target.x - player.x;
        const dy = target.y - player.y;
        const len = Math.hypot(dx, dy) || 1;
        intent.aimX = dx / len;
        intent.aimY = dy / len;
      } else {
        intent.aimX = attackDir;
        intent.aimY = 0;
      }
      if (player.aiHoldTimer >= 0.52) {
        intent.pass = true;
        intent.passPower = 0.68;
      }
      return intent;
    }

    // Check if an opponent shot is hurtling toward our goal
    const movingTowardOwnGoal = (ball.vx * -attackDir) > 150 && dist(ball.x, ball.y, ownGoal.x, ownGoal.y) < 340;
    if (movingTowardOwnGoal && Math.abs(ball.vx) > 20) {
      const timeToLine = clamp((player.x - ball.x) / ball.vx, 0, 0.85);
      const interceptY = clamp(ball.y + ball.vy * timeToLine, PITCH.centerY - PITCH.goalHalfH + 6, PITCH.centerY + PITCH.goalHalfH - 6);
      const dy = interceptY - player.y;
      if (Math.abs(dy) > 4) {
        intent.moveY = Math.sign(dy);
        intent.sprint = Math.abs(dy) > 16;
      }
      const dx = (ownGoal.x + attackDir * 24) - player.x;
      if (Math.abs(dx) > 6) intent.moveX = Math.sign(dx) * 0.5;
      return intent;
    }

    // Sweep a loose ball inside the 6-yard box
    const ballInBox = Math.abs(ball.x - ownGoal.x) < PITCH.penaltyW * 0.72 && Math.abs(ball.y - PITCH.centerY) < PITCH.sixYardH * 0.68;
    if (world.ballOwnerId === null && ballInBox && ball.z < 24) {
      const dx = ball.x - player.x;
      const dy = ball.y - player.y;
      const d = Math.hypot(dx, dy) || 1;
      intent.moveX = dx / d;
      intent.moveY = dy / d;
      intent.sprint = true;
      return intent;
    }

    const spot = computeFormationSpot(world, player);
    const dx = spot.x - player.x;
    const dy = spot.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 4) {
      intent.moveX = dx / d;
      intent.moveY = dy / d;
    }
    return intent;
  }

  // Outfield player WITH the ball
  if (world.ballOwnerId === player.id) {
    player.aiHoldTimer += dt;
    const toGoalX = oppGoal.x - player.x;
    const toGoalY = oppGoal.y - player.y;
    const distToGoal = Math.hypot(toGoalX, toGoalY) || 1;

    // Check closest defender pressure
    let nearestOppDist = Infinity;
    let nearestOpp = null;
    for (const opp of world.players) {
      if (opp.team === player.team) continue;
      const d = dist(player.x, player.y, opp.x, opp.y);
      if (d < nearestOppDist) {
        nearestOppDist = d;
        nearestOpp = opp;
      }
    }

    // Shoot if in good striking range
    const inShootZone = distToGoal < 285 && Math.abs(player.y - PITCH.centerY) < 165;
    if (inShootZone && player.aiHoldTimer > 0.24) {
      const targetCorner = player.y < PITCH.centerY ? PITCH.centerY + 34 : PITCH.centerY - 34;
      const sx = oppGoal.x - player.x;
      const sy = targetCorner - player.y;
      const slen = Math.hypot(sx, sy) || 1;
      intent.aimX = sx / slen;
      intent.aimY = sy / slen;
      intent.shoot = true;
      intent.shootPower = clamp(0.45 + (distToGoal / 360) * 0.42, 0.45, 0.88);
      return intent;
    }

    // Pass if under pressure or a teammate is clearly ahead in space
    const underPressure = nearestOppDist < 68 && player.aiHoldTimer > 0.3;
    const openMate = findOpenPassTarget(world, player, toGoalX / distToGoal, toGoalY / distToGoal, false);
    const mateWayAhead = openMate && ((openMate.x - player.x) * attackDir > 75) && player.aiHoldTimer > 0.55;
    if ((underPressure || mateWayAhead) && openMate) {
      const leadX = openMate.x + openMate.vx * 0.24 - player.x;
      const leadY = openMate.y + openMate.vy * 0.24 - player.y;
      const len = Math.hypot(leadX, leadY) || 1;
      intent.aimX = leadX / len;
      intent.aimY = leadY / len;
      intent.pass = true;
      intent.passPower = clamp(len / 420, 0.34, 0.82);
      return intent;
    }

    // Dribble toward goal while sidestepping the closest defender
    let steerX = toGoalX / distToGoal;
    let steerY = toGoalY / distToGoal;
    if (nearestOpp && nearestOppDist < 95) {
      const awayX = player.x - nearestOpp.x;
      const awayY = player.y - nearestOpp.y;
      const alen = Math.hypot(awayX, awayY) || 1;
      steerX += (awayX / alen) * 0.55;
      steerY += (awayY / alen) * 0.55;
    }
    // Keep away from touchlines
    if (player.y < PITCH.top + 48) steerY += 0.65;
    if (player.y > PITCH.bottom - 48) steerY -= 0.65;

    const slen = Math.hypot(steerX, steerY) || 1;
    intent.moveX = steerX / slen;
    intent.moveY = steerY / slen;
    intent.aimX = intent.moveX;
    intent.aimY = intent.moveY;
    intent.sprint = player.stamina > 0.45 && nearestOppDist < 120;
    return intent;
  }

  // Outfield player WITHOUT the ball
  const pressCount = (player.team === 'home' && world.tacticPressTimer > 0) ? 2 : 1;
  const pressers = getClosestOutfielders(world, player.team, pressCount);
  const isPresser = pressers.some((p) => p.id === player.id);

  // Only press when defending or chasing a loose ball
  const shouldChaseBall = isPresser && (world.possessionTeam !== player.team || world.ballOwnerId === null);
  if (shouldChaseBall) {
    const predictT = world.ballOwnerId === null ? 0.16 : 0.08;
    const tx = clamp(ball.x + ball.vx * predictT, PITCH.left + 14, PITCH.right - 14);
    const ty = clamp(ball.y + ball.vy * predictT, PITCH.top + 14, PITCH.bottom - 14);
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy) || 1;
    intent.moveX = dx / d;
    intent.moveY = dy / d;
    intent.sprint = d > 42 && player.stamina > 0.28;
    if (carrier && carrier.team !== player.team && d < PHYSICS.tackleRange * 0.92 && player.tackleCooldown <= 0) {
      intent.tackle = true;
    }
    return intent;
  }

  // Hold tactical formation shape / make support runs
  const spot = computeFormationSpot(world, player);
  const dx = spot.x - player.x;
  const dy = spot.y - player.y;
  const d = Math.hypot(dx, dy);
  if (d > 10) {
    intent.moveX = dx / d;
    intent.moveY = dy / d;
    const makingCalledRun = player.id === world.tacticRunPlayerId && world.tacticRunTimer > 0;
    intent.sprint = (makingCalledRun || d > 145) && player.stamina > 0.36;
  }
  return intent;
}

// Deterministic autopilot for the Home team used during ?shot= staging and title preview.
export function computeAutopilotControls(world, dt) {
  const active = world.playersById.get(world.activeHomeId);
  if (!active) {
    return {
      moveX: 0,
      moveY: 0,
      sprint: false,
      aimX: PITCH.right,
      aimY: PITCH.centerY,
      hasMouseAim: false,
      passJustReleased: false,
      passCharge: 0,
      passHolding: false,
      shootJustReleased: false,
      shootCharge: 0,
      shootHolding: false,
      switchJustPressed: false,
      tacticJustPressed: false,
    };
  }

  const intent = computePlayerAiIntent(world, active, dt);
  const ball = world.ball;
  const ownBall = world.ballOwnerId === active.id;

  // Trigger occasional attacking runs when holding possession
  let tacticJustPressed = false;
  if (ownBall && world.tacticRunTimer <= 0 && world.clockSeconds > 4 && Math.floor(world.clockSeconds * 2) % 9 === 0) {
    tacticJustPressed = true;
  }

  // Switch defender if another teammate is much closer to the loose/opponent ball
  let switchJustPressed = false;
  if (!ownBall && world.possessionTeam !== 'home') {
    const closest = getClosestOutfielders(world, 'home', 1)[0];
    if (closest && closest.id !== active.id) {
      const dActive = dist(active.x, active.y, ball.x, ball.y);
      const dBest = dist(closest.x, closest.y, ball.x, ball.y);
      if (dBest + 45 < dActive) switchJustPressed = true;
    }
  }

  return {
    moveX: intent.moveX,
    moveY: intent.moveY,
    sprint: intent.sprint,
    aimX: active.x + intent.aimX * 160,
    aimY: active.y + intent.aimY * 160,
    hasMouseAim: true,
    passJustReleased: intent.pass || intent.tackle,
    passCharge: intent.passPower,
    passHolding: false,
    shootJustReleased: intent.shoot,
    shootCharge: intent.shootPower,
    shootHolding: false,
    switchJustPressed,
    tacticJustPressed,
  };
}
