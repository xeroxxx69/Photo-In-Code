# PHOTO-IN-CODE

**Interactive ASCII Portrait Studio** — Reconstruct any photograph into a living, 60 FPS ASCII portrait with binocular eye tracking, natural randomized blinking, and ultra-smooth cursor lighting.

- **Repository:** https://github.com/xeroxxx69/Photo-In-Code
- **Live Site (GitHub Pages):** https://xeroxxx69.github.io/Photo-In-Code/

## Features

- **Realistic Eye Tracking:** Automatically estimates eye regions on upload (with optional 3-click manual calibration) and smoothly tracks the cursor within natural eye-socket boundaries without distorting the rest of the face.
- **Natural Blinking System:** Randomized inter-blink intervals, asymmetric eyelid close/open curves, occasional double blinks, and a toggle to disable blinking.
- **Ultra-Smooth Cursor FX:** Frame-rate-independent exponential pointer interpolation, velocity-reactive spotlight, subtle trailing glow, soft click ripples, and gentle ASCII character reactions.
- **Original ASCII Portrait Engine:** Local Canvas 2D rendering with adjustable character density (`Minimal`, `Balanced`, `Detailed`, `Dense`), glyph resolution (`6px`–`16px`), brightness, contrast, dark/light themes, and PNG export.
- **Cinematic Atmosphere:** Radial reveal animation, subtle chest breathing, outer hair sway, ambient ASCII particles, vignette, and pre-baked film grain.
- **100% Local Privacy:** Photographs are processed entirely in your browser; nothing is uploaded to any server.

## Controls

| Input | Action |
|---|---|
| Upload / Drag & Drop / **PHOTO** | Load a local photograph |
| **TRY STUDIO SAMPLE** | Render the built-in procedural studio portrait |
| Move pointer | Smooth spotlight, trailing glow, and eye tracking |
| Click / Tap | Emit an expanding character ripple |
| `C` / **CALIBRATE** | 3-point eye & chin calibration (`Esc` to cancel) |
| `B` / **NATURAL BLINKING** | Toggle automatic blinking |
| `T` / **LIGHT/DARK THEME** | Switch between dark and light themes |
| `R` / **REPLAY** | Replay the cinematic opening reveal |
| `S` / **EXPORT** | Download the current frame as `photo-in-code.png` |
| **TUNE** | Open/close density, glyph size, brightness, and contrast controls |

## Run Locally

1. Clone the repository:
   ```bash
   git clone https://github.com/xeroxxx69/Photo-In-Code.git
   ```
2. Open `index.html` directly in a modern browser, or serve the folder with any static server.

## Deployment (GitHub Pages)

This repository includes `.nojekyll` and `.github/workflows/pages.yml` for automatic static deployment to GitHub Pages on pushes to `main`.
