# PHOTO-IN-CODE

**An animated ASCII portrait engine.** Turn a photograph into a full-screen portrait made from glowing characters. The portrait reveals itself from a close-up zoom, breathes, sways, blinks, tracks the pointer, and responds to movement with ripples and light.

- **Repository:** https://github.com/xeroxxx69/Photo-In-Code
- **GitHub Pages:** https://xeroxxx69.github.io/Photo-In-Code/

## Features

- Full-window Canvas 2D renderer with responsive layout and high-DPI support
- Luminance- and local-contrast-mapped ASCII character portrait with original photo color retention
- Cinematic close-up zoom reveal with scrambled glyphs settling into place
- Flowing organic motion: breathing, macro camera drift, coherent hair strand gusts, and 4× subpixel flyaway hair wisps
- Automatic eye-region estimation + 3-point manual calibration (`C`), smooth binocular pupil tracking, and randomized asymmetric blinking (with occasional double blinks)
- Full-screen animated ASCII backdrop with diagonal light beam and 90 floating dust motes
- Exponential cursor spotlight, trailing glow, sinusoidal cursor ripple, expanding click ripples, dark-mode bloom, vignette, and film grain
- Dark and paper themes (`T`), debug overlay (`D`), replay (`R`), and PNG export (`S`)
- 100% local browser processing; no upload endpoint or analytics

## Controls

| Input | Action |
|---|---|
| Select a photograph / drag & drop / **PHOTO** | Load a local image |
| Move pointer | Spotlight, trailing glow, character ripple, and eye tracking |
| Click or tap | Emit an expanding ripple |
| `C` / **CALIBRATE** | 3-point eye & chin calibration (`Esc` to cancel) |
| `D` / **DEBUG** | Toggle the green calibration overlay |
| `T` / **THEME** | Toggle dark / paper theme |
| `R` / **REPLAY** | Replay the cinematic close-up reveal |
| `S` / **SAVE** | Download the current frame as `photo-in-code.png` |

## Run Locally

1. Clone the repository:
   ```bash
   git clone https://github.com/xeroxxx69/Photo-In-Code.git
   ```
2. Open `index.html` directly in a modern browser, or serve the folder with any static HTTP server.

## Credits & Attribution

PHOTO-IN-CODE is an independent adaptation inspired by Animated ASCII Portrait.

Original reference project:
https://github.com/pranjal-samaiya/animated-ascii-portrait

The original project is distributed under the MIT License. Original license terms and notices are respected, and this repository contains an independently structured implementation with custom branding, controls, and eye-tracking/animation refinements.
