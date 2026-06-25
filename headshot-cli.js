#!/usr/bin/env node

// CLI front-end for the headshot normalizer. Reads images from input/, writes
// uniform black & white, transparent, square avatars to output/. The actual
// pipeline lives in headshot.js (shared with the Electron worker).

const fs = require('fs');
const path = require('path');
const {
  SUPPORTED_EXTENSIONS,
  detectFaces,
  processHeadshot,
  loadRemoveBackground,
} = require('./headshot');

const inputDir = path.join(__dirname, 'input');
const outputDir = path.join(__dirname, 'output');
const tempDir = path.join(__dirname, 'temp');
const swiftSrc = path.join(__dirname, 'detect-faces.swift');
const detectorBin = path.join(tempDir, 'detect-faces');

function parseArgs(argv) {
  const opts = { size: 800, faceRatio: 0.6, verticalAnchor: 0.46 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--size' && argv[i + 1]) {
      opts.size = parseInt(argv[++i], 10);
    } else if (arg === '--face-ratio' && argv[i + 1]) {
      opts.faceRatio = parseFloat(argv[++i]);
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(1);
    }
  }
  if (!Number.isInteger(opts.size) || opts.size < 1) {
    console.error('Error: --size must be a positive integer (pixels).');
    process.exit(1);
  }
  if (!(opts.faceRatio > 0 && opts.faceRatio < 1)) {
    console.error('Error: --face-ratio must be between 0 and 1.');
    process.exit(1);
  }
  return opts;
}

function printHelp() {
  console.log('Usage: npm run headshots [options]\n');
  console.log('Normalize headshots to uniform black & white, transparent, square avatars.\n');
  console.log('Options:');
  console.log('  --size <px>          Output width/height in pixels (default: 800)');
  console.log('  --face-ratio <0-1>   Fraction of the frame the face fills (default: 0.6)');
  console.log('  --help, -h           Show this help message\n');
  console.log('Place images in input/ and run. Results are written to output/.');
}

async function main() {
  console.log('Headshot Normalizer\n');
  const opts = parseArgs(process.argv.slice(2));

  if (!fs.existsSync(inputDir)) {
    console.error(`Error: Input directory not found: ${inputDir}`);
    process.exit(1);
  }
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
  if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

  const files = fs.readdirSync(inputDir)
    .filter(file => SUPPORTED_EXTENSIONS.includes(path.extname(file).toLowerCase()));

  if (files.length === 0) {
    console.log(`No supported images found in ${inputDir}.`);
    console.log(`Supported formats: ${SUPPORTED_EXTENSIONS.join(', ')}`);
    process.exit(0);
  }

  console.log(`Settings: Size=${opts.size}px, Face ratio=${opts.faceRatio}\n`);
  console.log(`Found ${files.length} image(s). Detecting faces...`);

  const inputPaths = files.map(file => path.join(inputDir, file));
  const detections = detectFaces(inputPaths, {
    tempDir,
    swiftSrc,
    detectorBin,
    onBeforeCompile: () => console.log('Compiling face detector (one-time, ~30s)...'),
  });

  const removeBackground = await loadRemoveBackground();

  let success = 0;
  let skipped = 0;
  let failed = 0;

  for (const file of files) {
    const inputPath = path.join(inputDir, file);
    const result = detections[inputPath];
    process.stdout.write(`Processing ${file}... `);

    if (!result || !result.faces || result.faces.length === 0) {
      console.log('⚠ Skipped (no face detected)');
      skipped++;
      continue;
    }

    const outputPath = path.join(outputDir, `${path.basename(file, path.extname(file))}.png`);
    try {
      await processHeadshot(inputPath, outputPath, result.faces[0], { ...opts, removeBackground });
      const note = result.faces.length > 1 ? ` (${result.faces.length} faces, used largest)` : '';
      console.log(`✓ Success${note}`);
      success++;
    } catch (error) {
      console.log(`✗ Failed: ${error.message}`);
      failed++;
    }
  }

  console.log(`\nDone. Success: ${success} | Skipped: ${skipped} | Failed: ${failed}`);
  console.log(`Output saved to: ${outputDir}`);
}

main().catch(error => {
  console.error('Unexpected error:', error.message);
  process.exit(1);
});
