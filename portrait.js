// PHOTO-IN-CODE default settings. Coordinates are fractions of the photo.
// Press C after loading a photo, then click the left eye, right eye and chin.
// Press D to inspect the calibration overlay.
window.PHOTO_SETTINGS = {
  eyes: [
    { x: 0.40, y: 0.36, w: 0.07, h: 0.04 },
    { x: 0.56, y: 0.36, w: 0.07, h: 0.04 }
  ],
  face: { x: 0.48, y: 0.45, w: 0.16, h: 0.28 },
  wind: { x: 1, y: -0.2 },
  body: [],
  hand: [],
  fingers: []
};
window.PHOTO_SRC = ""; // Set by photo-portrait.js when embedding a local photo.
