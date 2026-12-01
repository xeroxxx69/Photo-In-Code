/**
 * PHOTO-IN-CODE — Main Application Orchestrator
 * Coordinates the 60 FPS Canvas render loop, cinematic reveal,
 * breathing/ambient particles, calibration HUD, and UI controls.
 */
(function (global) {
  "use strict";

  const { Engine, Eyes, Cursor } = global.PhotoInCode;

  const REVEAL_DURATION = 2.6;
  const SCRAMBLE_GLYPHS = ".:-=+*#%@01/<>{}[]";
  const BG_GLYPHS = " .,:;~";
  const FONT_FAMILY = "ui-monospace, 'Cascadia Mono', 'SF Mono', Menlo, Consolas, monospace";

  const reduceMotionQuery = global.matchMedia("(prefers-reduced-motion: reduce)");
  let reduceMotion = reduceMotionQuery.matches;

  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d", { alpha: false });

  const dom = {
    intro: document.getElementById("intro"),
    dropRing: document.getElementById("dropRing"),
    fileInput: document.getElementById("fileInput"),
    sampleBtn: document.getElementById("sampleBtn"),
    dock: document.getElementById("dock"),
    panel: document.getElementById("panel"),
    togglePanel: document.getElementById("togglePanel"),
    density: document.getElementById("density"),
    resolution: document.getElementById("resolution"),
    resolutionVal: document.getElementById("resolutionVal"),
    brightness: document.getElementById("brightness"),
    brightnessVal: document.getElementById("brightnessVal"),
    contrast: document.getElementById("contrast"),
    contrastVal: document.getElementById("contrastVal"),
    blinkToggle: document.getElementById("blinkToggle"),
    calibBtn: document.getElementById("calibBtn"),
    themeBtn: document.getElementById("themeBtn"),
    replayBtn: document.getElementById("replayBtn"),
    exportBtn: document.getElementById("exportBtn"),
    newPhotoBtn: document.getElementById("newPhotoBtn"),
    status: document.getElementById("status")
  };

  const options = {
    density: "balanced",
    resolution: 9,
    brightness: 0,
    contrast: 1.12,
    theme: localStorage.getItem("photo-in-code-v2-theme") || "dark"
  };

  const eyeSystem = Eyes.createEyeSystem();
  const cursorSystem = Cursor.createCursorSystem();

  let currentImage = null;
  let portrait = null;
  let customCalib = null;
  let calibStep = null; // null or { points: [] }
  let grainPattern = null;
  let bloomCanvas = document.createElement("canvas");
  let bloomCtx = bloomCanvas.getContext("2d");

  let viewW = 0;
  let viewH = 0;
  let revealElapsed = 0;
  let totalTime = 0;
  let motionEnvelope = 1;
  let lastFrameTime = performance.now();
  let rafId = 0;
  let statusTimer = 0;

  // Ambient ASCII background particles
  const particles = Array.from({ length: 64 }, () => ({
    x: Math.random(),
    y: Math.random(),
    speed: 0.008 + Math.random() * 0.018,
    phase: Math.random() * Math.PI * 2,
    glyph: BG_GLYPHS[1 + Math.floor(Math.random() * (BG_GLYPHS.length - 1))],
    alpha: 0.08 + Math.random() * 0.16
  }));

  function showStatus(html, durationMs) {
    if (!dom.status) return;
    clearTimeout(statusTimer);
    if (!html) {
      dom.status.hidden = true;
      dom.status.innerHTML = "";
      return;
    }
    dom.status.innerHTML = html;
    dom.status.hidden = false;
    if (durationMs > 0) {
      statusTimer = setTimeout(() => {
        if (!calibStep) showStatus("", 0);
      }, durationMs);
    }
  }

  function buildGrainPattern() {
    const gc = document.createElement("canvas");
    gc.width = 128;
    gc.height = 128;
    const gctx = gc.getContext("2d");
    const img = gctx.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    gctx.putImageData(img, 0, 0);
    grainPattern = ctx.createPattern(gc, "repeat");
  }

  function applyThemeUI() {
    document.body.dataset.theme = options.theme;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.content = options.theme === "dark" ? "#07080a" : "#f3f4f6";
    }
    if (dom.themeBtn) {
      dom.themeBtn.textContent = options.theme === "dark" ? "LIGHT THEME" : "DARK THEME";
    }
  }

  function rebuild() {
    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    viewW = global.innerWidth;
    viewH = global.innerHeight;
    if (viewW <= 0 || viewH <= 0) return;

    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + "px";
    canvas.style.height = viewH + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!grainPattern) buildGrainPattern();
    if (currentImage) {
      portrait = Engine.buildPortraitGrid(currentImage, viewW, viewH, options, customCalib);
    }
  }

  function setPortraitSource(imgSource, label) {
    currentImage = imgSource;
    customCalib = null;
    calibStep = null;
    revealElapsed = 0;
    if (dom.intro) dom.intro.hidden = true;
    if (dom.dock) dom.dock.hidden = false;
    rebuild();
    showStatus(
      `${label || "Portrait"} loaded — eye regions auto-estimated. Press <b>C</b> or click <b>Calibrate Eyes</b> to fine-tune.`,
      6500
    );
  }

  function loadImageFile(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      showStatus("Unsupported file. Please choose a JPG, PNG, WebP, or GIF image.", 4000);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => setPortraitSource(img, "Photograph");
      img.onerror = () => showStatus("Could not decode that image file.", 4000);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function startCalibration() {
    if (!portrait) return;
    calibStep = { points: [] };
    revealElapsed = REVEAL_DURATION + 1;
    if (dom.calibBtn) dom.calibBtn.setAttribute("aria-pressed", "true");
    showStatus("Calibration 1/3: Click the centre of the <b>left eye</b>. <i>(Esc to cancel)</i>", 0);
  }

  function handleCalibrationClick(clientX, clientY) {
    if (!calibStep || !portrait) return;
    const nx = (clientX - portrait.offsetX) / (portrait.cols * portrait.cellW);
    const ny = (clientY - portrait.offsetY) / (portrait.rows * portrait.cellH);
    calibStep.points.push([nx, ny]);

    if (calibStep.points.length === 1) {
      showStatus("Calibration 2/3: Click the centre of the <b>right eye</b>. <i>(Esc to cancel)</i>", 0);
      return;
    }
    if (calibStep.points.length === 2) {
      showStatus("Calibration 3/3: Click the <b>bottom of the chin</b>. <i>(Esc to cancel)</i>", 0);
      return;
    }

    const [[lx, ly], [rx, ry], [, chinY]] = calibStep.points;
    const dx = Math.max(Math.abs(rx - lx), 0.04);
    const eyeY = (ly + ry) * 0.5;
    const chinSpan = Math.max(chinY - eyeY, 0.08);
    const aspect = (currentImage.width || 1) / (currentImage.height || 1);
    const ew = Engine.clamp(dx * 0.44, 0.04, 0.14);
    const eh = Engine.clamp(ew * aspect * 0.48, 0.025, 0.08);

    customCalib = {
      eyes: [
        { x: lx, y: ly, w: ew, h: eh },
        { x: rx, y: ry, w: ew, h: eh }
      ],
      face: {
        x: (lx + rx) * 0.5,
        y: eyeY + chinSpan * 0.25,
        w: dx,
        h: chinSpan * 0.85
      }
    };

    calibStep = null;
    if (dom.calibBtn) dom.calibBtn.setAttribute("aria-pressed", "false");
    rebuild();
    showStatus("Eye & face calibration applied.", 3500);
  }

  function exportPNG() {
    if (!portrait) return;
    const link = document.createElement("a");
    link.download = "photo-in-code.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
    showStatus("Saved <b>photo-in-code.png</b>.", 2500);
  }

  function drawBackground(isDark, motionScale) {
    ctx.fillStyle = isDark ? "#07080a" : "#f3f4f6";
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle studio radial vignette glow behind portrait
    const cx = viewW * 0.5;
    const cy = viewH * 0.46;
    const rad = Math.max(viewW, viewH) * 0.6;
    const bgGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    if (isDark) {
      bgGrad.addColorStop(0, "rgba(26, 31, 38, 0.42)");
      bgGrad.addColorStop(1, "rgba(7, 8, 10, 0)");
    } else {
      bgGrad.addColorStop(0, "rgba(255, 255, 255, 0.7)");
      bgGrad.addColorStop(1, "rgba(225, 228, 232, 0.3)");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, viewW, viewH);

    // Ambient floating ASCII particles
    ctx.font = `11px ${FONT_FAMILY}`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = isDark ? "rgb(185, 196, 210)" : "rgb(80, 86, 96)";
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const py = ((p.y - totalTime * p.speed * motionScale) % 1 + 1) % 1;
      const px = p.x + Math.sin(totalTime * 0.35 + p.phase) * 0.012 * motionScale;
      ctx.globalAlpha = p.alpha * (0.5 + 0.5 * Math.sin(totalTime + p.phase));
      ctx.fillText(p.glyph, px * viewW, py * viewH);
    }
    ctx.globalAlpha = 1;
  }

  function drawPostFX(isDark) {
    // Subtle dark-mode bloom
    if (isDark && portrait) {
      const bw = Math.max(1, Math.ceil(viewW / 4));
      const bh = Math.max(1, Math.ceil(viewH / 4));
      if (bloomCanvas.width !== bw || bloomCanvas.height !== bh) {
        bloomCanvas.width = bw;
        bloomCanvas.height = bh;
      }
      bloomCtx.drawImage(canvas, 0, 0, bw, bh);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.28;
      ctx.filter = "blur(6px)";
      ctx.drawImage(bloomCanvas, 0, 0, viewW, viewH);
      ctx.restore();
    }

    // Soft vignette
    const vig = ctx.createRadialGradient(
      viewW * 0.5,
      viewH * 0.5,
      Math.min(viewW, viewH) * 0.32,
      viewW * 0.5,
      viewH * 0.5,
      Math.max(viewW, viewH) * 0.72
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, isDark ? "rgba(0,0,0,0.58)" : "rgba(0,0,0,0.14)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, viewW, viewH);

    // Subtle film grain
    if (grainPattern) {
      ctx.save();
      ctx.globalAlpha = isDark ? 0.035 : 0.04;
      ctx.globalCompositeOperation = "overlay";
      ctx.translate((Math.random() * 128) | 0, (Math.random() * 128) | 0);
      ctx.fillStyle = grainPattern;
      ctx.fillRect(-128, -128, viewW + 256, viewH + 256);
      ctx.restore();
    }
  }

  function renderFrame(now) {
    rafId = requestAnimationFrame(renderFrame);
    const rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (viewW <= 0 || viewH <= 0) return;

    const targetMotion = calibStep ? 0 : reduceMotion ? 0.2 : 1;
    motionEnvelope += (targetMotion - motionEnvelope) * (1 - Math.exp(-4.5 * dt));
    const motionScale = motionEnvelope;
    totalTime += dt;
    revealElapsed += dt;

    const isDark = options.theme !== "light";
    cursorSystem.update(dt, totalTime, viewH, motionScale);
    eyeSystem.update(dt, totalTime, portrait, cursorSystem.state, motionScale);

    drawBackground(isDark, motionScale);

    if (portrait) {
      cursorSystem.drawSpotlightAndTrail(ctx, isDark, motionScale);

      const fadeIn = Engine.smoothstep(0, 0.85, revealElapsed);
      const breathe =
        (Math.sin(totalTime * 1.05) + 0.22 * Math.sin(totalTime * 2.1 - 0.65)) * 0.85 * motionScale;
      const sway = Math.sin(totalTime * 0.48) * motionScale;
      const cur = cursorSystem.state;
      const R = cur.radius;
      const R2 = R * R;

      ctx.font = `600 ${portrait.cellH * 1.08}px ${FONT_FAMILY}`;
      ctx.textBaseline = "top";

      let lastColor = "";
      let lastAlpha = -1;
      const highlights = [];

      const cells = portrait.cells;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const cellProgress = (revealElapsed - cell.delay) / 0.65;
        if (cellProgress <= 0) continue;

        let ch = cell.ch;
        let color = cell.color;
        let alpha = cell.alpha * fadeIn;
        const settled = Engine.smoothstep(0.55, 1.25, cellProgress);

        if (cellProgress < 1) {
          alpha *= cellProgress;
          const idx = ((totalTime * 26 + cell.seed * 60) | 0) % SCRAMBLE_GLYPHS.length;
          ch = SCRAMBLE_GLYPHS[idx];
        } else if (cell.eye) {
          const sampled = eyeSystem.sampleEyeCell(cell, portrait, isDark);
          if (sampled) {
            ch = sampled.ch;
            color = sampled.color;
          }
        }

        if (ch === " ") continue;

        let x = portrait.offsetX + cell.c * portrait.cellW;
        let y = portrait.offsetY + cell.r * portrait.cellH;

        // Organic layered chest/shoulder breathing (zeroed on face core)
        if (cell.breathWeight > 0) {
          const b = cell.breathWeight * settled;
          y -= breathe * 2.8 * b;
          const centerOffset = x - viewW * 0.5;
          x += (centerOffset * 0.0055 * breathe + sway * 1.25) * b;
        }

        // Coherent strand-based wavy hair breeze
        if (cell.hairWeight > 0) {
          const tHair = totalTime * cell.strandSpeed + cell.strandPhase;
          const wave1 = Math.sin(tHair - cell.r * 0.085);
          const wave2 = Math.sin(tHair * 0.53 + cell.c * 0.06 - cell.r * 0.04) * 0.55;
          const breeze = (0.35 + 0.65 * cell.windSide) * cell.hairWeight * motionScale * settled;
          x += (wave1 * 1.9 + wave2 * 1.4 + 0.55) * breeze;
          y += Math.cos(tHair * 0.7 + cell.r * 0.06) * 0.85 * breeze;
        }

        // Gentle low-frequency wave along outer silhouette and peripheral glyphs
        if (cell.waveWeight > 0) {
          const pWaveX =
            Math.sin(totalTime * 0.58 + cell.r * 0.075 + cell.c * 0.03) +
            0.45 * Math.sin(totalTime * 0.31 - cell.r * 0.045 + cell.c * 0.05);
          const pWaveY = Math.cos(totalTime * 0.44 + cell.c * 0.06 - cell.r * 0.04);
          const pAmp = cell.waveWeight * motionScale * settled;
          x += pWaveX * 1.35 * pAmp;
          y += pWaveY * 0.85 * pAmp;
          alpha *= 1 - 0.08 * cell.waveWeight * (0.5 - 0.5 * Math.cos(totalTime * 0.9 + cell.seed * 6.283));
        }

        // Smooth sinusoidal cursor wave reaction
        let glow = 0;
        if (cur.presence > 0.01 && motionScale > 0.05) {
          const dx = x - cur.sx;
          const dy = y - cur.sy;
          const d2 = dx * dx + dy * dy;
          if (d2 < R2) {
            const d = Math.sqrt(d2) || 1;
            const falloff = Math.pow(1 - d2 / R2, 2) * cur.presence;
            const wave = Math.sin(d * 0.075 - totalTime * 4.2);
            const push = (0.45 + 0.55 * wave) * falloff * (3.6 + cur.speed * 3.8) * motionScale;
            x += (dx / d) * push;
            y += (dy / d) * push;
            glow = Math.max(0, 0.5 + 0.5 * wave) * falloff * (0.42 + cur.speed * 0.35);
          }
        }

        // Soft expanding click ripples
        for (let rIdx = 0; rIdx < cursorSystem.ripples.length; rIdx++) {
          const rp = cursorSystem.ripples[rIdx];
          const age = totalTime - rp.t;
          const ringRadius = age * 380;
          const rdx = x - rp.x;
          const rdy = y - rp.y;
          const dist = Math.hypot(rdx, rdy);
          const band = 1 - Math.abs(dist - ringRadius) / 52;
          if (band > 0) {
            const k = band * band * (1 - age / 2.2);
            x += (rdx / (dist || 1)) * k * 9 * motionScale;
            y += (rdy / (dist || 1)) * k * 9 * motionScale;
            glow = Math.max(glow, k * 0.75);
          }
        }

        if (color !== lastColor) {
          ctx.fillStyle = color;
          lastColor = color;
        }
        if (Math.abs(alpha - lastAlpha) > 0.02) {
          ctx.globalAlpha = alpha;
          lastAlpha = alpha;
        }

        ctx.fillText(ch, x, y);
        if (glow > 0.05) {
          highlights.push(ch, x, y, glow);
        }
      }

      if (highlights.length) {
        ctx.fillStyle = isDark ? "#d8ff55" : "#111111";
        for (let h = 0; h < highlights.length; h += 4) {
          ctx.globalAlpha = Math.min(0.85, highlights[h + 3]);
          ctx.fillText(highlights[h], highlights[h + 1], highlights[h + 2]);
        }
      }
      ctx.globalAlpha = 1;

      // Calibration overlay guide
      if (calibStep) {
        ctx.save();
        ctx.strokeStyle = "#d8ff55";
        ctx.fillStyle = "#d8ff55";
        ctx.lineWidth = 1.5;
        for (const [px, py] of calibStep.points) {
          const sx = portrait.offsetX + px * portrait.cols * portrait.cellW;
          const sy = portrait.offsetY + py * portrait.rows * portrait.cellH;
          ctx.beginPath();
          ctx.arc(sx, sy, 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    drawPostFX(isDark);
  }

  // Event listeners
  function onPointerMove(e) {
    cursorSystem.onMove(e.clientX, e.clientY);
  }
  function onPointerLeave() {
    cursorSystem.onLeave();
  }
  function onPointerDown(e) {
    if (e.target.closest && e.target.closest("#intro, #dock, #panel, #status")) return;
    if (calibStep) {
      handleCalibrationClick(e.clientX, e.clientY);
      return;
    }
    cursorSystem.onMove(e.clientX, e.clientY);
    cursorSystem.addRipple(e.clientX, e.clientY, totalTime);
  }

  function onDragOver(e) {
    e.preventDefault();
    if (dom.dropRing) dom.dropRing.hidden = false;
  }
  function onDragLeave(e) {
    if (e.relatedTarget === null && dom.dropRing) dom.dropRing.hidden = true;
  }
  function onDrop(e) {
    e.preventDefault();
    if (dom.dropRing) dom.dropRing.hidden = true;
    loadImageFile(e.dataTransfer.files[0]);
  }

  function onKeyDown(e) {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    const k = e.key.toLowerCase();
    if (k === "c") startCalibration();
    else if (k === "t") {
      options.theme = options.theme === "dark" ? "light" : "dark";
      localStorage.setItem("photo-in-code-v2-theme", options.theme);
      applyThemeUI();
      rebuild();
    } else if (k === "b") {
      if (dom.blinkToggle) {
        dom.blinkToggle.checked = !dom.blinkToggle.checked;
        eyeSystem.setBlinkEnabled(dom.blinkToggle.checked);
      }
    } else if (k === "r") {
      revealElapsed = 0;
    } else if (k === "s") {
      exportPNG();
    } else if (k === "escape" && calibStep) {
      calibStep = null;
      if (dom.calibBtn) dom.calibBtn.setAttribute("aria-pressed", "false");
      showStatus("Calibration cancelled.", 2000);
    }
  }

  let resizeTimer = 0;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(rebuild, 120);
  }

  function onMotionChange(e) {
    reduceMotion = e.matches;
  }

  // Bind DOM controls
  if (dom.fileInput) {
    dom.fileInput.addEventListener("change", () => {
      loadImageFile(dom.fileInput.files[0]);
      dom.fileInput.value = "";
    });
  }
  if (dom.sampleBtn) {
    dom.sampleBtn.addEventListener("click", () => {
      setPortraitSource(Engine.createSamplePortrait(), "Studio Sample");
    });
  }
  if (dom.newPhotoBtn && dom.fileInput) {
    dom.newPhotoBtn.addEventListener("click", () => dom.fileInput.click());
  }
  if (dom.togglePanel && dom.panel) {
    dom.togglePanel.addEventListener("click", () => {
      const open = dom.panel.hidden;
      dom.panel.hidden = !open;
      dom.togglePanel.setAttribute("aria-expanded", String(open));
    });
  }
  if (dom.density) {
    dom.density.addEventListener("change", () => {
      options.density = dom.density.value;
      rebuild();
    });
  }
  if (dom.resolution) {
    dom.resolution.addEventListener("input", () => {
      options.resolution = Number(dom.resolution.value);
      if (dom.resolutionVal) dom.resolutionVal.textContent = options.resolution + "px";
      rebuild();
    });
  }
  if (dom.brightness) {
    dom.brightness.addEventListener("input", () => {
      options.brightness = Number(dom.brightness.value);
      if (dom.brightnessVal) dom.brightnessVal.textContent = (options.brightness > 0 ? "+" : "") + options.brightness;
      rebuild();
    });
  }
  if (dom.contrast) {
    dom.contrast.addEventListener("input", () => {
      options.contrast = Number(dom.contrast.value);
      if (dom.contrastVal) dom.contrastVal.textContent = options.contrast.toFixed(2);
      rebuild();
    });
  }
  if (dom.blinkToggle) {
    dom.blinkToggle.addEventListener("change", () => {
      eyeSystem.setBlinkEnabled(dom.blinkToggle.checked);
    });
  }
  if (dom.calibBtn) dom.calibBtn.addEventListener("click", startCalibration);
  if (dom.themeBtn) {
    dom.themeBtn.addEventListener("click", () => {
      options.theme = options.theme === "dark" ? "light" : "dark";
      localStorage.setItem("photo-in-code-v2-theme", options.theme);
      applyThemeUI();
      rebuild();
    });
  }
  if (dom.replayBtn) dom.replayBtn.addEventListener("click", () => { revealElapsed = 0; });
  if (dom.exportBtn) dom.exportBtn.addEventListener("click", exportPNG);

  global.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerleave", onPointerLeave);
  global.addEventListener("blur", onPointerLeave);
  global.addEventListener("pointerdown", onPointerDown);
  global.addEventListener("dragover", onDragOver);
  global.addEventListener("dragleave", onDragLeave);
  global.addEventListener("drop", onDrop);
  global.addEventListener("keydown", onKeyDown);
  global.addEventListener("resize", onResize);
  if (reduceMotionQuery.addEventListener) reduceMotionQuery.addEventListener("change", onMotionChange);

  global.addEventListener("beforeunload", () => {
    cancelAnimationFrame(rafId);
    global.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerleave", onPointerLeave);
    global.removeEventListener("blur", onPointerLeave);
    global.removeEventListener("pointerdown", onPointerDown);
    global.removeEventListener("dragover", onDragOver);
    global.removeEventListener("dragleave", onDragLeave);
    global.removeEventListener("drop", onDrop);
    global.removeEventListener("keydown", onKeyDown);
    global.removeEventListener("resize", onResize);
  });

  applyThemeUI();
  rebuild();
  rafId = requestAnimationFrame(renderFrame);
})(window);
