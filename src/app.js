/**
 * PHOTO-IN-CODE — Main Renderer & Interaction Controller (V3)
 * Restores the classic dark aesthetic, animated ASCII backdrop,
 * cinematic close-up reveal, flowing hair & breathing motion,
 * eye tracking, blinking, cursor spotlight, ripples, bloom, and grain.
 */
(function (global) {
  "use strict";

  const { Engine, Eyes, Cursor } = global.PhotoInCode;

  const DOT = ".";
  const FONT = "'Courier New', ui-monospace, Menlo, monospace";

  const reduceMotion = global.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const easeOut = (x) => 1 - Math.pow(1 - Engine.clamp(x, 0, 1), 3);

  const canvas = document.getElementById("portrait");
  const ctx = canvas.getContext("2d");
  const welcome = document.getElementById("welcome");
  const toast = document.getElementById("toast");
  const controls = document.getElementById("controls");
  const picker = document.getElementById("picker");

  const eyeSystem = Eyes.createEyeSystem();
  const cursorSystem = Cursor.createCursorSystem();

  let theme = localStorage.getItem("photo-in-code-theme") || "dark";
  let currentImage = null;
  let portrait = null;
  let customCalib = null;
  let calib = null;
  let debug = false;

  let viewW = 0;
  let viewH = 0;
  let totalTime = 0;
  let revealTime = 0;
  let motionEnvelope = 1;
  let lastNow = performance.now();

  let grainPattern = null;
  const bloomCanvas = document.createElement("canvas");
  const bloomCtx = bloomCanvas.getContext("2d");

  const dust = Array.from({ length: 90 }, () => ({
    x: Math.random(),
    y: Math.random(),
    s: 0.2 + Math.random() * 0.8,
    p: Math.random() * 6.283
  }));

  function showToast(html) {
    if (!toast) return;
    toast.innerHTML = html;
    toast.hidden = !html;
  }

  function syncControlStates() {
    if (!controls) return;
    const dbgBtn = controls.querySelector('[data-action="debug"]');
    const calBtn = controls.querySelector('[data-action="calibrate"]');
    if (dbgBtn) dbgBtn.setAttribute("aria-pressed", String(debug));
    if (calBtn) calBtn.setAttribute("aria-pressed", String(Boolean(calib && !calib.done)));
  }

  function buildGrain() {
    const gc = document.createElement("canvas");
    gc.width = gc.height = 160;
    const g = gc.getContext("2d");
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    grainPattern = ctx.createPattern(gc, "repeat");
  }

  function applyTheme() {
    document.body.dataset.theme = theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.content = theme === "dark" ? "#050506" : "#f2f2f2";
    if (portrait) Engine.applyThemeToPortrait(portrait, theme);
    buildGrain();
  }

  function build() {
    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    viewW = global.innerWidth;
    viewH = global.innerHeight;
    if (viewW <= 0 || viewH <= 0) return;

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + "px";
    canvas.style.height = viewH + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!grainPattern) buildGrain();
    if (currentImage) {
      portrait = Engine.buildPortrait(currentImage, viewW, viewH, theme, customCalib);
    }
  }

  function loadImage(src) {
    const img = new Image();
    img.onload = () => {
      currentImage = img;
      customCalib = null;
      calib = null;
      revealTime = 0;
      if (welcome) welcome.hidden = true;
      if (controls) controls.hidden = false;
      syncControlStates();
      build();
      showToast("Photo loaded. Press <b>C</b> (or tap <b>CALIBRATE</b>) and click your eyes and chin to calibrate gaze.");
      setTimeout(() => {
        if (!calib) showToast("");
      }, 7500);
    };
    img.onerror = () => showToast("Could not read that image. Try a JPG, PNG or WebP file.");
    img.src = src;
  }

  function loadFile(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      showToast("Please choose an image file (JPG, PNG, WebP, or GIF).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => loadImage(reader.result);
    reader.readAsDataURL(file);
  }

  const CALIB_STEPS = [
    "the centre of the eye on the <b>left</b> of the screen",
    "the centre of the eye on the <b>right</b> of the screen",
    "the <b>bottom of the chin</b>"
  ];

  function startCalib() {
    if (!portrait) return;
    calib = { pts: [] };
    revealTime = Engine.REVEAL_SECONDS + 10;
    syncControlStates();
    showToast(`Set-up 1/3: click ${CALIB_STEPS[0]}. <i>(Esc to cancel)</i>`);
  }

  function calibClick(x, y) {
    if (!calib || !portrait) return;
    calib.pts.push([
      (x - portrait.offsetX) / (portrait.cols * portrait.cellW),
      (y - portrait.offsetY) / (portrait.rows * portrait.cellH)
    ]);
    const n = calib.pts.length;
    if (n < 3) {
      showToast(`Set-up ${n + 1}/3: click ${CALIB_STEPS[n]}.`);
      return;
    }

    const [[lx, ly], [rx, ry], [, chinY]] = calib.pts;
    const dx = Math.max(Math.abs(rx - lx), 0.04);
    const eyeY = (ly + ry) * 0.5;
    const chinSpan = Math.max(chinY - eyeY, 0.06);
    const aspect = (currentImage.width || 1) / (currentImage.height || 1);
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const ew = r3(dx * 0.45);
    const eh = r3(Math.max(dx * 0.45 * aspect * 0.42, 0.025));

    customCalib = {
      eyes: [
        { x: r3(lx), y: r3(ly), w: ew, h: eh },
        { x: r3(rx), y: r3(ry), w: ew, h: eh }
      ],
      face: {
        x: r3((lx + rx) * 0.5),
        y: r3(eyeY + chinSpan * 0.25),
        w: r3(dx),
        h: r3(chinSpan * 0.83)
      }
    };

    calib = { done: true };
    build();
    syncControlStates();
    showToast("Done! Blinking and eye tracking calibrated. <i>Press D to inspect green shapes. Click anywhere to close.</i>");
  }

  function toggleTheme() {
    theme = theme === "dark" ? "paper" : "dark";
    localStorage.setItem("photo-in-code-theme", theme);
    applyTheme();
  }

  function saveFrame() {
    if (!portrait) return;
    const a = document.createElement("a");
    a.download = "photo-in-code.png";
    a.href = canvas.toDataURL("image/png");
    a.click();
  }

  function toggleDebug() {
    debug = !debug;
    syncControlStates();
  }

  function drawBackdrop(t, motion, dark) {
    if (!portrait || !portrait.bg) return;
    const bg = portrait.bg;
    ctx.font = `${bg.h * 0.95}px ${FONT}`;
    ctx.textBaseline = "top";
    ctx.fillStyle = dark ? "rgb(200,200,200)" : "rgb(90,90,90)";
    const tm = t * motion;
    const fade = Engine.smooth(0, 1.5, t);

    for (let r = 0; r < bg.rows; r++) {
      for (let c = 0; c < bg.cols; c++) {
        if (bg.skip[r * bg.cols + c]) continue;
        const n = Math.sin(c * 0.09 + tm * 0.35) + Math.sin(r * 0.15 - tm * 0.25 + c * 0.03) + Math.sin((c + r) * 0.05 + tm * 0.2);
        const v = (n + 3) / 6;
        const u = c / bg.cols;
        const w = r / bg.rows;
        const beam = Math.exp(-Math.pow((u - 0.15 - w * 0.55) * 4.2, 2)) * (1 - w * 0.5);
        const level = v * (0.35 + beam * 0.9);
        if (level < 0.26) continue;
        ctx.globalAlpha = fade * Engine.clamp((level - 0.26) * (dark ? 0.9 : 0.6), 0, 0.45);
        ctx.fillText(DOT, c * bg.w, r * bg.h);
      }
    }

    ctx.globalAlpha = 1;
    ctx.fillStyle = dark ? "rgba(255,255,255,0.35)" : "rgba(0,0,0,0.2)";
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i];
      const x = ((d.x + t * 0.004 * d.s) % 1) * viewW;
      const y = ((d.y - t * 0.006 * d.s + 1) % 1) * viewH + Math.sin(t * 0.5 + d.p) * 8;
      ctx.fillRect(x, y, d.s * 1.8, d.s * 1.8);
    }
  }

  function drawBloom() {
    const bw = Math.max(1, Math.ceil(viewW / 3));
    const bh = Math.max(1, Math.ceil(viewH / 3));
    if (bloomCanvas.width !== bw || bloomCanvas.height !== bh) {
      bloomCanvas.width = bw;
      bloomCanvas.height = bh;
    }
    bloomCtx.drawImage(canvas, 0, 0, bw, bh);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.6;
    ctx.filter = "blur(5px)";
    ctx.drawImage(bloomCanvas, 0, 0, viewW, viewH);
    ctx.restore();
  }

  function drawLens(t, dark) {
    const cx = viewW * 0.5;
    const cy = viewH * 0.5;
    const vig = ctx.createRadialGradient(cx, cy, viewH * 0.45, cx, cy, viewW * 0.66);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, dark ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.25)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, viewW, viewH);

    if (grainPattern) {
      ctx.save();
      ctx.globalAlpha = dark ? 0.05 : 0.06;
      ctx.globalCompositeOperation = "overlay";
      ctx.translate(Math.random() * 160, Math.random() * 160);
      ctx.fillStyle = grainPattern;
      ctx.fillRect(-160, -160, viewW + 160, viewH + 160);
      ctx.restore();
    }

    const fadeIn = 1 - Engine.smooth(0, 1.2, t);
    if (fadeIn > 0) {
      ctx.fillStyle = `rgba(0,0,0,${fadeIn})`;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = (now - lastNow) / 1000;
    lastNow = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    if (viewW <= 0 || viewH <= 0) return;

    const targetMotion = calib && !calib.done ? 0 : reduceMotion ? 0.2 : 1;
    motionEnvelope += (targetMotion - motionEnvelope) * (1 - Math.exp(-5 * dt));
    const motion = motionEnvelope;
    totalTime += dt;
    revealTime += dt;

    const dark = theme !== "paper";
    ctx.fillStyle = dark ? "#050505" : "#f2f2f2";
    ctx.fillRect(0, 0, viewW, viewH);
    if (!portrait) return;

    cursorSystem.update(dt, revealTime, viewH, motion);
    drawBackdrop(revealTime, motion, dark);

    const face = portrait.face;
    const eyeY = portrait.eyes.length ? portrait.eyes[0].cy / portrait.rows : face.y;
    const intro = easeOut(revealTime / (Engine.REVEAL_SECONDS + 1.6));
    const fx = portrait.offsetX + face.x * portrait.cols * portrait.cellW;
    const fy = portrait.offsetY + (eyeY + (face.y - eyeY) * intro) * portrait.rows * portrait.cellH;
    const zoom =
      (1 + (1 - intro) * 0.9 * motion) *
      (1 + motion * 0.05 * Engine.smooth(Engine.REVEAL_SECONDS, Engine.REVEAL_SECONDS + 5, revealTime) * (0.5 - 0.5 * Math.cos(totalTime * 0.14)));
    const driftX = Math.sin(totalTime * 0.21) * 8 * motion;
    const driftY = Math.cos(totalTime * 0.17) * 5 * motion;
    const breathe = Math.sin(totalTime * 1.25) * motion;

    ctx.save();
    ctx.translate(fx + driftX, fy + driftY);
    ctx.scale(zoom, zoom);
    ctx.translate(-fx, -fy);

    const toWorld = (sx, sy) => [(sx - fx - driftX) / zoom + fx, (sy - fy - driftY) / zoom + fy];
    const [mx, my] = toWorld(cursorSystem.state.sx, cursorSystem.state.sy);
    const R = cursorSystem.state.radius / zoom;
    const pres = cursorSystem.state.presence;

    cursorSystem.drawSpotlightAndTrail(ctx, toWorld, zoom, dark, motion);
    eyeSystem.update(dt, totalTime, portrait, mx, my, pres, motion);

    const chestX = portrait.offsetX + portrait.cols * portrait.cellW * 0.5;
    const rippleWorld = cursorSystem.ripples.map((rp) => {
      const [x, y] = toWorld(rp.x, rp.y);
      return { x, y, age: revealTime - rp.t };
    });

    ctx.font = `bold ${portrait.cellH * 1.62}px ${FONT}`;
    ctx.textBaseline = "middle";
    let lastColor = "";
    let lastAlpha = -1;
    const glowing = [];

    const cells = portrait.cells;
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const p = (revealTime - cell.delay) / 0.7;
      if (p <= 0) continue;

      const ch = DOT;
      let color = cell.color;
      let alpha = cell.ink !== undefined ? cell.ink : cell.fade;
      if (p < 1) {
        const pulse = 0.65 + 0.35 * Math.sin(revealTime * 16 + cell.seed * 12);
        alpha *= p * pulse;
      }
      if (alpha < 0.03) continue;

      let x = portrait.offsetX + (cell.c + 0.5) * portrait.cellW;
      let y = portrait.offsetY + (cell.r + 0.5) * portrait.cellH;
      let glow = dark && p >= 1 ? (cell.glowBase || 0) : 0;

      const lower = Engine.smooth(0.45, 1, cell.body);
      y -= breathe * 3.0 * lower;
      x += (x - chestX) * 0.0055 * breathe * lower + Math.sin(totalTime * 0.55) * 1.4 * lower * motion;

      if (cell.hair) {
        const w = cell.hair * motion * cell.sAmp;
        const sp = cell.sSpeed;
        const ph = cell.sPhase;
        const gust = Math.pow(0.5 + 0.5 * Math.sin(totalTime * sp + ph - cell.r * 0.09), 2);
        const flutter = Math.sin(totalTime * sp * 3.1 + cell.r * 0.35 + ph * 2) * 0.25;
        x += (gust * 2.2 + flutter) * w * portrait.cellW;
        y += (-0.2 * gust * 2.2) * w * portrait.cellH * 0.6;
      }

      if (cell.eye && p >= 1) {
        const sampled = eyeSystem.sampleEyeCell(cell, portrait, dark);
        if (sampled) {
          color = sampled.color;
        }
      }

      if (pres > 0.01) {
        const dx = x - mx;
        const dy = y - my;
        const d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 1;
          const f = Math.pow(1 - d2 / (R * R), 2) * pres;
          const wave = Math.sin(d * 0.09 - totalTime * 6);
          const push = wave * f * 4.2 * motion;
          x += (dx / d) * push;
          y += (dy / d) * push;
          glow = Math.max(0, wave) * f * 0.55;
        }
      }

      for (let rIdx = 0; rIdx < rippleWorld.length; rIdx++) {
        const rp = rippleWorld[rIdx];
        const radius = rp.age * 420;
        const rdx = x - rp.x;
        const rdy = y - rp.y;
        const rd = Math.hypot(rdx, rdy);
        const band = 1 - Math.abs(rd - radius) / 50;
        if (band > 0) {
          const k = band * band * (1 - rp.age / 2.5);
          x += (rdx / (rd || 1)) * k * 9;
          y += (rdy / (rd || 1)) * k * 9;
          glow = Math.max(glow, k);
        }
      }

      if (p >= 1 && Engine.hash(cell.c, cell.r, Math.floor(totalTime * 4)) > 0.996) {
        glow = Math.max(glow, 0.55);
      }

      const qAlpha = Math.round(alpha * 20) / 20;
      if (color !== lastColor) {
        ctx.fillStyle = color;
        lastColor = color;
      }
      if (qAlpha !== lastAlpha) {
        ctx.globalAlpha = qAlpha;
        lastAlpha = qAlpha;
      }
      ctx.fillText(ch, x, y);
      if (glow > 0.04) glowing.push(ch, x, y, glow * cell.fade);
    }

    ctx.fillStyle = dark ? "#fff3d6" : "#000000";
    for (let i = 0; i < glowing.length; i += 4) {
      ctx.globalAlpha = Math.min(1, glowing[i + 3] * 0.8);
      ctx.fillText(glowing[i], glowing[i + 1], glowing[i + 2]);
    }
    ctx.globalAlpha = 1;

    if (debug) {
      ctx.globalAlpha = 0.4;
      ctx.drawImage(currentImage, portrait.offsetX, portrait.offsetY, portrait.cols * portrait.cellW, portrait.rows * portrait.cellH);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "lime";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(
        portrait.offsetX + face.x * portrait.cols * portrait.cellW,
        portrait.offsetY + face.y * portrait.rows * portrait.cellH,
        face.w * portrait.cols * portrait.cellW,
        face.h * portrait.rows * portrait.cellH,
        0, 0, Math.PI * 2
      );
      for (let i = 0; i < portrait.eyes.length; i++) {
        const e = portrait.eyes[i];
        ctx.moveTo(portrait.offsetX + (e.cx + e.rx) * portrait.cellW, portrait.offsetY + e.cy * portrait.cellH);
        ctx.ellipse(portrait.offsetX + e.cx * portrait.cellW, portrait.offsetY + e.cy * portrait.cellH, e.rx * portrait.cellW, e.ry * portrait.cellH, 0, 0, Math.PI * 2);
      }
      ctx.stroke();
    }

    ctx.restore();
    if (dark) drawBloom();
    drawLens(revealTime, dark);
  }

  // Events
  global.addEventListener("dragover", (e) => e.preventDefault());
  global.addEventListener("drop", (e) => {
    e.preventDefault();
    loadFile(e.dataTransfer.files[0]);
  });
  if (picker) {
    picker.addEventListener("change", () => {
      loadFile(picker.files[0]);
      picker.value = "";
    });
  }

  if (controls) {
    controls.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "open" && picker) picker.click();
      else if (action === "calibrate") startCalib();
      else if (action === "theme") toggleTheme();
      else if (action === "replay") { revealTime = 0; }
      else if (action === "debug") toggleDebug();
      else if (action === "save") saveFrame();
    });
  }

  global.addEventListener("pointermove", (e) => cursorSystem.onMove(e.clientX, e.clientY));
  document.addEventListener("pointerleave", () => cursorSystem.onLeave());
  global.addEventListener("blur", () => cursorSystem.onLeave());
  global.addEventListener("pointerdown", (e) => {
    if (e.target.closest && e.target.closest("#welcome, #toast pre, #controls")) return;
    if (calib && calib.done) {
      calib = null;
      showToast("");
      syncControlStates();
      return;
    }
    if (calib) {
      calibClick(e.clientX, e.clientY);
      return;
    }
    cursorSystem.onMove(e.clientX, e.clientY);
    cursorSystem.addRipple(e.clientX, e.clientY, revealTime);
  });

  global.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (k === "t") toggleTheme();
    if (k === "s") saveFrame();
    if (k === "r") { revealTime = 0; }
    if (k === "d") toggleDebug();
    if (k === "c") startCalib();
    if (k === "escape" && calib) {
      calib = null;
      showToast("");
      syncControlStates();
    }
  });

  let resizeTimer;
  global.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(build, 150);
  });

  applyTheme();
  build();
  if (welcome) welcome.hidden = false;
  requestAnimationFrame(frame);
})(window);
