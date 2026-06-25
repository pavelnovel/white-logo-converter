const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const fileList = document.getElementById('fileList');
const results = document.getElementById('results');
const fuzzSlider = document.getElementById('fuzzSlider');
const fuzzValue = document.getElementById('fuzzValue');
const thresholdSlider = document.getElementById('thresholdSlider');
const thresholdValue = document.getElementById('thresholdValue');
const maxSizeSlider = document.getElementById('maxSizeSlider');
const maxSizeValue = document.getElementById('maxSizeValue');
const preserveColorsCheckbox = document.getElementById('preserveColors');
const sizeSlider = document.getElementById('sizeSlider');
const sizeValue = document.getElementById('sizeValue');
const faceRatioSlider = document.getElementById('faceRatioSlider');
const faceRatioValue = document.getElementById('faceRatioValue');
const previewSection = document.getElementById('previewSection');
const previewContainer = document.getElementById('previewContainer');
const appTitle = document.getElementById('appTitle');
const appSubtitle = document.getElementById('appSubtitle');
const dropHint = document.getElementById('dropHint');
const logoSettings = document.getElementById('logoSettings');
const headshotSettings = document.getElementById('headshotSettings');
const modeButtons = document.querySelectorAll('.mode-button');

const MODE_CONFIG = {
  logo: {
    title: 'White Logo Converter',
    subtitle: 'Convert logo colors to white while preserving transparency',
    dropHint: 'or click to select files (PNG, JPG, WebP, AVIF, SVG)',
    accept: '.png,.jpg,.jpeg,.webp,.avif,.svg,image/png,image/jpeg,image/webp,image/avif,image/svg+xml',
    extensions: ['.png', '.jpg', '.jpeg', '.webp', '.avif', '.svg'],
    mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/svg+xml'],
  },
  headshot: {
    title: 'Headshot Normalizer',
    subtitle: 'Black & white, background removed, every face the same size',
    dropHint: 'or click to select files (JPG, PNG, WebP, HEIC, TIFF)',
    accept: '.jpg,.jpeg,.png,.webp,.heic,.tiff,.tif,image/jpeg,image/png,image/webp,image/tiff',
    extensions: ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.tiff', '.tif'],
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/tiff'],
  },
};

let currentMode = 'logo';
let selectedFiles = [];

modeButtons.forEach(button => {
  button.addEventListener('click', () => setMode(button.dataset.mode));
});

function setMode(mode) {
  if (mode === currentMode || !MODE_CONFIG[mode]) {
    return;
  }
  currentMode = mode;
  const config = MODE_CONFIG[mode];

  modeButtons.forEach(button => {
    button.classList.toggle('active', button.dataset.mode === mode);
  });
  logoSettings.style.display = mode === 'logo' ? 'block' : 'none';
  headshotSettings.style.display = mode === 'headshot' ? 'block' : 'none';
  appTitle.textContent = config.title;
  appSubtitle.textContent = config.subtitle;
  dropHint.textContent = config.dropHint;
  fileInput.setAttribute('accept', config.accept);

  // Reset transient UI when switching modes.
  selectedFiles = [];
  fileList.innerHTML = '';
  results.innerHTML = '';
  results.className = 'results';
  previewSection.style.display = 'none';
}

// Update slider value displays
fuzzSlider.addEventListener('input', (e) => {
  fuzzValue.textContent = `${e.target.value}%`;
});

thresholdSlider.addEventListener('input', (e) => {
  thresholdValue.textContent = `${e.target.value}%`;
});

maxSizeSlider.addEventListener('input', (e) => {
  const value = parseInt(e.target.value, 10);
  maxSizeValue.textContent = value > 0 ? `${value}px` : 'Off';
});

sizeSlider.addEventListener('input', (e) => {
  sizeValue.textContent = `${e.target.value}px`;
});

faceRatioSlider.addEventListener('input', (e) => {
  faceRatioValue.textContent = `${e.target.value}%`;
});

// Click to select files
dropZone.addEventListener('click', () => {
  fileInput.click();
});

// File input change
fileInput.addEventListener('change', (e) => {
  handleFiles(Array.from(e.target.files));
});

// Drag and drop events
dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', () => {
  dropZone.classList.remove('drag-over');
});

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');

  const files = Array.from(e.dataTransfer.files).filter(isSupportedFile);

  handleFiles(files);
});

function handleFiles(files) {
  if (files.length === 0) {
    return;
  }

  const validFiles = files.filter(isSupportedFile);

  if (validFiles.length === 0) {
    const formats = MODE_CONFIG[currentMode].extensions.map(ext => ext.slice(1).toUpperCase()).join(', ');
    results.innerHTML = `<h3>Error:</h3><p class="error">Only ${formats} files are supported in this mode.</p>`;
    results.className = 'results error';
    return;
  }

  selectedFiles = validFiles;
  displayFileList(validFiles);
  convertFiles(validFiles);
}

function displayFileList(files) {
  fileList.innerHTML = '<h3>Selected Files:</h3>';
  const ul = document.createElement('ul');

  files.forEach(file => {
    const li = document.createElement('li');
    li.textContent = file.name;
    ul.appendChild(li);
  });

  fileList.appendChild(ul);
}

async function convertFiles(files) {
  const mode = currentMode;
  results.innerHTML = mode === 'headshot'
    ? '<h3>Processing headshots…</h3><p class="summary">First run compiles the face detector and loads the background-removal model (~30s).</p>'
    : '<h3>Converting...</h3>';
  results.className = 'results processing';

  const filePaths = files.map(file => file.path);

  try {
    let conversionResults;
    let settings;
    if (mode === 'headshot') {
      settings = {
        size: parseInt(sizeSlider.value, 10),
        faceRatio: parseInt(faceRatioSlider.value, 10) / 100,
      };
      conversionResults = await window.electronAPI.headshotImages(filePaths, settings);
    } else {
      settings = {
        fuzz: parseFloat(fuzzSlider.value),
        threshold: parseFloat(thresholdSlider.value),
        maxSize: parseInt(maxSizeSlider.value, 10),
        preserveColors: preserveColorsCheckbox.checked,
      };
      conversionResults = await window.electronAPI.convertImages(filePaths, settings);
    }
    displayResults(conversionResults, settings, mode);
  } catch (error) {
    results.innerHTML = `<h3>Error:</h3><p class="error">${error.message}</p>`;
    results.className = 'results error';
  }
}

function displayResults(conversionResults, settings, mode) {
  results.innerHTML = '<h3>Results:</h3>';

  const successCount = conversionResults.filter(r => r.success).length;
  const failCount = conversionResults.length - successCount;

  const summary = document.createElement('p');
  summary.className = 'summary';
  if (mode === 'headshot') {
    summary.textContent = `Normalized ${successCount} of ${conversionResults.length} headshots (Size: ${settings.size}px, Face: ${Math.round(settings.faceRatio * 100)}%)`;
  } else {
    const colorMode = settings.preserveColors ? ', Preserve Colors: Yes' : '';
    const sizeMode = settings.maxSize > 0 ? `, Max Size: ${settings.maxSize}px` : '';
    summary.textContent = `Converted ${successCount} of ${conversionResults.length} files (Fuzz: ${settings.fuzz}%, Threshold: ${settings.threshold}%${colorMode}${sizeMode})`;
  }
  results.appendChild(summary);

  const ul = document.createElement('ul');

  conversionResults.forEach(result => {
    const li = document.createElement('li');
    li.className = result.success ? 'success' : 'error';

    if (result.success) {
      li.innerHTML = `<span class="icon">✓</span> ${result.file} → output/${result.file}${formatSizeInfo(result)}`;
    } else {
      li.innerHTML = `<span class="icon">✗</span> ${result.file}: ${result.error}`;
    }

    ul.appendChild(li);
  });

  results.appendChild(ul);
  results.className = failCount > 0 ? 'results partial-success' : 'results success';

  // Display preview for successful conversions
  displayPreview(conversionResults);
}

function displayPreview(conversionResults) {
  const successfulResults = conversionResults.filter(r => r.success && r.preview);

  if (successfulResults.length === 0) {
    previewSection.style.display = 'none';
    return;
  }

  previewContainer.innerHTML = '';
  previewSection.style.display = 'block';

  successfulResults.forEach(result => {
    const item = document.createElement('div');
    item.className = 'preview-item';

    const img = document.createElement('img');
    img.src = result.preview;
    img.className = 'preview-image';
    img.alt = result.file;
    img.draggable = true;
    img.style.cursor = 'grab';

    // Enable native drag to other apps using Electron's drag API
    img.addEventListener('dragstart', (e) => {
      e.preventDefault();
      window.electronAPI.startDrag(result.output);
    });

    const filename = document.createElement('span');
    filename.className = 'preview-filename';
    filename.textContent = result.file;

    item.appendChild(img);
    item.appendChild(filename);

    const sizeInfo = formatSizeInfo(result);
    if (sizeInfo) {
      const dims = document.createElement('span');
      dims.className = 'preview-dimensions';
      dims.innerHTML = sizeInfo.trim();
      item.appendChild(dims);
    }

    previewContainer.appendChild(item);
  });
}

function formatSizeInfo(result) {
  const { originalSize, outputSize } = result;
  if (!originalSize || !outputSize) {
    return '';
  }
  const orig = `${originalSize.width}×${originalSize.height}`;
  const resized = originalSize.width !== outputSize.width ||
                  originalSize.height !== outputSize.height;
  const text = resized
    ? `${orig} → ${outputSize.width}×${outputSize.height} (resized)`
    : orig;
  return ` <span class="size-info${resized ? ' resized' : ''}">${text}</span>`;
}

function isSupportedFile(file) {
  const config = MODE_CONFIG[currentMode];
  const name = (file.name || '').toLowerCase();
  const hasSupportedExtension = config.extensions.some(ext => name.endsWith(ext));
  const hasSupportedMime = config.mimeTypes.includes(file.type);
  return hasSupportedExtension || hasSupportedMime;
}
