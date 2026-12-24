# Asset Manifest — Villaflor Studio 3D

All 3D geometry, architectural surfaces, vehicle models, and campus landscaping are generated procedurally in-engine (original Three.js code) with zero third-party GLB/HDRI hotlinks and zero unlicensed assets.

## 1. Original Procedural 3D Assets (MIT / Project Original)
| Asset | Source File | Draw Strategy | Notes |
|---|---|---|---|
| Campus masterplan ground (`220 × 220`) | `src/world/TextureFactory.js` + `CampusMap.js` | Single canvas texture (1K–4K per profile) + tiled grain bump | Roads, sidewalks, roundabout, crosswalks, track apex curbs, mini soccer pitch |
| Emerald-teal compact sports coupe | `src/world/Car.js` | Clearcoat PBR `RoundedBoxGeometry` + `ExtrudeGeometry` fastback | 4 articulated rotating/steering wheels, 7-spoke alloy rims, LED DRLs, taillights, `JV` badge |
| Museum of Design pavilion | `src/world/Zones.js` | Modular travertine, concrete slab, charcoal mullions, glass | Light-filled drive-in portal + 4 interior frames displaying authentic verified artworks |
| Creative Lab & Impact pavilions | `src/world/Zones.js` | Modular architectural shells + static emissive monitor/panel maps | Verified `PROFILE_DATA` metrics & portrait only |
| Playground physics props | `src/world/Zones.js` | Shared geometries/materials + `cannon-es` rigid bodies (`allowSleep`) | Dominoes, timber/teal crates, lathe bowling pins, `PLAY` blocks, ramp/hoop, soccer goal |
| Racing Track arches & gatehouse | `src/world/Zones.js` | Standardized charcoal/teal checkpoint arches synced to `TRACK_GATES` | Lightweight emissive state toggle (zero extra point lights) |
| Tropical palms, shade trees, shrubs | `src/world/Landscaping.js` | `THREE.InstancedMesh` | Scaled by `QualityManager` vegetation ratio (45%–100%) |
| Bollards, benches, boulders, horizon hills | `src/world/Landscaping.js` | `THREE.InstancedMesh` | Warm emissive bollard slits ramped at Sunset/Night |
| Procedural Web Audio SFX | `src/audio/SoundEngine.js` | Web Audio API synthesis | Engine, drift, boost, impact, chime, goal fanfare, museum chord |

## 2. Verified Portfolio Media (User-Owned, Local Static Files)
| Asset Path | Count | Format | Loading Strategy |
|---|---|---|---|
| `public/assets/images/thumb/*.webp` | 43 | WebP thumbnails | Demand-loaded in `gallery.html` and 4 featured interior Museum frames |
| `public/assets/images/opt/*.webp` | 43 | WebP optimized full plates | Demand-loaded only when inspecting a work inside the Lightbox |
| `public/assets/images/profile/james-portrait-formal.jpg` | 1 | JPEG | Formal portrait of James G. Villaflor (About modal & Impact pavilion) |

## 3. External Fonts (Graceful Fallback to System Stack)
- Google Fonts: `Cormorant Garamond`, `Plus Jakarta Sans`, `JetBrains Mono` (loaded non-blocking via `<link>` in `index.html` and `gallery.html`).

## 4. Excluded Reference Assets
- The 10 PNG concept mockups inside `c:\Users\James\Downloads\VILLAFLOR_STUDIO_3D_ANTIGRAVITY_PACKAGE\visual_references\` are used strictly as design references and are **not** bundled into `public/` or deployed to Vercel.
