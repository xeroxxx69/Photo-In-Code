# PHOTO-IN-CODE

**An animated ASCII portrait engine.** Turn a photograph into a full-screen portrait made from glowing characters. The portrait reveals itself, breathes, blinks, tracks the pointer, and responds to movement with ripples and light.

- **Repository:** https://github.com/xeroxxx69/Photo-In-Code
- **GitHub Pages:** https://xeroxxx69.github.io/Photo-In-Code/

## Run it

1. Open the live GitHub Pages site, or download/clone this repository and open `index.html` in a modern browser (Chrome, Edge, Firefox or Safari).
2. Select a photo or drag and drop an image onto the page.
3. Press `C` (or tap **CALIBRATE**) and click the centre of the left eye, the right eye, then the bottom of the chin to enable blinking and eye tracking.

There is no build step, framework, server or runtime dependency.

## Controls

| Input | Action |
|---|---|
| Choose a photo / drag and drop / **PHOTO** | Load a new image |
| Move the pointer | Spotlight, character ripples and eye tracking |
| Click or tap | Emit an expanding ripple |
| `C` / **CALIBRATE** | Calibrate eyes and face |
| `D` / **DEBUG** | Toggle the debug overlay |
| `T` / **THEME** | Toggle dark / paper theme |
| `S` / **SAVE** | Save the current frame as `photo-in-code.png` |
| `R` / **REPLAY** | Replay the cinematic reveal |
| `Esc` | Cancel calibration |

## Features

- Full-window Canvas renderer with responsive layout and high-DPI support
- Photo-to-character conversion using luminance and local contrast
- Original photo colour retained in the ASCII character portrait
- Cinematic close-up reveal with scrambled glyphs settling into place
- Breathing motion, independent hair strands and fine flyaway hairs
- Eye calibration, automatic blinking and pointer-following gaze
- Finger detailing for optional hand/finger calibration data
- Animated ASCII atmosphere, diagonal light beam and floating dust
- Cursor spotlight, moving ripple distortions, click ripples and shimmer
- Bloom, vignette and film grain
- Dark and paper themes
- Reduced-motion preference support
- Local file processing; no upload endpoint or analytics

## Embed a permanent portrait locally

This is optional. The normal workflow loads a photo directly in the browser and does not save it into the repository.

To make the page open directly on a selected photo:

1. Install Node.js.
2. Put the photo in the project folder (or provide its path).
3. Run:

   ```bash
   node tools/embed-photo.js ./my-photo.jpg
   ```

4. The script creates `photo-portrait.js`, which contains the image as a base64 data URL.
5. Open the page and press `C` to calibrate the eyes and chin. Copy the generated settings into `portrait.js` if you want to preserve the calibration in your local copy.

`photo-portrait.js` and image files are ignored by Git. Do not remove those ignore rules unless you intentionally want to publish the embedded photograph. A committed embedded photo becomes public with the repository.

## Adjust the renderer

In `animated-ascii.js`, the main visual constants are near the top:

| Constant | Default | Effect |
|---|---:|---|
| `CHAR_SIZE` | `9.5` | Character height; lower values create more detail |
| `RAMP` | `  .:-~=+*?!7%8@0` | Character density ramp |
| `REVEAL_SECONDS` | `3.4` | Opening reveal duration |
| `CHAR_ASPECT` | `0.6` | Monospace glyph width-to-height ratio |

Portrait-specific eye, face, wind, body, hand and finger settings live in `portrait.js`.

## Privacy

Photos selected through the file picker are read with the browser's `FileReader` and processed in an off-screen Canvas. The code has no network upload request. If you use the optional embedding script, the generated `photo-portrait.js` stores the image inside the file as base64; keep it local and do not commit it unless publication is intended.

## Modifications in PHOTO-IN-CODE

This repository (`xeroxxx69/Photo-In-Code`) includes the following independent modifications on top of the original renderer:

- Rebranded welcome screen, page metadata, Open Graph tags, inline SVG favicon, corner tag (`PHOTO-IN-CODE /// LIVE RENDER`), theme storage key (`photo-in-code-theme`), and PNG export filename (`photo-in-code.png`)
- Touch- and mouse-accessible bottom-right control bar (`PHOTO`, `CALIBRATE`, `THEME`, `REPLAY`, `DEBUG`, `SAVE`) for mobile and desktop usability
- Paper-theme contrast fixes for UI overlays and dynamic `theme-color` meta updates
- Calibration division-by-zero guards, zero-dimension viewport guards, non-image drop feedback, and re-selection support for the file picker

## Credits & Attribution

PHOTO-IN-CODE is an independent adaptation of Animated ASCII Portrait.

Original project:
https://github.com/pranjal-samaiya/animated-ascii-portrait

The original project is distributed under the MIT License.

Original copyright notices and license terms are retained. This repository includes independent modifications, branding, and implementation changes.
