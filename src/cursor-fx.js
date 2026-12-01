/**
 * PHOTO-IN-CODE — Ultra-Smooth Cursor & Atmosphere System
 * Handles exponential pointer smoothing, velocity-reactive spotlight,
 * trailing glow buffer, click ripples, and subtle character reactions.
 */
(function (global) {
  "use strict";

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function createCursorSystem() {
    const state = {
      x: 0,
      y: 0,
      sx: 0,
      sy: 0,
      vx: 0,
      vy: 0,
      speed: 0,
      active: false,
      presence: 0,
      radius: 170
    };

    const trail = [];
    const MAX_TRAIL = 14;
    const ripples = [];

    function onMove(x, y) {
      if (!state.active && state.presence < 0.05) {
        state.sx = x;
        state.sy = y;
      }
      state.x = x;
      state.y = y;
      state.active = true;
    }

    function onLeave() {
      state.active = false;
    }

    function addRipple(x, y, time) {
      ripples.push({ x, y, t: time });
    }

    function update(dt, time, viewportH, motionScale) {
      state.radius = Math.max(110, viewportH * 0.18);

      const prevX = state.sx;
      const prevY = state.sy;

      // Frame-rate-independent exponential smoothing (zero jitter)
      const posLerp = 1 - Math.exp(-15 * dt);
      state.sx += (state.x - state.sx) * posLerp;
      state.sy += (state.y - state.sy) * posLerp;

      const safeDt = Math.max(dt, 0.001);
      const instVx = (state.sx - prevX) / safeDt;
      const instVy = (state.sy - prevY) / safeDt;
      const velLerp = 1 - Math.exp(-10 * dt);
      state.vx += (instVx - state.vx) * velLerp;
      state.vy += (instVy - state.vy) * velLerp;
      state.speed = clamp(Math.hypot(state.vx, state.vy) / 1400, 0, 1);

      const targetPresence = state.active ? 1 : 0;
      const presLerp = 1 - Math.exp(-(state.active ? 9 : 4.5) * dt);
      state.presence += (targetPresence - state.presence) * presLerp;

      if (state.presence > 0.03 && motionScale > 0.05) {
        trail.unshift({ x: state.sx, y: state.sy, speed: state.speed });
        if (trail.length > MAX_TRAIL) trail.length = MAX_TRAIL;
      } else if (trail.length) {
        trail.pop();
      }

      for (let i = ripples.length - 1; i >= 0; i--) {
        if (time - ripples[i].t > 2.2) ripples.splice(i, 1);
      }
    }

    function drawSpotlightAndTrail(ctx, isDark, motionScale) {
      if (state.presence <= 0.01) return;

      // Subtle trailing glow along smoothed cursor path
      if (motionScale > 0.1 && trail.length > 1) {
        for (let i = trail.length - 1; i >= 1; i--) {
          const pt = trail[i];
          const frac = 1 - i / trail.length;
          const r = state.radius * (0.28 + 0.35 * frac);
          const alpha = frac * frac * state.presence * (isDark ? 0.045 : 0.14);
          const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, r);
          g.addColorStop(0, isDark ? `rgba(216, 255, 85, ${alpha})` : `rgba(255, 255, 255, ${alpha})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fillRect(pt.x - r, pt.y - r, r * 2, r * 2);
        }
      }

      // Main dynamic cursor spotlight (intensity & radius scale subtly with cursor speed)
      const dynRadius = state.radius * (1 + state.speed * 0.28);
      const intensity = (isDark ? 0.14 : 0.45) * state.presence * (1 + state.speed * 0.35);
      const spot = ctx.createRadialGradient(state.sx, state.sy, 0, state.sx, state.sy, dynRadius);
      spot.addColorStop(0, isDark ? `rgba(255,255,255,${intensity})` : `rgba(255,255,255,${intensity})`);
      spot.addColorStop(0.55, isDark ? `rgba(216,255,85,${intensity * 0.22})` : `rgba(255,255,255,${intensity * 0.35})`);
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(state.sx - dynRadius, state.sy - dynRadius, dynRadius * 2, dynRadius * 2);
    }

    return {
      state,
      ripples,
      onMove,
      onLeave,
      addRipple,
      update,
      drawSpotlightAndTrail
    };
  }

  global.PhotoInCode = global.PhotoInCode || {};
  global.PhotoInCode.Cursor = { createCursorSystem };
})(window);
