// Core headshot-normalization pipeline shared by the CLI (headshot-cli.js) and
// the Electron child worker (headshot-worker.js): detect a face, remove the
// background, crop to a centered square in which the face fills a fixed fraction
// of the frame, and convert to black & white (transparent RGBA PNG).
//
// Face detection uses the native macOS Vision framework (detect-faces.swift), so
// this pipeline is macOS-only. This module never writes to stdout/stderr — entry
// points own all logging — so worker output stays machine-parseable.

const fs = require('fs');
const { execFileSync } = require('child_process');
const { createRequire } = require('module');

// Use the same sharp instance bundled with @imgly so only one copy of libvips
// loads in this process. Loading the project's own sharp alongside @imgly's
// pulls in two libvips builds, which the runtime warns can cause crashes.
const imglyRequire = createRequire(require.resolve('@imgly/background-removal-node'));
const sharp = imglyRequire('sharp');

const SUPPORTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.tiff', '.tif'];

// Compile the Swift face detector to a cached binary, rebuilding only when the
// source is newer. `onBeforeCompile` runs just before the (~30s) compile so the
// caller can warn the user. Returns the path to the executable.
function ensureDetector(tempDir, swiftSrc, detectorBin, onBeforeCompile) {
  if (process.platform !== 'darwin') {
    throw new Error('Headshot mode requires macOS (uses the Vision framework for face detection).');
  }
  const fresh = fs.existsSync(detectorBin) &&
    fs.statSync(detectorBin).mtimeMs >= fs.statSync(swiftSrc).mtimeMs;
  if (!fresh) {
    if (onBeforeCompile) onBeforeCompile();
    try {
      execFileSync('swiftc', ['-O', swiftSrc, '-o', detectorBin], { stdio: 'ignore' });
    } catch (error) {
      throw new Error(
        'Failed to compile the face detector with swiftc. Install Xcode Command Line ' +
        `Tools with "xcode-select --install". Original error: ${error.message}`
      );
    }
  }
  return detectorBin;
}

// Detect faces in every image in one batch call. Returns the parsed JSON keyed
// by image path: { "<path>": { width, height, faces: [{x,y,w,h}, ...] } }.
function detectFaces(imagePaths, { tempDir, swiftSrc, detectorBin, onBeforeCompile }) {
  const bin = ensureDetector(tempDir, swiftSrc, detectorBin, onBeforeCompile);
  const stdout = execFileSync(bin, imagePaths, { maxBuffer: 256 * 1024 * 1024 });
  return JSON.parse(stdout.toString('utf8'));
}

// Compute a square crop, in source pixels, that centers the detected face and
// scales it so the face box height equals `faceRatio` of the crop. The crop may
// extend past the image edges; processHeadshot pads those areas with transparency.
function computeCrop(face, faceRatio, verticalAnchor) {
  const side = Math.round(face.h / faceRatio);
  const faceCx = face.x + face.w / 2;
  const faceCy = face.y + face.h / 2;
  const cropLeft = Math.round(faceCx - side / 2);
  const cropTop = Math.round(faceCy - side * verticalAnchor);
  return { side, cropLeft, cropTop };
}

// `removeBackground` is dynamically imported once and passed in, since
// @imgly/background-removal-node is ESM-only.
async function processHeadshot(inputPath, outputPath, face, opts) {
  const { size, faceRatio, verticalAnchor, removeBackground } = opts;
  const { side, cropLeft, cropTop } = computeCrop(face, faceRatio, verticalAnchor);

  const source = await sharp(inputPath).rotate().toFormat('png').toBuffer();
  const meta = await sharp(source).metadata();

  const cutout = await removeBackground(new Blob([source], { type: 'image/png' }));
  const cutoutBuffer = Buffer.from(await cutout.arrayBuffer());

  // Pad with transparency wherever the square crop overruns the image bounds.
  const padLeft = Math.max(0, -cropLeft);
  const padTop = Math.max(0, -cropTop);
  const padRight = Math.max(0, cropLeft + side - meta.width);
  const padBottom = Math.max(0, cropTop + side - meta.height);

  // Run the padding as its own pass so the extend completes before the extract.
  // Chaining extend + extract in one pipeline applies the pre-resize extract to
  // the unpadded image, which fails when the crop overruns an edge.
  let padded = sharp(cutoutBuffer).ensureAlpha();
  if (padLeft || padTop || padRight || padBottom) {
    padded = sharp(await padded.extend({
      top: padTop, bottom: padBottom, left: padLeft, right: padRight,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    }).png().toBuffer());
  }

  await padded
    .extract({ left: cropLeft + padLeft, top: cropTop + padTop, width: side, height: side })
    .resize(size, size)
    .grayscale()
    .png()
    .toFile(outputPath);

  return {
    originalSize: { width: meta.width, height: meta.height },
    outputSize: { width: size, height: size },
  };
}

// Load @imgly/background-removal-node (ESM-only) from this CommonJS module.
async function loadRemoveBackground() {
  const mod = await import('@imgly/background-removal-node');
  return mod.removeBackground;
}

module.exports = {
  SUPPORTED_EXTENSIONS,
  detectFaces,
  processHeadshot,
  loadRemoveBackground,
};
