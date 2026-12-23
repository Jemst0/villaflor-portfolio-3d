import * as THREE from 'three';
import { assetUrl } from '../data/portfolio.js';

const textureLoader = new THREE.TextureLoader();

/**
 * Generates the realistic architectural sculpture-park ground texture (160x160 world units).
 * Lush mottled campus lawn, warm travertine-limestone plazas with ashlar stone joints,
 * weathered dark asphalt roadways with aggregate grain, crosswalks, Museum Promenade,
 * Design Lab, Test Track, bowling lane, and soccer pitch.
 */
export function createGroundTexture(maxTexSize = 4096) {
  const size = maxTexSize >= 4096 ? 4096 : 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const w2c = (wx, wz) => [
    ((wx + 80) / 160) * size,
    ((wz + 80) / 160) * size,
  ];
  const s2c = (units) => (units / 160) * size;

  // Deterministic PRNG for repeatable lawn & mineral texture
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Base campus lawn gradient
  const grad = ctx.createRadialGradient(
    size * 0.5, size * 0.45, size * 0.05,
    size * 0.5, size * 0.5, size * 0.72
  );
  grad.addColorStop(0, '#637850');
  grad.addColorStop(0.55, '#556a45');
  grad.addColorStop(1, '#445736');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Mottled grass variation & organic turf speckles
  const patchCount = size >= 4096 ? 420 : 180;
  for (let i = 0; i < patchCount; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const pr = s2c(3 + rand() * 8);
    const gPatch = ctx.createRadialGradient(px, py, 0, px, py, pr);
    const light = rand() > 0.45;
    gPatch.addColorStop(0, light ? 'rgba(130, 152, 92, 0.16)' : 'rgba(54, 72, 42, 0.18)');
    gPatch.addColorStop(1, 'rgba(90, 110, 73, 0)');
    ctx.fillStyle = gPatch;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  const speckCount = size >= 4096 ? 12000 : 4000;
  for (let i = 0; i < speckCount; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const gr = s2c(0.08 + rand() * 0.14);
    ctx.fillStyle = rand() > 0.5 ? 'rgba(162, 182, 118, 0.09)' : 'rgba(38, 52, 29, 0.1)';
    ctx.fillRect(gx, gy, gr, gr);
  }

  // Helper: realistic travertine limestone plaza with fine ashlar joint lines
  const drawTravertineRect = (wx, wz, w, h, r = 2.0) => {
    const [cx, cy] = w2c(wx, wz);
    const cw = s2c(w);
    const ch = s2c(h);
    ctx.save();
    roundRect(ctx, cx - cw / 2, cy - ch / 2, cw, ch, s2c(r));
    ctx.fillStyle = '#d9cfc0';
    ctx.fill();
    ctx.clip();
    // Subtle tile variation
    ctx.strokeStyle = 'rgba(110, 96, 78, 0.22)';
    ctx.lineWidth = Math.max(1.5, s2c(0.08));
    const step = s2c(2.0);
    for (let x = cx - cw / 2; x <= cx + cw / 2; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, cy - ch / 2);
      ctx.lineTo(x, cy + ch / 2);
      ctx.stroke();
    }
    for (let y = cy - ch / 2; y <= cy + ch / 2; y += step) {
      ctx.beginPath();
      ctx.moveTo(cx - cw / 2, y);
      ctx.lineTo(cx + cw / 2, y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(245, 240, 232, 0.65)';
    ctx.lineWidth = s2c(0.32);
    roundRect(ctx, cx - cw / 2, cy - ch / 2, cw, ch, s2c(r));
    ctx.stroke();
  };

  // Helper: weathered dark asphalt road with limestone curb shoulders
  const drawAsphaltRect = (wx, wz, w, h, radius = 1.6) => {
    const [cx, cy] = w2c(wx, wz);
    const cw = s2c(w);
    const ch = s2c(h);
    // Stone curb shoulder
    ctx.fillStyle = '#cfc4b4';
    roundRect(ctx, cx - cw / 2 - s2c(0.5), cy - ch / 2 - s2c(0.5), cw + s2c(1.0), ch + s2c(1.0), s2c(radius + 0.35));
    ctx.fill();
    // Asphalt surface
    ctx.fillStyle = '#36393f';
    roundRect(ctx, cx - cw / 2, cy - ch / 2, cw, ch, s2c(radius));
    ctx.fill();
  };

  // Grand Museum Forecourt & Limestone Promenade (North)
  drawTravertineRect(0, -39, 42, 34, 2.2);
  drawTravertineRect(0, -22, 16, 20, 1.2);

  // Core asphalt avenues
  drawAsphaltRect(0, 24, 11.5, 42, 1.6);     // South (Contact)
  drawAsphaltRect(24, 0, 50, 10.5, 1.6);     // East (Playground)
  drawAsphaltRect(-22, 0, 46, 10.5, 1.6);    // West (Impact)
  drawAsphaltRect(0, -18, 11.5, 18, 1.0);    // North entry into Museum Promenade

  // NW Design Lab connector roads
  drawAsphaltRect(-38, -17, 7.5, 28, 1.2);   // Impact -> Design Lab
  drawAsphaltRect(-17, -38, 28, 7.5, 1.2);   // Museum Forecourt -> Design Lab

  // NE Test Track connector road from Playground
  drawAsphaltRect(34, -15, 7.5, 32, 1.2);

  // NW Design Lab travertine circle plaza (-38, -38, radius 14)
  const [dlx, dly] = w2c(-38, -38);
  ctx.save();
  ctx.beginPath();
  ctx.arc(dlx, dly, s2c(14), 0, Math.PI * 2);
  ctx.fillStyle = '#dcd2c2';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(110, 96, 78, 0.2)';
  ctx.lineWidth = Math.max(1.5, s2c(0.08));
  for (let wx = -52; wx <= -24; wx += 2) {
    const [gx] = w2c(wx, -38);
    ctx.beginPath();
    ctx.moveTo(gx, dly - s2c(14));
    ctx.lineTo(gx, dly + s2c(14));
    ctx.stroke();
  }
  ctx.restore();
  const arcColors = ['#b83227', '#2454b5', '#15803d', '#c98a1c'];
  arcColors.forEach((col, i) => {
    const start = i * (Math.PI / 2) + 0.16;
    const end = (i + 1) * (Math.PI / 2) - 0.16;
    ctx.strokeStyle = col;
    ctx.lineWidth = s2c(0.45);
    ctx.beginPath();
    ctx.arc(dlx, dly, s2c(13.1), start, end);
    ctx.stroke();
  });

  // NE Test Track asphalt oval loop (x: 25..59, z: -55..-31)
  const drawTrackPath = (strokeStyle, lineWidth, dash = []) => {
    const [tx0, ty0] = w2c(25, -55);
    const tw = s2c(34);
    const th = s2c(24);
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    roundRect(ctx, tx0, ty0, tw, th, s2c(10));
    ctx.stroke();
    ctx.setLineDash([]);
  };
  drawTrackPath('#cfc4b4', s2c(8.8));
  drawTrackPath('#32353b', s2c(7.5));
  drawTrackPath('rgba(248, 244, 236, 0.72)', s2c(0.24), [s2c(1.8), s2c(1.5)]);

  // Red & white apex curbing accents
  const corners = [
    [25, -55, Math.PI, Math.PI * 1.5],
    [59, -55, Math.PI * 1.5, Math.PI * 2],
    [59, -31, 0, Math.PI * 0.5],
    [25, -31, Math.PI * 0.5, Math.PI],
  ];
  corners.forEach(([cxw, czw, a0, a1]) => {
    const ox = cxw === 25 ? 35 : 49;
    const oz = czw === -55 ? -45 : -41;
    const [acx, acy] = w2c(ox, oz);
    ctx.save();
    ctx.strokeStyle = '#b83227';
    ctx.lineWidth = s2c(0.6);
    ctx.setLineDash([s2c(1.2), s2c(1.2)]);
    ctx.beginPath();
    ctx.arc(acx, acy, s2c(13.9), a0, a1);
    ctx.stroke();
    ctx.restore();
  });

  // Start/finish checkered stripe on Test Track at (42, -31)
  const [sfx, sfy] = w2c(42, -31);
  const sq = s2c(0.85);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#1c1917' : '#faf6f0';
      ctx.fillRect(sfx - sq + r * sq, sfy - sq * 4 + c * sq, sq, sq);
    }
  }

  // Central Spawn Plaza — grand circular travertine courtyard
  const [px, py] = w2c(0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(px, py, s2c(14.2), 0, Math.PI * 2);
  ctx.fillStyle = '#ddd3c4';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(110, 96, 78, 0.22)';
  ctx.lineWidth = Math.max(1.5, s2c(0.08));
  for (let w = -16; w <= 16; w += 2) {
    const [gx] = w2c(w, 0);
    const [, gy] = w2c(0, w);
    ctx.beginPath();
    ctx.moveTo(gx, py - s2c(15));
    ctx.lineTo(gx, py + s2c(15));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px - s2c(15), gy);
    ctx.lineTo(px + s2c(15), gy);
    ctx.stroke();
  }
  ctx.restore();
  // Subtle compass rose ring inlay on plaza floor
  ctx.strokeStyle = 'rgba(72, 62, 52, 0.32)';
  ctx.lineWidth = s2c(0.28);
  ctx.beginPath();
  ctx.arc(px, py, s2c(13.6), 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(184, 50, 39, 0.35)';
  ctx.lineWidth = s2c(0.18);
  ctx.beginPath();
  ctx.arc(px, py, s2c(9.2), 0, Math.PI * 2);
  ctx.stroke();

  // Warm golden-amber subtle walkway carpet leading straight into Museum light entrance
  const [mw0, mz0] = w2c(-4.2, -39);
  const [mw1, mz1] = w2c(4.2, -14);
  const walkGrad = ctx.createLinearGradient(0, mw0, 0, mz1);
  walkGrad.addColorStop(0, 'rgba(255, 244, 210, 0.72)');
  walkGrad.addColorStop(0.5, 'rgba(242, 224, 184, 0.42)');
  walkGrad.addColorStop(1, 'rgba(221, 211, 196, 0.05)');
  ctx.fillStyle = walkGrad;
  ctx.fillRect(mw0, mz0, mw1 - mw0, mz1 - mz0);

  // Crisp crosswalk stripes around Spawn Plaza
  const drawCrosswalk = (wx, wz, vertical) => {
    const [cx, cy] = w2c(wx, wz);
    ctx.fillStyle = 'rgba(248, 245, 238, 0.85)';
    const count = 5;
    for (let i = 0; i < count; i++) {
      const offset = (i - (count - 1) / 2) * s2c(1.65);
      if (vertical) {
        ctx.fillRect(cx - s2c(1.0), cy + offset - s2c(0.32), s2c(2.0), s2c(0.64));
      } else {
        ctx.fillRect(cx + offset - s2c(0.32), cy - s2c(1.0), s2c(0.64), s2c(2.0));
      }
    }
  };
  drawCrosswalk(0, -13.2, false);
  drawCrosswalk(0, 13.2, false);
  drawCrosswalk(13.2, 0, true);
  drawCrosswalk(-13.2, 0, true);

  // Double-amber / crisp white road centerlines
  ctx.strokeStyle = 'rgba(235, 192, 92, 0.82)';
  ctx.lineWidth = s2c(0.22);
  ctx.setLineDash([s2c(1.8), s2c(1.5)]);
  const drawLine = (x1, z1, x2, z2) => {
    const [a, b] = w2c(x1, z1);
    const [c, d] = w2c(x2, z2);
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
    ctx.stroke();
  };
  drawLine(0, 15, 0, 38);
  drawLine(15, 0, 40, 0);
  drawLine(-15, 0, -34, 0);
  ctx.setLineDash([]);

  // East: Polished Maple Bowling Lane at (42, -15)
  const [blx, bly] = w2c(42, -15);
  ctx.fillStyle = '#c8a172';
  ctx.fillRect(blx - s2c(3.5), bly - s2c(11), s2c(7), s2c(22));
  ctx.strokeStyle = 'rgba(92, 62, 34, 0.25)';
  ctx.lineWidth = s2c(0.1);
  for (let b = -3; b <= 3; b += 0.5) {
    ctx.beginPath();
    ctx.moveTo(blx + s2c(b), bly - s2c(11));
    ctx.lineTo(blx + s2c(b), bly + s2c(11));
    ctx.stroke();
  }
  ctx.strokeStyle = '#36393f';
  ctx.lineWidth = s2c(0.32);
  ctx.strokeRect(blx - s2c(3.5), bly - s2c(11), s2c(7), s2c(22));
  ctx.strokeStyle = '#b83227';
  ctx.lineWidth = s2c(0.3);
  ctx.beginPath();
  ctx.moveTo(blx - s2c(3.5), w2c(42, -7)[1]);
  ctx.lineTo(blx + s2c(3.5), w2c(42, -7)[1]);
  ctx.stroke();

  // East: Manicured striped Soccer Pitch at (46, 18)
  const [scx, scy] = w2c(46, 18);
  const pW = s2c(22);
  const pH = s2c(16);
  for (let s = 0; s < 8; s++) {
    ctx.fillStyle = s % 2 === 0 ? '#3f7644' : '#35663a';
    ctx.fillRect(scx - pW / 2 + (s * pW) / 8, scy - pH / 2, pW / 8, pH);
  }
  ctx.strokeStyle = 'rgba(250, 248, 244, 0.9)';
  ctx.lineWidth = s2c(0.26);
  ctx.strokeRect(scx - s2c(10), scy - s2c(7), s2c(20), s2c(14));
  ctx.beginPath();
  ctx.moveTo(scx, scy - s2c(7));
  ctx.lineTo(scx, scy + s2c(7));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(scx, scy, s2c(2.4), 0, Math.PI * 2);
  ctx.stroke();

  // West: Impact Hall travertine circular plaza
  const [wx, wy] = w2c(-36, 0);
  ctx.fillStyle = '#ddd3c4';
  ctx.beginPath();
  ctx.arc(wx, wy, s2c(14), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(36, 84, 181, 0.55)';
  ctx.lineWidth = s2c(0.32);
  ctx.stroke();

  // South: Contact Hub travertine plaza
  drawTravertineRect(0, 34, 32, 20, 2.5);

  // Subtle inlaid architectural floor typography
  const drawFloorText = (text, wxPos, wzPos, fontSize, color = 'rgba(250, 246, 240, 0.9)', rot = 0) => {
    const [tx, ty] = w2c(wxPos, wzPos);
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(rot);
    ctx.font = `800 ${s2c(fontSize)}px "Space Grotesk", sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };

  drawFloorText('VILLAFLOR STUDIO PARK', 0, 9.8, 1.15, 'rgba(42, 36, 30, 0.52)');
  drawFloorText('↑  MUSEUM OF DESIGN', 0, -19.5, 1.25, 'rgba(42, 36, 30, 0.72)');
  drawFloorText('DRIVE INTO THE LIGHT', 0, -28.0, 0.72, 'rgba(130, 88, 28, 0.78)');
  drawFloorText('↓  CONTACT & BIO', 0, 17.5, 1.15, 'rgba(248, 245, 238, 0.9)');
  drawFloorText('PLAYGROUND  →', 17.2, 0, 1.05, 'rgba(248, 245, 238, 0.9)');
  drawFloorText('←  IMPACT', -17.5, 0, 1.05, 'rgba(248, 245, 238, 0.9)');
  drawFloorText('DESIGN LAB', -38, -28.4, 1.2, 'rgba(42, 36, 30, 0.62)');
  drawFloorText('PAINT & MOOD', -38, -47.6, 0.9, 'rgba(42, 36, 30, 0.52)');
  drawFloorText('TEST TRACK', 42, -43, 1.55, 'rgba(248, 245, 238, 0.88)');
  drawFloorText('5-GATE CIRCUIT', 42, -40.7, 0.82, 'rgba(248, 245, 238, 0.72)');
  drawFloorText('BOWLING', 42, -3.5, 0.95, 'rgba(248, 245, 238, 0.85)');
  drawFloorText('PITCH', 46, 9.2, 0.95, 'rgba(248, 245, 238, 0.85)');

  // Outer stone perimeter curb line
  const [minX, minY] = w2c(-73, -73);
  ctx.strokeStyle = 'rgba(207, 196, 180, 0.55)';
  ctx.lineWidth = s2c(0.7);
  ctx.strokeRect(minX, minY, s2c(146), s2c(146));

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Seamless tiled mineral/stone grain bump map for realistic micro-surface detail.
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
    const v = 105 + Math.floor(rand() * 110);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  return tex;
}

/**
 * Warm veined architectural travertine limestone texture for the Museum pavilion.
 */
export function createTravertineTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#e5dccb';
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle horizontal sedimentary veining
  for (let y = 0; y < size; y += 3) {
    const alpha = 0.04 + rand() * 0.09;
    ctx.fillStyle = rand() > 0.5 ? `rgba(176, 158, 132, ${alpha})` : `rgba(255, 250, 240, ${alpha})`;
    ctx.fillRect(0, y, size, 1 + rand() * 4);
  }
  // Subtle ashlar stone block joints
  ctx.strokeStyle = 'rgba(130, 114, 92, 0.22)';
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
  vGrad.addColorStop(0, 'rgba(255, 248, 224, 0.92)');
  vGrad.addColorStop(0.35, 'rgba(255, 229, 168, 0.45)');
  vGrad.addColorStop(0.75, 'rgba(255, 214, 130, 0.14)');
  vGrad.addColorStop(1, 'rgba(255, 214, 130, 0)');

  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft lateral fade so edges dissolve seamlessly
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

  ctx.fillStyle = '#f5f2eb';
  ctx.fillRect(0, 0, w, h);

  const drawPent = (cx, cy, r) => {
    ctx.fillStyle = '#222428';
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

/**
 * Realistic woven goal net grid texture.
 */
export function createNetTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(248, 246, 240, 0.72)';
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

/**
 * Realistic cream-and-navy embossed metal license plate texture for the car.
 */
export function createLicensePlateTexture(text = 'VILLAFLOR') {
  const w = 256;
  const h = 112;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#faf6ee';
  roundRect(ctx, 4, 4, w - 8, h - 8, 12);
  ctx.fill();
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 8;
  roundRect(ctx, 6, 6, w - 12, h - 12, 10);
  ctx.stroke();

  ctx.fillStyle = '#b83227';
  ctx.fillRect(10, 10, w - 20, 18);

  ctx.fillStyle = '#1c1917';
  ctx.font = '800 40px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h * 0.62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural rubber tire tread bump map.
 */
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

/**
 * Crisp painted texture with inner bevel depth for each VILLAFLOR 3D block letter.
 */
export function createLetterTexture(letter, bg = '#faf6f0', fg = '#1c1917', accent = '#c83e29') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const bgGrad = ctx.createLinearGradient(0, 0, 0, size);
  bgGrad.addColorStop(0, '#fffaf3');
  bgGrad.addColorStop(1, bg);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = accent;
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, size - 18, size - 18);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(22, size - 22);
  ctx.lineTo(22, 22);
  ctx.lineTo(size - 22, 22);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(28, 25, 23, 0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size - 22, 22);
  ctx.lineTo(size - 22, size - 22);
  ctx.lineTo(22, size - 22);
  ctx.stroke();

  ctx.font = '800 156px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(28, 25, 23, 0.14)';
  ctx.fillText(letter, size / 2 + 3, size / 2 + 12);
  ctx.fillStyle = fg;
  ctx.fillText(letter, size / 2, size / 2 + 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a high-contrast painted plaque / monolith sign texture.
 */
export function createPlaqueTexture({ eyebrow = '', title = '', subtitle = '', bg = '#1c1917', fg = '#faf6f0', accent = '#d94832', width = 512, height = 256 }) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, 16);

  ctx.strokeStyle = fg === '#faf6f0' ? 'rgba(255,255,255,0.14)' : 'rgba(28,25,23,0.12)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 24, width - 24, height - 36);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (eyebrow) {
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.round(height * 0.095)}px "JetBrains Mono", monospace`;
    ctx.fillText(eyebrow.toUpperCase(), width / 2, height * 0.28);
  }

  ctx.fillStyle = fg;
  const titleSize = title.length > 22 ? Math.round(height * 0.14) : title.length > 16 ? Math.round(height * 0.17) : Math.round(height * 0.22);
  ctx.font = `800 ${titleSize}px "Space Grotesk", sans-serif`;
  wrapText(ctx, title, width / 2, eyebrow ? height * 0.54 : height * 0.45, width - 48, titleSize * 1.15);

  if (subtitle) {
    ctx.fillStyle = fg === '#faf6f0' ? 'rgba(250,246,240,0.76)' : 'rgba(28,25,23,0.7)';
    ctx.font = `600 ${Math.round(height * 0.088)}px "JetBrains Mono", monospace`;
    ctx.fillText(subtitle, width / 2, height * 0.82);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates an interactive floor trigger pad ring texture.
 */
export function createPadTexture(label = 'OPEN', accent = '#d94832') {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(250, 246, 240, 0.86)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 108, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 14;
  ctx.setLineDash([28, 16]);
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#1c1917';
  ctx.font = label.length > 5 ? '800 26px "JetBrains Mono", monospace' : '800 32px "JetBrains Mono", monospace';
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
  grad.addColorStop(0, 'rgba(18, 18, 20, 0.65)');
  grad.addColorStop(0.55, 'rgba(18, 18, 20, 0.3)');
  grad.addColorStop(1, 'rgba(18, 18, 20, 0)');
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
  grad.addColorStop(0, 'rgba(255, 240, 194, 0.9)');
  grad.addColorStop(0.45, 'rgba(255, 226, 150, 0.35)');
  grad.addColorStop(1, 'rgba(255, 226, 150, 0)');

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

  ctx.fillStyle = '#1c1917';
  roundRect(ctx, 8, 8, w - 16, h - 16, 28);
  ctx.fill();

  ctx.strokeStyle = '#ffbf47';
  ctx.lineWidth = 10;
  roundRect(ctx, 14, 14, w - 28, h - 28, 22);
  ctx.stroke();

  const colors = ['#d94832', '#f59e0b', '#ffe066'];
  colors.forEach((col, idx) => {
    const cy = 365 - idx * 120;
    ctx.strokeStyle = col;
    ctx.lineWidth = 34;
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
      ctx.fillStyle = (r + c) % 2 === 0 ? '#1c1917' : '#faf6f0';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function drawScoreboardCanvas(ctx, w, h, goals = 0, bestLapText = '--:--') {
  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#b83227';
  ctx.fillRect(0, 0, w, 18);

  ctx.strokeStyle = 'rgba(250, 246, 240, 0.2)';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 28, w - 24, h - 40);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#e5c17a';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText('STUDIO PITCH // SCOREBOARD', w / 2, 58);

  ctx.fillStyle = 'rgba(250, 246, 240, 0.68)';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('GOALS', w * 0.28, 108);
  ctx.fillStyle = '#faf6f0';
  ctx.font = '800 68px "Space Grotesk", sans-serif';
  ctx.fillText(String(goals), w * 0.28, 168);

  ctx.strokeStyle = 'rgba(250, 246, 240, 0.2)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w / 2, 96);
  ctx.lineTo(w / 2, 206);
  ctx.stroke();

  ctx.fillStyle = 'rgba(250, 246, 240, 0.68)';
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText('BEST LAP', w * 0.72, 108);
  ctx.fillStyle = '#4ade80';
  ctx.font = '800 50px "JetBrains Mono", monospace';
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

export function loadArtworkTexture(url, fallbackTitle = 'Villaflor Studio', accent = '#c83e29') {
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
          bg: '#faf6f0',
          fg: '#1c1917',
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
