import { AudioManager } from './audio/AudioManager';
import {
  CinematicDirector,
  SHOT_LABELS,
  SHOT_NAMES,
} from './cameras/CinematicDirector';
import { WaveTracker } from './cameras/WaveTracker';
import { DominoManager } from './core/DominoManager';
import { LayoutStore } from './core/LayoutStore';
import { SAMPLE_LAYOUTS } from './layouts/samples';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { SceneManager } from './rendering/SceneManager';
import type { AppMode, Tool } from './types/layout';

const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const modeBadge = document.getElementById('mode-badge')!;
const dominoCountEl = document.getElementById('domino-count')!;
const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const btnClear = document.getElementById('btn-clear') as HTMLButtonElement;
const btnUndo = document.getElementById('btn-undo') as HTMLButtonElement;
const btnRedo = document.getElementById('btn-redo') as HTMLButtonElement;
const btnSave = document.getElementById('btn-save') as HTMLButtonElement;
const layoutNameInput = document.getElementById('layout-name') as HTMLInputElement;
const sampleList = document.getElementById('sample-list')!;
const savedList = document.getElementById('saved-list')!;
const noSavedMsg = document.getElementById('no-saved')!;
const libraryPanel = document.getElementById('library')!;
const libraryToggle = document.getElementById('btn-library-toggle')!;
const curveActions = document.getElementById('curve-actions')!;
const btnCurveFinish = document.getElementById('btn-curve-finish') as HTMLButtonElement;
const btnCurveCancel = document.getElementById('btn-curve-cancel') as HTMLButtonElement;
const toolButtons = document.querySelectorAll<HTMLButtonElement>('.tool-btn');

const btnSlowmo = document.getElementById('btn-slowmo') as HTMLButtonElement;
const btnCinematic = document.getElementById('btn-cinematic') as HTMLButtonElement;
const shotLabel = document.getElementById('shot-label')!;

const scene = new SceneManager(canvas);
const physics = new PhysicsWorld();
const dominos = new DominoManager(scene, physics);
const audio = new AudioManager();
const store = new LayoutStore();
const waveTracker = new WaveTracker();
const director = new CinematicDirector();

let mode: AppMode = 'setup';
let tool: Tool = 'place';
let lineStart: { x: number; z: number } | null = null;
let curvePoints: Array<{ x: number; z: number }> = [];
let trigger: { id: number; dirX: number; dirZ: number } | null = null;
let lastFrame = performance.now();
let slowMo = false;
let manualOrbit = false;
let savedCameraPos: { x: number; y: number; z: number } | null = null;
let savedCameraTarget: { x: number; y: number; z: number } | null = null;

type LayoutSnapshot = Array<{ x: number; z: number; rotY: number }>;
const undoStack: LayoutSnapshot[] = [];
const redoStack: LayoutSnapshot[] = [];
const UNDO_LIMIT = 50;

function pushUndo(): void {
  undoStack.push(dominos.toRecords());
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  redoStack.length = 0;
  updateUI();
}

function undo(): void {
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(dominos.toRecords());
  dominos.loadRecords(prev);
  updateUI();
}

function redo(): void {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(dominos.toRecords());
  dominos.loadRecords(next);
  updateUI();
}

async function boot(): Promise<void> {
  await physics.init();
  dominos.loadRecords(SAMPLE_LAYOUTS[0].dominos);
  renderLibrary();
  updateUI();
  requestAnimationFrame(tick);
}

function setMode(next: AppMode): void {
  mode = next;
  document.body.classList.toggle('play-mode', mode === 'play');
  modeBadge.textContent = mode === 'setup' ? 'Setup' : 'Playing';
  modeBadge.classList.toggle('play', mode === 'play');
  toolButtons.forEach((btn) => {
    btn.disabled = mode === 'play';
  });
  btnPlay.disabled = mode === 'play' || dominos.count === 0;
  btnReset.disabled = mode === 'setup';
  btnClear.disabled = mode === 'play';
  if (mode === 'play') cancelCurve();
}

function setTool(next: Tool): void {
  tool = next;
  lineStart = null;
  if (tool !== 'curve') cancelCurve();
  toolButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === tool);
  });
}

function updateUI(): void {
  dominoCountEl.textContent = String(dominos.count);
  btnPlay.disabled = mode === 'play' || dominos.count === 0;
  btnUndo.disabled = undoStack.length === 0 || mode === 'play';
  btnRedo.disabled = redoStack.length === 0 || mode === 'play';
}

/* ---- Curve tool ---- */

function finishCurve(): void {
  if (curvePoints.length >= 2) {
    pushUndo();
    dominos.addCurve(curvePoints);
  }
  cancelCurve();
  updateUI();
}

function cancelCurve(): void {
  curvePoints = [];
  scene.clearMarkers();
  curveActions.classList.add('hidden');
}

/* ---- Play / reset ---- */

function play(): void {
  if (dominos.count === 0) return;
  trigger = dominos.beginSimulation();
  if (trigger === null) return;

  setMode('play');

  for (let i = 0; i < 10; i++) {
    physics.step(1 / 120);
    dominos.syncVisuals();
  }

  // Save the setup camera so reset returns the user exactly where they were
  savedCameraPos = { ...scene.camera.position };
  savedCameraTarget = { ...scene.controls.target };

  const lead = dominos.getById(trigger.id);
  const bounds = dominos.getBounds();
  waveTracker.reset(lead?.x ?? bounds.x, lead?.z ?? bounds.z);
  director.begin(scene.camera, bounds, bounds.radius);
  manualOrbit = false;
  slowMo = false;
  scene.setControlsEnabled(false);
  updatePlaybackUI();

  audio.playPush();
  physics.pushDomino(trigger.id, trigger.dirX, trigger.dirZ);
}

function reset(): void {
  dominos.endSimulation();
  trigger = null;
  if (savedCameraPos && savedCameraTarget) {
    scene.camera.position.set(savedCameraPos.x, savedCameraPos.y, savedCameraPos.z);
    scene.controls.target.set(
      savedCameraTarget.x,
      savedCameraTarget.y,
      savedCameraTarget.z,
    );
  }
  scene.setControlsEnabled(true);
  setMode('setup');
  updateUI();
}

function updatePlaybackUI(): void {
  btnSlowmo.classList.toggle('toggled', slowMo);
  btnCinematic.classList.toggle('toggled', director.auto && !manualOrbit);
  btnCinematic.textContent = manualOrbit
    ? '🎥 Orbit'
    : director.auto
      ? '🎥 Auto'
      : '🎥 Manual';
  shotLabel.textContent = manualOrbit
    ? 'Camera: Free Orbit'
    : `Camera: ${SHOT_LABELS[director.shot]}`;
}

function toggleSlowMo(): void {
  slowMo = !slowMo;
  updatePlaybackUI();
}

function enableAutoCamera(): void {
  manualOrbit = false;
  director.auto = true;
  scene.setControlsEnabled(false);
  updatePlaybackUI();
}

function enableManualOrbit(): void {
  manualOrbit = true;
  scene.controls.target.set(
    waveTrackerState.x,
    0.02,
    waveTrackerState.z,
  );
  scene.setControlsEnabled(true);
  updatePlaybackUI();
}

let waveTrackerState = { x: 0, z: 0 };

function clearAll(): void {
  if (dominos.count > 0) pushUndo();
  dominos.clear();
  updateUI();
}

/* ---- Layout library ---- */

function renderLibrary(): void {
  sampleList.innerHTML = '';
  for (const sample of SAMPLE_LAYOUTS) {
    const li = document.createElement('li');
    li.title = sample.description;
    const label = document.createElement('span');
    label.textContent = sample.name;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = `${sample.dominos.length}`;
    li.append(label, meta);
    li.addEventListener('click', () => {
      if (mode === 'play') return;
      pushUndo();
      dominos.loadRecords(sample.dominos);
      updateUI();
    });
    sampleList.appendChild(li);
  }

  savedList.innerHTML = '';
  const saved = store.list();
  noSavedMsg.classList.toggle('hidden', saved.length > 0);
  for (const layout of saved) {
    const li = document.createElement('li');
    const label = document.createElement('span');
    label.textContent = layout.name;
    const meta = document.createElement('span');
    meta.className = 'meta';
    meta.textContent = `${layout.count}`;
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = '✕';
    del.title = 'Delete layout';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      store.remove(layout.name);
      renderLibrary();
    });
    li.append(label, meta, del);
    li.addEventListener('click', () => {
      if (mode === 'play') return;
      pushUndo();
      dominos.loadRecords(layout.dominos);
      layoutNameInput.value = layout.name;
      updateUI();
    });
    savedList.appendChild(li);
  }
}

function saveCurrentLayout(): void {
  const name = layoutNameInput.value.trim() || `Layout ${new Date().toLocaleString()}`;
  if (dominos.count === 0) return;
  store.save(name, dominos.toRecords());
  layoutNameInput.value = name;
  renderLibrary();
}

/* ---- Input ---- */

canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'setup' || e.button !== 0) return;

  if (tool === 'delete') {
    const id = scene.raycastDomino(e.clientX, e.clientY);
    if (id !== null) {
      pushUndo();
      dominos.removeDomino(id);
      updateUI();
    }
    return;
  }

  const hit = scene.raycastTable(e.clientX, e.clientY);
  if (!hit) return;

  if (tool === 'place') {
    pushUndo();
    if (!dominos.addDomino(hit.x, hit.z)) undoStack.pop();
    updateUI();
    return;
  }

  if (tool === 'line') {
    if (!lineStart) {
      lineStart = { x: dominos.snap(hit.x), z: dominos.snap(hit.z) };
      scene.addMarker(lineStart.x, lineStart.z);
    } else {
      pushUndo();
      dominos.addLine(lineStart.x, lineStart.z, hit.x, hit.z);
      lineStart = null;
      scene.clearMarkers();
      updateUI();
    }
    return;
  }

  if (tool === 'curve') {
    curvePoints.push({ x: hit.x, z: hit.z });
    scene.addMarker(hit.x, hit.z);
    curveActions.classList.toggle('hidden', curvePoints.length < 2);
  }
});

btnPlay.addEventListener('click', play);
btnReset.addEventListener('click', reset);
btnSlowmo.addEventListener('click', toggleSlowMo);
btnCinematic.addEventListener('click', () => {
  if (manualOrbit || !director.auto) enableAutoCamera();
  else enableManualOrbit();
});
btnClear.addEventListener('click', clearAll);
btnUndo.addEventListener('click', undo);
btnRedo.addEventListener('click', redo);
btnSave.addEventListener('click', saveCurrentLayout);
btnCurveFinish.addEventListener('click', finishCurve);
btnCurveCancel.addEventListener('click', cancelCurve);

libraryToggle.addEventListener('click', () => {
  libraryPanel.classList.toggle('collapsed');
  libraryToggle.textContent = libraryPanel.classList.contains('collapsed') ? '▸' : '▾';
});

toolButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    if (mode === 'play') return;
    setTool(btn.dataset.tool as Tool);
  });
});

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;

  if (mode === 'play') {
    if (e.key === 'Escape' || e.key === 'r' || e.key === 'R') reset();
    if (e.key === 's' || e.key === 'S') toggleSlowMo();
    if (e.key === 'c' || e.key === 'C') enableAutoCamera();
    if (e.key === 'm' || e.key === 'M') enableManualOrbit();
    const digit = parseInt(e.key, 10);
    if (digit >= 1 && digit <= SHOT_NAMES.length) {
      manualOrbit = false;
      scene.setControlsEnabled(false);
      director.setShot(SHOT_NAMES[digit - 1]);
      updatePlaybackUI();
    }
    return;
  }

  if (e.ctrlKey && (e.key === 'z' || e.key === 'Z')) {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (e.ctrlKey && (e.key === 'y' || e.key === 'Y')) {
    e.preventDefault();
    redo();
    return;
  }

  if (e.key === '1') setTool('place');
  if (e.key === '2') setTool('line');
  if (e.key === '3') setTool('curve');
  if (e.key === '4') setTool('delete');
  if (e.key === 'Enter' && tool === 'curve') finishCurve();
  if (e.key === 'Escape') {
    cancelCurve();
    lineStart = null;
    scene.clearMarkers();
  }
  if (e.key === ' ') {
    e.preventDefault();
    play();
  }
});

function tick(now: number): void {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;

  if (mode === 'play') {
    const simDt = slowMo ? dt * 0.3 : dt;
    physics.step(simDt);
    dominos.syncVisuals();

    const wave = waveTracker.update(simDt, dominos.getAll(), physics);
    waveTrackerState = { x: wave.x, z: wave.z };
    if (!manualOrbit) {
      const prevShot = director.shot;
      director.update(dt, scene.camera, wave);
      if (director.shot !== prevShot) updatePlaybackUI();
    }

    // One click per toppled domino; simultaneous topples get spread over a
    // few milliseconds so dense cascades sound like a rattle, not a pop
    wave.newlyFallen.forEach((f, i) => {
      const pan = Math.max(-1, Math.min(1, f.x * 0.6));
      const strength = 0.4 + Math.random() * 0.35;
      const jitter = slowMo ? 0.03 : 0.012;
      audio.playTap(strength, pan, i * jitter + Math.random() * 0.004);
    });
  }

  scene.render();
  requestAnimationFrame(tick);
}

void boot();
