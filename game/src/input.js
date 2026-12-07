// Keyboard and mouse input controller with charge-up passing/shooting and canvas UI hit-testing.

import { PHYSICS, VIEW } from './config.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function createInput(canvas, callbacks = {}) {
  const keys = new Set();
  const pointer = {
    x: VIEW.width * 0.5,
    y: VIEW.height * 0.5,
    inside: false,
    movedRecently: 0,
  };

  let passHolding = false;
  let passHoldTime = 0;
  let passJustReleased = false;
  let passReleaseCharge = 0;

  let shootHolding = false;
  let shootHoldTime = 0;
  let shootJustReleased = false;
  let shootReleaseCharge = 0;

  let switchJustPressed = false;
  let tacticJustPressed = false;

  const MOVEMENT_KEYS = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'Space', 'Tab',
  ]);

  function clientToCanvas(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return { x: VIEW.width * 0.5, y: VIEW.height * 0.5 };
    }
    return {
      x: clamp(((clientX - rect.left) / rect.width) * VIEW.width, 0, VIEW.width),
      y: clamp(((clientY - rect.top) / rect.height) * VIEW.height, 0, VIEW.height),
    };
  }

  function startPassCharge() {
    if (!passHolding) {
      passHolding = true;
      passHoldTime = 0;
    }
  }

  function releasePassCharge() {
    if (!passHolding) return;
    passHolding = false;
    passReleaseCharge = clamp(passHoldTime / PHYSICS.passMaxChargeSec, 0.14, 1);
    passJustReleased = true;
    passHoldTime = 0;
  }

  function startShootCharge() {
    if (!shootHolding) {
      shootHolding = true;
      shootHoldTime = 0;
    }
  }

  function releaseShootCharge() {
    if (!shootHolding) return;
    shootHolding = false;
    shootReleaseCharge = clamp(shootHoldTime / PHYSICS.shotMaxChargeSec, 0.16, 1);
    shootJustReleased = true;
    shootHoldTime = 0;
  }

  function resetTransient() {
    passHolding = false;
    passHoldTime = 0;
    passJustReleased = false;
    passReleaseCharge = 0;
    shootHolding = false;
    shootHoldTime = 0;
    shootJustReleased = false;
    shootReleaseCharge = 0;
    switchJustPressed = false;
    tacticJustPressed = false;
  }

  function isLivePlay() {
    return typeof callbacks.isLivePlay === 'function' ? callbacks.isLivePlay() : true;
  }

  function onKeyDown(e) {
    if (MOVEMENT_KEYS.has(e.code)) {
      e.preventDefault();
    }
    const repeated = e.repeat || keys.has(e.code);
    keys.add(e.code);

    if (repeated) return;

    if (e.code === 'KeyM') {
      if (callbacks.onToggleMute) callbacks.onToggleMute();
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (callbacks.onPauseToggle) callbacks.onPauseToggle();
      return;
    }
    if (e.code === 'KeyR') {
      if (callbacks.onRestart) callbacks.onRestart();
      return;
    }
    if (e.code === 'Enter') {
      if (!isLivePlay()) {
        if (callbacks.onPrimaryAction) callbacks.onPrimaryAction();
        return;
      }
      startShootCharge();
      return;
    }
    if (e.code === 'Space') {
      if (!isLivePlay()) {
        if (callbacks.onPrimaryAction) callbacks.onPrimaryAction();
        return;
      }
      startPassCharge();
      return;
    }

    if (!isLivePlay()) return;

    if (e.code === 'KeyJ' || e.code === 'KeyZ') {
      startPassCharge();
    } else if (e.code === 'KeyK' || e.code === 'KeyX') {
      startShootCharge();
    } else if (e.code === 'KeyQ' || e.code === 'Tab') {
      switchJustPressed = true;
    } else if (e.code === 'KeyE' || e.code === 'KeyC') {
      tacticJustPressed = true;
    }
  }

  function onKeyUp(e) {
    keys.delete(e.code);
    if (e.code === 'KeyJ' || e.code === 'KeyZ' || e.code === 'Space') {
      releasePassCharge();
    } else if (e.code === 'KeyK' || e.code === 'KeyX' || e.code === 'Enter') {
      releaseShootCharge();
    }
  }

  function onMouseMove(e) {
    const pos = clientToCanvas(e.clientX, e.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.inside = true;
    pointer.movedRecently = 6.0;
  }

  function onMouseLeave() {
    pointer.inside = false;
  }

  function onMouseDown(e) {
    const pos = clientToCanvas(e.clientX, e.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.inside = true;
    pointer.movedRecently = 6.0;

    if (e.button === 0 && callbacks.onCanvasClick) {
      const handled = callbacks.onCanvasClick(pos.x, pos.y);
      if (handled) {
        e.preventDefault();
        return;
      }
    }

    if (!isLivePlay()) return;

    if (e.button === 0) {
      e.preventDefault();
      startPassCharge();
    } else if (e.button === 2) {
      e.preventDefault();
      startShootCharge();
    }
  }

  function onMouseUp(e) {
    if (e.button === 0) {
      releasePassCharge();
    } else if (e.button === 2) {
      releaseShootCharge();
    }
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  function onBlur() {
    keys.clear();
    resetTransient();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  function sample(dt) {
    if (pointer.movedRecently > 0) {
      pointer.movedRecently = Math.max(0, pointer.movedRecently - dt);
    }

    if (passHolding) {
      passHoldTime = Math.min(PHYSICS.passMaxChargeSec, passHoldTime + dt);
    }
    if (shootHolding) {
      shootHoldTime = Math.min(PHYSICS.shotMaxChargeSec, shootHoldTime + dt);
    }

    let moveX = 0;
    let moveY = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveY -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveY += 1;
    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');

    const snapshot = {
      moveX,
      moveY,
      sprint,
      aimX: pointer.x,
      aimY: pointer.y,
      hasMouseAim: pointer.inside && pointer.movedRecently > 0,
      passJustReleased,
      passCharge: passJustReleased
        ? passReleaseCharge
        : clamp(passHoldTime / PHYSICS.passMaxChargeSec, 0, 1),
      passHolding,
      shootJustReleased,
      shootCharge: shootJustReleased
        ? shootReleaseCharge
        : clamp(shootHoldTime / PHYSICS.shotMaxChargeSec, 0, 1),
      shootHolding,
      switchJustPressed,
      tacticJustPressed,
    };

    passJustReleased = false;
    shootJustReleased = false;
    switchJustPressed = false;
    tacticJustPressed = false;

    return snapshot;
  }

  function getPointer() {
    return pointer;
  }

  function destroy() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mouseleave', onMouseLeave);
    canvas.removeEventListener('mousedown', onMouseDown);
    window.removeEventListener('mouseup', onMouseUp);
    canvas.removeEventListener('contextmenu', onContextMenu);
  }

  return { sample, getPointer, resetTransient, destroy };
}
