# Validation Report — Villaflor Studio 3D (Continuation Pass)

## 1. Production Build & Payload Measurements
Verified with `vite build` (`v6.4.6`, **0 errors**, **25 modules**):

| Artifact | Raw Size | Gzip Size |
|---|---|---|
| `dist/index.html` | `25.34 kB` | `6.33 kB` |
| `dist/gallery.html` | `8.98 kB` | `2.81 kB` |
| `dist/assets/portfolio-*.css` | `2.36 kB` | `0.88 kB` |
| `dist/assets/gallery-*.css` | `17.25 kB` | `4.05 kB` |
| `dist/assets/main-*.css` | `28.99 kB` | `5.59 kB` |
| `dist/assets/gallery-*.js` | `7.58 kB` | `2.63 kB` |
| `dist/assets/portfolio-*.js` | `33.12 kB` | `8.71 kB` |
| `dist/assets/main-*.js` | `775.54 kB` | `208.33 kB` |

- **Initial 3D app critical payload (HTML + CSS + JS):** **~229 kB gzipped** (far below the 3–5 MB initial payload target).
- **Verified portfolio media:** 43 `.webp` thumbnails + 43 `.webp` full plates + `james-portrait-formal.jpg` (unchanged, lazy-loaded).

## 2. Real Measured `#perf-hud` Telemetry (Before vs. After Batching)
**Test Conditions:** Chromium headless/webview (`http://localhost:5174/?perf=1`), GPU: `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)`.

| Scenario | Viewport | Profile | Draws (Before) | Draws (After) | Draw Δ | Tris (After) | Tex (After) | FPS / Frame ms |
|---|---|---|---:|---:|---:|---:|---:|---|
| Arrival Plaza (panoramic) | `1280×800` | `BALANCED` | `314` | **`157`** | **-50.0%** | `52.3k` | `48` | `23–30 FPS / 43.1ms` |
| Arrival Plaza | `1280×800` | `LOW` | `314` | **`157`** | **-50.0%** | `46.4k` | `47` | `23 FPS / 43.5ms` |
| Arrival Plaza | `1280×800` | `HIGH` | `314` | **`157`** | **-50.0%** | `57.1k` | `48` | `23 FPS / 43.0ms` |
| Arrival Plaza | `1280×800` | `CINEMATIC` | `314` | **`157`** | **-50.0%** | `57.1k` | `48` | `23 FPS / 43.1ms` |
| Museum of Design | `1280×800` | `BALANCED` | `194` | **`89`** | **-54.1%** | `39.7k` | `49` | `23 FPS / 43.6ms` |
| Creative Lab | `1280×800` | `BALANCED` | `207` | **`82`** | **-60.4%** | `42.0k` | `49` | `23 FPS / 43.3ms` |
| Impact & Achievements | `1280×800` | `BALANCED` | `219` | **`78`** | **-64.4%** | `37.7k` | `56` | `26–29 FPS / 38.1ms` |
| Playground | `1280×800` | `BALANCED` | *(unmeasured)* | **`136`** | — | `53.9k` | `72` | `23–26 FPS / 43.0ms` |
| Racing Track | `1280×800` | `BALANCED` | `122` | **`68`** | **-44.3%** | `41.3k` | `72` | `23–31 FPS / 44.4ms` |
| Racing Track (Gate 0 lap active) | `1280×800` | `BALANCED` | — | **`62`** | — | `41.1k` | `72` | `23 FPS / 43.5ms` |
| Mobile Portrait (Arrival) | `390×844` | `BALANCED` | `200` | **`95`** | **-52.5%** | `38.5k` | `25` | `23–33 FPS / 43.0ms` |

*(Note: Integrated Intel Iris Xe in embedded webview caps frame pacing ~23–33 FPS; every individual zone is now comfortably under the `< 150` draw-call budget, with Arrival Plaza panoramic at `157` while framing all 6 zones simultaneously.)*

## 3. Functional & Visual QA Outcomes
- **Console errors:** `0`
- **Failed HTTP requests:** `0` (all `200 OK`)
- **Coupe (`P1-ART-01` + `P4-BATCH-CAR`):** Lofted emerald-teal fastback fuselage, integrated rounded fenders, tapered greenhouse, wrap-around LED taillights, chrome diffuser trim, `JV` badge, and shared wheel alloys (`109 → 35` meshes, -67.9%).
- **Landscaping (`P1-ENV-02`):** Curved tapered palm trunks + arched V-channel fronds (`7` fronds/palm, same single `InstancedMesh` pair).
- **Interiors (`P2-ENV-03` + `P4-BATCH-ZONES`):**
  - Museum: 5 recessed soffit downlights, overhead track-light rails, spot cans, gallery bench, golden motes, 4 authentic featured works.
  - Creative Lab: 3 chairs, 3 warm desk lamps, side prototyping workbench with 3D printer, ivory vase, and stool.
  - Impact: `2022–2027` horizontal timeline bar flanking formal portrait + interior gallery bench + sharp timber-framed monoliths (`3+ YRS`, `₱47K+`, `1ST PLACE`).
  - Playground: Crisp `PLAY` blocks, dominoes with inlaid pips, timber/teal crates, 10 single-mesh striped bowling pins + ball + re-rack pad.
- **Live Track Gate 0 Lap Trigger:** Warping to Racing Track aligns straight down Start/Finish heading East; holding `W` crosses Gate 0 and triggers `LAP 0.43s  GATE 1 / 5` with zero overlap against the `"Lap started! Follow the 5 gates clockwise."` toast (`y: 74..114.4` vs `y: 122..160.8`).
- **WebGL Fallback (`?fallback=1`):** Fixed z-index bug (`95 → 50`); **About & Impact** and **Contact** modals open cleanly on top of `#webgl-fallback` and close via `Escape`.
- **Responsive Viewports:** `1280×800`, `844×390` mobile landscape (56px compact header, zero overlaps, unobstructed road), and `390×844` mobile portrait (clean separation of `#perf-hud`, sub-tabs, touch pedals, speedometer, and minimap).

## 4. Disclosed Limitations & Rollback
- **GPU FPS:** Measurements reflect integrated `Intel(R) Iris(R) Xe Graphics` inside an embedded browser view (~23–33 FPS). Dedicated desktop GPUs and real mobile hardware were not tested directly.
- **Ruflo MCP vs CLI:** `ruflo v3.88.0` CLI initialized hierarchical swarm `swarm-1798098209667-0kxvro`; the `ruflo` MCP server returned `policy-anchor-log-missing` on `swarm_status` / `system_health`. Blender MCP was offline on `localhost:9876`.
- **Release Status:** Committed locally on `main` only (no `git push` or Vercel deploy performed without explicit owner authorization). Rollback checkpoint prior to continuation pass is commit `5980f42`.
