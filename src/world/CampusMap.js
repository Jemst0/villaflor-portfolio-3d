/**
 * Canonical single-source-of-truth campus topology for Villaflor Studio 3D.
 * Derived from the north-up masterplan (10_campus_masterplan.png).
 * North = -Z, South = +Z, West = -X, East = +X.
 *
 * Used identically by:
 *  - TextureFactory.js (ground albedo/markings)
 *  - Zones.js (buildings, roads, triggers, checkpoints)
 *  - Landscaping.js (trees, palms, bollards, benches)
 *  - World.js (zone detection, warp points, collision bounds, click-to-move)
 *  - Minimap & Full-Campus Top-Down Map modal (2D projection + click-to-navigate)
 */

export const GROUND_SIZE = 220; // plane spans -110..+110
export const MAP_BOUNDS = {
  minX: -80,
  maxX: 80,
  minZ: -68,
  maxZ: 64,
};

export const WORLD_LIMIT = {
  minX: -77,
  maxX: 77,
  minZ: -65,
  maxZ: 61,
};

export const ROAD_LAYOUT = {
  perimeter: {
    xMin: -66,
    xMax: 66,
    zMin: -56,
    zMax: 46,
    cornerRadius: 10,
    width: 8.4,
  },
  ewSpine: {
    z: -8,
    xMin: -66,
    xMax: 66,
    width: 8.4,
  },
  roundabout: {
    x: 0,
    z: -8,
    innerRadius: 6.4,
    outerRadius: 13.6,
  },
  boulevard: {
    x: 0,
    zMin: 5.2,
    zMax: 58,
    width: 8.4,
  },
  museumApproach: {
    x: 0,
    zMin: -30.5,
    zMax: -20.5,
    width: 11.2,
  },
  trackSpur: {
    z: 20.5,
    xMin: 0,
    xMax: 24,
    width: 6.8,
  },
  trackLoop: {
    xMin: 22,
    xMax: 57,
    zMin: 7.5,
    zMax: 33.5,
    cornerRadius: 9.5,
    width: 6.8,
  },
};

export const BUILDINGS = {
  museum: {
    x: 0,
    z: -39.5,
    w: 48,
    d: 18,
    h: 8.8,
    label: 'Museum of Design',
  },
  lab: {
    x: -44,
    z: -35.5,
    w: 24,
    d: 16.5,
    h: 6.6,
    label: 'Creative Lab',
  },
  impact: {
    x: 44,
    z: -35.5,
    w: 24,
    d: 16.5,
    h: 6.6,
    label: 'Impact & Achievements',
  },
  playgroundPlaza: {
    x: -36.5,
    z: 21,
    w: 43,
    d: 31,
    label: 'Playground',
  },
  trackGatehouse: {
    x: 13.5,
    z: 13.8,
    w: 8.2,
    d: 4.8,
    h: 3.8,
    label: 'Track Control',
  },
};

/**
 * 5 ordered checkpoints running clockwise around the SE Racing Track circuit.
 * Gate 0 is the main Start/Finish line on the north straight facing East.
 */
export const TRACK_GATES = [
  { idx: 0, x: 34, z: 7.5, rotY: Math.PI / 2, isStart: true, label: 'Start / Finish' },
  { idx: 1, x: 50, z: 8.2, rotY: Math.PI / 2 + 0.16, isStart: false, label: 'Gate 2' },
  { idx: 2, x: 57, z: 20.5, rotY: 0, isStart: false, label: 'Gate 3' },
  { idx: 3, x: 45, z: 33.5, rotY: Math.PI / 2, isStart: false, label: 'Gate 4' },
  { idx: 4, x: 25, z: 30.8, rotY: 0.72, isStart: false, label: 'Gate 5' },
];

/**
 * Canonical warp destinations used by the HUD, Full Campus Map, and keyboard shortcuts.
 */
export const ZONE_WARPS = {
  spawn: { x: 0, z: 52.5, yaw: 0, label: 'Arrival Plaza' },
  plaza: { x: 0, z: 3.2, yaw: 0, label: 'Central Plaza' },
  museum: { x: 0, z: -18.5, yaw: 0, label: 'Museum of Design' },
  lab: { x: -44, z: -16.5, yaw: 0, label: 'Creative Lab' },
  impact: { x: 44, z: -16.5, yaw: 0, label: 'Impact & Achievements' },
  playground: { x: -24, z: 27.5, yaw: 0.75, label: 'Playground' },
  track: { x: 25, z: 7.5, yaw: -Math.PI / 2, label: 'Racing Track' },
  contact: { x: 0, z: 38, yaw: Math.PI, label: 'Arrival & Contact' },
};

/**
 * Verified metadata for the contextual right-hand Zone Preview Card (desktop HUD).
 * Artwork thumbnail references actual verified portfolio files only.
 */
export const ZONE_CARDS = {
  museum: {
    key: 'museum',
    title: 'Museum of Design',
    description: 'A curated permanent collection of 43 verified graphic designs, event identities, and visual systems.',
    cta: 'Browse works',
    actionType: 'museum',
    thumb: './assets/images/thumb/Iskon - Ancient Compass_with shadow_white.webp',
  },
  lab: {
    key: 'lab',
    title: 'Creative Lab',
    description: 'Multidisciplinary design & engineering studio. Drive over paint swatches or switch campus lighting.',
    cta: 'Switch lighting',
    actionType: 'mood',
    thumb: './assets/images/thumb/urban traffic version 4.3.webp',
  },
  impact: {
    key: 'impact',
    title: 'Impact & Achievements',
    description: 'Verified leadership governance, academic honors, and creative direction across BatStateU & ADSS.',
    cta: 'Open timeline',
    actionType: 'about',
    thumb: './assets/images/thumb/Coded for Service 2.webp',
  },
  playground: {
    key: 'playground',
    title: 'Playground',
    description: 'Interactive physics plaza with giant dominoes, PLAY blocks, modular crates, bowling pins & goal.',
    cta: 'Re-rack pins',
    actionType: 'rerack',
    thumb: './assets/images/thumb/LUF ADSS.webp',
  },
  track: {
    key: 'track',
    title: 'Racing Track',
    description: 'Compact 5-gate time-trial circuit with apex curbs, timing pavilion, and persistent best-lap records.',
    cta: 'Reset car',
    actionType: 'reset',
    thumb: './assets/images/thumb/! MITSA 2026 version 5.webp',
  },
  contact: {
    key: 'contact',
    title: 'Connect & Contact',
    description: 'Available for visual design, brand systems, and creative engineering collaborations.',
    cta: 'Contact info',
    actionType: 'contact',
    thumb: null,
  },
};

export function detectZoneKey(pos) {
  if (!pos) return 'spawn';
  if (pos.z < -21.5 && pos.x >= -26 && pos.x <= 26) return 'museum';
  if (pos.x < -24 && pos.z < -12) return 'lab';
  if (pos.x > 24 && pos.z < -12) return 'impact';
  if (pos.x < -12 && pos.z >= 3 && pos.z <= 40) return 'playground';
  if (pos.x > 10 && pos.z >= 3 && pos.z <= 40) return 'track';
  if (Math.hypot(pos.x - ROAD_LAYOUT.roundabout.x, pos.z - ROAD_LAYOUT.roundabout.z) < 15.5) return 'plaza';
  if (pos.z > 34) return 'spawn';
  return 'plaza';
}

export function getZoneLabel(key) {
  return ZONE_WARPS[key]?.label || 'Villaflor Studio';
}

/**
 * Helper to draw a rounded rectangle path on any 2D canvas context.
 */
export function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Maps world (x, z) coordinates to 2D canvas coordinates for either the HUD minimap
 * or the Full-Campus Top-Down Map modal.
 */
export function createMapTransform(width, height, padding = 10) {
  const spanX = MAP_BOUNDS.maxX - MAP_BOUNDS.minX;
  const spanZ = MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ;
  const scale = Math.min((width - padding * 2) / spanX, (height - padding * 2) / spanZ);
  const offsetX = (width - spanX * scale) / 2;
  const offsetZ = (height - spanZ * scale) / 2;

  return {
    scale,
    toCanvas: (wx, wz) => [
      offsetX + (wx - MAP_BOUNDS.minX) * scale,
      offsetZ + (wz - MAP_BOUNDS.minZ) * scale,
    ],
    toWorld: (cx, cy) => [
      (cx - offsetX) / scale + MAP_BOUNDS.minX,
      (cy - offsetZ) / scale + MAP_BOUNDS.minZ,
    ],
    s: (units) => units * scale,
  };
}

/**
 * Shared lightweight 2D renderer for both the circular HUD minimap and
 * the interactive Full-Campus Top-Down Map modal.
 */
export function renderCampusMap2D(ctx, width, height, {
  carPos = { x: 0, z: 52.5 },
  heading = 0,
  moveTarget = null,
  activeZone = 'spawn',
  isNight = false,
  showLabels = false,
  circular = false,
} = {}) {
  const pad = circular ? 0 : 18;
  const span = circular ? 68 : 0; // local follow window when circular minimap

  let toCanvas;
  let s;

  if (circular) {
    const scale = width / (span * 2);
    toCanvas = (wx, wz) => [
      width / 2 + (wx - carPos.x) * scale,
      height / 2 + (wz - carPos.z) * scale,
    ];
    s = (u) => u * scale;
  } else {
    const tf = createMapTransform(width, height, pad);
    toCanvas = tf.toCanvas;
    s = tf.s;
  }

  // Base muted lawn
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  if (circular) {
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, width / 2, 0, Math.PI * 2);
    ctx.clip();
  }
  ctx.fillStyle = isNight ? '#1b2420' : '#4a5f49';
  ctx.fillRect(0, 0, width, height);

  // Pedestrian stone pads / plazas
  const fillWorldRect = (cx, cz, w, d, r, color) => {
    const [x, y] = toCanvas(cx - w / 2, cz - d / 2);
    roundRectPath(ctx, x, y, s(w), s(d), s(r));
    ctx.fillStyle = color;
    ctx.fill();
  };

  const stoneCol = isNight ? '#3f3d37' : '#d8d0bf';
  const roadCol = isNight ? '#2c3035' : '#3a3b3d';
  const trackCol = isNight ? '#233c3b' : '#2a5a56';
  const roofCol = isNight ? '#4d4a43' : '#e6dfd1';

  // Perimeter sidewalk outline
  const p = ROAD_LAYOUT.perimeter;
  const [px0, py0] = toCanvas(p.xMin, p.zMin);
  ctx.strokeStyle = stoneCol;
  ctx.lineWidth = s(p.width + 2.8);
  roundRectPath(ctx, px0, py0, s(p.xMax - p.xMin), s(p.zMax - p.zMin), s(p.cornerRadius));
  ctx.stroke();

  // Campus asphalt roads
  ctx.strokeStyle = roadCol;
  ctx.lineWidth = s(p.width);
  roundRectPath(ctx, px0, py0, s(p.xMax - p.xMin), s(p.zMax - p.zMin), s(p.cornerRadius));
  ctx.stroke();

  // East-West spine
  const ew = ROAD_LAYOUT.ewSpine;
  fillWorldRect((ew.xMin + ew.xMax) / 2, ew.z, ew.xMax - ew.xMin, ew.width, 0.5, roadCol);

  // Central boulevard
  const bv = ROAD_LAYOUT.boulevard;
  fillWorldRect(bv.x, (bv.zMin + bv.zMax) / 2, bv.width, bv.zMax - bv.zMin, 0.5, roadCol);

  // Museum approach
  const ma = ROAD_LAYOUT.museumApproach;
  fillWorldRect(ma.x, (ma.zMin + ma.zMax) / 2, ma.width, ma.zMax - ma.zMin, 1, stoneCol);

  // Roundabout road + island
  const rb = ROAD_LAYOUT.roundabout;
  const [rbx, rby] = toCanvas(rb.x, rb.z);
  ctx.fillStyle = roadCol;
  ctx.beginPath();
  ctx.arc(rbx, rby, s(rb.outerRadius), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isNight ? '#28332c' : '#587150';
  ctx.beginPath();
  ctx.arc(rbx, rby, s(rb.innerRadius), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = stoneCol;
  ctx.lineWidth = Math.max(1.2, s(0.9));
  ctx.stroke();

  // Playground stone plaza
  const pg = BUILDINGS.playgroundPlaza;
  fillWorldRect(pg.x, pg.z, pg.w, pg.d, 5, stoneCol);

  // Lab & Impact forecourts
  fillWorldRect(BUILDINGS.lab.x, -21, 24, 14, 2, stoneCol);
  fillWorldRect(BUILDINGS.impact.x, -21, 24, 14, 2, stoneCol);

  // Arrival plaza
  fillWorldRect(0, 53, 28, 12, 2, stoneCol);

  // Track spur + Racing circuit
  const sp = ROAD_LAYOUT.trackSpur;
  fillWorldRect((sp.xMin + sp.xMax) / 2, sp.z, sp.xMax - sp.xMin, sp.width, 0.5, roadCol);
  const tl = ROAD_LAYOUT.trackLoop;
  const [tx0, ty0] = toCanvas(tl.xMin, tl.zMin);
  ctx.strokeStyle = trackCol;
  ctx.lineWidth = s(tl.width + 1.8);
  roundRectPath(ctx, tx0, ty0, s(tl.xMax - tl.xMin), s(tl.zMax - tl.zMin), s(tl.cornerRadius));
  ctx.stroke();
  ctx.strokeStyle = roadCol;
  ctx.lineWidth = s(tl.width);
  roundRectPath(ctx, tx0, ty0, s(tl.xMax - tl.xMin), s(tl.zMax - tl.zMin), s(tl.cornerRadius));
  ctx.stroke();

  // Building silhouettes
  const drawBuilding = (b, key) => {
    const [bx, by] = toCanvas(b.x - b.w / 2, b.z - b.d / 2);
    roundRectPath(ctx, bx, by, s(b.w), s(b.d), s(1.0));
    ctx.fillStyle = roofCol;
    ctx.fill();
    ctx.strokeStyle = activeZone === key ? '#2dd4bf' : 'rgba(28, 25, 23, 0.45)';
    ctx.lineWidth = activeZone === key ? 2 : 1;
    ctx.stroke();
  };
  drawBuilding(BUILDINGS.museum, 'museum');
  drawBuilding(BUILDINGS.lab, 'lab');
  drawBuilding(BUILDINGS.impact, 'impact');

  // Museum glowing light entrance beacon
  const [mx, my] = toCanvas(0, -30.5);
  const glow = ctx.createRadialGradient(mx, my, 1, mx, my, s(8));
  glow.addColorStop(0, 'rgba(255, 244, 200, 0.95)');
  glow.addColorStop(0.55, 'rgba(245, 206, 152, 0.45)');
  glow.addColorStop(1, 'rgba(245, 206, 152, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(mx, my, s(8), 0, Math.PI * 2);
  ctx.fill();

  // Zone labels for Full Campus Map modal
  if (showLabels) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontPx = Math.max(11, Math.round(s(3.2)));
    const drawTag = (text, wx, wz, dark = true) => {
      const [lx, ly] = toCanvas(wx, wz);
      ctx.font = `600 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = dark ? 'rgba(20, 23, 26, 0.78)' : 'rgba(244, 242, 237, 0.92)';
      roundRectPath(ctx, lx - tw / 2 - 8, ly - fontPx * 0.75, tw + 16, fontPx * 1.5, 999);
      ctx.fill();
      ctx.fillStyle = dark ? '#f4f2ed' : '#1b1d1f';
      ctx.fillText(text, lx, ly);
    };
    drawTag('Museum of Design', 0, -39.5, false);
    drawTag('Creative Lab', -44, -35.5, false);
    drawTag('Impact & Achievements', 44, -35.5, false);
    drawTag('Central Plaza', 0, -8, true);
    drawTag('Playground', -36.5, 21, true);
    drawTag('Racing Track', 39.5, 20.5, true);
    drawTag('Arrival / Spawn', 0, 56.5, true);
  }

  // Active click-to-move waypoint & dashed route
  const [cx, cy] = toCanvas(carPos.x, carPos.z);
  if (moveTarget) {
    const [wx, wy] = toCanvas(moveTarget.x, moveTarget.z);
    ctx.strokeStyle = moveTarget.boost ? 'rgba(245, 190, 82, 0.9)' : 'rgba(94, 234, 212, 0.9)';
    ctx.lineWidth = Math.max(1.5, s(0.7));
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(wx, wy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = moveTarget.boost ? '#f59e0b' : '#2dd4bf';
    ctx.beginPath();
    ctx.arc(wx, wy, Math.max(3, s(1.3)), 0, Math.PI * 2);
    ctx.fill();
  }

  // Car directional chevron
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-heading + Math.PI);
  const ar = circular ? 7.5 : Math.max(7, s(2.4));
  ctx.fillStyle = '#2dd4bf';
  ctx.strokeStyle = '#101417';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -ar);
  ctx.lineTo(ar * 0.78, ar * 0.8);
  ctx.lineTo(0, ar * 0.42);
  ctx.lineTo(-ar * 0.78, ar * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // North indicator & soft rim on circular minimap
  if (circular) {
    ctx.fillStyle = 'rgba(244, 242, 237, 0.92)';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('N', width / 2, 7);
  }
  ctx.restore();
}
