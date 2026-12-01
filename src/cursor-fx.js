/**
 * PHOTO-IN-CODE — Cursor Spotlight, Trail & Ripple System (V3)
 * Smooth frame-rate-independent pointer tracking, trailing glow,
 * radial spotlight, and expanding click ripples.
 */
(function (global) {
  "use strict";

  function createCursorSystem() {
    const state = {
      x: 0,
      y: 0,
      sx: 0,
      sy: 0,
      active: false,
      presence: 0,
      radius: 180
    };

    const trail = [];
    const MAX_TRAIL = 12;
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
      state.radius = Math.max(100, viewportH * 0.16);

      const posLerp = 1 - Math.exp(-10 * dt);
      state.sx += (state.x - state.sx) * posLerp;
      state.sy += (state.y - state.sy) * posLerp;

      const targetPresence = state.active ? 1 : 0;
      const presLerp = 1 - Math.exp(-(state.active ? 5.5 : 3.5) * dt);
      state.presence += (targetPresence - state.presence) * presLerp;

      if (state.presence > 0.03 && motionScale > 0.05) {
        trail.unshift({ x: state.sx, y: state.sy });
        if (trail.length > MAX_TRAIL) trail.length = MAX_TRAIL;
      } else if (trail.length) {
        trail.pop();
      }

      for (let i = ripples.length - 1; i >= 0; i--) {
        if (time - ripples[i].t > 2.5) ripples.splice(i, 1);
      }
    }

    function drawSpotlightAndTrail(ctx, toWorld, zoom, isDark, motionScale) {
      const pres = state.presence;
      if (pres <= 0.01) return;

      const R = state.radius / zoom;
      const [mx, my] = toWorld(state.sx, state.sy);

      if (motionScale > 0.1 && trail.length > 1) {
        for (let i = trail.length - 1; i >= 1; i--) {
          const [tx, ty] = toWorld(trail[i].x, trail[i].y);
          const frac = 1 - i / trail.length;
          const tr = R * (0.35 + 0.45 * frac);
          const alpha = frac * frac * pres * (isDark ? 0.035 : 0.14);
          const tg = ctx.createRadialGradient(tx, ty, 0, tx, ty, tr);
          tg.addColorStop(0, isDark ? `rgba(255,255,255,${alpha})` : `rgba(255,255,255,${alpha})`);
          tg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = tg;
          ctx.fillRect(tx - tr, ty - tr, tr * 2, tr * 2);
        }
      }

      const spot = ctx.createRadialGradient(mx, my, 0, mx, my, R * 1.3);
      spot.addColorStop(0, isDark ? `rgba(255,255,255,${0.12 * pres})` : `rgba(255,255,255,${0.5 * pres})`);
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(mx - R * 1.3, my - R * 1.3, R * 2.6, R * 2.6);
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
