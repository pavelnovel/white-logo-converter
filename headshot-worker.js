// Child-process entry used by the Electron main process to run the headshot
// pipeline in isolation. Running it here (rather than in the main process) keeps
// @imgly's bundled libvips out of a process that may already have loaded the
// project's own sharp/libvips for logo conversion — two libvips in one process
// is unstable.
//
// Invoked as: node headshot-worker.js <job.json>
// where job.json = { filePaths, outputDir, tempDir, swiftSrc, detectorBin,
//                    size, faceRatio, verticalAnchor }.
// Progress is logged to stderr; the JSON results array is written to stdout.

const fs = require('fs');
const path = require('path');
const { detectFaces, processHeadshot, loadRemoveBackground } = require('./headshot');

async function run() {
  const jobPath = process.argv[2];
  if (!jobPath) throw new Error('Usage: headshot-worker.js <job.json>');

  const job = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
  const { filePaths, outputDir, tempDir, swiftSrc, detectorBin } = job;
  const opts = {
    size: job.size,
    faceRatio: job.faceRatio,
    verticalAnchor: job.verticalAnchor,
  };

  const detections = detectFaces(filePaths, {
    tempDir,
    swiftSrc,
    detectorBin,
    onBeforeCompile: () => console.error('Compiling face detector (one-time, ~30s)...'),
  });

  const removeBackground = await loadRemoveBackground();
  const results = [];

  for (const filePath of filePaths) {
    const fileName = path.basename(filePath);
    const detection = detections[filePath];

    if (!detection || !detection.faces || detection.faces.length === 0) {
      results.push({ success: false, file: fileName, error: 'No face detected' });
      continue;
    }

    const outputPath = path.join(outputDir, `${path.basename(fileName, path.extname(fileName))}.png`);
    try {
      const { originalSize, outputSize } = await processHeadshot(
        filePath, outputPath, detection.faces[0], { ...opts, removeBackground }
      );
      results.push({ success: true, file: fileName, output: outputPath, originalSize, outputSize });
    } catch (error) {
      results.push({ success: false, file: fileName, error: error.message });
    }
  }

  process.stdout.write(JSON.stringify(results));
}

run().catch(error => {
  console.error(error.stack || error.message);
  process.exit(1);
});
