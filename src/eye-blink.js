/**
 * PHOTO-IN-CODE — Realistic Eye Tracking & Natural Blinking System
 * Smoothly interpolates binocular gaze within eye-socket boundaries and
 * drives randomized, asymmetric natural blinking.
 */
(function (global) {
  "use strict";

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function createEyeSystem() {
    const gaze = { x: 0, y: 0, vx: 0, vy: 0 };
    const blink = {
      enabled: true,
      progress: 0, // 0 = open, 1 = closed
      nextBlinkIn: 2.2 + Math.random() * 2.5,
      active: false,
      elapsed: 0,
      duration: 0.19,
      pendingDouble: false
    };

    function scheduleNextBlink(allowDouble) {
      if (allowDouble && Math.random() < 0.22) {
        blink.pendingDouble = true;
        blink.nextBlinkIn = 0.16 + Math.random() * 0.12;
      } else {
        blink.pendingDouble = false;
        blink.nextBlinkIn = 2.3 + Math.random() * 4.3;
      }
    }

    function update(dt, time, portrait, cursor, motionScale) {
      // 1. Binocular gaze tracking with smooth acceleration & deceleration
      let targetX = 0;
      let targetY = 0;

      if (portrait && portrait.eyes.length) {
        const eyes = portrait.eyes;
        let sumX = 0;
        let sumY = 0;
        for (let i = 0; i < eyes.length; i++) {
          sumX += portrait.offsetX + eyes[i].cx * portrait.cellW;
          sumY += portrait.offsetY + eyes[i].cy * portrait.cellH;
        }
        const midX = sumX / eyes.length;
        const midY = sumY / eyes.length;

        // Subtle natural idle micro-drift when cursor is away
        const idleX = Math.sin(time * 0.45) * 0.12 * motionScale;
        const idleY = Math.cos(time * 0.33) * 0.07 * motionScale;

        if (cursor.presence > 0.01) {
          const dx = (cursor.sx - midX) / 260;
          const dy = (cursor.sy - midY) / 260;
          // Soft hyperbolic tangent keeps pupil movement naturally bounded inside socket
          const trackedX = Math.tanh(dx * 1.15);
          const trackedY = Math.tanh(dy * 1.15) * 0.72;
          targetX = idleX + (trackedX - idleX) * cursor.presence;
          targetY = idleY + (trackedY - idleY) * cursor.presence;
        } else {
          targetX = idleX;
          targetY = idleY;
        }
      }

      // Exponential smoothing for natural human-like eye acceleration & settling
      const followRate = 1 - Math.exp(-7.5 * dt);
      gaze.x += (targetX - gaze.x) * followRate;
      gaze.y += (targetY - gaze.y) * followRate;

      // 2. Natural randomized blinking (independent of cursor movement)
      if (!blink.enabled || motionScale <= 0.05) {
        blink.progress = 0;
        blink.active = false;
        return;
      }

      if (!blink.active) {
        blink.nextBlinkIn -= dt;
        if (blink.nextBlinkIn <= 0) {
          blink.active = true;
          blink.elapsed = 0;
          blink.duration = 0.16 + Math.random() * 0.08;
        }
        blink.progress = 0;
      } else {
        blink.elapsed += dt;
        const u = blink.elapsed / blink.duration;
        if (u >= 1) {
          blink.active = false;
          blink.progress = 0;
          scheduleNextBlink(!blink.pendingDouble);
        } else {
          // Asymmetric eyelid curve: fast close (0..0.38), smooth open (0.38..1.0)
          if (u < 0.38) {
            const k = u / 0.38;
            blink.progress = Math.sin(k * Math.PI * 0.5);
          } else {
            const k = (u - 0.38) / 0.62;
            blink.progress = Math.cos(k * Math.PI * 0.5);
          }
        }
      }
    }

    /**
     * Resolves the rendered character & color for a cell inside an eye socket.
     */
    function sampleEyeCell(cell, portrait, isDark) {
      const eye = cell.eye;
      if (!eye) return null;

      // Shift sampling within the socket along gaze vector (never moving the face)
      const shiftC = Math.round(gaze.x * 2.1);
      const shiftR = Math.round(gaze.y * 1.2);
      const srcRow = portrait.grid[cell.r - shiftR];
      const src = srcRow && srcRow[cell.c - shiftC];

      let ch = cell.ch;
      let color = cell.color;
      if (src && src.eye && Math.abs(eye.u) < 0.88 && Math.abs(eye.v) < 0.88) {
        ch = src.ch;
        color = src.color;
      }

      // Eyelid closure from top to bottom
      if (blink.progress > 0.04) {
        const lidLine = -1.05 + 2.25 * blink.progress;
        if (eye.v < lidLine - 0.25) {
          const region = portrait.eyes.find((er) => er.cells.includes(cell));
          if (region && region.lidCell) {
            ch = region.lidCell.ch;
            color = region.lidCell.color;
          }
        } else if (eye.v < lidLine + 0.28) {
          ch = "-";
          color = isDark ? "#2c2e33" : "#1c1d20";
        }
      }

      return { ch, color };
    }

    return {
      gaze,
      blink,
      update,
      sampleEyeCell,
      setBlinkEnabled(val) {
        blink.enabled = Boolean(val);
        if (!blink.enabled) {
          blink.active = false;
          blink.progress = 0;
        }
      }
    };
  }

  global.PhotoInCode = global.PhotoInCode || {};
  global.PhotoInCode.Eyes = { createEyeSystem, clamp };
})(window);
