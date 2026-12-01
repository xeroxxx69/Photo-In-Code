/**
 * PHOTO-IN-CODE — ASCII Portrait Engine (V3)
 * Converts any photograph into a feathered, luminance- and detail-mapped
 * ASCII portrait with coherent hair strands, subpixel flyaway wisps,
 * backdrop skip-mask, and improved eye-region estimation.
 */
(function (global) {
  "use strict";

  const RAMP = "  .:-~=+*?!7%8@0";
  const CHAR_ASPECT = 0.6;
  const CHAR_SIZE = 9.5;
  const REVEAL_SECONDS = 3.4;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a || 1), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const hash = (a, b, c = 0) => {
    const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };

  /**
   * Estimates left & right eye centers using horizontal iris contrast
   * (dark pupil flanked horizontally by lighter sclera/skin) in the upper-mid band.
   */
  function estimateFaceAndEyes(grid, cols, rows) {
    const yStart = Math.floor(rows * 0.25);
    const yEnd = Math.floor(rows * 0.48);
    const xLeftMin = Math.floor(cols * 0.28);
    const xLeftMax = Math.floor(cols * 0.47);
    const xRightMin = Math.floor(cols * 0.53);
    const xRightMax = Math.floor(cols * 0.72);

    const scoreEyeCandidate = (c, r) => {
      const cell = grid[r] && grid[r][c];
      if (!cell) return -Infinity;
      const dx = Math.max(2, Math.round(cols * 0.035));
      const dy = Math.max(2, Math.round(rows * 0.025));
      const l = grid[r] && grid[r][c - dx] ? grid[r][c - dx].lum : cell.lum;
      const rgt = grid[r] && grid[r][c + dx] ? grid[r][c + dx].lum : cell.lum;
      const up = grid[r - dy] && grid[r - dy][c] ? grid[r - dy][c].lum : cell.lum;
      const dn = grid[r + dy] && grid[r + dy][c] ? grid[r + dy][c].lum : cell.lum;
      // Eyes are local dark centers surrounded by lighter sclera/skin
      const horizContrast = (l + rgt) * 0.5 - cell.lum;
      const vertContrast = (up + dn) * 0.5 - cell.lum;
      const centerBias = 1 - Math.abs(r / rows - 0.36) * 2.2;
      return horizContrast * 1.4 + vertContrast * 0.7 + (1 - cell.lum) * 0.35 + centerBias * 0.25;
    };

    let bestLeft = { x: 0.41, y: 0.36, score: -Infinity };
    let bestRight = { x: 0.59, y: 0.36, score: -Infinity };

    for (let r = yStart; r <= yEnd; r++) {
      for (let c = xLeftMin; c <= xLeftMax; c++) {
        const s = scoreEyeCandidate(c, r);
        if (s > bestLeft.score) bestLeft = { x: c / cols, y: r / rows, score: s };
      }
      for (let c = xRightMin; c <= xRightMax; c++) {
        const s = scoreEyeCandidate(c, r);
        if (s > bestRight.score) bestRight = { x: c / cols, y: r / rows, score: s };
      }
    }

    const eyeY = (bestLeft.y + bestRight.y) * 0.5;
    const eyeSpan = clamp(Math.abs(bestRight.x - bestLeft.x), 0.12, 0.34);
    const ew = clamp(eyeSpan * 0.44, 0.055, 0.11);
    const eh = clamp(ew * 0.55, 0.032, 0.065);

    return {
      eyes: [
        { x: bestLeft.x, y: eyeY, w: ew, h: eh },
        { x: bestRight.x, y: eyeY, w: ew, h: eh }
      ],
      face: {
        x: (bestLeft.x + bestRight.x) * 0.5,
        y: clamp(eyeY + eyeSpan * 0.35, 0.32, 0.62),
        w: clamp(eyeSpan * 1.05, 0.15, 0.32),
        h: clamp(eyeSpan * 1.45, 0.22, 0.42)
      }
    };
  }

  function applyThemeToPortrait(portrait, theme) {
    if (!portrait) return;
    const dark = theme !== "paper";
    for (let i = 0; i < portrait.cells.length; i++) {
      const cell = portrait.cells[i];
      const { lum, R, G, B } = cell;
      const n = clamp(((dark ? lum : 1 - lum) - 0.04) / 0.92, 0, 1);
      const ink = (0.2 + 0.8 * Math.pow(n, 0.85)) * (0.45 + 0.55 * cell.fade);
      cell.ink = ink;
      cell.ch = cell.wisp || RAMP[clamp(Math.round(ink * (RAMP.length - 1)), 0, RAMP.length - 1)];

      const grey = (R + G + B) / 3;
      const sat = 1.35;
      let r = grey + (R - grey) * sat;
      let g = grey + (G - grey) * sat;
      let b = grey + (B - grey) * sat;
      const m = Math.max(r, g, b, 1);
      const value = dark ? 120 + ink * 135 : 110 - ink * 100;
      r = clamp((r / m) * value, 0, 255) | 0;
      g = clamp((g / m) * value, 0, 255) | 0;
      b = clamp((b / m) * value, 0, 255) | 0;
      cell.color = `rgb(${r},${g},${b})`;
    }
  }

  function addFlyaways(image, cols, rows, grid, cells, face) {
    const SUB = 4;
    const w = cols * SUB;
    const h = rows * SUB;
    const hi = document.createElement("canvas");
    hi.width = w;
    hi.height = h;
    const hctx = hi.getContext("2d", { willReadFrequently: true });
    hctx.drawImage(image, 0, 0, w, h);
    const d = hctx.getImageData(0, 0, w, h).data;
    const dark = new Uint8Array(w * h);

    for (let i = 0; i < w * h; i++) {
      const j = i * 4;
      if (d[j + 3] < 128) continue;
      if ((0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]) / 255 < 0.8) dark[i] = 1;
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c]) continue;
        let touching = false;
        for (let y = r - 1; y <= r + 1 && !touching; y++) {
          for (let x = c - 1; x <= c + 1; x++) {
            if (grid[y] && grid[y][x]) {
              touching = true;
              break;
            }
          }
        }
        if (touching) continue;

        let n = 0, R = 0, G = 0, B = 0;
        for (let y = r * SUB; y < (r + 1) * SUB; y++) {
          for (let x = c * SUB; x < (c + 1) * SUB; x++) {
            const i = y * w + x;
            if (dark[i]) {
              n++;
              R += d[i * 4];
              G += d[i * 4 + 1];
              B += d[i * 4 + 2];
            }
          }
        }
        const cover = n / (SUB * SUB);
        if (cover < 0.06 || cover > 0.55) continue;

        let m = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
        for (let y = (r - 1) * SUB; y < (r + 2) * SUB; y++) {
          for (let x = (c - 1) * SUB; x < (c + 2) * SUB; x++) {
            if (x < 0 || y < 0 || x >= w || y >= h || !dark[y * w + x]) continue;
            const X = x * CHAR_ASPECT;
            const Y = y;
            m++; sx += X; sy += Y; sxx += X * X; syy += Y * Y; sxy += X * Y;
          }
        }
        if (!m) continue;
        const mx = sx / m, my = sy / m;
        const cxx = sxx / m - mx * mx, cyy = syy / m - my * my, cxy = sxy / m - mx * my;
        const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
        const spread = Math.sqrt((cxx - cyy) ** 2 + 4 * cxy * cxy) / (cxx + cyy + 1e-6);

        let ch = "~";
        if (spread > 0.35) {
          const a = ((angle % Math.PI) + Math.PI) % Math.PI;
          ch = a < Math.PI / 8 || a > (7 * Math.PI) / 8 ? "-" : a < (3 * Math.PI) / 8 ? "\\" : a < (5 * Math.PI) / 8 ? "|" : "/";
        }

        const strand = Math.floor((c + Math.sin(r * 0.08) * 2.5) / 1.5);
        cells.push({
          c,
          r,
          R: R / n,
          G: G / n,
          B: B / n,
          lum: 0.3,
          wisp: ch,
          fade: clamp(cover * 2.2, 0.25, 0.85),
          hair: 1,
          strand,
          body: r / rows,
          sPhase: hash(strand, 1) * 6.283,
          sSpeed: 0.6 + hash(strand, 2) * 0.8,
          sAmp: (0.7 + hash(strand, 3) * 0.8) * (0.4 + 0.6 * smooth(face.x - 0.05, face.x + 0.3, c / cols)),
          delay: 0.4 + (REVEAL_SECONDS - 1.2) + hash(c, r) * 0.6,
          seed: hash(r, c, 7)
        });
      }
    }
  }

  function buildEyeRegions(grid, cols, rows, eyeDefs) {
    return (eyeDefs || []).map((e) => {
      const cx = e.x * cols;
      const cy = e.y * rows;
      const rx = Math.max((e.w * cols) * 0.5, 2.2);
      const ry = Math.max((e.h * rows) * 0.5, 1.5);
      const list = [];

      for (let r = Math.floor(cy - ry); r <= Math.ceil(cy + ry); r++) {
        for (let c = Math.floor(cx - rx); c <= Math.ceil(cx + rx); c++) {
          const cell = grid[r] && grid[r][c];
          if (!cell) continue;
          const u = (c - cx) / rx;
          const v = (r - cy) / ry;
          if (u * u + v * v <= 1) {
            cell.eye = { u, v, regionIdx: -1 };
            list.push(cell);
          }
        }
      }

      const lid = (grid[Math.round(cy - ry - 1.5)] && grid[Math.round(cy - ry - 1.5)][Math.round(cx)]) || list[0] || null;
      return { cx, cy, rx, ry, lid, cells: list };
    }).map((reg, idx) => {
      for (let i = 0; i < reg.cells.length; i++) reg.cells[i].eye.regionIdx = idx;
      return reg;
    });
  }

  function buildPortrait(image, W, H, theme, customCalib) {
    if (!image || W <= 0 || H <= 0) return null;

    const imgAspect = (image.width || 1) / (image.height || 1);
    const portraitH = W >= H ? H * (imgAspect > 1 ? 1.0 : 1.1) : Math.min(H * 0.9, (W * 0.96) / imgAspect);
    const rows = clamp(Math.round(portraitH / CHAR_SIZE), 40, 130);
    const cols = Math.max(24, Math.round((rows * imgAspect) / CHAR_ASPECT));
    const cellH = portraitH / rows;
    const cellW = cellH * CHAR_ASPECT;
    const offsetX = (W - cols * cellW) * 0.5;
    const offsetY = W >= H ? H * 0.04 : (H - rows * cellH) * 0.5;

    const off = document.createElement("canvas");
    off.width = cols;
    off.height = rows;
    const octx = off.getContext("2d", { willReadFrequently: true });
    octx.imageSmoothingQuality = "high";
    octx.drawImage(image, 0, 0, cols, rows);
    const px = octx.getImageData(0, 0, cols, rows).data;

    const lumAt = (c, r) => {
      const j = (clamp(r, 0, rows - 1) * cols + clamp(c, 0, cols - 1)) * 4;
      return (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) / 255;
    };
    const localMean = (c, r) => {
      let sum = 0, n = 0;
      for (let y = r - 2; y <= r + 2; y++) {
        for (let x = c - 4; x <= c + 4; x++) {
          sum += lumAt(x, y);
          n++;
        }
      }
      return sum / n;
    };
    const isBackdrop = (c, r) => {
      const j = (r * cols + c) * 4;
      if (px[j + 3] < 200) return true;
      const sat = Math.max(px[j], px[j + 1], px[j + 2]) - Math.min(px[j], px[j + 1], px[j + 2]);
      return lumAt(c, r) > 0.8 && sat < 30;
    };

    const bgMask = new Uint8Array(cols * rows);
    const stack = [];
    for (let c = 0; c < cols; c++) stack.push(c, 0, c, rows - 1);
    for (let r = 0; r < rows; r++) stack.push(0, r, cols - 1, r);
    while (stack.length) {
      const r = stack.pop(), c = stack.pop();
      if (c < 0 || r < 0 || c >= cols || r >= rows || bgMask[r * cols + c] || !isBackdrop(c, r)) continue;
      bgMask[r * cols + c] = 1;
      stack.push(c + 1, r, c - 1, r, c, r + 1, c, r - 1);
    }
    const bgAt = (c, r) => (c < 0 || r < 0 || c >= cols || r >= rows ? r < rows : bgMask[r * cols + c]);

    const cells = [];
    const grid = Array.from({ length: rows }, () => new Array(cols).fill(null));

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 4;
        if (bgAt(c, r) || bgAt(c - 1, r) || bgAt(c + 1, r) || bgAt(c, r - 1) || bgAt(c, r + 1)) continue;
        const R = px[i], G = px[i + 1], B = px[i + 2];
        const base = lumAt(c, r);
        const detail = base - localMean(c, r);
        const lum = clamp(base + detail * 1.6, 0, 1);

        const cell = {
          c,
          r,
          R,
          G,
          B,
          lum,
          hair: 0,
          body: r / rows,
          delay: 0.4,
          seed: hash(r, c, 7),
          fade: 1,
          eye: null
        };
        cells.push(cell);
        grid[r][c] = cell;
      }
    }

    const geometry = customCalib || estimateFaceAndEyes(grid, cols, rows);
    const face = geometry.face;
    const fcx = face.x * cols;
    const fcy = face.y * rows;

    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i];
      const fd = Math.hypot((cell.c - fcx) / (face.w * cols), (cell.r - fcy) / (face.h * rows));
      cell.delay = 0.4 + clamp(fd / 3.2, 0, 1) * (REVEAL_SECONDS - 1.2) + hash(cell.c, cell.r) * 0.6;
      cell.hair = fd > 1 && cell.lum < 0.45 ? clamp((fd - 1) * 1.4, 0, 1) * smooth(fcy - face.h * rows, rows * 0.72, cell.r) : 0;
      if (cell.hair) {
        const strand = Math.floor((cell.c + Math.sin(cell.r * 0.08) * 2.5) / 1.5);
        cell.sPhase = hash(strand, 1) * 6.283;
        cell.sSpeed = 0.6 + hash(strand, 2) * 0.8;
        cell.strand = strand;
        cell.windSide = smooth(face.x - 0.05, face.x + 0.3, cell.c / cols);
      }
    }

    const sorted = cells.map((k) => k.lum).sort((a, b) => a - b);
    const lo = sorted[Math.floor(sorted.length * 0.03)] || 0;
    const hi = sorted[Math.floor(sorted.length * 0.97)] || 1;
    for (let i = 0; i < cells.length; i++) {
      cells[i].lum = clamp((cells[i].lum - lo) / (hi - lo || 1), 0, 1);
    }

    const FEATHER = Math.max(2, Math.round(60 / cellH));
    const dist = new Float32Array(cols * rows).fill(FEATHER);
    const queue = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (bgMask[i]) {
          dist[i] = 0;
          queue.push(i);
        } else {
          const edge = Math.min(c + 1, cols - c, r + 1, rows - r);
          if (edge < FEATHER) {
            dist[i] = edge;
            queue.push(i);
          }
        }
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], c = i % cols, r = (i / cols) | 0, d = dist[i] + 1;
      if (d >= FEATHER) continue;
      const neighbors = [c > 0 ? i - 1 : -1, c < cols - 1 ? i + 1 : -1, r > 0 ? i - cols : -1, r < rows - 1 ? i + cols : -1];
      for (let n = 0; n < 4; n++) {
        const j = neighbors[n];
        if (j >= 0 && dist[j] > d) {
          dist[j] = d;
          queue.push(j);
        }
      }
    }

    for (let i = 0; i < cells.length; i++) {
      const k = cells[i];
      const f = smooth(0, FEATHER, dist[k.r * cols + k.c]);
      k.fade = f;
      if (k.hair) {
        const loose = f < 0.9;
        const active = hash(k.strand, 4) > 0.72 || (loose && hash(k.strand, 5) > 0.35);
        k.sAmp = active ? (0.6 + hash(k.strand, 3) * 0.9) * (0.3 + 0.7 * k.windSide) : 0.1;
      }
    }

    addFlyaways(image, cols, rows, grid, cells, face);

    const bgH = cellH * 2;
    const bgW = bgH * CHAR_ASPECT;
    const bgCols = Math.ceil(W / bgW);
    const bgRows = Math.ceil(H / bgH);
    const bgSkip = new Uint8Array(bgCols * bgRows);
    for (let r = 0; r < bgRows; r++) {
      for (let c = 0; c < bgCols; c++) {
        const gc = Math.floor(((c + 0.5) * bgW - offsetX) / cellW);
        const gr = Math.floor(((r + 0.5) * bgH - offsetY) / cellH);
        if (grid[gr] && grid[gr][gc]) bgSkip[r * bgCols + c] = 1;
      }
    }

    const eyes = buildEyeRegions(grid, cols, rows, geometry.eyes);
    const portrait = {
      cols,
      rows,
      cellW,
      cellH,
      offsetX,
      offsetY,
      cells,
      grid,
      face,
      eyes,
      geometry,
      bg: { cols: bgCols, rows: bgRows, w: bgW, h: bgH, skip: bgSkip }
    };

    applyThemeToPortrait(portrait, theme);
    return portrait;
  }

  global.PhotoInCode = global.PhotoInCode || {};
  global.PhotoInCode.Engine = {
    REVEAL_SECONDS,
    CHAR_ASPECT,
    clamp,
    smooth,
    hash,
    buildPortrait,
    applyThemeToPortrait
  };
})(window);
