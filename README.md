# Domino Simulator

A 3D domino setup and knock-down simulator built with Three.js and Rapier physics.

## Phase 1 (current)

- 3D scene with wooden table, lighting, and shadows
- Realistic domino proportions with Rapier rigid-body physics
- **Setup mode:** place, line, and delete tools
- **Play mode:** push the selected start domino and watch the chain reaction
- Orbit camera, reset, fallen-count overlay, and procedural tap sounds

## Quick start

```bash
npm install
npm run dev
```

Open the URL shown in the terminal (usually `http://localhost:5173`).

## Controls

| Input | Action |
|-------|--------|
| **1 / 2 / 3 / 4 / 5** | Place / Line / Curve / Delete / Start tool |
| **Click table** | Place domino (Place tool) |
| **Click twice** | Draw a line of dominos (Line tool) |
| **Click waypoints, Enter** | Smooth curved chain (Curve tool) |
| **Click domino** | Delete (Delete tool) or set start (Start tool) |
| **Ctrl+Z / Ctrl+Y** | Undo / redo |
| **Space** or **▶ Play** | Start the chain reaction |
| **R** or **↺ Reset** | Restore layout after playback |
| **Scroll / Drag / Right-drag** | Zoom / orbit / pan |

### During playback

| Input | Action |
|-------|--------|
| **1 / 3** | Wide / Tracking (auto sequence) |
| **2 / 4–6** | Tight Wide / Close-Up / Overhead / Macro (manual) |
| **T** | Tour — cycles Wide / Tight Wide / Tracking (default) |
| **C** | Toggle auto cinematic / board tour |
| **M** | Free orbit camera |
| **S** | Slow motion (0.3×) |

## Layouts

The **Layouts** panel (top right) has sample layouts (Straight Line, S-Curve,
Spiral, Zigzag, Cross) and lets you save, export, and import your own creations
(localStorage + JSON files). Start piece and push direction are preserved.

## Physics verification

```bash
node scripts/test-chain.mjs          # straight chain must fully fall
node scripts/test-chain-angled.mjs   # 35° diagonal chain must fully fall
```
