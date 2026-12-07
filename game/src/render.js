// 2D Canvas renderer for Strideline FC: stadium, pitch markings, 2.5D goals, players, ball, HUD, and overlays.

import { AD_BOARDS, MATCH, PHYSICS, PITCH, TEAMS, VIEW } from './config.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function formatClock(matchMinutes, phase) {
  if (phase === 'fulltime') return '90:00';
  const totalSec = Math.floor(clamp(matchMinutes, 0, MATCH.fullMinutes) * 60);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getScreenButtons(world) {
  const buttons = [];
  // Persistent small audio & pause chips in top corners during play
  if (world.screen === 'play') {
    buttons.push({ id: 'pause', x: 1188, y: 18, w: 36, h: 32, label: 'II' });
    buttons.push({ id: 'mute', x: 1230, y: 18, w: 36, h: 32, label: 'SFX' });
  } else if (world.screen === 'title') {
    buttons.push({ id: 'start', x: VIEW.width * 0.5 - 126, y: 438, w: 252, h: 56, label: 'KICK OFF' });
    buttons.push({ id: 'mute', x: 1216, y: 18, w: 48, h: 32, label: 'SFX' });
  } else if (world.screen === 'paused') {
    buttons.push({ id: 'resume', x: VIEW.width * 0.5 - 120, y: 344, w: 240, h: 48, label: 'RESUME MATCH' });
    buttons.push({ id: 'restart', x: VIEW.width * 0.5 - 120, y: 406, w: 240, h: 44, label: 'RESTART MATCH' });
    buttons.push({ id: 'mute', x: VIEW.width * 0.5 - 120, y: 464, w: 240, h: 40, label: 'TOGGLE SOUND' });
  } else if (world.screen === 'fulltime') {
    buttons.push({ id: 'restart', x: VIEW.width * 0.5 - 178, y: 554, w: 196, h: 48, label: 'PLAY AGAIN' });
    buttons.push({ id: 'title', x: VIEW.width * 0.5 + 32, y: 554, w: 146, h: 48, label: 'TITLE' });
  }
  return buttons;
}

export function hitTestButton(world, x, y) {
  const buttons = getScreenButtons(world);
  for (const b of buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      return b.id;
    }
  }
  return null;
}

function drawStadiumBase(ctx, world) {
  // Deep stadium bowl backdrop
  ctx.fillStyle = '#0e171c';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Subtle concrete terrace tiers
  ctx.fillStyle = '#15222a';
  ctx.fillRect(102, 4, 322, 62);
  ctx.fillRect(856, 4, 322, 62);
  ctx.fillRect(104, 650, 1072, 42);
  ctx.fillRect(6, 106, 62, 514);
  ctx.fillRect(1212, 106, 62, 514);

  // Outer pitch apron (dark mowed border)
  ctx.fillStyle = '#1d4f32';
  roundRectPath(ctx, PITCH.left - 34, PITCH.top - 22, PITCH.width + 68, PITCH.height + 44, 12);
  ctx.fill();

  // Corner stadium floodlight glow pools
  const lightCorners = [
    [PITCH.left - 18, PITCH.top - 14],
    [PITCH.right + 18, PITCH.top - 14],
    [PITCH.left - 18, PITCH.bottom + 14],
    [PITCH.right + 18, PITCH.bottom + 14],
  ];
  for (const [lx, ly] of lightCorners) {
    const beam = ctx.createRadialGradient(lx, ly, 4, lx, ly, 165);
    beam.addColorStop(0, 'rgba(255, 248, 214, 0.14)');
    beam.addColorStop(1, 'rgba(255, 248, 214, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.arc(lx, ly, 165, 0, Math.PI * 2);
    ctx.fill();
  }

  // Advertising perimeter boards along top touchline
  const boardCount = AD_BOARDS.length * 2;
  const boardGap = 6;
  const totalW = PITCH.width;
  const boardW = (totalW - boardGap * (boardCount - 1)) / boardCount;
  ctx.font = '700 10px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < boardCount; i++) {
    const ad = AD_BOARDS[i % AD_BOARDS.length];
    const bx = PITCH.left + i * (boardW + boardGap);
    const by = 71;
    ctx.fillStyle = ad.bg;
    roundRectPath(ctx, bx, by, boardW, 16, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = ad.fg;
    ctx.fillText(ad.label, bx + boardW * 0.5, by + 8.5);
  }

  // Animated stadium crowd
  const t = world.crowd.waveTime;
  const exc = world.crowd.excitement;
  const cheer = world.crowd.cheerTeam;
  for (const fan of world.crowd.fans) {
    const teamBoost = cheer && fan.team === cheer ? 1.55 : 1.0;
    const bounce = Math.abs(Math.sin(t * fan.speed + fan.phase)) * (1.2 + exc * 4.4 * teamBoost);
    const fy = fan.y - bounce;
    ctx.fillStyle = fan.color;
    ctx.beginPath();
    ctx.arc(fan.x, fy, fan.size, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = fan.hatColor;
    ctx.beginPath();
    ctx.arc(fan.x, fy - fan.size * 0.55, fan.size * 0.52, 0, Math.PI * 2);
    ctx.fill();

    if (fan.scarf && exc > 0.35) {
      const wave = Math.sin(t * 11 + fan.phase) * 4.5;
      ctx.strokeStyle = fan.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(fan.x - 3, fy - 2);
      ctx.lineTo(fan.x + wave, fy - 6 - exc * 4);
      ctx.stroke();
    }
  }
}

function drawPitch(ctx, world) {
  // Alternating mowed turf stripes
  const stripeW = PITCH.width / PITCH.stripes;
  for (let i = 0; i < PITCH.stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f7f48' : '#297240';
    ctx.fillRect(PITCH.left + i * stripeW, PITCH.top, stripeW + 0.6, PITCH.height);
  }

  // Subtle floodlight vignette across the grass for depth
  const glow = ctx.createRadialGradient(
    PITCH.centerX, PITCH.centerY, 80,
    PITCH.centerX, PITCH.centerY, PITCH.width * 0.64
  );
  glow.addColorStop(0, 'rgba(255, 255, 232, 0.06)');
  glow.addColorStop(0.68, 'rgba(0, 0, 0, 0)');
  glow.addColorStop(1, 'rgba(6, 20, 12, 0.24)');
  ctx.fillStyle = glow;
  ctx.fillRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);

  // Crisp pitch lines
  ctx.strokeStyle = 'rgba(244, 251, 243, 0.92)';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'miter';

  // Outer boundary
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);

  // Halfway line & center circle
  ctx.beginPath();
  ctx.moveTo(PITCH.centerX, PITCH.top);
  ctx.lineTo(PITCH.centerX, PITCH.bottom);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(PITCH.centerX, PITCH.centerY, PITCH.centerCircleR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(244, 251, 243, 0.95)';
  ctx.beginPath();
  ctx.arc(PITCH.centerX, PITCH.centerY, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // Penalty boxes & 6-yard boxes
  const penTop = PITCH.centerY - PITCH.penaltyH * 0.5;
  const sixTop = PITCH.centerY - PITCH.sixYardH * 0.5;
  ctx.strokeRect(PITCH.left, penTop, PITCH.penaltyW, PITCH.penaltyH);
  ctx.strokeRect(PITCH.left, sixTop, PITCH.sixYardW, PITCH.sixYardH);
  ctx.strokeRect(PITCH.right - PITCH.penaltyW, penTop, PITCH.penaltyW, PITCH.penaltyH);
  ctx.strokeRect(PITCH.right - PITCH.sixYardW, sixTop, PITCH.sixYardW, PITCH.sixYardH);

  // Penalty spots
  const leftSpotX = PITCH.left + PITCH.penaltySpotDist;
  const rightSpotX = PITCH.right - PITCH.penaltySpotDist;
  ctx.beginPath();
  ctx.arc(leftSpotX, PITCH.centerY, 3.4, 0, Math.PI * 2);
  ctx.arc(rightSpotX, PITCH.centerY, 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Penalty arcs (D) outside the 18-yard line
  const arcHalfAngle = Math.acos((PITCH.penaltyW - PITCH.penaltySpotDist) / PITCH.penaltyArcR);
  ctx.beginPath();
  ctx.arc(leftSpotX, PITCH.centerY, PITCH.penaltyArcR, -arcHalfAngle, arcHalfAngle);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(rightSpotX, PITCH.centerY, PITCH.penaltyArcR, Math.PI - arcHalfAngle, Math.PI + arcHalfAngle);
  ctx.stroke();

  // Corner arcs
  const cr = PITCH.cornerArcR;
  ctx.beginPath();
  ctx.arc(PITCH.left, PITCH.top, cr, 0, Math.PI * 0.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.right, PITCH.top, cr, Math.PI * 0.5, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.right, PITCH.bottom, cr, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH.left, PITCH.bottom, cr, Math.PI * 1.5, Math.PI * 2);
  ctx.stroke();

  // Fluttering corner flags
  const corners = [
    [PITCH.left, PITCH.top, 1, 1],
    [PITCH.right, PITCH.top, -1, 1],
    [PITCH.right, PITCH.bottom, -1, -1],
    [PITCH.left, PITCH.bottom, 1, -1],
  ];
  for (const [cx, cy, sx] of corners) {
    const flutter = Math.sin(world.animTime * 6 + cx) * 2.5;
    ctx.strokeStyle = '#eef5ef';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - 13);
    ctx.stroke();
    ctx.fillStyle = '#f2b749';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx + sx * 10, cy - 10 + flutter * 0.4);
    ctx.lineTo(cx, cy - 6);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGoalBase(ctx, world, side) {
  const isLeft = side === 'left';
  const gx = isLeft ? PITCH.left - PITCH.goalDepth : PITCH.right;
  const top = PITCH.centerY - PITCH.goalHalfH;
  const h = PITCH.goalHalfH * 2;
  const w = PITCH.goalDepth;
  const ripple = world.netRipple[side];

  // Dark shaded interior turf inside goal
  ctx.fillStyle = 'rgba(10, 26, 17, 0.56)';
  ctx.fillRect(gx, top, w, h);

  // Goal net mesh with live impact ripple
  ctx.strokeStyle = 'rgba(232, 244, 240, 0.42)';
  ctx.lineWidth = 1;
  const cols = 6;
  const rows = 10;
  for (let c = 1; c < cols; c++) {
    const x0 = gx + (w * c) / cols;
    ctx.beginPath();
    for (let r = 0; r <= rows; r++) {
      const y = top + (h * r) / rows;
      const distY = Math.abs(y - ripple.impactY);
      const wave = ripple.intensity * Math.exp(-distY * 0.028) * Math.sin(ripple.phase - c * 0.7) * 6.5;
      const px = x0 + (isLeft ? -wave : wave);
      if (r === 0) ctx.moveTo(px, y);
      else ctx.lineTo(px, y);
    }
    ctx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    const y0 = top + (h * r) / rows;
    ctx.beginPath();
    for (let c = 0; c <= cols; c++) {
      const x = gx + (w * c) / cols;
      const edgeWeight = isLeft ? (1 - c / cols) : (c / cols);
      const distY = Math.abs(y0 - ripple.impactY);
      const wave = ripple.intensity * edgeWeight * Math.exp(-distY * 0.03) * Math.sin(ripple.phase + r * 0.5) * 4;
      if (c === 0) ctx.moveTo(x, y0 + wave);
      else ctx.lineTo(x, y0 + wave);
    }
    ctx.stroke();
  }
}

function drawGoalFrameOverlay(ctx, side) {
  const isLeft = side === 'left';
  const lineX = isLeft ? PITCH.left : PITCH.right;
  const backX = isLeft ? PITCH.left - PITCH.goalDepth : PITCH.right + PITCH.goalDepth;
  const top = PITCH.centerY - PITCH.goalHalfH;
  const bot = PITCH.centerY + PITCH.goalHalfH;

  // Back frame and side stanchions
  ctx.strokeStyle = 'rgba(232, 240, 242, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(lineX, top);
  ctx.lineTo(backX, top + 3);
  ctx.lineTo(backX, bot - 3);
  ctx.lineTo(lineX, bot);
  ctx.stroke();

  // Crossbar shadow & bright crossbar line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(lineX, top);
  ctx.lineTo(lineX, bot);
  ctx.stroke();

  // Solid circular posts
  for (const py of [top, bot]) {
    ctx.fillStyle = '#0e171c';
    ctx.beginPath();
    ctx.arc(lineX, py, PITCH.postRadius + 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(lineX, py, PITCH.postRadius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTacticalCues(ctx, world, pointer) {
  const active = world.playersById.get(world.activeHomeId);

  // Pass-lane preview when home player has possession
  if (active && world.screen === 'play' && world.ballOwnerId === active.id && world.aimPreviewTargetId) {
    const target = world.playersById.get(world.aimPreviewTargetId);
    if (target) {
      ctx.save();
      ctx.setLineDash([7, 7]);
      ctx.strokeStyle = 'rgba(255, 243, 209, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(active.x, active.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(242, 183, 73, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(target.x, target.y, target.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Highlight set-piece spot (throw-in, corner, goal kick)
  if (world.phase === 'setpiece' && world.setPiece) {
    const pulse = 1 + Math.sin(world.animTime * 10) * 0.16;
    ctx.strokeStyle = 'rgba(255, 243, 209, 0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(world.setPiece.x, world.setPiece.y, 14 * pulse, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Highlight off-ball tactical runner
  if (world.tacticRunPlayerId && world.tacticRunTimer > 0) {
    const runner = world.playersById.get(world.tacticRunPlayerId);
    if (runner) {
      const pulse = 1 + Math.sin(world.animTime * 12) * 0.14;
      ctx.strokeStyle = 'rgba(136, 227, 234, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(runner.x, runner.y, (runner.radius + 7) * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Active player selection ring, stamina arc, and charge bar
  if (active && world.screen !== 'title') {
    const r = active.radius + 6;
    ctx.strokeStyle = 'rgba(242, 183, 73, 0.92)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(active.x, active.y + 1, r, 0, Math.PI * 2);
    ctx.stroke();

    // Directional indicator triangle
    const dirAngle = Math.atan2(active.facingY, active.facingX);
    const tipDist = r + 7;
    const tx = active.x + Math.cos(dirAngle) * tipDist;
    const ty = active.y + 1 + Math.sin(dirAngle) * tipDist;
    ctx.fillStyle = '#fff3d1';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - Math.cos(dirAngle - 0.55) * 6, ty - Math.sin(dirAngle - 0.55) * 6);
    ctx.lineTo(tx - Math.cos(dirAngle + 0.55) * 6, ty - Math.sin(dirAngle + 0.55) * 6);
    ctx.closePath();
    ctx.fill();

    // Compact stamina meter under feet
    const barW = 28;
    const barH = 4;
    const bx = active.x - barW * 0.5;
    const by = active.y + active.radius + 10;
    ctx.fillStyle = 'rgba(10, 18, 22, 0.72)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = active.stamina < PHYSICS.staminaLowThreshold ? '#f06449' : '#7ae582';
    ctx.fillRect(bx, by, barW * clamp(active.stamina, 0, 1), barH);

    // Shot / Pass charge bar right above stamina bar when holding
    if (world.activeChargeType && world.activeChargeValue > 0.01) {
      const cy = by + 7;
      ctx.fillStyle = 'rgba(10, 18, 22, 0.8)';
      ctx.fillRect(bx - 1, cy - 1, barW + 2, 5);
      ctx.fillStyle = world.activeChargeType === 'shoot' ? '#ff9f1c' : '#7fe3ec';
      ctx.fillRect(bx, cy, barW * clamp(world.activeChargeValue, 0, 1), 3.2);
    }
  }

  // Subtle mouse aim reticle on pitch during live play
  if (world.screen === 'play' && pointer && pointer.inside && pointer.movedRecently > 0) {
    const insidePitch =
      pointer.x >= PITCH.left - 18 &&
      pointer.x <= PITCH.right + 18 &&
      pointer.y >= PITCH.top - 18 &&
      pointer.y <= PITCH.bottom + 18;
    if (insidePitch) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 248, 224, 0.42)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pointer.x - 12, pointer.y);
      ctx.lineTo(pointer.x - 5, pointer.y);
      ctx.moveTo(pointer.x + 5, pointer.y);
      ctx.lineTo(pointer.x + 12, pointer.y);
      ctx.moveTo(pointer.x, pointer.y - 12);
      ctx.lineTo(pointer.x, pointer.y - 5);
      ctx.moveTo(pointer.x, pointer.y + 5);
      ctx.lineTo(pointer.x, pointer.y + 12);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawPlayer(ctx, world, p) {
  const team = TEAMS[p.team];
  const isGk = p.role === 'GK';
  const kitPrimary = isGk ? team.gkPrimary : team.primary;
  const kitSecondary = isGk ? team.gkSecondary : team.secondary;
  const angle = Math.atan2(p.facingY, p.facingX);
  const stride = Math.sin(p.stridePhase);
  const kickExtend = p.kickAnim > 0 ? Math.sin((p.kickAnim / 0.24) * Math.PI) * 6 : 0;
  const lungeExtend = p.tackleTimer > 0 ? 5.5 : 0;

  // Ground shadow
  ctx.fillStyle = 'rgba(8, 18, 12, 0.38)';
  ctx.beginPath();
  ctx.ellipse(p.x + 1, p.y + 5, p.radius * 0.98, p.radius * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(angle);

  // Animated boots
  const leftFootX = stride * 5.2 + kickExtend + lungeExtend;
  const rightFootX = -stride * 5.2 + lungeExtend * 0.4;
  ctx.fillStyle = '#181c20';
  ctx.beginPath();
  ctx.ellipse(leftFootX, -5.2, 4.4, 2.5, 0, 0, Math.PI * 2);
  ctx.ellipse(rightFootX, 5.2, 4.4, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Shoulders / Jersey body (oval oriented perpendicular to facing for readable top-down silhouette)
  ctx.fillStyle = kitPrimary;
  ctx.strokeStyle = kitSecondary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, p.radius * 0.84, p.radius * 1.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Distinct team kit stripe/collar accent for instant team readability
  ctx.fillStyle = kitSecondary;
  if (p.team === 'home') {
    // Bold navy shoulder sash across gold kit
    ctx.fillRect(-3.5, -p.radius * 0.92, 6, p.radius * 1.84);
  } else {
    // Dark navy side panels on cyan kit
    ctx.fillRect(-5, -p.radius * 0.96, 10, 4.2);
    ctx.fillRect(-5, p.radius * 0.96 - 4.2, 10, 4.2);
  }

  // Distinct goalkeeper gloves for instant silhouette clarity
  if (isGk) {
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#162028';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(5.5, -p.radius * 0.88, 3.2, 0, Math.PI * 2);
    ctx.arc(5.5, p.radius * 0.88, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Head (shifted slightly forward in facing direction)
  ctx.fillStyle = p.skin;
  ctx.strokeStyle = 'rgba(15, 22, 26, 0.65)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(3.2, 0, 5.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Hair cap on back half of head
  ctx.fillStyle = p.hair;
  ctx.beginPath();
  ctx.arc(2.0, 0, 5.4, Math.PI * 0.55, Math.PI * 1.45);
  ctx.fill();

  ctx.restore();

  // Crisp readable jersey number on back/center
  ctx.font = '800 9.5px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const numX = p.x - p.facingX * 4.2;
  const numY = p.y - p.facingY * 4.2;
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(12, 18, 24, 0.85)';
  ctx.strokeText(String(p.number), numX, numY);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(p.number), numX, numY);

  // Subtle player name tag for active home player or ball carrier
  if (world.screen === 'play' && (p.id === world.activeHomeId || p.id === world.ballOwnerId)) {
    ctx.font = '700 10px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const labelY = p.y - p.radius - 16;
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(8, 14, 18, 0.82)';
    ctx.strokeText(p.name, p.x, labelY);
    ctx.fillStyle = p.team === 'home' ? '#fff3d1' : '#c9f6fa';
    ctx.fillText(p.name, p.x, labelY);
  }
}

function drawBall(ctx, world) {
  const ball = world.ball;
  const speed = Math.hypot(ball.vx, ball.vy);

  // High-speed motion ribbon so ball reads unmistakably at shot speed
  if (ball.trail.length > 1) {
    for (let i = 1; i < ball.trail.length; i++) {
      const a = ball.trail[i - 1];
      const b = ball.trail[i];
      const frac = i / ball.trail.length;
      const ay = a.y - a.z * 0.72;
      const by = b.y - b.z * 0.72;
      ctx.strokeStyle = speed > 420
        ? `rgba(255, 232, 152, ${frac * 0.55})`
        : `rgba(240, 250, 246, ${frac * 0.42})`;
      ctx.lineWidth = Math.max(1.5, frac * PHYSICS.ballRadius * 1.45);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, ay);
      ctx.lineTo(b.x, by);
      ctx.stroke();
    }
  }

  // Ground shadow (scales down & softens as ball rises in Z)
  const heightNorm = clamp(ball.z / 56, 0, 1);
  const shadowR = PHYSICS.ballRadius * (1.05 - heightNorm * 0.32);
  ctx.fillStyle = `rgba(6, 16, 10, ${0.44 - heightNorm * 0.22})`;
  ctx.beginPath();
  ctx.ellipse(ball.x + 1.5, ball.y + 3.5, shadowR * 1.1, shadowR * 0.72, 0, 0, Math.PI * 2);
  ctx.fill();

  // Elevated 2.5D ball sphere
  const drawX = ball.x;
  const drawY = ball.y - ball.z * 0.72;
  const r = PHYSICS.ballRadius * (1 + heightNorm * 0.26);

  // Subtle high-visibility halo when traveling fast
  if (speed > 260 || ball.z > 10) {
    ctx.fillStyle = 'rgba(255, 250, 224, 0.24)';
    ctx.beginPath();
    ctx.arc(drawX, drawY, r + 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // White ball body with crisp dark border
  const grad = ctx.createRadialGradient(drawX - r * 0.3, drawY - r * 0.32, r * 0.15, drawX, drawY, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.74, '#edf2f4');
  grad.addColorStop(1, '#bcc7ce');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(drawX, drawY, r, 0, Math.PI * 2);
  ctx.fill();

  // Rotating dark pentagon panel spots
  ctx.save();
  ctx.beginPath();
  ctx.arc(drawX, drawY, r - 0.6, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#1b2630';
  const shift = Math.sin(ball.rollAngle) * r * 0.45;
  const px = drawX + ball.rollAxisX * shift;
  const py = drawY + ball.rollAxisY * shift;
  ctx.beginPath();
  ctx.arc(px, py, r * 0.34, 0, Math.PI * 2);
  ctx.fill();

  for (let k = 0; k < 3; k++) {
    const a = ball.rollAngle * 0.7 + k * ((Math.PI * 2) / 3);
    ctx.beginPath();
    ctx.arc(drawX + Math.cos(a) * r * 0.82, drawY + Math.sin(a) * r * 0.82, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = '#111920';
  ctx.lineWidth = 1.45;
  ctx.beginPath();
  ctx.arc(drawX, drawY, r, 0, Math.PI * 2);
  ctx.stroke();
}

function drawParticles(ctx, world) {
  for (const pt of world.particles) {
    const alpha = clamp(pt.life / pt.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.fillRect(pt.x - pt.size * 0.5, pt.y - pt.size * 0.5, pt.size, pt.size);
    ctx.restore();
  }
}

function drawScoreboard(ctx, world, uiState) {
  const bx = 434;
  const by = 10;
  const bw = 412;
  const bh = 52;

  // Main broadcast glass bar
  ctx.fillStyle = 'rgba(13, 22, 29, 0.94)';
  roundRectPath(ctx, bx, by, bw, bh, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Team color strips
  ctx.fillStyle = TEAMS.home.primary;
  roundRectPath(ctx, bx + 6, by + 6, 8, bh - 12, 3);
  ctx.fill();
  ctx.fillStyle = TEAMS.away.primary;
  roundRectPath(ctx, bx + bw - 14, by + 6, 8, bh - 12, 3);
  ctx.fill();

  // Home team label
  ctx.font = '800 15px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8f5ec';
  ctx.fillText(TEAMS.home.name, bx + 22, by + 20);
  ctx.font = '700 10px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = TEAMS.home.primary;
  ctx.fillText('YOU', bx + 22, by + 37);

  // Away team label
  ctx.font = '800 15px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8f5ec';
  ctx.fillText(TEAMS.away.name, bx + bw - 22, by + 20);
  ctx.font = '700 10px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = TEAMS.away.primary;
  ctx.fillText('CPU', bx + bw - 22, by + 37);

  // Scorebox in center-top
  const scoreBoxW = 92;
  const scoreBoxX = VIEW.width * 0.5 - scoreBoxW * 0.5;
  ctx.fillStyle = '#1b2d3a';
  roundRectPath(ctx, scoreBoxX, by + 6, scoreBoxW, 26, 6);
  ctx.fill();

  ctx.font = '900 20px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${world.score.home}  -  ${world.score.away}`, VIEW.width * 0.5, by + 20);

  // Clock & half badge directly beneath score
  const clockStr = formatClock(world.matchMinutes, world.phase);
  const halfLabel = world.phase === 'fulltime'
    ? 'FT'
    : world.phase === 'halftime'
      ? 'HT'
      : world.half === 1
        ? '1ST'
        : '2ND';
  ctx.font = '800 12px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#d7ecf0';
  ctx.fillText(`${halfLabel}  ${clockStr}`, VIEW.width * 0.5, by + 42);

  // Tactical active badge if pressing or attacking run active
  if (world.screen === 'play' && (world.tacticPressTimer > 0 || world.tacticRunTimer > 0)) {
    const label = world.tacticRunTimer > 0 ? 'ATTACK RUN' : 'TEAM PRESS';
    const col = world.tacticRunTimer > 0 ? '#7fe3ec' : '#f2b749';
    ctx.fillStyle = 'rgba(13, 22, 29, 0.88)';
    roundRectPath(ctx, 18, 18, 108, 28, 6);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.font = '800 11px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = col;
    ctx.fillText(label, 72, 32.5);
  }

  // Top-right quick buttons during play
  if (world.screen === 'play') {
    const btns = getScreenButtons(world);
    for (const b of btns) {
      const hovered = uiState.hoverId === b.id;
      ctx.fillStyle = hovered ? 'rgba(42, 68, 84, 0.95)' : 'rgba(13, 22, 29, 0.88)';
      roundRectPath(ctx, b.x, b.y, b.w, b.h, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.font = '800 11px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = b.id === 'mute' && uiState.muted ? '#f06449' : '#eef6f8';
      const txt = b.id === 'mute' ? (uiState.muted ? 'OFF' : 'SFX') : b.label;
      ctx.fillText(txt, b.x + b.w * 0.5, b.y + b.h * 0.5 + 0.5);
    }

    // Subtle bottom controls ribbon below the terrace
    ctx.font = '600 11.5px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(218, 232, 236, 0.72)';
    ctx.fillText(
      'WASD / Arrows: Move   •   Shift: Sprint   •   LMB / Space / J: Pass or Tackle   •   RMB / K: Shoot   •   Q: Switch   •   E: Run / Press   •   P: Pause',
      VIEW.width * 0.5,
      706
    );
  }
}

function drawBanner(ctx, world) {
  if (!world.banner || world.screen !== 'play') return;
  const b = world.banner;
  const progress = 1 - clamp(b.timer / b.maxTimer, 0, 1);
  const fadeIn = clamp(progress / 0.12, 0, 1);
  const fadeOut = clamp(b.timer / 0.25, 0, 1);
  const alpha = Math.min(fadeIn, fadeOut);

  ctx.save();
  ctx.globalAlpha = alpha;
  const w = 390;
  const h = 72;
  const x = VIEW.width * 0.5 - w * 0.5;
  const y = 132;

  ctx.fillStyle = 'rgba(11, 20, 27, 0.9)';
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.fillStyle = b.accent || '#f2b749';
  roundRectPath(ctx, x, y, 8, h, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1.4;
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 28px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = b.accent || '#ffffff';
  ctx.fillText(b.title, VIEW.width * 0.5 + 4, y + 27);

  ctx.font = '700 13px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#e7f2f5';
  ctx.fillText(b.subtitle || '', VIEW.width * 0.5 + 4, y + 53);
  ctx.restore();
}

function drawButton(ctx, btn, hovered, accent = '#f2b749', textColor = '#101b24') {
  ctx.save();
  ctx.fillStyle = hovered ? '#ffd479' : accent;
  roundRectPath(ctx, btn.x, btn.y, btn.w, btn.h, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = '900 17px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textColor;
  ctx.fillText(btn.label, btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 1);
  ctx.restore();
}

function drawTitleOverlay(ctx, world, uiState) {
  // Subtle cinematic vignette while keeping live preview pitch clearly visible
  const grad = ctx.createRadialGradient(
    VIEW.width * 0.5, VIEW.height * 0.5, 160,
    VIEW.width * 0.5, VIEW.height * 0.5, 680
  );
  grad.addColorStop(0, 'rgba(9, 17, 23, 0.42)');
  grad.addColorStop(1, 'rgba(6, 12, 17, 0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Center hero card
  const cw = 590;
  const ch = 408;
  const cx = VIEW.width * 0.5 - cw * 0.5;
  const cy = 156;

  ctx.fillStyle = 'rgba(13, 23, 31, 0.9)';
  roundRectPath(ctx, cx, cy, cw, ch, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(242, 183, 73, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top gold accent bar
  ctx.fillStyle = '#f2b749';
  roundRectPath(ctx, cx + 220, cy + 16, 150, 4, 2);
  ctx.fill();

  // Title & tagline
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 50px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('STRIDELINE FC', VIEW.width * 0.5, cy + 68);

  ctx.font = '700 14px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#9dd9e0';
  ctx.fillText('5-A-SIDE FLOODLIGHT CHAMPIONSHIP', VIEW.width * 0.5, cy + 105);

  // Matchup pills
  const pillY = cy + 150;
  ctx.fillStyle = TEAMS.home.crestBg;
  roundRectPath(ctx, cx + 56, pillY - 22, 204, 44, 10);
  ctx.fill();
  ctx.strokeStyle = TEAMS.home.primary;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '800 15px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = TEAMS.home.primary;
  ctx.fillText(TEAMS.home.fullName.toUpperCase(), cx + 158, pillY - 4);
  ctx.font = '700 10.5px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#e7edf0';
  ctx.fillText('HOME  •  YOU', cx + 158, pillY + 12);

  ctx.font = '900 18px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#c5d7de';
  ctx.fillText('VS', VIEW.width * 0.5, pillY);

  ctx.fillStyle = TEAMS.away.crestBg;
  roundRectPath(ctx, cx + cw - 260, pillY - 22, 204, 44, 10);
  ctx.fill();
  ctx.strokeStyle = TEAMS.away.primary;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '800 15px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = TEAMS.away.primary;
  ctx.fillText(TEAMS.away.fullName.toUpperCase(), cx + cw - 158, pillY - 4);
  ctx.font = '700 10.5px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#e7edf0';
  ctx.fillText('AWAY  •  AI', cx + cw - 158, pillY + 12);

  // Control summary grid
  ctx.fillStyle = 'rgba(22, 37, 48, 0.84)';
  roundRectPath(ctx, cx + 44, cy + 198, cw - 88, 66, 10);
  ctx.fill();
  ctx.font = '700 12.5px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#edf5f7';
  ctx.fillText('MOVE: WASD / Arrows    •    SPRINT: Shift    •    AIM: Mouse or Move', VIEW.width * 0.5, cy + 220);
  ctx.fillStyle = '#b9d4dc';
  ctx.fillText('PASS / TACKLE: Left Click / Space / J    •    SHOOT: Right Click / K    •    Q: Switch  •  E: Tactic', VIEW.width * 0.5, cy + 244);

  // Primary KICK OFF button & mute chip
  const btns = getScreenButtons(world);
  for (const b of btns) {
    if (b.id === 'start') {
      drawButton(ctx, b, uiState.hoverId === 'start', '#f2b749', '#101c26');
    } else if (b.id === 'mute') {
      drawButton(
        ctx,
        { ...b, label: uiState.muted ? 'MUTE' : 'SFX' },
        uiState.hoverId === 'mute',
        'rgba(22, 37, 48, 0.92)',
        uiState.muted ? '#f06449' : '#eef6f8'
      );
    }
  }

  ctx.font = '600 12px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(222, 236, 240, 0.72)';
  ctx.fillText('Press Enter or Space to kick off  •  90-minute match (~95s real time)', VIEW.width * 0.5, cy + 372);
}

function drawPausedOverlay(ctx, world, uiState) {
  ctx.fillStyle = 'rgba(8, 15, 20, 0.68)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const cw = 360;
  const ch = 310;
  const cx = VIEW.width * 0.5 - cw * 0.5;
  const cy = 224;

  ctx.fillStyle = 'rgba(14, 24, 33, 0.95)';
  roundRectPath(ctx, cx, cy, cw, ch, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 32px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText('MATCH PAUSED', VIEW.width * 0.5, cy + 48);

  ctx.font = '700 15px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#a8d5dd';
  ctx.fillText(
    `${TEAMS.home.name} ${world.score.home} - ${world.score.away} ${TEAMS.away.name}   •   ${formatClock(world.matchMinutes, world.phase)}`,
    VIEW.width * 0.5,
    cy + 86
  );

  const btns = getScreenButtons(world);
  for (const b of btns) {
    if (b.id === 'resume') {
      drawButton(ctx, b, uiState.hoverId === b.id, '#f2b749', '#101c26');
    } else if (b.id === 'restart') {
      drawButton(ctx, b, uiState.hoverId === b.id, '#243b4a', '#eef6f8');
    } else if (b.id === 'mute') {
      const label = uiState.muted ? 'SOUND: OFF (M)' : 'SOUND: ON (M)';
      drawButton(ctx, { ...b, label }, uiState.hoverId === b.id, '#1c2f3b', '#cfe4ea');
    }
  }
}

function drawFulltimeOverlay(ctx, world, uiState) {
  ctx.fillStyle = 'rgba(7, 14, 19, 0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  const cw = 620;
  const ch = 486;
  const cx = VIEW.width * 0.5 - cw * 0.5;
  const cy = 136;

  ctx.fillStyle = 'rgba(13, 23, 31, 0.94)';
  roundRectPath(ctx, cx, cy, cw, ch, 16);
  ctx.fill();

  const homeWon = world.score.home > world.score.away;
  const awayWon = world.score.away > world.score.home;
  const accent = homeWon ? TEAMS.home.primary : awayWon ? TEAMS.away.primary : '#eef6f8';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();

  const headline = homeWon
    ? `${TEAMS.home.fullName.toUpperCase()} WIN!`
    : awayWon
      ? `${TEAMS.away.fullName.toUpperCase()} WIN!`
      : 'FULL-TIME DRAW';

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 13px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText('FULL TIME  •  90:00', VIEW.width * 0.5, cy + 32);

  ctx.font = '900 32px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(headline, VIEW.width * 0.5, cy + 68);

  // Big Final Score Header
  ctx.fillStyle = 'rgba(23, 39, 51, 0.9)';
  roundRectPath(ctx, cx + 44, cy + 96, cw - 88, 62, 10);
  ctx.fill();

  ctx.font = '800 18px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = TEAMS.home.primary;
  ctx.fillText(TEAMS.home.fullName, cx + 64, cy + 127);

  ctx.textAlign = 'right';
  ctx.fillStyle = TEAMS.away.primary;
  ctx.fillText(TEAMS.away.fullName, cx + cw - 64, cy + 127);

  ctx.textAlign = 'center';
  ctx.font = '900 34px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${world.score.home}  -  ${world.score.away}`, VIEW.width * 0.5, cy + 128);

  // Match statistics bars
  const totalPoss = Math.max(1, world.stats.possessionTicks.home + world.stats.possessionTicks.away);
  const homePoss = Math.round((world.stats.possessionTicks.home / totalPoss) * 100);
  const awayPoss = 100 - homePoss;

  const statRows = [
    { label: 'POSSESSION', h: `${homePoss}%`, a: `${awayPoss}%`, ratio: homePoss / 100 },
    {
      label: 'SHOTS (ON TARGET)',
      h: `${world.stats.shots.home} (${world.stats.shotsOnTarget.home})`,
      a: `${world.stats.shots.away} (${world.stats.shotsOnTarget.away})`,
      ratio: world.stats.shots.home + world.stats.shots.away > 0
        ? world.stats.shots.home / (world.stats.shots.home + world.stats.shots.away)
        : 0.5,
    },
    {
      label: 'PASSES',
      h: String(world.stats.passes.home),
      a: String(world.stats.passes.away),
      ratio: world.stats.passes.home + world.stats.passes.away > 0
        ? world.stats.passes.home / (world.stats.passes.home + world.stats.passes.away)
        : 0.5,
    },
    {
      label: 'TACKLES',
      h: String(world.stats.tackles.home),
      a: String(world.stats.tackles.away),
      ratio: world.stats.tackles.home + world.stats.tackles.away > 0
        ? world.stats.tackles.home / (world.stats.tackles.home + world.stats.tackles.away)
        : 0.5,
    },
  ];

  let sy = cy + 184;
  const barX = cx + 110;
  const barW = cw - 220;
  for (const row of statRows) {
    ctx.font = '800 12px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8f5ec';
    ctx.fillText(row.h, cx + 48, sy);

    ctx.textAlign = 'right';
    ctx.fillText(row.a, cx + cw - 48, sy);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9bb7c2';
    ctx.fillText(row.label, VIEW.width * 0.5, sy);

    const by = sy + 11;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRectPath(ctx, barX, by, barW, 6, 3);
    ctx.fill();

    const split = clamp(row.ratio, 0.06, 0.94);
    ctx.fillStyle = TEAMS.home.primary;
    roundRectPath(ctx, barX, by, barW * split - 1, 6, 3);
    ctx.fill();
    ctx.fillStyle = TEAMS.away.primary;
    roundRectPath(ctx, barX + barW * split + 1, by, barW * (1 - split) - 1, 6, 3);
    ctx.fill();
    sy += 36;
  }

  // Goal log box
  const logY = cy + 332;
  ctx.fillStyle = 'rgba(20, 34, 44, 0.78)';
  roundRectPath(ctx, cx + 44, logY, cw - 88, 68, 8);
  ctx.fill();

  ctx.font = '700 11.5px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  if (world.goalLog.length === 0) {
    ctx.fillStyle = '#9bb7c2';
    ctx.fillText('No goals scored — a tight defensive battle!', VIEW.width * 0.5, logY + 34);
  } else {
    const shown = world.goalLog.slice(-6);
    const cols = shown.length > 3 ? 2 : 1;
    for (let i = 0; i < shown.length; i++) {
      const g = shown[i];
      const col = cols === 2 ? Math.floor(i / 3) : 0;
      const rowIdx = cols === 2 ? i % 3 : i;
      const tx = cols === 2 ? (col === 0 ? cx + 190 : cx + cw - 190) : VIEW.width * 0.5;
      const ty = logY + 16 + rowIdx * 18;
      ctx.fillStyle = g.team === 'home' ? TEAMS.home.primary : TEAMS.away.primary;
      const tag = g.ownGoal ? ' (OG)' : '';
      ctx.fillText(`${g.minute}'  ${g.scorer} (${TEAMS[g.team].short})${tag}`, tx, ty);
    }
  }

  // Buttons
  const btns = getScreenButtons(world);
  for (const b of btns) {
    if (b.id === 'restart') {
      drawButton(ctx, b, uiState.hoverId === b.id, '#f2b749', '#101c26');
    } else if (b.id === 'title') {
      drawButton(ctx, b, uiState.hoverId === b.id, '#243b4a', '#eef6f8');
    }
  }
}

export function renderWorld(ctx, world, uiState = {}) {
  ctx.save();

  // Subtle impact camera shake on goals & post clangs
  if (world.cameraShake > 0.05) {
    const sx = Math.sin(world.animTime * 57) * world.cameraShake;
    const sy = Math.cos(world.animTime * 63) * world.cameraShake * 0.7;
    ctx.translate(sx, sy);
  }

  drawStadiumBase(ctx, world);
  drawPitch(ctx, world);
  drawGoalBase(ctx, world, 'left');
  drawGoalBase(ctx, world, 'right');
  drawTacticalCues(ctx, world, uiState.pointer);

  // Draw players sorted back-to-front by Y coordinate
  const ordered = [...world.players].sort((a, b) => a.y - b.y);
  for (const p of ordered) {
    drawPlayer(ctx, world, p);
  }

  drawBall(ctx, world);
  drawGoalFrameOverlay(ctx, 'left');
  drawGoalFrameOverlay(ctx, 'right');
  drawParticles(ctx, world);

  ctx.restore();

  // Fixed screen-space HUD & screen overlays (no camera shake)
  drawScoreboard(ctx, world, uiState);
  drawBanner(ctx, world);

  if (world.screen === 'title') {
    drawTitleOverlay(ctx, world, uiState);
  } else if (world.screen === 'paused') {
    drawPausedOverlay(ctx, world, uiState);
  } else if (world.screen === 'fulltime') {
    drawFulltimeOverlay(ctx, world, uiState);
  }
}
