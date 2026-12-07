// Game boot, fixed-timestep loop, screen transitions, and deterministic ?shot= staging hook.

import { VIEW } from './config.js';
import { createAudio } from './audio.js';
import { computeAutopilotControls } from './ai.js';
import { createWorld, startNewMatch, stepWorld } from './world.js';
import { createInput } from './input.js';
import { hitTestButton, renderWorld } from './render.js';
import { parseLaunchParams, stageShotWorld } from './shots.js';

function boot() {
  const canvas = document.getElementById('pitch-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { seed, shot } = parseLaunchParams(window.location.search);
  const audio = createAudio();
  const world = shot ? stageShotWorld(shot, seed) : createWorld(seed);

  // Screenshot staging mode: paint twice cleanly, then signal readiness
  if (shot) {
    audio.setMuted(true);
    const shotUiState = { hoverId: null, muted: true, pointer: null };
    renderWorld(ctx, world, shotUiState);
    requestAnimationFrame(() => {
      renderWorld(ctx, world, shotUiState);
      requestAnimationFrame(() => {
        renderWorld(ctx, world, shotUiState);
        window.__shotReady = true;
      });
    });
    return;
  }

  let input = null;

  function beginMatch(newSeed = null) {
    startNewMatch(world, newSeed !== null ? newSeed : world.seed);
    if (input) input.resetTransient();
    audio.playWhistle('short');
  }

  function returnToTitle() {
    const fresh = createWorld(world.seed);
    Object.assign(world, fresh);
    world.screen = 'title';
    if (input) input.resetTransient();
  }

  function togglePause() {
    if (world.screen === 'play') {
      world.screen = 'paused';
      if (input) input.resetTransient();
    } else if (world.screen === 'paused') {
      world.screen = 'play';
      if (input) input.resetTransient();
    }
  }

  function handleAction(actionId) {
    if (actionId === 'start') {
      beginMatch(world.seed);
      return true;
    }
    if (actionId === 'resume' || actionId === 'pause') {
      togglePause();
      return true;
    }
    if (actionId === 'restart') {
      beginMatch(world.seed + 1);
      return true;
    }
    if (actionId === 'title') {
      returnToTitle();
      return true;
    }
    if (actionId === 'mute') {
      audio.toggleMute();
      return true;
    }
    return false;
  }

  input = createInput(canvas, {
    isLivePlay: () => world.screen === 'play',
    onPrimaryAction: () => {
      if (world.screen === 'title') beginMatch(world.seed);
      else if (world.screen === 'fulltime') beginMatch(world.seed + 1);
      else if (world.screen === 'paused') togglePause();
    },
    onPauseToggle: () => {
      togglePause();
    },
    onRestart: () => {
      if (world.screen === 'paused' || world.screen === 'fulltime') {
        beginMatch(world.seed + 1);
      }
    },
    onToggleMute: () => {
      audio.toggleMute();
    },
    onCanvasClick: (x, y) => {
      const hit = hitTestButton(world, x, y);
      return hit ? handleAction(hit) : false;
    },
  });

  // Fixed-timestep simulation loop (60 Hz)
  let lastTime = performance.now();
  let accumulator = 0;

  function frame(now) {
    const rawDt = Math.min(0.08, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    accumulator += rawDt;

    while (accumulator >= VIEW.fixedDt) {
      if (world.screen === 'title') {
        // Play lively autopilot exhibition behind the title card
        const autoControls = computeAutopilotControls(world, VIEW.fixedDt);
        stepWorld(world, VIEW.fixedDt, autoControls, null);
      } else {
        const controls = input.sample(VIEW.fixedDt);
        stepWorld(world, VIEW.fixedDt, controls, audio);
      }
      accumulator -= VIEW.fixedDt;
    }

    const pointer = input.getPointer();
    const hoverId = pointer.inside ? hitTestButton(world, pointer.x, pointer.y) : null;
    canvas.style.cursor = hoverId ? 'pointer' : world.screen === 'play' ? 'crosshair' : 'default';

    renderWorld(ctx, world, {
      hoverId,
      muted: audio.isMuted(),
      pointer,
    });

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

boot();
