import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as CANNON from 'cannon-es';
import { PROFILE_DATA } from '../data/portfolio.js';
import {
  createBoostPadTexture,
  createCheckeredTexture,
  createLetterTexture,
  createLightShaftTexture,
  createNetTexture,
  createPadTexture,
  createPlaqueTexture,
  createScoreboardTexture,
  createSoccerBallTexture,
  createTravertineTexture,
  drawScoreboardCanvas,
  loadArtworkTexture,
} from './TextureFactory.js';

const BEST_LAP_KEY = 'villaflor3d_best_lap';

function formatLapTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '--:--';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return mins > 0
    ? `${mins}:${rem.toFixed(2).padStart(5, '0')}`
    : `${rem.toFixed(2)}s`;
}

/**
 * Builds all interactive zones of Villaflor Studio 3D (realistic sculpture-park edition):
 *  - Spawn Plaza (0, 0): beveled VILLAFLOR blocks, bronze signpost, sculptural pencil, cones
 *  - North Museum Promenade & Villaflor Museum of Design: fluted travertine portico, glass wings,
 *    and a luminous volumetric light-filled entrance — drive inside to enter gallery.html!
 *  - East Playground: boost pad, stunt ramp & hoop, lathe-turned bowling alley, crates, soccer pitch & scoreboard
 *  - West Impact Hall: 5 metric/award monoliths + timeline trigger pad
 *  - South Contact Hub: James's formal portrait monolith + 4 contact totems
 *  - NW Design Lab: spinning color wheel, 4 car paint pads, lathe desk lamp, beveled domino arc, set-square
 *  - NE Test Track: physics seesaw bridge, 5-gate timed circuit, back-straight boost pad
 */
export class Zones {
  constructor(scene, physicsWorld, callbacks = {}) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.callbacks = callbacks;
    this.reducedMotion = Boolean(callbacks.reducedMotion);

    this.dynamicProps = [];
    this.triggers = [];
    this.clickables = [];
    this.emissiveLamps = [];
    this.boostPads = [];
    this.paintPads = [];

    this.bowlingPins = [];
    this.bowlingReported = 0;
    this.soccerBall = null;
    this.goalsScored = 0;
    this.goalCooldown = 0;
    this.soccerRespawnTimer = 0;
    this.scoreboard = null;

    this.hoopCooldown = 0;
    this.paintCooldown = 0;
    this.colorWheelGroup = null;

    // Museum light portal
    this.museumEntered = false;
    this.portalShafts = [];
    this.portalMotes = null;
    this.portalLight = null;

    // 5-gate Test Track state
    this.trackGates = [];
    this.lapActive = false;
    this.lapTime = 0;
    this.nextGateIdx = 0;
    this.gateCooldown = 0;
    this.bestLap = this.loadBestLap();

    this.confetti = [];
    this.buildConfettiPool();
  }

  loadBestLap() {
    try {
      const val = parseFloat(localStorage.getItem(BEST_LAP_KEY));
      return Number.isFinite(val) && val > 0 ? val : null;
    } catch {
      return null;
    }
  }

  saveBestLap(sec) {
    this.bestLap = sec;
    try {
      localStorage.setItem(BEST_LAP_KEY, sec.toFixed(2));
    } catch {
      // ignore storage errors
    }
    this.refreshScoreboard();
  }

  async buildAll(onProgress) {
    this.buildBoundaryCurbs();
    this.buildSpawnPlaza();
    onProgress?.(35, 'Erecting Villaflor Museum of Design…');

    this.buildMuseumPromenadeAndHall();
    onProgress?.(68, 'Building Design Lab, Test Track & Playground…');

    this.buildPlayground();
    this.buildDesignLab();
    this.buildTestTrack();
    this.buildImpactHall();
    await this.buildContactHub();
    this.buildDecor();
    onProgress?.(94, 'Polishing architectural lighting & shadows…');
  }

  addStaticBox(w, h, d, x, y, z, mat, rotX = 0, rotY = 0, rotZ = 0, rounded = false) {
    const geo = rounded
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(0.08, Math.min(w, h, d) * 0.15))
      : new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rotX, rotY, rotZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    const body = new CANNON.Body({ mass: 0, material: this.physicsWorld.defaultMaterial });
    body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
    body.position.set(x, y, z);
    body.quaternion.setFromEuler(rotX, rotY, rotZ);
    this.physicsWorld.world.addBody(body);

    return { mesh, body };
  }

  addDynamicProp(mesh, body, kind = 'prop') {
    const homePos = body.position.clone();
    const homeQuat = body.quaternion.clone();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.physicsWorld.world.addBody(body);

    const entry = { mesh, body, homePos, homeQuat, kind };
    this.dynamicProps.push(entry);
    return entry;
  }

  addTrigger({ id, x, z, radius = 3.1, label, badge = 'OPEN', hint = 'Press ENTER or click', accent = '#b83227', actionType, payload }) {
    const padGeo = new THREE.CircleGeometry(radius, 36);
    const padMat = new THREE.MeshBasicMaterial({
      map: createPadTexture(badge, accent),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const padMesh = new THREE.Mesh(padGeo, padMat);
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.position.set(x, 0.05, z);
    this.scene.add(padMesh);

    const ringGeo = new THREE.RingGeometry(radius - 0.14, radius + 0.14, 36);
    const ringMat = new THREE.MeshBasicMaterial({ color: accent, side: THREE.DoubleSide, transparent: true, opacity: 0.78 });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(x, 0.06, z);
    this.scene.add(ringMesh);

    this.triggers.push({
      id, x, z, radius, label, badge, hint, actionType, payload, padMesh, ringMesh,
    });
  }

  addBoostPad({ x, z, dirX, dirZ, width = 3.8, length = 4.6 }) {
    const tex = createBoostPadTexture();
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, length), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.atan2(-dirX, -dirZ);
    mesh.position.set(x, 0.045, z);
    this.scene.add(mesh);

    const isEastWest = Math.abs(dirX) > Math.abs(dirZ);
    this.boostPads.push({
      x,
      z,
      halfW: isEastWest ? length / 2 : width / 2,
      halfD: isEastWest ? width / 2 : length / 2,
      dirX,
      dirZ,
      cooldown: 0,
      mesh,
    });
  }

  buildConfettiPool() {
    const colors = [0xb83227, 0x2454b5, 0x15803d, 0xd99b26, 0xfaf6f0, 0xec4899];
    const geo = new THREE.PlaneGeometry(0.28, 0.16);
    for (let i = 0; i < 64; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.confetti.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 });
    }
  }

  spawnConfetti(x, y, z, count = 32) {
    if (this.reducedMotion) return;
    let spawned = 0;
    for (const c of this.confetti) {
      if (c.life > 0) continue;
      c.life = 1.15 + Math.random() * 0.65;
      c.mesh.visible = true;
      c.mesh.position.set(x + (Math.random() - 0.5) * 1.4, y + Math.random() * 0.6, z + (Math.random() - 0.5) * 1.4);
      const angle = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 5.2;
      c.vel.set(Math.cos(angle) * spd, 5.5 + Math.random() * 5.5, Math.sin(angle) * spd);
      c.spin.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
      spawned++;
      if (spawned >= count) break;
    }
  }

  buildBoundaryCurbs() {
    const stoneWallMat = new THREE.MeshStandardMaterial({
      map: createTravertineTexture(),
      roughness: 0.78,
      metalness: 0.04,
    });
    const len = 152;
    const h = 1.5;
    const t = 1.8;
    this.addStaticBox(len, h, t, 0, h / 2, -75, stoneWallMat);
    this.addStaticBox(len, h, t, 0, h / 2, 75, stoneWallMat);
    this.addStaticBox(t, h, len, -75, h / 2, 0, stoneWallMat);
    this.addStaticBox(t, h, len, 75, h / 2, 0, stoneWallMat);
  }

  buildSpawnPlaza() {
    // Knockable beveled 3D block letters: V I L L A F L O R
    const letters = 'VILLAFLOR'.split('');
    const palette = ['#b83227', '#2454b5', '#15803d', '#c98a1c', '#b83227', '#2454b5', '#1f2329', '#15803d', '#b83227'];
    const spacing = 2.05;
    const startX = -((letters.length - 1) * spacing) / 2;

    letters.forEach((ch, idx) => {
      const tex = createLetterTexture(ch, '#faf6f0', '#1c1917', palette[idx % palette.length]);
      const sideMat = new THREE.MeshPhysicalMaterial({ color: palette[idx % palette.length], roughness: 0.38, clearcoat: 0.45 });
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.34 });
      const mats = [sideMat, sideMat, sideMat, sideMat, faceMat, faceMat];

      const mesh = new THREE.Mesh(new RoundedBoxGeometry(1.68, 2.3, 0.92, 3, 0.08), mats);
      const body = new CANNON.Body({
        mass: 5.2,
        material: this.physicsWorld.propMaterial,
        linearDamping: 0.2,
        angularDamping: 0.35,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.84, 1.15, 0.46)));
      body.position.set(startX + idx * spacing, 1.16, -2.5);
      this.addDynamicProp(mesh, body, 'letter');
    });

    // Architectural bronze signpost at (-10.5, 5.5)
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x2a2623, roughness: 0.42, metalness: 0.65 });
    this.addStaticBox(0.28, 5.6, 0.28, -10.5, 2.8, 5.5, bronzeMat, 0, 0, 0, true);

    const signs = [
      { text: 'MUSEUM ↑', y: 4.9, ry: 0.2, color: '#c98a1c' },
      { text: 'PLAYGROUND →', y: 4.1, ry: -0.35, color: '#15803d' },
      { text: '↖ LAB / TRACK ↗', y: 3.3, ry: 0.05, color: '#2454b5' },
      { text: '← IMPACT', y: 2.5, ry: 0.42, color: '#b83227' },
    ];
    signs.forEach((s) => {
      const mat = new THREE.MeshStandardMaterial({
        map: createPlaqueTexture({ title: s.text, bg: '#faf6f0', fg: '#1c1917', accent: s.color, width: 512, height: 140 }),
        roughness: 0.4,
      });
      const board = new THREE.Mesh(new RoundedBoxGeometry(3.3, 0.68, 0.14, 2, 0.03), mat);
      board.position.set(-10.5, s.y, 5.5);
      board.rotation.y = s.ry;
      board.castShadow = true;
      this.scene.add(board);
    });

    // Refined giant designer pencil sculpture at (11.5, 6.5)
    const pencilGroup = new THREE.Group();
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 5.8, 6),
      new THREE.MeshPhysicalMaterial({ color: 0xe6a832, roughness: 0.35, clearcoat: 0.5 })
    );
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 1.35, 6),
      new THREE.MeshStandardMaterial({ color: 0xdec29c, roughness: 0.72 })
    );
    tip.position.y = 3.55;
    const lead = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.35 })
    );
    lead.position.y = 4.0;
    const ferrule = new THREE.Mesh(
      new THREE.CylinderGeometry(0.47, 0.47, 0.55, 20),
      new THREE.MeshStandardMaterial({ color: 0xd0a858, metalness: 0.85, roughness: 0.24 })
    );
    ferrule.position.y = -3.05;
    const eraser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.55, 20),
      new THREE.MeshStandardMaterial({ color: 0xd66f6f, roughness: 0.82 })
    );
    eraser.position.y = -3.55;
    pencilGroup.add(shaft, tip, lead, ferrule, eraser);
    pencilGroup.position.set(11.5, 3.0, 6.5);
    pencilGroup.rotation.set(0.28, 0.5, -0.32);
    pencilGroup.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.scene.add(pencilGroup);

    // Realistic traffic cones framing plaza entry
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xd94b20, roughness: 0.48 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.3, emissive: 0x333333 });
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1f2226, roughness: 0.82 });
    [[-6.8, -8.5], [6.8, -8.5], [-6.8, 13], [6.8, 13]].forEach(([x, z]) => {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.16, 0.92, 2, 0.03), baseMat);
      base.position.y = -0.5;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.08, 16), coneMat);
      cone.position.y = 0.08;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.23, 0.22, 16), collarMat);
      band.position.y = 0.16;
      g.add(base, cone, band);

      const body = new CANNON.Body({ mass: 1.8, material: this.physicsWorld.propMaterial, linearDamping: 0.25 });
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.42, 0.56, 0.42)));
      body.position.set(x, 0.62, z);
      this.addDynamicProp(g, body, 'cone');
    });
  }

  /**
   * Builds the Grand Museum Promenade and monumental Villaflor Museum of Design
   * with a glowing volumetric light-filled drive-in entrance leading to gallery.html.
   */
  buildMuseumPromenadeAndHall() {
    const travTex = createTravertineTexture();
    travTex.repeat.set(3, 2);
    const stoneMat = new THREE.MeshStandardMaterial({ map: travTex, roughness: 0.68, metalness: 0.05 });
    const stoneTrimMat = new THREE.MeshStandardMaterial({ color: 0xeae2d4, roughness: 0.55, metalness: 0.04 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x2a2521, roughness: 0.36, metalness: 0.72 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3246,
      roughness: 0.08,
      metalness: 0.22,
      transparent: true,
      opacity: 0.46,
      reflectivity: 0.9,
      clearcoat: 1.0,
    });
    const warmInteriorMat = new THREE.MeshStandardMaterial({
      color: 0xffefd0,
      emissive: 0xffc978,
      emissiveIntensity: 0.62,
      roughness: 0.85,
    });
    this.emissiveLamps.push({ mat: warmInteriorMat, dayIntensity: 0.62, nightIntensity: 1.85 });

    // 8 fluted bronze architectural streetlamps lining the promenade
    [-18, -24, -30, -35].forEach((z) => {
      [-7.8, 7.8].forEach((x) => {
        const g = new THREE.Group();
        const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 0.5, 10), stoneTrimMat);
        plinth.position.y = 0.25;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 5.4, 12), bronzeMat);
        pole.position.y = 3.1;
        pole.castShadow = true;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(x < 0 ? 1.0 : -1.0, 0.12, 0.12), bronzeMat);
        arm.position.set(x < 0 ? 0.45 : -0.45, 5.75, 0);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.3, 14), bronzeMat);
        cap.position.set(x < 0 ? 0.85 : -0.85, 5.65, 0);
        const globeMat = new THREE.MeshStandardMaterial({
          color: 0xfff5d6,
          emissive: 0xffcc66,
          emissiveIntensity: 0.5,
        });
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), globeMat);
        globe.position.set(x < 0 ? 0.85 : -0.85, 5.38, 0);
        this.emissiveLamps.push({ mat: globeMat, dayIntensity: 0.5, nightIntensity: 3.4 });

        g.add(plinth, pole, arm, cap, globe);
        g.position.set(x, 0, z);
        this.scene.add(g);
      });
    });

    // Two sculptural travertine welcome steles flanking the entry promenade
    [-9.5, 9.5].forEach((sx) => {
      const steleTex = createPlaqueTexture({
        eyebrow: 'PERMANENT COLLECTION',
        title: 'VILLAFLOR MUSEUM OF DESIGN',
        subtitle: '43 CATALOGED WORKS • DRIVE INTO THE LIGHT',
        bg: '#161513',
        fg: '#f3eee6',
        accent: '#c9a96e',
        width: 512,
        height: 280,
      });
      const stele = this.addStaticBox(
        3.6, 2.5, 0.65, sx, 1.25, -31.5,
        new THREE.MeshStandardMaterial({ map: steleTex, roughness: 0.42 }),
        0, sx < 0 ? 0.32 : -0.32, 0, true
      );
      stele.mesh.userData = { action: { type: 'museum' } };
      this.clickables.push(stele.mesh);
    });

    // ===== MONUMENTAL MUSEUM PAVILION (x: -16..16, z: -38..-58) =====
    // Left & Right Gallery Wings (solid walls + physics colliders, open center corridor x: -4.4..4.4)
    this.addStaticBox(11.6, 8.6, 18.0, -10.2, 4.3, -47, stoneMat);
    this.addStaticBox(11.6, 8.6, 18.0, 10.2, 4.3, -47, stoneMat);

    // Back wall sealing the museum behind the glowing portal
    this.addStaticBox(32.0, 8.6, 1.8, 0, 4.3, -55.8, stoneMat);

    // Architectural glass curtain-wall gallery windows on front wings + warm lit backing
    [-10.2, 10.2].forEach((wx) => {
      const glowBack = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 5.2), warmInteriorMat);
      glowBack.position.set(wx, 4.2, -37.92);
      this.scene.add(glowBack);

      const glassWin = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 5.6), glassMat);
      glassWin.position.set(wx, 4.2, -37.82);
      this.scene.add(glassWin);

      // Bronze window mullions
      for (let m = -3; m <= 3; m++) {
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 5.8, 0.2), bronzeMat);
        mullion.position.set(wx + m * 1.4, 4.2, -37.76);
        this.scene.add(mullion);
      }
      const transom = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.16, 0.22), bronzeMat);
      transom.position.set(wx, 4.2, -37.76);
      this.scene.add(transom);
    });

    // Main horizontal cornice & monumental inscribed frieze above the portico
    this.addStaticBox(34.6, 1.2, 20.6, 0, 9.2, -46.2, stoneTrimMat, 0, 0, 0, true);
    const friezeTex = createPlaqueTexture({
      eyebrow: 'PERMANENT COLLECTION  •  43 CATALOGED WORKS',
      title: 'VILLAFLOR MUSEUM OF DESIGN',
      subtitle: 'DRIVE INTO THE LIGHT TO ENTER GALLERY',
      bg: '#f4efe6',
      fg: '#161513',
      accent: '#8c6b36',
      width: 1024,
      height: 192,
    });
    const frieze = new THREE.Mesh(
      new THREE.BoxGeometry(20.5, 2.2, 0.6),
      new THREE.MeshStandardMaterial({ map: friezeTex, roughness: 0.45 })
    );
    frieze.position.set(0, 10.6, -36.3);
    frieze.castShadow = true;
    frieze.userData = { action: { type: 'museum' } };
    this.scene.add(frieze);
    this.clickables.push(frieze);

    // Raised central skylight clerestory crown
    this.addStaticBox(18.0, 2.1, 13.0, 0, 10.8, -47.5, stoneTrimMat, 0, 0, 0, true);
    const skylight = new THREE.Mesh(
      new THREE.BoxGeometry(15.6, 0.35, 10.6),
      new THREE.MeshStandardMaterial({
        color: 0xfff6dc,
        emissive: 0xffdf99,
        emissiveIntensity: 0.85,
        roughness: 0.15,
      })
    );
    skylight.position.set(0, 12.0, -47.5);
    this.scene.add(skylight);

    // 6 tall fluted travertine portico columns with molded bases & capitals
    [-14.2, -9.8, -5.2, 5.2, 9.8, 14.2].forEach((cx) => {
      const col = new THREE.Group();
      const base = new THREE.Mesh(new RoundedBoxGeometry(1.55, 0.65, 1.55, 2, 0.06), stoneTrimMat);
      base.position.y = 0.325;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.64, 7.6, 16), stoneMat);
      shaft.position.y = 4.45;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const cap = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.55, 1.6, 2, 0.06), stoneTrimMat);
      cap.position.y = 8.4;
      col.add(base, shaft, cap);
      col.position.set(cx, 0, -36.5);
      this.scene.add(col);

      // Static physics collider on outer columns (inner gap is 10.4 units wide!)
      const colBody = new CANNON.Body({ mass: 0, material: this.physicsWorld.defaultMaterial });
      colBody.addShape(new CANNON.Cylinder(0.66, 0.66, 8.6, 10));
      colBody.position.set(cx, 4.3, -36.5);
      this.physicsWorld.world.addBody(colBody);
    });

    // Stepped stone side wings & smooth drivable central entry ramp
    [-10.2, 10.2].forEach((wx) => {
      this.addStaticBox(11.4, 0.25, 4.0, wx, 0.125, -36.2, stoneTrimMat);
      this.addStaticBox(11.4, 0.48, 2.2, wx, 0.24, -37.2, stoneTrimMat);
    });
    // Gentle drivable central limestone entry ramp
    this.addStaticBox(9.0, 0.32, 6.2, 0, 0.1, -35.8, stoneTrimMat, 0.075, 0, 0);

    // ===== RADIANT ENTRANCE FILLED WITH LIGHT =====
    // Deep recessed bronze doorway surround
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.6, 1.8), bronzeMat);
    frameTop.position.set(0, 7.6, -38.1);
    this.scene.add(frameTop);

    // Radiant white-gold core plane inside the open doorway
    const portalCoreMat = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
    const portalCore = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 7.4), portalCoreMat);
    portalCore.position.set(0, 3.7, -45.6);
    portalCore.userData = { action: { type: 'museum' } };
    this.scene.add(portalCore);
    this.clickables.push(portalCore);

    // Glowing inner side walls & ceiling lining the open corridor for tunnel-of-light depth
    const glowWallMat = new THREE.MeshBasicMaterial({
      color: 0xffefc9,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
    });
    const leftCorridor = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.4), glowWallMat);
    leftCorridor.rotation.y = Math.PI / 2;
    leftCorridor.position.set(-4.35, 3.7, -41.9);
    this.scene.add(leftCorridor);
    const rightCorridor = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 7.4), glowWallMat);
    rightCorridor.rotation.y = -Math.PI / 2;
    rightCorridor.position.set(4.35, 3.7, -41.9);
    this.scene.add(rightCorridor);
    const floorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(8.8, 12.0),
      new THREE.MeshBasicMaterial({
        color: 0xfff2c6,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.set(0, 0.24, -39.5);
    this.scene.add(floorGlow);

    // 4 layered additive volumetric light shafts spilling outward from the doorway
    const shaftTex = createLightShaftTexture();
    const shaftConfigs = [
      { w: 9.2, h: 16, x: 0, y: 2.2, z: -34.2, rx: -Math.PI * 0.43, ry: 0, opacity: 0.48 },
      { w: 7.4, h: 14, x: 0, y: 3.1, z: -35.0, rx: -Math.PI * 0.36, ry: 0, opacity: 0.36 },
      { w: 6.2, h: 12, x: -2.2, y: 2.6, z: -35.2, rx: -Math.PI * 0.4, ry: -0.18, opacity: 0.26 },
      { w: 6.2, h: 12, x: 2.2, y: 2.6, z: -35.2, rx: -Math.PI * 0.4, ry: 0.18, opacity: 0.26 },
    ];
    shaftConfigs.forEach((sc, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        map: shaftTex,
        transparent: true,
        opacity: sc.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(sc.w, sc.h), mat);
      plane.position.set(sc.x, sc.y, sc.z);
      plane.rotation.set(sc.rx, sc.ry, 0);
      this.scene.add(plane);
      this.portalShafts.push({ mat, baseOpacity: sc.opacity, phase: idx * 1.1 });
    });

    // Real warm PointLight illuminating the portico columns, ramp, and approaching car
    this.portalLight = new THREE.PointLight(0xffe2a8, 48, 28, 1.7);
    this.portalLight.position.set(0, 4.2, -39.5);
    this.scene.add(this.portalLight);

    // 36 floating golden light motes drifting outward from the museum entrance
    const moteCount = 36;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePositions[i * 3] = (Math.random() - 0.5) * 7.6;
      motePositions[i * 3 + 1] = 0.6 + Math.random() * 6.2;
      motePositions[i * 3 + 2] = -39.5 + Math.random() * 9.5;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xffe8a3,
      size: 0.42,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.portalMotes = new THREE.Points(moteGeo, moteMat);
    this.portalMotes.visible = !this.reducedMotion;
    this.scene.add(this.portalMotes);

    // Contextual floor trigger right before the ramp (keyboard/click fallback too)
    this.addTrigger({
      id: 'museum-portal',
      x: 0,
      z: -31.5,
      radius: 3.4,
      label: 'Enter Villaflor Museum Gallery (43 Works)',
      badge: 'MUSEUM',
      hint: 'Drive straight into the light — or press ENTER',
      accent: '#c98a1c',
      actionType: 'museum',
    });
  }

  buildPlayground() {
    this.addBoostPad({ x: 18.5, z: 0, dirX: 1, dirZ: 0, width: 3.8, length: 4.6 });

    // Stunt Jump Ramp
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.58 });
    const rampW = 5.4;
    const rampLen = 7.4;
    const rampAngle = -0.32;
    this.addStaticBox(rampLen, 0.55, rampW, 25.5, 0.85, 0, rampMat, 0, 0, -rampAngle, true);

    const railMat = new THREE.MeshPhysicalMaterial({ color: 0xb83227, roughness: 0.35, clearcoat: 0.45 });
    this.addStaticBox(rampLen, 0.35, 0.25, 25.5, 1.1, -rampW / 2, railMat, 0, 0, -rampAngle, true);
    this.addStaticBox(rampLen, 0.35, 0.25, 25.5, 1.1, rampW / 2, railMat, 0, 0, -rampAngle, true);

    const hoop = new THREE.Mesh(
      new THREE.TorusGeometry(3.5, 0.36, 18, 40),
      new THREE.MeshPhysicalMaterial({ color: 0xc83e29, roughness: 0.28, clearcoat: 0.7 })
    );
    hoop.position.set(33.5, 4.2, 0);
    hoop.rotation.y = Math.PI / 2;
    hoop.castShadow = true;
    this.scene.add(hoop);

    // Lathe-turned realistic Bowling Pins with clearcoat sheen
    const pinPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.22, 0.0),
      new THREE.Vector2(0.32, 0.35),
      new THREE.Vector2(0.3, 0.72),
      new THREE.Vector2(0.16, 1.05),
      new THREE.Vector2(0.15, 1.24),
      new THREE.Vector2(0.21, 1.45),
      new THREE.Vector2(0.19, 1.62),
      new THREE.Vector2(0.0, 1.72),
    ];
    const pinGeo = new THREE.LatheGeometry(pinPts, 18);
    pinGeo.translate(0, -0.85, 0);
    const pinMat = new THREE.MeshPhysicalMaterial({ color: 0xf7f4ee, roughness: 0.18, clearcoat: 0.9, clearcoatRoughness: 0.12 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xb83227, roughness: 0.28 });

    const rows = 4;
    const pinBaseZ = -18.5;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c <= r; c++) {
        const px = 42 + (c - r / 2) * 1.15;
        const pz = pinBaseZ - r * 1.05;

        const g = new THREE.Group();
        const pinMesh = new THREE.Mesh(pinGeo, pinMat);
        g.add(pinMesh);
        [0.2, 0.34].forEach((ry) => {
          const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.162, 0.055, 16), stripeMat);
          ring.position.y = ry;
          g.add(ring);
        });

        const body = new CANNON.Body({ mass: 1.5, material: this.physicsWorld.propMaterial, linearDamping: 0.22 });
        body.addShape(new CANNON.Box(new CANNON.Vec3(0.28, 0.85, 0.28)));
        body.position.set(px, 0.9, pz);
        const entry = this.addDynamicProp(g, body, 'pin');
        this.bowlingPins.push(entry);
      }
    }

    const bBallMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.88, 24, 24),
      new THREE.MeshPhysicalMaterial({ color: 0x1e4294, roughness: 0.12, metalness: 0.18, clearcoat: 1.0 })
    );
    const bBallBody = new CANNON.Body({ mass: 14, material: this.physicsWorld.propMaterial, linearDamping: 0.08 });
    bBallBody.addShape(new CANNON.Sphere(0.88));
    bBallBody.position.set(42, 0.95, -9.2);
    this.addDynamicProp(bBallMesh, bBallBody, 'ball');

    this.addTrigger({
      id: 'bowling-rerack',
      x: 36.5,
      z: -10,
      radius: 2.1,
      label: 'Re-Rack Bowling Pins',
      badge: 'RACK',
      hint: 'Press ENTER or click to reset pins & ball',
      accent: '#b83227',
      actionType: 'rerack',
    });

    // Beveled Pantone Color Block Wall
    const swatchColors = ['#b83227', '#2454b5', '#15803d', '#c98a1c', '#d8cfc0', '#1f2329'];
    const crateGeo = new RoundedBoxGeometry(1.45, 1.45, 1.45, 2, 0.08);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 6; col++) {
        const mat = new THREE.MeshPhysicalMaterial({ color: swatchColors[(row + col) % swatchColors.length], roughness: 0.42, clearcoat: 0.25 });
        const crate = new THREE.Mesh(crateGeo, mat);
        const body = new CANNON.Body({ mass: 3.4, material: this.physicsWorld.propMaterial, linearDamping: 0.18 });
        body.addShape(new CANNON.Box(new CANNON.Vec3(0.725, 0.725, 0.725)));
        body.position.set(57.5, 0.75 + row * 1.48, -6 + col * 1.56);
        this.addDynamicProp(crate, body, 'crate');
      }
    }

    // Soccer Pitch with brushed aluminum goalposts, woven net & scoreboard
    const aluMat = new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.28, metalness: 0.8 });
    this.addStaticBox(0.28, 3.6, 0.28, 56, 1.8, 14.5, aluMat, 0, 0, 0, true);
    this.addStaticBox(0.28, 3.6, 0.28, 56, 1.8, 21.5, aluMat, 0, 0, 0, true);
    this.addStaticBox(0.28, 0.28, 7.3, 56, 3.6, 18, aluMat, 0, 0, 0, true);
    const netMat = new THREE.MeshBasicMaterial({ map: createNetTexture(), transparent: true, side: THREE.DoubleSide });
    const net = new THREE.Mesh(new THREE.PlaneGeometry(7.0, 3.4), netMat);
    net.rotation.y = Math.PI / 2;
    net.position.set(57.6, 1.7, 18);
    this.scene.add(net);

    const legMat = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.45, metalness: 0.65 });
    this.addStaticBox(0.3, 3.4, 0.3, 56, 1.7, 8.8, legMat);
    this.addStaticBox(0.3, 3.4, 0.3, 56, 1.7, 12.2, legMat);
    this.scoreboard = createScoreboardTexture(this.goalsScored, formatLapTime(this.bestLap));
    const sbBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 2.7, 5.4),
      new THREE.MeshStandardMaterial({ map: this.scoreboard.texture, roughness: 0.38 })
    );
    sbBox.position.set(56, 4.3, 10.5);
    sbBox.castShadow = true;
    this.scene.add(sbBox);

    const soccerMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 24, 24),
      new THREE.MeshPhysicalMaterial({ map: createSoccerBallTexture(), roughness: 0.45, clearcoat: 0.22 })
    );
    const soccerBody = new CANNON.Body({ mass: 4.2, material: this.physicsWorld.propMaterial, linearDamping: 0.16 });
    soccerBody.addShape(new CANNON.Sphere(1.1));
    soccerBody.position.set(45.5, 1.2, 18);
    this.soccerBall = this.addDynamicProp(soccerMesh, soccerBody, 'soccer');
  }

  buildDesignLab() {
    const cx = -38;
    const cz = -38;

    const plinth = this.addStaticBox(5.2, 0.5, 5.2, cx, 0.25, cz, new THREE.MeshStandardMaterial({ color: 0xe6dfd3 }));
    plinth.mesh.visible = false;
    const cylPlinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.5, 0.55, 32),
      new THREE.MeshStandardMaterial({ map: createTravertineTexture(), roughness: 0.55 })
    );
    cylPlinth.position.set(cx, 0.27, cz);
    cylPlinth.receiveShadow = true;
    cylPlinth.castShadow = true;
    this.scene.add(cylPlinth);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.32, 4.2, 16),
      new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.32, metalness: 0.8 })
    );
    mast.position.set(cx, 2.3, cz);
    mast.castShadow = true;
    this.scene.add(mast);

    this.colorWheelGroup = new THREE.Group();
    this.colorWheelGroup.position.set(cx, 4.5, cz);
    const wheelColors = [0xb83227, 0xd99b26, 0xe8b948, 0x15803d, 0x0ea5e9, 0x2454b5, 0x7c3aed, 0xbe185d];
    const petalGeo = new RoundedBoxGeometry(1.15, 2.2, 0.28, 2, 0.05);
    wheelColors.forEach((col, idx) => {
      const a = (idx / wheelColors.length) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.28, clearcoat: 0.65 }));
      petal.position.set(Math.cos(a) * 2.15, 0, Math.sin(a) * 2.15);
      petal.rotation.y = -a + 0.35;
      petal.rotation.z = 0.22;
      petal.castShadow = true;
      this.colorWheelGroup.add(petal);
    });
    const hub = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 24, 24),
      new THREE.MeshPhysicalMaterial({ color: 0xf4efe6, roughness: 0.25, clearcoat: 0.7 })
    );
    this.colorWheelGroup.add(hub);
    this.scene.add(this.colorWheelGroup);

    const paints = [
      { hex: '#b83227', name: 'Studio Crimson' },
      { hex: '#2454b5', name: 'Blueprint Cobalt' },
      { hex: '#15803d', name: 'Campus Emerald' },
      { hex: '#c98a1c', name: 'Archival Gold' },
    ];
    paints.forEach((p, idx) => {
      const angle = (idx / paints.length) * Math.PI * 2 + Math.PI / 4;
      const px = cx + Math.cos(angle) * 8.2;
      const pz = cz + Math.sin(angle) * 8.2;

      const pad = new THREE.Mesh(
        new THREE.CircleGeometry(2.15, 32),
        new THREE.MeshBasicMaterial({
          map: createPadTexture('PAINT', p.hex),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(px, 0.05, pz);
      this.scene.add(pad);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.05, 2.38, 32),
        new THREE.MeshBasicMaterial({ color: p.hex, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(px, 0.06, pz);
      this.scene.add(ring);

      this.paintPads.push({ x: px, z: pz, radius: 2.4, hex: p.hex, name: p.name, ringMesh: ring });
    });

    // Refined Articulated Studio Desk Lamp with Lathe shade & metallic joints
    const lampGroup = new THREE.Group();
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.26, metalness: 0.84 });
    const coralShade = new THREE.MeshPhysicalMaterial({ color: 0xb83227, roughness: 0.24, clearcoat: 0.75, side: THREE.DoubleSide });
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff7d6, emissive: 0xffd166, emissiveIntensity: 0.7 });
    this.emissiveLamps.push({ mat: bulbMat, dayIntensity: 0.7, nightIntensity: 3.8 });

    const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.55, 0.55, 28), darkMetal);
    lampBase.position.y = 0.28;
    lampBase.castShadow = true;
    const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 5.2, 14), darkMetal);
    arm1.position.set(-0.8, 2.7, -0.5);
    arm1.rotation.z = 0.32;
    arm1.castShadow = true;
    const joint = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 16), darkMetal);
    joint.position.set(-1.55, 5.05, -0.5);
    const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 4.8, 14), darkMetal);
    arm2.position.set(0.6, 6.2, 0.6);
    arm2.rotation.z = -0.68;
    arm2.rotation.x = 0.25;
    arm2.castShadow = true;
    const shadePts = [new THREE.Vector2(0.42, 1.1), new THREE.Vector2(0.65, 0.85), new THREE.Vector2(1.45, -0.2), new THREE.Vector2(2.05, -1.0)];
    const shade = new THREE.Mesh(new THREE.LatheGeometry(shadePts, 28), coralShade);
    shade.position.set(2.5, 6.25, 1.5);
    shade.rotation.z = 0.42;
    shade.rotation.x = 0.2;
    shade.castShadow = true;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.68, 18, 18), bulbMat);
    bulb.position.set(2.85, 5.65, 1.75);

    lampGroup.add(lampBase, arm1, joint, arm2, shade, bulb);
    lampGroup.position.set(-49, 0, -45);
    lampGroup.traverse((o) => {
      if (o.isMesh) {
        o.userData = { action: { type: 'mood' } };
        this.clickables.push(o);
      }
    });
    this.scene.add(lampGroup);

    this.addTrigger({
      id: 'lab-mood-pad',
      x: -45.5,
      z: -42.5,
      radius: 2.35,
      label: 'Cycle Lighting (Day / Sunset / Night)',
      badge: 'MOOD',
      hint: 'Press ENTER or L to switch studio mood',
      accent: '#c98a1c',
      actionType: 'mood',
    });

    // Beveled 10-Piece Cascading Pantone Domino Arc cleanly outside the red PAINT pad
    const dominoColors = ['#b83227', '#2454b5', '#15803d', '#c98a1c', '#1f2329'];
    const dominoGeo = new RoundedBoxGeometry(0.38, 2.5, 1.3, 2, 0.05);
    const dominoCount = 10;
    for (let i = 0; i < dominoCount; i++) {
      const t = i / (dominoCount - 1);
      const dx = -21.5 - t * 6.2 + Math.sin(t * Math.PI) * -1.4;
      const dz = -19.5 - t * 8.8 + Math.sin(t * Math.PI) * 1.1;
      const angle = Math.atan2(-8.8, -6.2) + (Math.cos(t * Math.PI) * 0.28);

      const mat = new THREE.MeshPhysicalMaterial({ color: dominoColors[i % dominoColors.length], roughness: 0.34, clearcoat: 0.45 });
      const mesh = new THREE.Mesh(dominoGeo, mat);
      const body = new CANNON.Body({
        mass: 2.0,
        material: this.physicsWorld.propMaterial,
        linearDamping: 0.14,
        angularDamping: 0.25,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.19, 1.25, 0.65)));
      body.position.set(dx, 1.26, dz);
      body.quaternion.setFromEuler(0, -angle, 0);
      this.addDynamicProp(mesh, body, 'domino');
    }

    // Sculptural Drafting Set-Square
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(5.6, 0);
    shape.lineTo(0, 5.6);
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(1.1, 1.1);
    hole.lineTo(3.1, 1.1);
    hole.lineTo(1.1, 3.1);
    hole.closePath();
    shape.holes.push(hole);
    const setSquareGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3 });
    const setSquare = new THREE.Mesh(
      setSquareGeo,
      new THREE.MeshPhysicalMaterial({ color: 0x2454b5, roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.86, clearcoat: 0.9 })
    );
    setSquare.position.set(-49, 0.08, -30);
    setSquare.rotation.y = 0.65;
    setSquare.castShadow = true;
    setSquare.receiveShadow = true;
    setSquare.userData = { action: { type: 'about' } };
    this.scene.add(setSquare);
    this.clickables.push(setSquare);
  }

  buildTestTrack() {
    // Upright triangular steel-accented fulcrum wedge at (32, 0, -25)
    const fulcrumShape = new THREE.Shape();
    fulcrumShape.moveTo(-1.05, 0);
    fulcrumShape.lineTo(1.05, 0);
    fulcrumShape.lineTo(0, 1.05);
    fulcrumShape.closePath();
    const fulcrumGeo = new THREE.ExtrudeGeometry(fulcrumShape, { depth: 4.5, bevelEnabled: false });
    fulcrumGeo.center();
    const fulcrum = new THREE.Mesh(
      fulcrumGeo,
      new THREE.MeshStandardMaterial({ color: 0xb83227, roughness: 0.38, metalness: 0.35 })
    );
    fulcrum.rotation.y = Math.PI / 2;
    fulcrum.position.set(32, 0.525, -25);
    fulcrum.castShadow = true;
    fulcrum.receiveShadow = true;
    this.scene.add(fulcrum);

    const anchorBody = new CANNON.Body({ mass: 0, collisionResponse: false });
    anchorBody.position.set(32, 1.12, -25);
    this.physicsWorld.world.addBody(anchorBody);

    const plankW = 4.4;
    const plankH = 0.34;
    const plankL = 9.0;
    const plankMat = new THREE.MeshStandardMaterial({
      map: createPlaqueTexture({ eyebrow: 'PHYSICS SEESAW', title: 'TEST TRACK ↑', bg: '#e6dfd3', fg: '#1c1917', accent: '#b83227', width: 512, height: 256 }),
      roughness: 0.55,
    });
    const plankMesh = new THREE.Mesh(new RoundedBoxGeometry(plankW, plankH, plankL, 2, 0.04), plankMat);
    const plankBody = new CANNON.Body({
      mass: 48,
      material: this.physicsWorld.defaultMaterial,
      linearDamping: 0.08,
      angularDamping: 0.35,
    });
    plankBody.addShape(new CANNON.Box(new CANNON.Vec3(plankW / 2, plankH / 2, plankL / 2)));
    plankBody.position.set(32, 1.12, -25);
    this.addDynamicProp(plankMesh, plankBody, 'seesaw');

    const hinge = new CANNON.HingeConstraint(anchorBody, plankBody, {
      pivotA: new CANNON.Vec3(0, 0, 0),
      axisA: new CANNON.Vec3(1, 0, 0),
      pivotB: new CANNON.Vec3(0, 0, 0),
      axisB: new CANNON.Vec3(1, 0, 0),
      collideConnected: false,
    });
    this.physicsWorld.world.addConstraint(hinge);

    this.addBoostPad({ x: 44, z: -52, dirX: -1, dirZ: 0, width: 3.8, length: 4.8 });

    const gateDefs = [
      { x: 42, z: -31, rotY: Math.PI / 2, isStart: true },
      { x: 57, z: -38, rotY: 0 },
      { x: 55, z: -52, rotY: Math.PI / 2 },
      { x: 32, z: -52, rotY: Math.PI / 2 },
      { x: 26, z: -38, rotY: 0 },
    ];
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.38, metalness: 0.72 });
    const checkerTex = createCheckeredTexture();

    gateDefs.forEach((gd, idx) => {
      const g = new THREE.Group();
      g.position.set(gd.x, 0, gd.z);
      g.rotation.y = gd.rotY;

      const span = 8.4;
      [-span / 2, span / 2].forEach((px) => {
        const pillar = new THREE.Mesh(new RoundedBoxGeometry(0.55, 5.2, 0.55, 2, 0.05), steelMat);
        pillar.position.set(px, 2.6, 0);
        pillar.castShadow = true;
        g.add(pillar);
      });

      const beamMat = gd.isStart
        ? new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.4 })
        : new THREE.MeshStandardMaterial({ color: 0x2454b5, roughness: 0.4, metalness: 0.25 });
      const beam = new THREE.Mesh(new RoundedBoxGeometry(span + 0.6, gd.isStart ? 1.1 : 0.72, 0.6, 2, 0.04), beamMat);
      beam.position.set(0, 5.2, 0);
      beam.castShadow = true;
      g.add(beam);

      const beaconMat = new THREE.MeshStandardMaterial({
        color: gd.isStart ? 0xffd166 : 0xfaf6f0,
        emissive: gd.isStart ? 0xf59e0b : 0xfaf6f0,
        emissiveIntensity: 0.7,
      });
      const beacon = new THREE.Mesh(new THREE.BoxGeometry(span - 0.8, 0.22, 0.68), beaconMat);
      beacon.position.set(0, 4.55, 0);
      g.add(beacon);

      this.scene.add(g);
      this.trackGates.push({
        idx,
        x: gd.x,
        z: gd.z,
        radius: 4.5,
        isStart: Boolean(gd.isStart),
        beaconMat,
        cleared: false,
      });
    });
  }

  buildImpactHall() {
    const colors = ['#b83227', '#15803d', '#c98a1c', '#2454b5', '#1c1917'];
    const radius = 10.5;
    const cx = -36;
    const cz = 0;

    PROFILE_DATA.metrics.forEach((m, i) => {
      const angle = Math.PI * 0.6 + (i / (PROFILE_DATA.metrics.length - 1)) * (Math.PI * 0.8);
      const x = cx + Math.cos(angle) * radius;
      const z = cz + Math.sin(angle) * radius;
      const rotY = Math.atan2(cx - x, cz - z);

      const tex = createPlaqueTexture({
        eyebrow: m.label,
        title: m.value,
        subtitle: m.detail,
        bg: '#faf6f0',
        fg: '#1c1917',
        accent: colors[i % colors.length],
        width: 512,
        height: 360,
      });

      const monolith = this.addStaticBox(
        3.8, 4.6, 1.1, x, 2.3, z,
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 }),
        0, rotY, 0, true
      );
      monolith.mesh.userData = { action: { type: 'about' } };
      this.clickables.push(monolith.mesh);
    });

    this.addTrigger({
      id: 'impact-trigger',
      x: -34,
      z: 0,
      radius: 3.4,
      label: 'Leadership Timeline & Awards',
      badge: 'IMPACT',
      hint: 'Press ENTER or click to open full bio',
      accent: '#2454b5',
      actionType: 'about',
    });
  }

  async buildContactHub() {
    const portraitTex = await loadArtworkTexture(PROFILE_DATA.portrait, 'JAMES G. VILLAFLOR', '#2454b5');

    const frame = this.addStaticBox(
      5.8, 7.2, 0.9, 0, 3.6, 39.5,
      new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.42, metalness: 0.35 }),
      0, 0, 0, true
    );
    frame.mesh.userData = { action: { type: 'about' } };
    this.clickables.push(frame.mesh);

    const portraitPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.0, 6.2),
      new THREE.MeshStandardMaterial({ map: portraitTex, roughness: 0.42 })
    );
    portraitPlane.rotation.y = Math.PI;
    portraitPlane.position.set(0, 3.65, 39.02);
    portraitPlane.userData = { action: { type: 'about' } };
    this.scene.add(portraitPlane);
    this.clickables.push(portraitPlane);

    const totems = [
      { id: 'contact-email', x: -10, z: 32, badge: 'EMAIL', label: 'Copy Email Address', hint: PROFILE_DATA.email, accent: '#b83227', type: 'email' },
      { id: 'contact-linkedin', x: -3.5, z: 28.5, badge: 'IN', label: 'Open LinkedIn Profile', hint: 'in/james-villaflor-334805319', accent: '#2454b5', type: 'linkedin' },
      { id: 'contact-gallery', x: 3.5, z: 28.5, badge: '43', label: 'Visit Museum Gallery', hint: 'All 43 curated graphic designs', accent: '#15803d', type: 'museum' },
      { id: 'contact-about', x: 10, z: 32, badge: 'BIO', label: 'About & Engineering × Design', hint: 'Leadership, awards & story', accent: '#c98a1c', type: 'about' },
    ];

    totems.forEach((t) => {
      const tex = createPlaqueTexture({
        eyebrow: t.badge,
        title: t.label,
        subtitle: 'DRIVE OR CLICK',
        bg: '#faf6f0',
        fg: '#1c1917',
        accent: t.accent,
        width: 384,
        height: 220,
      });
      const pillar = this.addStaticBox(2.8, 1.9, 0.5, t.x, 2.3, t.z + 2.6, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 }), 0, 0, 0, true);
      pillar.mesh.userData = { action: { type: t.type } };
      this.clickables.push(pillar.mesh);

      this.addTrigger({
        id: t.id,
        x: t.x,
        z: t.z - 0.6,
        radius: 2.35,
        label: t.label,
        badge: t.badge,
        hint: t.hint,
        accent: t.accent,
        actionType: t.type,
      });
    });
  }

  buildDecor() {
    const barkMat = new THREE.MeshStandardMaterial({ color: 0x5c402c, roughness: 0.94 });
    const planterMat = new THREE.MeshStandardMaterial({ map: createTravertineTexture(), roughness: 0.72 });
    const soilMat = new THREE.MeshStandardMaterial({ color: 0x3f2e22, roughness: 0.95 });
    const boulderMat = new THREE.MeshStandardMaterial({ color: 0x807a73, roughness: 0.92 });
    const foliagePalette = [0x3d6634, 0x4b783e, 0x5c8949, 0x2f5429];

    // Sculpted organic multi-cluster park trees keeping all roads, Museum, Lab & Track clear
    const treeCoords = [
      [-15, -20], [15, -20], [-22, -32], [22, -22], [-24, -56], [20, -64],
      [66, -46], [-62, -32], [-62, 22], [-30, 36], [28, 36], [62, 36],
      [66, -18], [-20, 22], [20, 22], [-56, 48], [24, 56], [-20, -66],
      [64, -64], [-64, -60], [-56, -46], [-52, -18], [62, 2], [24, 24],
      [-18, 42], [18, 42], [-26, -48], [26, -64],
    ];

    treeCoords.forEach(([x, z], idx) => {
      const g = new THREE.Group();

      // Beveled limestone planter ring with dark soil bed
      const planter = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.25, 0.48, 12), planterMat);
      planter.position.y = 0.24;
      planter.receiveShadow = true;
      planter.castShadow = true;
      g.add(planter);
      const soil = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 0.08, 12), soilMat);
      soil.position.y = 0.48;
      g.add(soil);

      // Tapered bark trunk + secondary angled limbs
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 2.8, 9), barkMat);
      trunk.position.y = 1.65;
      trunk.castShadow = true;
      g.add(trunk);

      const limb1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.4, 7), barkMat);
      limb1.position.set(0.42, 2.6, 0.15);
      limb1.rotation.z = -0.62;
      g.add(limb1);
      const limb2 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.3, 7), barkMat);
      limb2.position.set(-0.38, 2.75, -0.2);
      limb2.rotation.z = 0.55;
      g.add(limb2);

      // 5 overlapping organic foliage clusters
      const clusters = [
        [0, 3.85, 0, 1.48],
        [0.95, 3.45, 0.45, 1.05],
        [-0.9, 3.55, -0.35, 1.08],
        [0.25, 3.4, -0.85, 0.96],
        [-0.2, 4.55, 0.25, 0.95],
      ];
      clusters.forEach(([cx, cy, cz, r], cIdx) => {
        const mat = new THREE.MeshStandardMaterial({
          color: foliagePalette[(idx + cIdx) % foliagePalette.length],
          roughness: 0.84,
        });
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
        puff.position.set(cx, cy, cz);
        puff.scale.set(1.08, 0.88, 1.04);
        puff.castShadow = true;
        puff.receiveShadow = true;
        g.add(puff);
      });

      const s = 0.85 + (idx % 4) * 0.14;
      g.scale.setScalar(s);
      g.position.set(x, 0, z);
      this.scene.add(g);
    });

    // Natural weathered granite boulders framing outer corners
    const boulderClusters = [
      [-64, -12], [65, 28], [-44, 48], [46, 54], [-34, -64], [14, -68],
    ];
    boulderClusters.forEach(([bx, bz], i) => {
      for (let j = 0; j < 2; j++) {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95 + j * 0.55, 1), boulderMat);
        rock.position.set(bx + j * 1.4, 0.45 + j * 0.2, bz - j * 0.7);
        rock.rotation.set(i * 0.7, j * 1.3, 0.2);
        rock.scale.set(1.25, 0.72, 1.05);
        rock.castShadow = true;
        rock.receiveShadow = true;
        this.scene.add(rock);
      }
    });
  }

  setNightFactor(t) {
    for (const lamp of this.emissiveLamps) {
      lamp.mat.emissiveIntensity = lamp.dayIntensity + (lamp.nightIntensity - lamp.dayIntensity) * t;
    }
    if (this.portalLight) {
      this.portalLight.intensity = 48 + t * 52;
    }
  }

  refreshScoreboard() {
    if (!this.scoreboard) return;
    drawScoreboardCanvas(
      this.scoreboard.ctx,
      this.scoreboard.canvas.width,
      this.scoreboard.canvas.height,
      this.goalsScored,
      formatLapTime(this.bestLap)
    );
    this.scoreboard.texture.needsUpdate = true;
  }

  update(dt, time, carPos = null, onBoostTrigger = null) {
    for (const p of this.dynamicProps) {
      p.mesh.position.copy(p.body.position);
      p.mesh.quaternion.copy(p.body.quaternion);
    }

    for (let i = 0; i < this.triggers.length; i++) {
      const tr = this.triggers[i];
      const scale = 1 + Math.sin(time * 2.8 + i * 0.9) * 0.045;
      tr.ringMesh.scale.setScalar(scale);
    }

    // Gentle volumetric light pulse & rising golden motes at Museum entrance
    for (const shaft of this.portalShafts) {
      shaft.mat.opacity = shaft.baseOpacity * (0.9 + Math.sin(time * 1.8 + shaft.phase) * 0.12);
    }
    if (this.portalMotes && this.portalMotes.visible) {
      const attr = this.portalMotes.geometry.getAttribute('position');
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + dt * 0.48;
        let z = attr.getZ(i) + dt * 0.65;
        if (y > 7.2 || z > -29.5) {
          y = 0.6 + Math.random() * 1.2;
          z = -41.5 + Math.random() * 2.0;
        }
        attr.setY(i, y);
        attr.setZ(i, z);
      }
      attr.needsUpdate = true;
    }

    if (this.colorWheelGroup) {
      this.colorWheelGroup.rotation.y += dt * (this.reducedMotion ? 0.12 : 0.42);
    }

    for (const c of this.confetti) {
      if (c.life <= 0) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.mesh.visible = false;
        continue;
      }
      c.vel.y -= 13 * dt;
      c.mesh.position.addScaledVector(c.vel, dt);
      c.mesh.rotation.x += c.spin.x * dt;
      c.mesh.rotation.y += c.spin.y * dt;
      c.mesh.rotation.z += c.spin.z * dt;
      if (c.mesh.position.y < 0.06) {
        c.mesh.position.y = 0.06;
        c.vel.y *= -0.35;
        c.vel.x *= 0.8;
        c.vel.z *= 0.8;
      }
    }

    let knocked = 0;
    for (const pin of this.bowlingPins) {
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(pin.body.quaternion);
      if (up.y < 0.65 || pin.body.position.y < 0.45) knocked++;
    }
    if (knocked > this.bowlingReported && knocked >= 3) {
      this.bowlingReported = knocked;
      if (knocked >= 10) {
        this.spawnConfetti(42, 2.2, -19.5, 36);
        this.callbacks.onGoal?.('STRIKE! All 10 bowling pins knocked!');
      } else {
        this.callbacks.onToast?.(`Pins knocked: ${knocked} / 10`);
      }
    }

    if (this.goalCooldown > 0) this.goalCooldown -= dt;
    if (this.soccerRespawnTimer > 0) {
      this.soccerRespawnTimer -= dt;
      if (this.soccerRespawnTimer <= 0 && this.soccerBall) {
        this.soccerBall.body.position.set(45.5, 1.3, 18);
        this.soccerBall.body.velocity.set(0, 0, 0);
        this.soccerBall.body.angularVelocity.set(0, 0, 0);
        this.soccerBall.body.wakeUp();
      }
    }
    if (this.soccerBall && this.goalCooldown <= 0) {
      const bp = this.soccerBall.body.position;
      if (bp.x > 55.6 && bp.x < 59.5 && bp.z > 14.2 && bp.z < 21.8 && bp.y < 4.2) {
        this.goalCooldown = 4.0;
        this.soccerRespawnTimer = 2.4;
        this.goalsScored++;
        this.refreshScoreboard();
        this.spawnConfetti(56, 2.6, 18, 36);
        this.callbacks.onGoal?.(`GOAAAL! Studio Pitch total: ${this.goalsScored}`);
      }
    }

    if (!carPos) return;

    // Drive-into-the-light Museum Portal Sensor
    if (!this.museumEntered && Math.abs(carPos.x) < 4.2 && carPos.z < -38.4 && carPos.z > -46.0) {
      this.museumEntered = true;
      this.callbacks.onEnterMuseum?.();
      return;
    }

    for (const pad of this.boostPads) {
      if (pad.cooldown > 0) {
        pad.cooldown -= dt;
        continue;
      }
      if (
        Math.abs(carPos.x - pad.x) < pad.halfW &&
        Math.abs(carPos.z - pad.z) < pad.halfD &&
        carPos.y < 2.5
      ) {
        pad.cooldown = 0.85;
        onBoostTrigger?.(pad.dirX, pad.dirZ);
        this.callbacks.onBoostPad?.();
      }
    }

    if (this.hoopCooldown > 0) this.hoopCooldown -= dt;
    if (
      this.hoopCooldown <= 0 &&
      Math.abs(carPos.x - 33.5) < 1.8 &&
      Math.abs(carPos.z) < 3.2 &&
      carPos.y > 1.8 &&
      carPos.y < 7.2
    ) {
      this.hoopCooldown = 2.5;
      this.spawnConfetti(33.5, 4.2, 0, 34);
      this.callbacks.onGoal?.('HOOP CLEARED! Stunt bonus!');
    }

    if (this.paintCooldown > 0) this.paintCooldown -= dt;
    if (this.paintCooldown <= 0) {
      for (const pp of this.paintPads) {
        if (Math.hypot(carPos.x - pp.x, carPos.z - pp.z) < pp.radius) {
          this.paintCooldown = 1.4;
          this.spawnConfetti(pp.x, 1.4, pp.z, 26);
          this.callbacks.onPaintCar?.(pp.hex, pp.name);
          break;
        }
      }
    }

    if (this.lapActive) {
      this.lapTime += dt;
      this.callbacks.onLapUpdate?.({
        active: true,
        time: this.lapTime,
        gate: this.nextGateIdx,
        totalGates: this.trackGates.length,
        bestLap: this.bestLap,
      });
    }

    if (this.gateCooldown > 0) this.gateCooldown -= dt;
    if (this.gateCooldown <= 0) {
      const targetGate = this.trackGates[this.lapActive ? this.nextGateIdx : 0];
      if (targetGate && Math.hypot(carPos.x - targetGate.x, carPos.z - targetGate.z) < targetGate.radius) {
        this.gateCooldown = 0.7;
        if (!this.lapActive) {
          this.lapActive = true;
          this.lapTime = 0;
          this.nextGateIdx = 1;
          this.trackGates.forEach((g, idx) => {
            g.cleared = idx === 0;
            g.beaconMat.color.setHex(idx === 0 ? 0x4ade80 : 0xfaf6f0);
            g.beaconMat.emissive.setHex(idx === 0 ? 0x15803d : 0xfaf6f0);
          });
          this.callbacks.onCheckpoint?.(0);
          this.callbacks.onToast?.('Lap started! Follow the 5 gates counter-clockwise.');
        } else if (this.nextGateIdx === 0) {
          const finalTime = this.lapTime;
          this.lapActive = false;
          const isNewBest = !this.bestLap || finalTime < this.bestLap;
          if (isNewBest) this.saveBestLap(finalTime);
          this.spawnConfetti(42, 4.0, -31, 44);
          this.callbacks.onGoal?.(
            isNewBest
              ? `NEW BEST LAP: ${formatLapTime(finalTime)}!`
              : `Lap complete: ${formatLapTime(finalTime)}`
          );
          this.resetLapVisuals();
          this.callbacks.onLapUpdate?.({
            active: false,
            time: finalTime,
            gate: 0,
            totalGates: this.trackGates.length,
            bestLap: this.bestLap,
          });
        } else {
          targetGate.cleared = true;
          targetGate.beaconMat.color.setHex(0x4ade80);
          targetGate.beaconMat.emissive.setHex(0x15803d);
          this.callbacks.onCheckpoint?.(this.nextGateIdx);
          this.nextGateIdx = (this.nextGateIdx + 1) % this.trackGates.length;
        }
      }
    }
  }

  resetLapVisuals() {
    this.trackGates.forEach((g) => {
      g.cleared = false;
      g.beaconMat.color.setHex(g.isStart ? 0xffd166 : 0xfaf6f0);
      g.beaconMat.emissive.setHex(g.isStart ? 0xf59e0b : 0xfaf6f0);
    });
  }

  getActiveTrigger(carPos) {
    let best = null;
    let bestDist = Infinity;
    for (const tr of this.triggers) {
      const dx = carPos.x - tr.x;
      const dz = carPos.z - tr.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= tr.radius + 1.0 && dist < bestDist) {
        best = tr;
        bestDist = dist;
      }
    }
    return best;
  }

  rerackBowling() {
    for (const p of this.dynamicProps) {
      if (p.kind !== 'pin' && p.kind !== 'ball') continue;
      p.body.position.copy(p.homePos);
      p.body.quaternion.copy(p.homeQuat);
      p.body.velocity.set(0, 0, 0);
      p.body.angularVelocity.set(0, 0, 0);
      p.body.wakeUp();
    }
    this.bowlingReported = 0;
    this.callbacks.onToast?.('Bowling pins & ball re-racked!');
  }

  resetDynamicProps() {
    for (const p of this.dynamicProps) {
      p.body.position.copy(p.homePos);
      p.body.quaternion.copy(p.homeQuat);
      p.body.velocity.set(0, 0, 0);
      p.body.angularVelocity.set(0, 0, 0);
      p.body.wakeUp();
    }
    this.museumEntered = false;
    this.bowlingReported = 0;
    this.goalCooldown = 0;
    this.soccerRespawnTimer = 0;
    this.lapActive = false;
    this.lapTime = 0;
    this.nextGateIdx = 0;
    this.resetLapVisuals();
    this.callbacks.onLapUpdate?.({
      active: false,
      time: 0,
      gate: 0,
      totalGates: this.trackGates.length,
      bestLap: this.bestLap,
    });
  }
}
