/**
 * PHOTO-IN-CODE — Original ASCII Portrait Engine
 * Converts an image into a responsive, luminance- and detail-mapped
 * ASCII character grid with automatic eye-region estimation.
 */
(function (global) {
  "use strict";

  const RAMPS = {
    minimal: " .:-=+*#%@",
    balanced: " .,:;i1tfLCG08@",
    detailed: " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
    dense: " .:-=+*#%@MW8&B$"
  };

  const CHAR_RATIO = 0.6;

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /**
   * Estimates left & right eye centers and face bounds from luminance valleys
   * in the upper-middle portrait band when no manual calibration is set.
   */
  function estimateFaceAndEyes(grid, cols, rows) {
    const yStart = Math.floor(rows * 0.22);
    const yEnd = Math.floor(rows * 0.48);
    const xLeftMin = Math.floor(cols * 0.25);
    const xLeftMax = Math.floor(cols * 0.47);
    const xRightMin = Math.floor(cols * 0.53);
    const xRightMax = Math.floor(cols * 0.75);

    let bestLeft = { x: 0.41, y: 0.36, score: Infinity };
    let bestRight = { x: 0.59, y: 0.36, score: Infinity };

    for (let r = yStart; r <= yEnd; r++) {
      for (let c = xLeftMin; c <= xLeftMax; c++) {
        const cell = grid[r] && grid[r][c];
        if (!cell) continue;
        // Prefer dark eye core surrounded by lighter brow/cheek
        const neighbors =
          ((grid[r - 2] && grid[r - 2][c] ? grid[r - 2][c].lum : cell.lum) +
            (grid[r + 2] && grid[r + 2][c] ? grid[r + 2][c].lum : cell.lum)) *
          0.5;
        const score = cell.lum - (neighbors - cell.lum) * 0.65;
        if (score < bestLeft.score) {
          bestLeft = { x: c / cols, y: r / rows, score };
        }
      }
      for (let c = xRightMin; c <= xRightMax; c++) {
        const cell = grid[r] && grid[r][c];
        if (!cell) continue;
        const neighbors =
          ((grid[r - 2] && grid[r - 2][c] ? grid[r - 2][c].lum : cell.lum) +
            (grid[r + 2] && grid[r + 2][c] ? grid[r + 2][c].lum : cell.lum)) *
          0.5;
        const score = cell.lum - (neighbors - cell.lum) * 0.65;
        if (score < bestRight.score) {
          bestRight = { x: c / cols, y: r / rows, score };
        }
      }
    }

    const eyeY = (bestLeft.y + bestRight.y) * 0.5;
    const eyeSpan = Math.max(Math.abs(bestRight.x - bestLeft.x), 0.1);
    const ew = clamp(eyeSpan * 0.44, 0.045, 0.11);
    const eh = clamp(ew * 0.52, 0.025, 0.065);

    return {
      eyes: [
        { x: bestLeft.x, y: eyeY, w: ew, h: eh },
        { x: bestRight.x, y: eyeY, w: ew, h: eh }
      ],
      face: {
        x: (bestLeft.x + bestRight.x) * 0.5,
        y: clamp(eyeY + eyeSpan * 0.35, 0.3, 0.65),
        w: clamp(eyeSpan * 1.15, 0.16, 0.42),
        h: clamp(eyeSpan * 1.45, 0.2, 0.5)
      }
    };
  }

  /**
   * Builds the ASCII grid from an image source and render options.
   */
  function buildPortraitGrid(image, viewportW, viewportH, options, customCalib) {
    if (!image || viewportW <= 0 || viewportH <= 0) return null;

    const glyphH = clamp(options.resolution || 9, 6, 16);
    const imgAspect = (image.width || 1) / (image.height || 1);

    const maxH = viewportH * 0.92;
    const maxW = viewportW * 0.92;
    let drawH = maxH;
    let drawW = drawH * imgAspect;
    if (drawW > maxW) {
      drawW = maxW;
      drawH = drawW / imgAspect;
    }

    const rows = clamp(Math.round(drawH / glyphH), 32, 160);
    const cellH = drawH / rows;
    const cellW = cellH * CHAR_RATIO;
    const cols = clamp(Math.round(drawW / cellW), 32, 260);

    const offsetX = (viewportW - cols * cellW) * 0.5;
    const offsetY = (viewportH - rows * cellH) * 0.5;

    // Efficiently downsample large photos via an offscreen canvas
    const off = document.createElement("canvas");
    off.width = cols;
    off.height = rows;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(image, 0, 0, cols, rows);
    const pixels = octx.getImageData(0, 0, cols, rows).data;

    const lumBuffer = new Float32Array(cols * rows);
    const alphaBuffer = new Float32Array(cols * rows);
    for (let i = 0; i < cols * rows; i++) {
      const p = i * 4;
      const a = pixels[p + 3] / 255;
      alphaBuffer[i] = a;
      lumBuffer[i] = (0.2126 * pixels[p] + 0.7152 * pixels[p + 1] + 0.0722 * pixels[p + 2]) / 255;
    }

    // Flood-fill light/transparent outer backdrop for clean silhouette feathering
    const bgMask = new Uint8Array(cols * rows);
    const queue = [];
    const isOuterBg = (idx) => {
      if (alphaBuffer[idx] < 0.35) return true;
      const p = idx * 4;
      const maxC = Math.max(pixels[p], pixels[p + 1], pixels[p + 2]);
      const minC = Math.min(pixels[p], pixels[p + 1], pixels[p + 2]);
      return lumBuffer[idx] > 0.86 && maxC - minC < 24;
    };

    for (let c = 0; c < cols; c++) {
      queue.push(c, (rows - 1) * cols + c);
    }
    for (let r = 0; r < rows; r++) {
      queue.push(r * cols, r * cols + (cols - 1));
    }

    for (let q = 0; q < queue.length; q++) {
      const idx = queue[q];
      if (bgMask[idx] || !isOuterBg(idx)) continue;
      bgMask[idx] = 1;
      const c = idx % cols;
      const r = (idx / cols) | 0;
      if (c > 0) queue.push(idx - 1);
      if (c < cols - 1) queue.push(idx + 1);
      if (r > 0) queue.push(idx - cols);
      if (r < rows - 1) queue.push(idx + cols);
    }

    const ramp = RAMPS[options.density] || RAMPS.balanced;
    const brightnessShift = (options.brightness || 0) / 100;
    const contrastScale = options.contrast || 1.1;
    const isDark = options.theme !== "light";

    const cells = [];
    const grid = Array.from({ length: rows }, () => new Array(cols).fill(null));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (bgMask[idx]) continue;

        // Local detail boost (unsharp-like contrast)
        const left = lumBuffer[r * cols + Math.max(0, c - 1)];
        const right = lumBuffer[r * cols + Math.min(cols - 1, c + 1)];
        const up = lumBuffer[Math.max(0, r - 1) * cols + c];
        const down = lumBuffer[Math.min(rows - 1, r + 1) * cols + c];
        const localAvg = (left + right + up + down) * 0.25;
        const detail = lumBuffer[idx] - localAvg;

        let lum = (lumBuffer[idx] - 0.5) * contrastScale + 0.5 + brightnessShift + detail * 0.9;
        lum = clamp(lum, 0, 1);

        const p = idx * 4;
        const R = pixels[p];
        const G = pixels[p + 1];
        const B = pixels[p + 2];

        // Edge feathering near canvas boundaries
        const edgeDist = Math.min(c + 1, cols - c, r + 1, rows - r);
        const edgeFade = smoothstep(0, 5, edgeDist);

        // Character & color mapping for dark vs light theme
        const tone = isDark ? lum : 1 - lum;
        const chIdx = clamp(Math.round(tone * (ramp.length - 1)), 0, ramp.length - 1);
        const ch = ramp[chIdx];

        const avg = (R + G + B) / 3;
        const sat = 1.22;
        const sr = clamp(avg + (R - avg) * sat, 0, 255);
        const sg = clamp(avg + (G - avg) * sat, 0, 255);
        const sb = clamp(avg + (B - avg) * sat, 0, 255);

        const maxCh = Math.max(sr, sg, sb, 1);
        const targetVal = isDark ? 90 + tone * 165 : 130 - tone * 115;
        const cr = clamp((sr / maxCh) * targetVal, 0, 255) | 0;
        const cg = clamp((sg / maxCh) * targetVal, 0, 255) | 0;
        const cb = clamp((sb / maxCh) * targetVal, 0, 255) | 0;

        // Deterministic pseudo-random reveal delay from center outward
        const nx = c / cols - 0.5;
        const ny = r / rows - 0.4;
        const radial = Math.hypot(nx, ny);
        const jitter = Math.abs(Math.sin(c * 19.31 + r * 43.17)) * 0.45;
        const delay = clamp(radial * 1.45 + jitter, 0, 1.8);

        const cell = {
          c,
          r,
          lum,
          tone,
          ch,
          color: `rgb(${cr},${cg},${cb})`,
          alpha: clamp(alphaBuffer[idx] * edgeFade, 0.15, 1),
          delay,
          seed: Math.abs(Math.sin(c * 7.13 + r * 13.71)),
          breathWeight: 0,
          hairWeight: 0,
          waveWeight: 0,
          strandPhase: 0,
          strandSpeed: 1,
          windSide: 0.5,
          eye: null
        };

        cells.push(cell);
        grid[r][c] = cell;
      }
    }

    const geometry = customCalib || estimateFaceAndEyes(grid, cols, rows);
    const face = geometry.face;

    // Compute region weights: keep face core (fd <= 1.02) rock-solid,
    // while giving hair, shoulders, and outer silhouette organic wave weights.
    for (const cell of cells) {
      const nx = cell.c / cols;
      const ny = cell.r / rows;
      const fd = Math.hypot((nx - face.x) / face.w, (ny - face.y) / face.h);
      const outsideFace = smoothstep(1.02, 1.42, fd);

      cell.breathWeight = smoothstep(0.52, 0.96, ny) * outsideFace;

      const isHairTone = smoothstep(0.68, 0.2, cell.lum);
      if (outsideFace > 0 && ny < 0.74 && fd < 2.35) {
        cell.hairWeight =
          outsideFace *
          (1 - smoothstep(1.65, 2.35, fd)) *
          smoothstep(0.74, 0.35, ny) *
          (0.35 + 0.65 * isHairTone);

        const strand = Math.floor((cell.c + Math.sin(cell.r * 0.085) * 2.4) / 1.6);
        cell.strandPhase = Math.abs(Math.sin(strand * 12.9898 + 1.23)) * Math.PI * 2;
        cell.strandSpeed = 0.55 + Math.abs(Math.sin(strand * 78.233 + 4.56)) * 0.45;
        cell.windSide = smoothstep(face.x - 0.12, face.x + 0.35, nx);
      }

      const edgeDist = Math.min(cell.c + 1, cols - cell.c, cell.r + 1, rows - cell.r);
      const edgeHalo = 1 - smoothstep(0, 10, edgeDist);
      cell.waveWeight = outsideFace * clamp(smoothstep(1.15, 2.0, fd) * 0.75 + edgeHalo * 0.55, 0, 1);
    }

    // Tag eye-socket cells for realistic pupil tracking and blinking
    const eyeRegions = geometry.eyes.map((e) => {
      const cx = e.x * cols;
      const cy = e.y * rows;
      const rx = Math.max((e.w * cols) * 0.5, 2.2);
      const ry = Math.max((e.h * rows) * 0.5, 1.4);
      const socketCells = [];

      for (let r = Math.floor(cy - ry); r <= Math.ceil(cy + ry); r++) {
        for (let c = Math.floor(cx - rx); c <= Math.ceil(cx + rx); c++) {
          const cell = grid[r] && grid[r][c];
          if (!cell) continue;
          const u = (c - cx) / rx;
          const v = (r - cy) / ry;
          if (u * u + v * v <= 1) {
            cell.eye = { u, v };
            socketCells.push(cell);
          }
        }
      }
      const lidCell = (grid[Math.round(cy - ry - 1)] && grid[Math.round(cy - ry - 1)][Math.round(cx)]) || socketCells[0] || null;
      return { cx, cy, rx, ry, lidCell, cells: socketCells };
    });

    return {
      cols,
      rows,
      cellW,
      cellH,
      offsetX,
      offsetY,
      cells,
      grid,
      face,
      eyes: eyeRegions,
      geometry
    };
  }

  /**
   * Generates a clean procedural studio portrait on an offscreen canvas
   * so visitors can experience PHOTO-IN-CODE immediately without copyright issues.
   */
  function createSamplePortrait() {
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 600;
    const ctx = c.getContext("2d");

    // Soft studio dark backdrop
    const bg = ctx.createRadialGradient(240, 230, 30, 240, 280, 360);
    bg.addColorStop(0, "#242830");
    bg.addColorStop(1, "#090a0d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 480, 600);

    // Shoulders / silhouette
    const coatGrad = ctx.createLinearGradient(0, 360, 0, 600);
    coatGrad.addColorStop(0, "#283242");
    coatGrad.addColorStop(1, "#0f141c");
    ctx.fillStyle = coatGrad;
    ctx.beginPath();
    ctx.ellipse(240, 560, 185, 190, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Neck
    ctx.fillStyle = "#9c7056";
    ctx.fillRect(206, 315, 68, 85);

    // Hair back
    ctx.fillStyle = "#17181d";
    ctx.beginPath();
    ctx.ellipse(240, 200, 114, 132, 0, 0, Math.PI * 2);
    ctx.fill();

    // Face with studio key-light shading
    const skin = ctx.createRadialGradient(215, 205, 18, 240, 235, 130);
    skin.addColorStop(0, "#efc0a0");
    skin.addColorStop(0.65, "#c58d6c");
    skin.addColorStop(1, "#6d4836");
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.ellipse(240, 235, 92, 118, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hair crown
    ctx.fillStyle = "#181a20";
    ctx.beginPath();
    ctx.ellipse(240, 146, 98, 56, -0.05, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();

    // Eyebrows
    ctx.strokeStyle = "#221a16";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(178, 198);
    ctx.quadraticCurveTo(198, 188, 218, 196);
    ctx.moveTo(262, 196);
    ctx.quadraticCurveTo(282, 188, 302, 198);
    ctx.stroke();

    // Eyes (sclera + iris + pupil + catchlight)
    [198, 282].forEach((ex) => {
      ctx.fillStyle = "#ebe9e4";
      ctx.beginPath();
      ctx.ellipse(ex, 222, 19, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#2d3b42";
      ctx.beginPath();
      ctx.arc(ex, 222, 7.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#08090c";
      ctx.beginPath();
      ctx.arc(ex, 222, 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - 2.5, 219.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
    });

    // Nose & lips shading
    ctx.strokeStyle = "rgba(85, 50, 35, 0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(240, 225);
    ctx.lineTo(234, 266);
    ctx.lineTo(248, 269);
    ctx.stroke();

    ctx.fillStyle = "#91534a";
    ctx.beginPath();
    ctx.ellipse(240, 298, 26, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    return c;
  }

  global.PhotoInCode = global.PhotoInCode || {};
  global.PhotoInCode.Engine = {
    RAMPS,
    clamp,
    smoothstep,
    buildPortraitGrid,
    createSamplePortrait
  };
})(window);
