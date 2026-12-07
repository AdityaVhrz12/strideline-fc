// Deterministic screenshot scene staging (?shot=start|play|end&seed=N) via real match rules and autopilot.

import { VIEW } from './config.js';
import { computeAutopilotControls } from './ai.js';
import { createWorld, startNewMatch, stepWorld } from './world.js';

export function parseLaunchParams(search = '') {
  const params = new URLSearchParams(search);
  const rawSeed = params.get('seed');
  const parsedSeed = rawSeed !== null ? Number.parseInt(rawSeed, 10) : 1;
  const seed = Number.isFinite(parsedSeed) && parsedSeed !== 0 ? parsedSeed : 1;

  const rawShot = (params.get('shot') || '').trim().toLowerCase();
  const shot = rawShot === 'start' || rawShot === 'play' || rawShot === 'end' ? rawShot : null;
  return { seed, shot };
}

function advanceAutopilot(world, frames) {
  const dt = VIEW.fixedDt;
  for (let i = 0; i < frames; i++) {
    const controls = computeAutopilotControls(world, dt);
    stepWorld(world, dt, controls, null);
  }
}

export function stageShotWorld(shotMode, seed = 1) {
  const world = createWorld(seed);
  const dt = VIEW.fixedDt;

  if (shotMode === 'start') {
    // Keep title screen active while stepping the live background preview forward
    world.screen = 'title';
    advanceAutopilot(world, 220);
    return world;
  }

  if (shotMode === 'play') {
    startNewMatch(world, seed);
    // Play real rules forward into active midfield/attacking action
    advanceAutopilot(world, 960);

    // Continue briefly until we hit a clean, dynamic live-play frame with fast ball movement
    for (let i = 0; i < 1200; i++) {
      const controls = computeAutopilotControls(world, dt);
      stepWorld(world, dt, controls, null);
      const ballSpeed = Math.hypot(world.ball.vx, world.ball.vy);
      if (
        world.screen === 'play' &&
        world.phase === 'live' &&
        world.banner === null &&
        ballSpeed > 235
      ) {
        break;
      }
    }
    return world;
  }

  if (shotMode === 'end') {
    startNewMatch(world, seed);
    // Play real rules forward until full time (90:00)
    const maxFrames = 14000;
    for (let i = 0; i < maxFrames; i++) {
      if (world.screen === 'fulltime') break;
      const controls = computeAutopilotControls(world, dt);
      stepWorld(world, dt, controls, null);
    }
    // Let fulltime celebration animation settle briefly
    advanceAutopilot(world, 18);
    return world;
  }

  return world;
}
