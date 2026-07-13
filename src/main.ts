import { AudioManager } from './audio/AudioManager';
import {
  CinematicDirector,
  SHOT_LABELS,
  SHOT_NAMES,
} from './cameras/CinematicDirector';
import { WaveTracker } from './cameras/WaveTracker';
import { DominoManager } from './core/DominoManager';
import {
  LayoutStore,
  parseImportDocument,
  toExportDocument,
} from './core/LayoutStore';
import {
  computeCurvePoses,
  computeLinePoses,
  sampleCurvePath,
} from './core/placement';
import { SAMPLE_LAYOUTS } from './layouts/samples';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { SceneManager } from './rendering/SceneManager';
import type { AppMode, LayoutSnapshot, Tool } from './types/layout';
import { DOMINO } from './types/layout';

const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const appRoot = document.getElementById('app')!;
const modeBadge = document.getElementById('mode-badge')!;
const dominoCountEl = document.getElementById('domino-count')!;
const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const btnClear = document.getElementById('btn-clear') as HTMLButtonElement;
const btnUndo = document.getElementById('btn-undo') as HTMLButtonElement;
const btnRedo = document.getElementById('btn-redo') as HTMLButtonElement;
const btnSave = document.getElementById('btn-save') as HTMLButtonElement;
const btnExport = document.getElementById('btn-export') as HTMLButtonElement;
const btnImport = document.getElementById('btn-import') as HTMLButtonElement;
const importFile = document.getElementById('import-file') as HTMLInputElement;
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

const btnFullscreen = document.getElementById('btn-fullscreen') as HTMLButtonElement;
const btnFullscreenHud = document.getElementById('btn-fullscreen-hud') as HTMLButtonElement;
const btnSlowmo = document.getElementById('btn-slowmo') as HTMLButtonElement;
const btnCinematic = document.getElementById('btn-cinematic') as HTMLButtonElement;
const shotLabel = document.getElementById('shot-label')!;
const fallCounter = document.getElementById('fall-counter')!;
const fallenCountEl = document.getElementById('fallen-count')!;
const fallenTotalEl = document.getElementById('fallen-total')!;
const playCountdown = document.getElementById('play-countdown')!;
const playCountdownValue = document.getElementById('play-countdown-value')!;
const playCountdownSub = document.getElementById('play-countdown-sub')!;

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
let hudHideTimer: number | null = null;
let hudPinned = false;
/** Chain-end dominos that already got a finale blast this run. */
const finaleFired = new Set<number>();
let rowEndIds = new Set<number>();
/** Chain adjacency snapshot for the current play session. */
let chainNeighbors = new Map<number, number[]>();
/** Cancels an in-flight play countdown / prep when Reset is hit. */
let playGeneration = 0;
let playStarting = false;
const HUD_IDLE_MS = 2400;

type UndoSnapshot = LayoutSnapshot;
const undoStack: UndoSnapshot[] = [];
const redoStack: UndoSnapshot[] = [];
const UNDO_LIMIT = 50;

function pushUndo(): void {
  undoStack.push(dominos.toSnapshot());
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  redoStack.length = 0;
  updateUI();
}

function undo(): void {
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(dominos.toSnapshot());
  dominos.loadSnapshot(prev);
  updateUI();
}

function redo(): void {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(dominos.toSnapshot());
  dominos.loadSnapshot(next);
  updateUI();
}

async function boot(): Promise<void> {
  await physics.init();
  dominos.loadRecords(SAMPLE_LAYOUTS[0].dominos);
  renderLibrary();
  updateFullscreenButton();
  document.body.classList.add('hud-visible');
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
  btnPlay.disabled = mode === 'play' || playStarting || dominos.count === 0;
  btnReset.disabled = mode === 'setup' && !playStarting;
  btnClear.disabled = mode === 'play';
  if (mode === 'play') {
    cancelCurve();
    scene.clearDrawPreview();
    revealHud(true);
  } else {
    clearHudTimer();
    document.body.classList.add('hud-visible');
    hudPinned = false;
    dominos.syncTriggerMarker();
  }
}

function setTool(next: Tool): void {
  tool = next;
  lineStart = null;
  if (tool !== 'curve') cancelCurve();
  scene.clearDrawPreview();
  toolButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === tool);
  });
}

function clearHudTimer(): void {
  if (hudHideTimer !== null) {
    window.clearTimeout(hudHideTimer);
    hudHideTimer = null;
  }
}

/** Show setup/play panels; in play they auto-hide after idle unless pinned. */
function revealHud(autoHide: boolean): void {
  document.body.classList.add('hud-visible');
  clearHudTimer();
  if (!autoHide || mode !== 'play' || hudPinned) return;
  hudHideTimer = window.setTimeout(() => {
    document.body.classList.remove('hud-visible');
    hudHideTimer = null;
  }, HUD_IDLE_MS);
}

function updateUI(): void {
  dominoCountEl.textContent = String(dominos.count);
  btnPlay.disabled = mode === 'play' || playStarting || dominos.count === 0;
  btnUndo.disabled = undoStack.length === 0 || mode === 'play' || playStarting;
  btnRedo.disabled = redoStack.length === 0 || mode === 'play' || playStarting;
  btnReset.disabled = mode === 'setup' && !playStarting;
}

function updateFallCounter(fallen: number, total: number): void {
  fallenCountEl.textContent = String(fallen);
  fallenTotalEl.textContent = String(total);
  fallCounter.classList.toggle('complete', total > 0 && fallen >= total);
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
  scene.clearDrawPreview();
  curveActions.classList.add('hidden');
}

/* ---- Play / reset ---- */

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function showPlayCountdown(value: string, sub: string, isGo = false): void {
  playCountdownValue.textContent = value;
  playCountdownSub.textContent = sub;
  playCountdown.classList.toggle('go', isGo);
  playCountdown.classList.remove('hidden');
  playCountdownValue.style.animation = 'none';
  void playCountdownValue.offsetWidth;
  playCountdownValue.style.animation = '';
}

function hidePlayCountdown(): void {
  playCountdown.classList.add('hidden');
  playCountdown.classList.remove('go');
}

async function play(): Promise<void> {
  if (dominos.count === 0 || playStarting || mode === 'play') return;

  const gen = ++playGeneration;
  playStarting = true;
  updateUI();

  setMode('play');
  updateFallCounter(0, dominos.count);
  showPlayCountdown('…', 'Preparing cascade');
  await nextPaint();
  if (gen !== playGeneration) return;

  trigger = dominos.beginSimulation();
  if (trigger === null) {
    playStarting = false;
    hidePlayCountdown();
    setMode('setup');
    updateUI();
    return;
  }

  finaleFired.clear();
  const graph = dominos.getChainGraph();
  rowEndIds = new Set(graph.endpoints);
  chainNeighbors = graph.neighbors;

  for (let i = 0; i < 10; i++) {
    physics.step(1 / 120);
    dominos.syncVisuals();
  }

  savedCameraPos = { ...scene.camera.position };
  savedCameraTarget = { ...scene.controls.target };

  const lead = dominos.getById(trigger.id);
  const bounds = dominos.getBounds();
  waveTracker.reset(
    lead?.x ?? bounds.x,
    lead?.z ?? bounds.z,
    trigger.dirX,
    trigger.dirZ,
  );
  director.begin(scene.camera, bounds, bounds.radius);
  manualOrbit = false;
  slowMo = false;
  scene.setControlsEnabled(false);
  updatePlaybackUI();

  if (gen !== playGeneration) return;

  for (const n of [3, 2, 1] as const) {
    showPlayCountdown(String(n), 'Get ready');
    await sleep(650);
    if (gen !== playGeneration) return;
  }

  showPlayCountdown('GO!', 'Cascade!', true);
  audio.playPush();
  physics.pushDomino(trigger.id, trigger.dirX, trigger.dirZ);
  playStarting = false;
  updateUI();

  await sleep(420);
  if (gen === playGeneration) hidePlayCountdown();
}

function reset(): void {
  playGeneration++;
  playStarting = false;
  hidePlayCountdown();
  dominos.endSimulation();
  trigger = null;
  finaleFired.clear();
  rowEndIds.clear();
  chainNeighbors.clear();
  if (savedCameraPos && savedCameraTarget) {
    scene.camera.position.set(savedCameraPos.x, savedCameraPos.y, savedCameraPos.z);
    scene.controls.target.set(
      savedCameraTarget.x,
      savedCameraTarget.y,
      savedCameraTarget.z,
    );
  }
  scene.setControlsEnabled(true);
  scene.clearImpacts();
  setMode('setup');
  updateUI();
}

function updatePlaybackUI(): void {
  btnSlowmo.classList.toggle('toggled', slowMo);
  btnCinematic.classList.toggle('toggled', director.auto && !manualOrbit);
  btnCinematic.textContent = manualOrbit
    ? '🎥 Free'
    : director.boardOrbit
      ? '🎥 Tour'
      : director.auto
        ? '🎥 Auto'
        : '🎥 Manual';
  shotLabel.textContent = manualOrbit
    ? 'Camera: Free Orbit'
    : director.boardOrbit
      ? `Tour: ${SHOT_LABELS[director.shot]}`
      : `Camera: ${SHOT_LABELS[director.shot]}`;
}

function toggleSlowMo(): void {
  slowMo = !slowMo;
  updatePlaybackUI();
}

function enableAutoCamera(): void {
  manualOrbit = false;
  director.boardOrbit = false;
  director.auto = true;
  scene.setControlsEnabled(false);
  updatePlaybackUI();
}

function enableBoardOrbit(): void {
  manualOrbit = false;
  director.enableBoardOrbit();
  scene.setControlsEnabled(false);
  updatePlaybackUI();
}

function enableManualOrbit(): void {
  manualOrbit = true;
  director.boardOrbit = false;
  director.auto = false;
  scene.controls.target.set(
    waveTrackerState.x,
    0.02,
    waveTrackerState.z,
  );
  scene.setControlsEnabled(true);
  updatePlaybackUI();
}

let waveTrackerState = { x: 0, z: 0 };

function updateFullscreenButton(): void {
  const active = !!document.fullscreenElement;
  const label = active ? 'Exit Full Screen' : 'Full Screen';
  btnFullscreen.textContent = active ? '⛶ Exit Full Screen' : '⛶ Full Screen';
  btnFullscreen.title = `${label} (F)`;
  btnFullscreenHud.textContent = active ? '🗗' : '⛶';
  btnFullscreenHud.title = `${label} (F)`;
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (!document.fullscreenElement) {
      await appRoot.requestFullscreen();
    } else {
      await document.exitFullscreen();
    }
  } catch {
    alert('Full screen is not supported or was blocked by your browser.');
  }
}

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
      dominos.loadSnapshot({
        version: 2,
        dominos: sample.dominos,
        triggerIndex:
          sample.triggerIndex ?? (sample.dominos.length > 0 ? 0 : -1),
        pushSign: sample.pushSign ?? 1,
      });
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
      dominos.loadSnapshot(layout);
      layoutNameInput.value = layout.name;
      updateUI();
    });
    savedList.appendChild(li);
  }
}

function saveCurrentLayout(): void {
  const name = layoutNameInput.value.trim() || `Layout ${new Date().toLocaleString()}`;
  if (dominos.count === 0) return;
  store.save(name, dominos.toSnapshot());
  layoutNameInput.value = name;
  renderLibrary();
}

function exportCurrentLayout(): void {
  if (dominos.count === 0) return;
  const name = layoutNameInput.value.trim() || 'domino-layout';
  const blob = new Blob(
    [toExportDocument(name, dominos.toSnapshot())],
    { type: 'application/json' },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[^\w\-]+/g, '_').slice(0, 40)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importLayoutFile(file: File): void {
  const reader = new FileReader();
  reader.onload = () => {
    const parsed = parseImportDocument(String(reader.result ?? ''));
    if (!parsed) {
      alert('Could not read that layout file.');
      return;
    }
    if (mode === 'play') return;
    pushUndo();
    dominos.loadSnapshot(parsed.snapshot);
    layoutNameInput.value = parsed.name;
    updateUI();
  };
  reader.readAsText(file);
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

  if (tool === 'trigger') {
    const id = scene.raycastDomino(e.clientX, e.clientY);
    if (id !== null) {
      dominos.setTrigger(id);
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
      scene.clearDrawPreview();
    } else {
      pushUndo();
      dominos.addLine(lineStart.x, lineStart.z, hit.x, hit.z);
      lineStart = null;
      scene.clearMarkers();
      scene.clearDrawPreview();
      updateUI();
    }
    return;
  }

  if (tool === 'curve') {
    curvePoints.push({ x: hit.x, z: hit.z });
    scene.addMarker(hit.x, hit.z);
    curveActions.classList.toggle('hidden', curvePoints.length < 2);
    updateDrawPreview(null);
  }
});

function updateDrawPreview(cursor: { x: number; z: number } | null): void {
  if (tool === 'line' && lineStart) {
    const end = cursor ?? lineStart;
    const poses = computeLinePoses(lineStart.x, lineStart.z, end.x, end.z);
    scene.setDrawPreview(poses, [
      { x: lineStart.x, z: lineStart.z },
      { x: end.x, z: end.z },
    ]);
    return;
  }

  if (tool === 'curve' && curvePoints.length > 0) {
    const pts = cursor ? [...curvePoints, cursor] : curvePoints;
    if (pts.length < 2) {
      scene.clearDrawPreview();
      return;
    }
    scene.setDrawPreview(computeCurvePoses(pts), sampleCurvePath(pts));
    return;
  }

  scene.clearDrawPreview();
}

canvas.addEventListener('pointermove', (e) => {
  if (mode === 'play') {
    revealHud(true);
    return;
  }
  if (tool !== 'line' && tool !== 'curve') return;
  if (tool === 'line' && !lineStart) return;
  if (tool === 'curve' && curvePoints.length === 0) return;

  const hit = scene.raycastTable(e.clientX, e.clientY);
  if (!hit) return;
  updateDrawPreview({ x: hit.x, z: hit.z });
});

for (const el of [document.getElementById('ui')!, libraryPanel]) {
  el.addEventListener('pointerenter', () => {
    if (mode !== 'play') return;
    hudPinned = true;
    revealHud(false);
  });
  el.addEventListener('pointerleave', () => {
    if (mode !== 'play') return;
    hudPinned = false;
    revealHud(true);
  });
}

btnPlay.addEventListener('click', play);
btnReset.addEventListener('click', reset);
btnSlowmo.addEventListener('click', toggleSlowMo);
btnCinematic.addEventListener('click', () => {
  // Tour → Auto → Free → Tour
  if (director.boardOrbit) enableAutoCamera();
  else if (director.auto) enableManualOrbit();
  else enableBoardOrbit();
});
btnClear.addEventListener('click', clearAll);
btnUndo.addEventListener('click', undo);
btnRedo.addEventListener('click', redo);
btnSave.addEventListener('click', saveCurrentLayout);
btnExport.addEventListener('click', exportCurrentLayout);
btnImport.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', () => {
  const file = importFile.files?.[0];
  if (file) importLayoutFile(file);
  importFile.value = '';
});
btnCurveFinish.addEventListener('click', finishCurve);
btnCurveCancel.addEventListener('click', cancelCurve);
btnFullscreen.addEventListener('click', () => void toggleFullscreen());
btnFullscreenHud.addEventListener('click', () => void toggleFullscreen());
document.addEventListener('fullscreenchange', () => {
  updateFullscreenButton();
  scene.resize();
});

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

  if (e.key === 'f' || e.key === 'F') {
    e.preventDefault();
    void toggleFullscreen();
    return;
  }

  if (mode === 'play') {
    if (e.key === 'Escape' || e.key === 'r' || e.key === 'R') reset();
    if (e.key === 's' || e.key === 'S') toggleSlowMo();
    if (e.key === 'c' || e.key === 'C') {
      if (director.auto) enableBoardOrbit();
      else enableAutoCamera();
    }
    if (e.key === 'm' || e.key === 'M') enableManualOrbit();
    if (e.key === 't' || e.key === 'T') enableBoardOrbit();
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
  if (e.key === '5') setTool('trigger');
  if ((e.key === 'd' || e.key === 'D') && tool === 'trigger') {
    e.preventDefault();
    dominos.togglePushDirection();
  }
  if (e.key === 'Enter' && tool === 'curve') finishCurve();
  if (e.key === 'Escape') {
    cancelCurve();
    lineStart = null;
    scene.clearMarkers();
    scene.clearDrawPreview();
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
    dominos.propagateCrossFalls(wave.newlyFallen);
    updateFallCounter(wave.fallenCount, dominos.count);
    if (!manualOrbit) {
      const prevShot = director.shot;
      director.update(dt, scene.camera, wave);
      if (director.shot !== prevShot) updatePlaybackUI();
    }

    // Collision contacts + tip falls both spark (cascade reads as a continuous stream)
    const collisions = physics.drainCollisions();
    for (const hit of collisions) {
      scene.burstImpact(hit.x, hit.y, hit.z, hit.strength);
    }
    for (const f of wave.newlyFallen) {
      scene.burstImpact(f.x, DOMINO.height * 0.4, f.z, 0.4);
    }

    // Finale when cascade reaches the tip of any row (neighbors already down)
    for (const f of wave.newlyFallen) {
      if (!rowEndIds.has(f.id) || finaleFired.has(f.id)) continue;
      const neighbors = chainNeighbors.get(f.id) ?? [];
      const rowComplete = neighbors.every((nid) => waveTracker.hasFallen(nid));
      if (!rowComplete) continue;
      finaleFired.add(f.id);
      scene.finaleImpact(f.x, DOMINO.height * 0.55, f.z);
      audio.playExplosion(Math.max(-1, Math.min(1, f.x * 0.6)));
    }

    if (collisions.length > 0) {
      collisions.forEach((hit, i) => {
        const pan = Math.max(-1, Math.min(1, hit.x * 0.6));
        const jitter = slowMo ? 0.025 : 0.01;
        audio.playTap(hit.strength, pan, i * jitter + Math.random() * 0.003);
      });
    } else {
      wave.newlyFallen.forEach((f, i) => {
        const pan = Math.max(-1, Math.min(1, f.x * 0.6));
        const strength = 0.28 + Math.random() * 0.2;
        const jitter = slowMo ? 0.03 : 0.012;
        audio.playTap(strength, pan, i * jitter + Math.random() * 0.004);
      });
    }
    scene.updateImpacts(simDt);
  } else {
    scene.updateImpacts(dt);
  }

  scene.render();
  requestAnimationFrame(tick);
}

void boot();
