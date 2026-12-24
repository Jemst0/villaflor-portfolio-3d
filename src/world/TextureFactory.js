import * as THREE from 'three';
import { assetUrl } from '../data/portfolio.js';
import { BUILDINGS, GROUND_SIZE, ROAD_LAYOUT, TRACK_GATES, roundRectPath } from './CampusMap.js';

const textureLoader = new THREE.TextureLoader();

/**
 * Generates the cohesive Villaflor Studio campus ground texture synced strictly
 * to CampusMap.js (220×220 world units: -110..+110).
 */
export function createGroundTexture(maxTexSize = 2048) {
  const size = maxTexSize >= 4096 ? 4096 : maxTexSize >= 2048 ? 2048 : 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const half = GROUND_SIZE / 2;
  const w2c = (wx, wz) => [
    ((wx + half) / GROUND_SIZE) * size,
    ((wz + half) / GROUND_SIZE) * size,
  ];
  const s2c = (units) => (units / GROUND_SIZE) * size;

  // Deterministic PRNG for organic grass & aggregate texture
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Base muted architectural campus lawn (#49634B -> #3e523f)
  const lawnGrad = ctx.createRadialGradient(
    size * 0.5, size * 0.45, size * 0.06,
    size * 0.5, size * 0.5, size * 0.68
  );
  lawnGrad.addColorStop(0, '#5a7254');
  lawnGrad.addColorStop(0.55, '#49634b');
  lawnGrad.addColorStop(1, '#394d3b');
  ctx.fillStyle = lawnGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle dappled lawn mottling
  const patches = size >= 2048 ? 280 : 120;
  for (let i = 0; i < patches; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = s2c(4 + rand() * 11);
    const g = ctx.createRadialGradient(px, py, 0, px, py, pr);
    const warm = rand() > 0.46;
    g.addColorStop(0, warm ? 'rgba(122, 146, 98, 0.14)' : 'rgba(42, 60, 40, 0.18)');
    g.addColorStop(1, 'rgba(73, 99, 75, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Helper: warm limestone ashlar paving (sidewalks & plazas)
  const drawLimestoneRect = (cx, cz, w, d, r = 1.6, tileUnits = 2.4) => {
    const [x, y] = w2c(cx - w / 2, cz - d / 2);
    const cw = s2c(w);
    const cd = s2c(d);
    ctx.save();
    roundRectPath(ctx, x, y, cw, cd, s2c(r));
    ctx.fillStyle = '#d8d0bf';
    ctx.fill();
    ctx.clip();
    // Subtle slab tone variations
    ctx.strokeStyle = 'rgba(110, 98, 82, 0.2)';
    ctx.lineWidth = Math.max(1, s2c(0.08));
    const step = s2c(tileUnits);
    for (let gx = x; gx <= x + cw; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + cd);
      ctx.stroke();
    }
    for (let gy = y; gy <= y + cd; gy += step) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + cw, gy);
      ctx.stroke();
    }
    ctx.restore();
    // Crisp concrete curb border
    ctx.strokeStyle = '#ece6da';
    ctx.lineWidth = Math.max(1.5, s2c(0.26));
    roundRectPath(ctx, x, y, cw, cd, s2c(r));
    ctx.stroke();
  };

  // Helper: limestone sidewalk apron under asphalt road
  const strokeRoad = (drawPath, width, color) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = s2c(width);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    drawPath();
    ctx.stroke();
    ctx.restore();
  };

  // Helper: dashed center lane markings
  const strokeDashed = (drawPath, width, dash = 1.8, gap = 1.8, color = 'rgba(244, 242, 237, 0.65)') => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, s2c(width));
    ctx.setLineDash([s2c(dash), s2c(gap)]);
    drawPath();
    ctx.stroke();
    ctx.restore();
  };

  // Pedestrian plaza pads connecting buildings & zones
  drawLimestoneRect(0, -32, 54, 24, 2.2, 2.5);     // Museum terrace & forecourt
  drawLimestoneRect(0, -23, 18, 12, 1.5, 2.0);     // Museum drop-off apron
  drawLimestoneRect(-44, -22, 26, 22, 2.0, 2.4);   // Creative Lab courtyard + building apron
  drawLimestoneRect(-44, -47, 18, 9, 1.4, 2.2);    // Creative Lab rear drop-off
  drawLimestoneRect(44, -22, 26, 22, 2.0, 2.4);    // Impact courtyard + building apron
  drawLimestoneRect(44, -47, 18, 9, 1.4, 2.2);     // Impact rear drop-off
  drawLimestoneRect(0, 53, 30, 12, 2.0, 2.4);      // Arrival / Spawn Plaza
  drawLimestoneRect(BUILDINGS.playgroundPlaza.x, BUILDINGS.playgroundPlaza.z, BUILDINGS.playgroundPlaza.w, BUILDINGS.playgroundPlaza.d, 5.2, 2.6);

  // Connecting pedestrian walks: Museum <-> Lab and Museum <-> Impact
  drawLimestoneRect(-28, -28, 12, 3.8, 0.8, 1.9);
  drawLimestoneRect(28, -28, 12, 3.8, 0.8, 1.9);
  // Central Boulevard flanking sidewalks
  drawLimestoneRect(-6.8, 30, 2.8, 42, 0.6, 1.6);
  drawLimestoneRect(6.8, 30, 2.8, 42, 0.6, 1.6);

  // ---- ROAD NETWORK (exact CampusMap.js coordinates) ----
  const p = ROAD_LAYOUT.perimeter;
  const perimPath = () => {
    const [x, y] = w2c(p.xMin, p.zMin);
    roundRectPath(ctx, x, y, s2c(p.xMax - p.xMin), s2c(p.zMax - p.zMin), s2c(p.cornerRadius));
  };

  const ew = ROAD_LAYOUT.ewSpine;
  const ewPath = () => {
    const [x0, y0] = w2c(ew.xMin, ew.z);
    const [x1, y1] = w2c(ew.xMax, ew.z);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
  };

  const bv = ROAD_LAYOUT.boulevard;
  const bvPath = () => {
    const [x0, y0] = w2c(bv.x, bv.zMin);
    const [x1, y1] = w2c(bv.x, bv.zMax);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
  };

  const sp = ROAD_LAYOUT.trackSpur;
  const spurPath = () => {
    const [x0, y0] = w2c(sp.xMin, sp.z);
    const [x1, y1] = w2c(sp.xMax, sp.z);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
  };

  const tl = ROAD_LAYOUT.trackLoop;
  const trackPath = () => {
    const [x, y] = w2c(tl.xMin, tl.zMin);
    roundRectPath(ctx, x, y, s2c(tl.xMax - tl.xMin), s2c(tl.zMax - tl.zMin), s2c(tl.cornerRadius));
  };

  const rb = ROAD_LAYOUT.roundabout;
  const [rbx, rby] = w2c(rb.x, rb.z);

  // Layer 1: Wide limestone sidewalk shoulders & curbs around all roads
  strokeRoad(perimPath, p.width + 4.4, '#d8d0bf');
  strokeRoad(ewPath, ew.width + 4.0, '#d8d0bf');
  strokeRoad(bvPath, bv.width + 4.0, '#d8d0bf');
  strokeRoad(spurPath, sp.width + 3.4, '#d8d0bf');
  strokeRoad(trackPath, tl.width + 3.4, '#cfc8b8');
  ctx.fillStyle = '#d8d0bf';
  ctx.beginPath();
  ctx.arc(rbx, rby, s2c(rb.outerRadius + 2.0), 0, Math.PI * 2);
  ctx.fill();

  // Layer 2: Crisp concrete curb bevel
  strokeRoad(perimPath, p.width + 0.9, '#b9b8b3');
  strokeRoad(ewPath, ew.width + 0.9, '#b9b8b3');
  strokeRoad(bvPath, bv.width + 0.9, '#b9b8b3');
  strokeRoad(spurPath, sp.width + 0.9, '#b9b8b3');
  strokeRoad(trackPath, tl.width + 1.1, '#a9a7a1');
  ctx.fillStyle = '#b9b8b3';
  ctx.beginPath();
  ctx.arc(rbx, rby, s2c(rb.outerRadius + 0.45), 0, Math.PI * 2);
  ctx.fill();

  // Layer 3: Weathered dark charcoal asphalt (#36383b)
  strokeRoad(perimPath, p.width, '#36383b');
  strokeRoad(ewPath, ew.width, '#36383b');
  strokeRoad(bvPath, bv.width, '#36383b');
  strokeRoad(spurPath, sp.width, '#36383b');
  // Smooth west apron connecting spur into track loop
  const [apX, apY] = w2c(20, 14);
  ctx.fillStyle = '#36383b';
  roundRectPath(ctx, apX, apY, s2c(6.5), s2c(13), s2c(2.0));
  ctx.fill();
  strokeRoad(trackPath, tl.width, '#323538');

  // Rear parking bay asphalt insets for Lab & Impact
  const drawParkingBay = (cx, cz, w, d) => {
    const [bx, by] = w2c(cx - w / 2, cz - d / 2);
    ctx.fillStyle = '#3a3b3d';
    roundRectPath(ctx, bx, by, s2c(w), s2c(d), s2c(0.8));
    ctx.fill();
    ctx.strokeStyle = 'rgba(244, 242, 237, 0.52)';
    ctx.lineWidth = Math.max(1, s2c(0.14));
    for (let sx = cx - w / 2 + 2.6; sx < cx + w / 2 - 1; sx += 2.6) {
      const [lx] = w2c(sx, cz);
      ctx.beginPath();
      ctx.moveTo(lx, by + s2c(0.5));
      ctx.lineTo(lx, by + s2c(d - 0.5));
      ctx.stroke();
    }
  };
  drawParkingBay(-44, -47.5, 13.5, 5.2);
  drawParkingBay(44, -47.5, 13.5, 5.2);

  // Subtle drive-in curb breaks into Playground plaza
  const drawDriveBreak = (cx, cz, w, d) => {
    const [dx, dy] = w2c(cx - w / 2, cz - d / 2);
    ctx.fillStyle = '#36383b';
    roundRectPath(ctx, dx, dy, s2c(w), s2c(d), s2c(0.6));
    ctx.fill();
  };
  drawDriveBreak(-38, -0.5, 7.2, 8.5); // from East-West Spine into Playground
  drawDriveBreak(-12, 28, 12.0, 6.2);  // from Central Boulevard side into Playground
  drawDriveBreak(-44, -14.8, 7.2, 6.0); // into Creative Lab
  drawDriveBreak(44, -14.8, 7.2, 6.0);  // into Impact

  // Roundabout asphalt & raised inner island
  ctx.fillStyle = '#36383b';
  ctx.beginPath();
  ctx.arc(rbx, rby, s2c(rb.outerRadius), 0, Math.PI * 2);
  ctx.fill();
  // Inner grass island
  ctx.fillStyle = '#b9b8b3';
  ctx.beginPath();
  ctx.arc(rbx, rby, s2c(rb.innerRadius + 0.55), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d8d0bf';
  ctx.beginPath();
  ctx.arc(rbx, rby, s2c(rb.innerRadius + 0.1), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4e6a4a';
  ctx.beginPath();
  ctx.arc(rbx, rby, s2c(rb.innerRadius - 1.15), 0, Math.PI * 2);
  ctx.fill();

  // Subtle Museum drop-off asphalt tongue
  drawDriveBreak(0, -24.2, 10.2, 7.2);

  // Layer 4: Asphalt aggregate speckle noise
  const asphaltSpecks = size >= 2048 ? 6000 : 1800;
  for (let i = 0; i < asphaltSpecks; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(sx, sy, 2, 2);
  }

  // Layer 5: Crisp dashed centerlines & roundabout ring marking
  strokeDashed(perimPath, 0.22, 2.2, 2.0);
  strokeDashed(ewPath, 0.22, 2.2, 2.0);
  strokeDashed(bvPath, 0.22, 2.2, 2.0);
  strokeDashed(spurPath, 0.18, 1.8, 1.8);
  strokeDashed(() => {
    ctx.beginPath();
    ctx.arc(rbx, rby, s2c((rb.innerRadius + rb.outerRadius) / 2), 0, Math.PI * 2);
  }, 0.2, 1.8, 1.8);

  // Layer 6: Racing Track edge stripes + teal-and-white apex curbing (matching 07_racing_track.png)
  strokeRoad(trackPath, tl.width - 0.5, 'rgba(244, 242, 237, 0.45)');
  strokeRoad(trackPath, tl.width - 0.9, '#323538');
  strokeDashed(trackPath, 0.42, 1.6, 1.6, '#2b7a74');
  // Re-paint inner dark asphalt so teal dashes stay cleanly on the inner/outer curb rim
  const drawTrackCurbArc = (cxw, czw, r, a0, a1) => {
    const [acx, acy] = w2c(cxw, czw);
    ctx.save();
    ctx.lineWidth = Math.max(2, s2c(0.65));
    ctx.strokeStyle = '#f4f2ed';
    ctx.beginPath();
    ctx.arc(acx, acy, s2c(r), a0, a1);
    ctx.stroke();
    ctx.setLineDash([s2c(1.3), s2c(1.3)]);
    ctx.strokeStyle = '#2b7a74';
    ctx.beginPath();
    ctx.arc(acx, acy, s2c(r), a0, a1);
    ctx.stroke();
    ctx.restore();
  };
  drawTrackCurbArc(31.5, 17, 9.5 - 3.35, Math.PI, Math.PI * 1.5);
  drawTrackCurbArc(47.5, 17, 9.5 - 3.35, Math.PI * 1.5, Math.PI * 2);
  drawTrackCurbArc(47.5, 24, 9.5 - 3.35, 0, Math.PI * 0.5);
  drawTrackCurbArc(31.5, 24, 9.5 - 3.35, Math.PI * 0.5, Math.PI);

  // Checkered Start/Finish line at Gate 0 (34, 7.5) and subtle entry line at (20, 20.5)
  const drawCheckers = (wx, wz, vertical, rows = 2, cols = 8) => {
    const [cx, cy] = w2c(wx, wz);
    const sq = s2c(0.8);
    ctx.save();
    ctx.translate(cx, cy);
    if (!vertical) ctx.rotate(Math.PI / 2);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#18191b' : '#f4f2ed';
        ctx.fillRect((r - rows / 2) * sq, (c - cols / 2) * sq, sq, sq);
      }
    }
    ctx.restore();
  };
  drawCheckers(TRACK_GATES[0].x, TRACK_GATES[0].z, true, 2, 8);
  drawCheckers(19.5, 20.5, true, 2, 7);

  // Layer 7: Crisp Zebra Crosswalks at every intersection
  const drawCrosswalk = (wx, wz, vertical, stripes = 6) => {
    const [cx, cy] = w2c(wx, wz);
    ctx.fillStyle = 'rgba(244, 242, 237, 0.88)';
    for (let i = 0; i < stripes; i++) {
      const off = (i - (stripes - 1) / 2) * s2c(1.3);
      if (vertical) {
        ctx.fillRect(cx - s2c(1.1), cy + off - s2c(0.32), s2c(2.2), s2c(0.64));
      } else {
        ctx.fillRect(cx + off - s2c(0.32), cy - s2c(1.1), s2c(0.64), s2c(2.2));
      }
    }
  };
  drawCrosswalk(0, -21.8, false);  // Museum approach
  drawCrosswalk(0, 6.2, false);    // South of roundabout
  drawCrosswalk(-14.2, -8, true);  // West of roundabout
  drawCrosswalk(14.2, -8, true);   // East of roundabout
  drawCrosswalk(0, 41.2, false);   // South loop north
  drawCrosswalk(0, 50.8, false);   // South loop south (Arrival)
  drawCrosswalk(-5.2, 46, true);   // South loop west
  drawCrosswalk(5.2, 46, true);    // South loop east

  // Subtle teal directional chevrons (matching 04_ui.png & 06_playground.png)
  const drawChevron = (wx, wz, angleRad, color = 'rgba(45, 160, 152, 0.72)') => {
    const [cx, cy] = w2c(wx, wz);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angleRad);
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, s2c(0.34));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let k = -1; k <= 0; k++) {
      const oy = k * s2c(1.15);
      ctx.beginPath();
      ctx.moveTo(-s2c(0.95), oy + s2c(0.75));
      ctx.lineTo(0, oy - s2c(0.3));
      ctx.lineTo(s2c(0.95), oy + s2c(0.75));
      ctx.stroke();
    }
    ctx.restore();
  };
  drawChevron(0, -25.8, 0);               // Toward Museum light entrance
  drawChevron(0, 32, 0);                  // Up Central Boulevard
  drawChevron(8.5, 20.5, Math.PI / 2);    // Into Racing Track
  drawChevron(-38, 2.2, Math.PI);         // Into Playground

  // Subtle Playground zone floor accents (teal bowling circle & domino ring)
  const drawRing = (wx, wz, r, col = 'rgba(43, 122, 116, 0.65)') => {
    const [cx, cy] = w2c(wx, wz);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.5, s2c(0.28));
    ctx.beginPath();
    ctx.arc(cx, cy, s2c(r), 0, Math.PI * 2);
    ctx.stroke();
  };
  drawRing(-23.5, 16.5, 5.2);   // Bowling cluster pad
  drawRing(-46.5, 17, 6.2);     // Domino arc pad

  // Subtle mini soccer turf inset on SW flank of Playground
  const [scx, scy] = w2c(-49.5, 30.2);
  const pW = s2c(13.5);
  const pH = s2c(9.2);
  for (let s = 0; s < 6; s++) {
    ctx.fillStyle = s % 2 === 0 ? '#446d48' : '#3a5f3e';
    ctx.fillRect(scx - pW / 2 + (s * pW) / 6, scy - pH / 2, pW / 6, pH);
  }
  ctx.strokeStyle = 'rgba(244, 242, 237, 0.85)';
  ctx.lineWidth = Math.max(1, s2c(0.18));
  ctx.strokeRect(scx - pW / 2 + s2c(0.5), scy - pH / 2 + s2c(0.5), pW - s2c(1), pH - s2c(1));
  ctx.beginPath();
  ctx.moveTo(scx, scy - pH / 2 + s2c(0.5));
  ctx.lineTo(scx, scy + pH / 2 - s2c(0.5));
  ctx.stroke();

  // Warm golden light spill on Museum entry apron
  const [mw0, mz0] = w2c(-5.5, -31.5);
  const [mw1, mz1] = w2c(5.5, -21);
  const spill = ctx.createLinearGradient(0, mz0, 0, mz1);
  spill.addColorStop(0, 'rgba(255, 236, 188, 0.58)');
  spill.addColorStop(1, 'rgba(245, 206, 152, 0)');
  ctx.fillStyle = spill;
  ctx.fillRect(mw0, mz0, mw1 - mw0, mz1 - mz0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Seamless tiled mineral/asphalt micro-surface bump map.
 */
export function createGroundBumpAndRoughness() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 102 + Math.floor(rand() * 116);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(44, 44);
  return tex;
}

/**
 * Warm veined architectural travertine limestone (#D8D0BF) with ashlar joints.
 */
export function createTravertineTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#d8d0bf';
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let y = 0; y < size; y += 2) {
    const alpha = 0.04 + rand() * 0.09;
    ctx.fillStyle = rand() > 0.5 ? `rgba(164, 148, 124, ${alpha})` : `rgba(248, 244, 234, ${alpha})`;
    ctx.fillRect(0, y, size, 1 + rand() * 3.5);
  }

  ctx.strokeStyle = 'rgba(116, 102, 84, 0.24)';
  ctx.lineWidth = 2;
  for (let r = 0; r < 4; r++) {
    const y = r * 128;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
    const off = (r % 2) * 128;
    for (let c = 0; c < 3; c++) {
      const x = (off + c * 256) % size;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 128);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Architectural cast concrete texture (#B9B8B3) with subtle form-tie joints.
 */
export function createConcreteTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b9b8b3';
  ctx.fillRect(0, 0, size, size);

  let seed = 2048;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(40,42,44,0.05)';
    ctx.fillRect(rand() * size, rand() * size, 3, 2);
  }
  ctx.strokeStyle = 'rgba(72, 74, 72, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);
  ctx.beginPath();
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Timber-framed crate texture with muted teal cross-brace panel (06_playground.png).
 */
export function createCrateFaceTexture(tealFilled = false) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  // Outer warm oak timber frame
  ctx.fillStyle = '#c8aa82';
  ctx.fillRect(0, 0, size, size);

  // Inner panel
  ctx.fillStyle = tealFilled ? '#215f5b' : '#b2926b';
  ctx.fillRect(28, 28, size - 56, size - 56);

  // Diagonal timber brace
  ctx.strokeStyle = '#d3b892';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(28, size - 28);
  ctx.lineTo(size - 28, 28);
  ctx.stroke();

  // Inner recessed outline
  ctx.strokeStyle = 'rgba(37, 40, 43, 0.25)';
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, size - 56, size - 56);

  ctx.strokeStyle = 'rgba(37, 40, 43, 0.18)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, size - 6, size - 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Warm cream domino face with inlaid deep-teal pips (06_playground.png).
 */
export function createDominoFaceTexture(topCount = 5, bottomCount = 3) {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#eae2d3';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#c9beaa';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  // Divider bar
  ctx.fillStyle = '#245855';
  ctx.fillRect(18, h / 2 - 4, w - 36, 8);

  const drawPips = (count, oy) => {
    ctx.fillStyle = '#1f5a56';
    const layouts = {
      1: [[0.5, 0.5]],
      2: [[0.28, 0.28], [0.72, 0.72]],
      3: [[0.28, 0.28], [0.5, 0.5], [0.72, 0.72]],
      4: [[0.28, 0.28], [0.72, 0.28], [0.28, 0.72], [0.72, 0.72]],
      5: [[0.28, 0.28], [0.72, 0.28], [0.5, 0.5], [0.28, 0.72], [0.72, 0.72]],
      6: [[0.28, 0.22], [0.72, 0.22], [0.28, 0.5], [0.72, 0.5], [0.28, 0.78], [0.72, 0.78]],
    };
    (layouts[count] || layouts[3]).forEach(([px, py]) => {
      ctx.beginPath();
      ctx.arc(px * w, oy + py * (h / 2 - 12), 11, 0, Math.PI * 2);
      ctx.fill();
    });
  };
  drawPips(topCount, 8);
  drawPips(bottomCount, h / 2 + 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Clean vertical teal-and-cream campus banner texture (04_ui.png).
 */
export function createBannerTexture() {
  const w = 128;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f4f2ed';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#1f5a56';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h * 0.52);
  ctx.quadraticCurveTo(w * 0.35, h * 0.42, 0, h * 0.65);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#2b7a74';
  ctx.beginPath();
  ctx.arc(w * 0.9, h * 0.85, w * 0.62, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Clean architectural building wall signage texture (transparent background).
 */
export function createWallSignTexture(lines, color = '#222427', width = 512, height = 220, align = 'left') {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const x = align === 'left' ? 18 : align === 'right' ? width - 18 : width / 2;
  const count = lines.length;
  lines.forEach((line, idx) => {
    const isSmall = line.small;
    const text = typeof line === 'string' ? line : line.text;
    const size = line.size || (isSmall ? 30 : 62);
    const weight = line.weight || (isSmall ? 600 : 700);
    const family = isSmall ? '"JetBrains Mono", monospace' : '"Plus Jakarta Sans", sans-serif';
    ctx.font = `${weight} ${size}px ${family}`;
    const y = count === 1
      ? height / 2
      : (height / (count + 0.6)) * (idx + 0.8);
    ctx.fillText(text, x, y);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Static lightweight workstation monitor texture for the Creative Lab (05_creative_lab.png).
 */
export function createMonitorTexture(kind = 'timeline') {
  const w = 256;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1b1f24';
  ctx.fillRect(0, 0, w, h);

  if (kind === 'timeline') {
    ctx.fillStyle = '#252a30';
    ctx.fillRect(14, 14, w - 28, 86);
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(22, 68);
    ctx.bezierCurveTo(80, 22, 160, 96, 232, 42);
    ctx.stroke();
    const colors = ['#2b7a74', '#c9a96e', '#64748b'];
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = colors[r];
      ctx.fillRect(14 + r * 28, 110 + r * 14, 140 - r * 18, 9);
    }
  } else {
    ctx.fillStyle = '#2a3038';
    ctx.fillRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#2b7a74';
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f4f2ed';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 44, 0.3, Math.PI * 1.4);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft vertical/radial golden-white volumetric light shaft gradient for the Museum entrance.
 */
export function createLightShaftTexture() {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const vGrad = ctx.createLinearGradient(0, h, 0, 0);
  vGrad.addColorStop(0, 'rgba(255, 245, 214, 0.88)');
  vGrad.addColorStop(0.35, 'rgba(245, 206, 152, 0.42)');
  vGrad.addColorStop(0.75, 'rgba(245, 206, 152, 0.12)');
  vGrad.addColorStop(1, 'rgba(245, 206, 152, 0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0, 'rgba(0,0,0,1)');
  hGrad.addColorStop(0.2, 'rgba(0,0,0,0)');
  hGrad.addColorStop(0.8, 'rgba(0,0,0,0)');
  hGrad.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  return new THREE.CanvasTexture(canvas);
}

/**
 * Classic white leather soccer ball with charcoal pentagon panels.
 */
export function createSoccerBallTexture() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f4f2ed';
  ctx.fillRect(0, 0, w, h);

  const drawPent = (cx, cy, r) => {
    ctx.fillStyle = '#25282b';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  };

  for (let i = 0; i < 6; i++) {
    drawPent(42 + i * 86, 68, 26);
    drawPent(85 + i * 86, 188, 26);
  }
  drawPent(256, 128, 24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNetTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(244, 242, 237, 0.72)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= size; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.6);
  return tex;
}

export function createLicensePlateTexture(text = 'JV') {
  const w = 256;
  const h = 112;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#1d2125';
  roundRect(ctx, 4, 4, w - 8, h - 8, 12);
  ctx.fill();
  ctx.strokeStyle = '#6c747a';
  ctx.lineWidth = 6;
  roundRect(ctx, 6, 6, w - 12, h - 12, 10);
  ctx.stroke();

  ctx.fillStyle = '#2b7a74';
  ctx.fillRect(10, 10, w - 20, 14);

  ctx.fillStyle = '#f4f2ed';
  ctx.font = '700 44px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h * 0.62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTireTreadTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#606060';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#e0e0e0';
  for (let y = 0; y < size; y += 16) {
    ctx.fillRect(8, y + 2, 44, 8);
    ctx.fillRect(76, y + 6, 44, 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  return tex;
}

export function createLetterTexture(letter, bg = '#f4f2ed', fg = '#1c1917', accent = '#1f5a56') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, size - 14, size - 14);

  ctx.font = '800 156px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  ctx.fillText(letter, size / 2, size / 2 + 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createPlaqueTexture({ eyebrow = '', title = '', subtitle = '', bg = '#1e2124', fg = '#f4f2ed', accent = '#2b7a74', width = 512, height = 256 }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 12);

  ctx.strokeStyle = fg === '#f4f2ed' ? 'rgba(244,242,237,0.14)' : 'rgba(28,25,23,0.12)';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 20, width - 24, height - 32);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const fitFont = (text, baseSize, maxWidth, fontFamily, weight = 700) => {
    let size = baseSize;
    ctx.font = `${weight} ${size}px ${fontFamily}`;
    while (size > 12 && ctx.measureText(text).width > maxWidth) {
      size -= 2;
      ctx.font = `${weight} ${size}px ${fontFamily}`;
    }
    return size;
  };

  if (eyebrow) {
    ctx.fillStyle = accent;
    const upper = eyebrow.toUpperCase();
    fitFont(upper, Math.round(height * 0.082), width - 52, '"JetBrains Mono", monospace', 700);
    ctx.fillText(upper, width / 2, height * 0.25);
  }

  ctx.fillStyle = fg;
  const maxTitleBase = title.length > 24 ? Math.round(height * 0.12) : title.length > 16 ? Math.round(height * 0.15) : Math.round(height * 0.185);
  const titleSize = fitFont(title, maxTitleBase, width - 56, '"Plus Jakarta Sans", sans-serif', 700);
  wrapText(ctx, title, width / 2, eyebrow ? height * 0.52 : height * 0.46, width - 52, titleSize * 1.15);

  if (subtitle) {
    ctx.fillStyle = fg === '#f4f2ed' ? 'rgba(244,242,237,0.74)' : 'rgba(28,25,23,0.68)';
    fitFont(subtitle, Math.round(height * 0.068), width - 52, '"JetBrains Mono", monospace', 600);
    ctx.fillText(subtitle, width / 2, height * 0.8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createPadTexture(label = 'OPEN', accent = '#2b7a74') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(244, 242, 237, 0.88)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 108, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 12;
  ctx.setLineDash([28, 16]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#25282b';
  ctx.font = label.length > 5 ? '700 24px "JetBrains Mono", monospace' : '700 30px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size / 2, size / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(14, 16, 18, 0.68)');
  grad.addColorStop(0.55, 'rgba(14, 16, 18, 0.28)');
  grad.addColorStop(1, 'rgba(14, 16, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return new THREE.CanvasTexture(canvas);
}

export function createHeadlightBeamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, 'rgba(255, 244, 212, 0.88)');
  grad.addColorStop(0.45, 'rgba(245, 224, 168, 0.3)');
  grad.addColorStop(1, 'rgba(245, 224, 168, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(46, 256);
  ctx.lineTo(82, 256);
  ctx.lineTo(124, 0);
  ctx.lineTo(4, 0);
  ctx.closePath();
  ctx.fill();

  return new THREE.CanvasTexture(canvas);
}

export function createBoostPadTexture() {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#202427';
  roundRect(ctx, 8, 8, w - 16, h - 16, 28);
  ctx.fill();

  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 8;
  roundRect(ctx, 14, 14, w - 28, h - 28, 22);
  ctx.stroke();

  const colors = ['#1f5a56', '#2b7a74', '#5eead4'];
  colors.forEach((col, idx) => {
    const cy = 365 - idx * 120;
    ctx.strokeStyle = col;
    ctx.lineWidth = 32;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(52, cy + 52);
    ctx.lineTo(w / 2, cy - 38);
    ctx.lineTo(w - 52, cy + 52);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createCheckeredTexture() {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const cols = 8;
  const rows = 4;
  const cw = w / cols;
  const ch = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#1f2225' : '#f4f2ed';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function drawScoreboardCanvas(ctx, w, h, goals = 0, bestLapText = '--:--') {
  ctx.fillStyle = '#1b1e21';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#2b7a74';
  ctx.fillRect(0, 0, w, 14);

  ctx.strokeStyle = 'rgba(244, 242, 237, 0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 26, w - 24, h - 38);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#d9a760';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText('CAMPUS PITCH & TRACK', w / 2, 56);

  ctx.fillStyle = 'rgba(244, 242, 237, 0.65)';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('GOALS', w * 0.28, 108);
  ctx.fillStyle = '#f4f2ed';
  ctx.font = '700 66px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(String(goals), w * 0.28, 168);

  ctx.strokeStyle = 'rgba(244, 242, 237, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2, 96);
  ctx.lineTo(w / 2, 206);
  ctx.stroke();

  ctx.fillStyle = 'rgba(244, 242, 237, 0.65)';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('BEST LAP', w * 0.72, 108);
  ctx.fillStyle = '#5eead4';
  ctx.font = '700 46px "JetBrains Mono", monospace';
  ctx.fillText(bestLapText, w * 0.72, 168);
}

export function createScoreboardTexture(goals = 0, bestLapText = '--:--') {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawScoreboardCanvas(ctx, w, h, goals, bestLapText);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { texture: tex, canvas, ctx };
}

export function loadArtworkTexture(url, fallbackTitle = 'Villaflor Studio', accent = '#2b7a74') {
  const encoded = assetUrl(url);
  return new Promise((resolve) => {
    textureLoader.load(
      encoded,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        resolve(tex);
      },
      undefined,
      () => {
        resolve(createPlaqueTexture({
          eyebrow: 'ARTWORK PREVIEW',
          title: fallbackTitle,
          subtitle: 'CLICK TO INSPECT',
          bg: '#f4f2ed',
          fg: '#25282b',
          accent,
          width: 512,
          height: 384,
        }));
      }
    );
  });
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  const lines = [];
  let current = '';

  words.forEach((word) => {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  });
  if (current) lines.push(current);

  const totalHeight = (lines.length - 1) * lineHeight;
  lines.slice(0, 2).forEach((line, idx) => {
    ctx.fillText(line, x, y - totalHeight / 2 + idx * lineHeight);
  });
}
