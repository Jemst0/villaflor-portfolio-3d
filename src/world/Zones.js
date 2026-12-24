import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as CANNON from 'cannon-es';
import { FEATURED_ITEMS, PROFILE_DATA } from '../data/portfolio.js';
import { BUILDINGS, ROAD_LAYOUT, TRACK_GATES, WORLD_LIMIT } from './CampusMap.js';
import {
  createBannerTexture,
  createBoostPadTexture,
  createCheckeredTexture,
  createConcreteTexture,
  createCrateFaceTexture,
  createDominoFaceTexture,
  createLetterTexture,
  createLightShaftTexture,
  createMonitorTexture,
  createNetTexture,
  createPadTexture,
  createPlaqueTexture,
  createScoreboardTexture,
  createSoccerBallTexture,
  createTravertineTexture,
  createWallSignTexture,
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
 * Builds the entire interconnected Villaflor Studio 3D creative campus
 * synchronized to CampusMap.js and all 10 architectural concept references.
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
    this.cameraColliders = []; // THREE.Box3[] for chase camera collision pull-in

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
    this.sculptureGroup = null;

    // Museum light portal
    this.museumEntered = false;
    this.portalShafts = [];
    this.portalMotes = null;
    this.portalLight = null;

    // Instanced architecture, static material batching & proximity LOD detail groups
    this.mullionMatrices = [];
    this.mullionInstancedMesh = null;
    this.staticBatches = new Map();
    this.staticBatchMeshes = [];
    this.detailGroups = [];

    // 5-gate SE Racing Track state
    this.trackGates = [];
    this.lapActive = false;
    this.lapTime = 0;
    this.nextGateIdx = 0;
    this.gateCooldown = 0;
    this.bestLap = this.loadBestLap();

    this.confetti = [];
    this.buildSharedMaterials();
    this.buildConfettiPool();
  }

  buildSharedMaterials() {
    const travTex = createTravertineTexture();
    travTex.repeat.set(3, 2);
    const concTex = createConcreteTexture();
    concTex.repeat.set(2, 1);

    this.mats = {
      travertine: new THREE.MeshStandardMaterial({ map: travTex, roughness: 0.72, metalness: 0.04 }),
      travertineSingle: new THREE.MeshStandardMaterial({ map: createTravertineTexture(), roughness: 0.7, metalness: 0.04 }),
      concrete: new THREE.MeshStandardMaterial({ map: concTex, roughness: 0.78, metalness: 0.05 }),
      charcoal: new THREE.MeshStandardMaterial({ color: 0x25282b, roughness: 0.42, metalness: 0.65 }),
      darkSteel: new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.34, metalness: 0.76 }),
      teal: new THREE.MeshStandardMaterial({ color: 0x1f5a56, roughness: 0.42, metalness: 0.25 }),
      tealGloss: new THREE.MeshPhysicalMaterial({ color: 0x215f5b, roughness: 0.26, clearcoat: 0.6 }),
      brass: new THREE.MeshStandardMaterial({ color: 0xc9a96e, roughness: 0.3, metalness: 0.78 }),
      timber: new THREE.MeshStandardMaterial({ color: 0xb99268, roughness: 0.7, metalness: 0.05 }),
      galleryWhite: new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.62, metalness: 0.02 }),
      aluminum: new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.3, metalness: 0.8 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0x1d2e3d,
        roughness: 0.06,
        metalness: 0.2,
        transparent: true,
        opacity: 0.34,
        clearcoat: 1.0,
      }),
      warmGlow: new THREE.MeshStandardMaterial({
        color: 0xfff3d8,
        emissive: 0xf5ce98,
        emissiveIntensity: 0.58,
        roughness: 0.85,
      }),
    };
    this.staticBatchMaterials = new Set([
      this.mats.travertine,
      this.mats.travertineSingle,
      this.mats.concrete,
      this.mats.charcoal,
      this.mats.teal,
      this.mats.timber,
      this.mats.darkSteel,
      this.mats.galleryWhite,
      this.mats.brass,
      this.mats.aluminum,
      this.mats.warmGlow,
    ]);
    this.emissiveLamps.push({ mat: this.mats.warmGlow, dayIntensity: 0.58, nightIntensity: 1.55 });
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
    this.buildArrivalGatewayAndContact();
    this.buildCentralPlazaRoundabout();
    onProgress?.(38, 'Erecting Museum of Design…');

    await this.buildMuseumOfDesign();
    onProgress?.(60, 'Constructing Creative Lab & Impact Pavilion…');

    await this.buildCreativeLab();
    await this.buildImpactPavilion();
    onProgress?.(78, 'Preparing Playground & Racing Track…');

    this.buildPlayground();
    this.buildRacingTrack();
    this.finalizeInstancedArchitecture();
    onProgress?.(92, 'Calibrating architectural lighting & triggers…');
  }

  normalizeGeoForMerge(geometry, matrix = null) {
    if (!geometry) return null;
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    const pos = g.getAttribute('position');
    if (!pos) {
      g.dispose();
      return null;
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    g.clearGroups();
    return g;
  }

  addToStaticBatch(geometry, material, matrix = null, { castShadow = true, receiveShadow = true } = {}) {
    const key = `${material.uuid}:${castShadow ? 1 : 0}`;
    let bucket = this.staticBatches.get(key);
    if (!bucket) {
      bucket = { material, castShadow, receiveShadow: false, geos: [] };
      this.staticBatches.set(key, bucket);
    }
    const norm = this.normalizeGeoForMerge(geometry, matrix);
    if (norm) {
      bucket.geos.push(norm);
      if (receiveShadow) bucket.receiveShadow = true;
    }
  }

  batchMeshByMaterial(group) {
    group.updateMatrixWorld(true);
    const invRoot = group.matrixWorld.clone().invert();
    const clickableSet = new Set(this.clickables);
    const buckets = new Map();

    group.traverse((child) => {
      if (!child.isMesh || child.isInstancedMesh) return;
      if (Array.isArray(child.material) || !child.material || !child.geometry) return;
      if (clickableSet.has(child)) return;

      let bucket = buckets.get(child.material);
      if (!bucket) {
        bucket = { material: child.material, meshes: [], castShadow: false, receiveShadow: false };
        buckets.set(child.material, bucket);
      }
      bucket.meshes.push(child);
      if (child.castShadow) bucket.castShadow = true;
      if (child.receiveShadow) bucket.receiveShadow = true;
    });

    const relMatrix = new THREE.Matrix4();
    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const geos = [];
      for (const m of bucket.meshes) {
        relMatrix.multiplyMatrices(invRoot, m.matrixWorld);
        const norm = this.normalizeGeoForMerge(m.geometry, relMatrix);
        if (norm) geos.push(norm);
      }
      if (geos.length < 2) {
        geos.forEach((g) => g.dispose());
        continue;
      }
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;

      const mergedMesh = new THREE.Mesh(merged, bucket.material);
      mergedMesh.castShadow = bucket.castShadow;
      mergedMesh.receiveShadow = bucket.receiveShadow;
      for (const m of bucket.meshes) {
        if (m.parent) m.parent.remove(m);
      }
      group.add(mergedMesh);
    }

    // Prune empty intermediate groups left behind after batching
    const prune = (node) => {
      for (let i = node.children.length - 1; i >= 0; i--) {
        const ch = node.children[i];
        prune(ch);
        if (!ch.isMesh && !ch.isInstancedMesh && !ch.isLight && !ch.isPoints && ch.children.length === 0) {
          node.remove(ch);
        }
      }
    };
    prune(group);
  }

  createDoublePlaneGeo(w, h, zOffset) {
    const front = new THREE.PlaneGeometry(w, h);
    front.translate(0, 0, zOffset);
    const back = new THREE.PlaneGeometry(w, h);
    back.rotateY(Math.PI);
    back.translate(0, 0, -zOffset);
    const g1 = this.normalizeGeoForMerge(front);
    const g2 = this.normalizeGeoForMerge(back);
    front.dispose();
    back.dispose();
    const merged = mergeGeometries([g1, g2], false);
    g1.dispose();
    g2.dispose();
    return merged;
  }

  addMullionInstance(x, y, z, sx, sy, sz, rotY = 0) {
    const matrix = new THREE.Matrix4();
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
    matrix.compose(new THREE.Vector3(x, y, z), quat, new THREE.Vector3(sx, sy, sz));
    this.mullionMatrices.push(matrix);
  }

  finalizeInstancedArchitecture() {
    if (this.mullionMatrices.length > 0) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const inst = new THREE.InstancedMesh(geo, this.mats.darkSteel, this.mullionMatrices.length);
      for (let i = 0; i < this.mullionMatrices.length; i++) {
        inst.setMatrixAt(i, this.mullionMatrices[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      this.scene.add(inst);
      this.mullionInstancedMesh = inst;
    }

    for (const bucket of this.staticBatches.values()) {
      if (bucket.geos.length === 0) continue;
      const merged = bucket.geos.length === 1
        ? bucket.geos[0]
        : mergeGeometries(bucket.geos, false);
      if (bucket.geos.length > 1) {
        bucket.geos.forEach((g) => g.dispose());
      }
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, bucket.material);
      mesh.castShadow = bucket.castShadow;
      mesh.receiveShadow = bucket.receiveShadow;
      this.scene.add(mesh);
      this.staticBatchMeshes.push(mesh);
    }
    this.staticBatches.clear();
  }

  addStaticBox(w, h, d, x, y, z, mat, rotX = 0, rotY = 0, rotZ = 0, { rounded = false, cameraBlock = false, collide = true, castShadow = true, batch = true } = {}) {
    const geo = rounded
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(0.08, Math.min(w, h, d) * 0.14))
      : new THREE.BoxGeometry(w, h, d);

    let mesh = null;
    if (batch && !Array.isArray(mat) && this.staticBatchMaterials.has(mat)) {
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ));
      const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), quat, new THREE.Vector3(1, 1, 1));
      this.addToStaticBatch(geo, mat, matrix, { castShadow, receiveShadow: true });
      geo.dispose();
    } else {
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rotX, rotY, rotZ);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }

    let body = null;
    if (collide) {
      body = new CANNON.Body({ mass: 0, material: this.physicsWorld.defaultMaterial });
      body.addShape(new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2)));
      body.position.set(x, y, z);
      body.quaternion.setFromEuler(rotX, rotY, rotZ);
      this.physicsWorld.world.addBody(body);
    }

    if (cameraBlock) {
      const box = new THREE.Box3(
        new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
        new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2)
      );
      this.cameraColliders.push(box);
    }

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

  addTrigger({ id, x, z, radius = 3.2, label, badge = 'OPEN', hint = 'Press E or click', accent = '#2b7a74', actionType, payload }) {
    const padMat = new THREE.MeshBasicMaterial({
      map: createPadTexture(badge, accent),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const padMesh = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.85, 32), padMat);
    padMesh.rotation.x = -Math.PI / 2;
    padMesh.position.set(x, 0.045, z);
    this.scene.add(padMesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: accent,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(radius * 0.82, radius * 0.9, 32), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.set(x, 0.055, z);
    this.scene.add(ringMesh);

    this.triggers.push({
      id, x, z, radius, label, badge, hint, actionType, payload, padMesh, ringMesh,
    });
  }

  addBoostPad({ x, z, dirX, dirZ, width = 3.8, length = 4.6 }) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshBasicMaterial({
        map: createBoostPadTexture(),
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = Math.atan2(-dirX, -dirZ);
    mesh.position.set(x, 0.05, z);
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
    const colors = [0x1f5a56, 0x5eead4, 0xd9a760, 0xf4f2ed, 0xc86442, 0x2454b5];
    const geo = new THREE.PlaneGeometry(0.28, 0.16);
    for (let i = 0; i < 60; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.confetti.push({ mesh, vel: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0 });
    }
  }

  spawnConfetti(x, y, z, count = 30) {
    if (this.reducedMotion) return;
    let spawned = 0;
    for (const c of this.confetti) {
      if (c.life > 0) continue;
      c.life = 1.15 + Math.random() * 0.55;
      c.mesh.visible = true;
      c.mesh.position.set(x + (Math.random() - 0.5) * 1.4, y + Math.random() * 0.5, z + (Math.random() - 0.5) * 1.4);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 4.8;
      c.vel.set(Math.cos(a) * spd, 5.2 + Math.random() * 5.0, Math.sin(a) * spd);
      c.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
      spawned++;
      if (spawned >= count) break;
    }
  }

  buildBoundaryCurbs() {
    const h = 1.15;
    const t = 1.6;
    const w = WORLD_LIMIT.maxX - WORLD_LIMIT.minX + 6;
    const d = WORLD_LIMIT.maxZ - WORLD_LIMIT.minZ + 6;
    const midX = (WORLD_LIMIT.maxX + WORLD_LIMIT.minX) / 2;
    const midZ = (WORLD_LIMIT.maxZ + WORLD_LIMIT.minZ) / 2;
    this.addStaticBox(w, h, t, midX, h / 2, WORLD_LIMIT.minZ - 2, this.mats.travertine, 0, 0, 0, { castShadow: false });
    this.addStaticBox(w, h, t, midX, h / 2, WORLD_LIMIT.maxZ + 2, this.mats.travertine, 0, 0, 0, { castShadow: false });
    this.addStaticBox(t, h, d, WORLD_LIMIT.minX - 2, h / 2, midZ, this.mats.travertine, 0, 0, 0, { castShadow: false });
    this.addStaticBox(t, h, d, WORLD_LIMIT.maxX + 2, h / 2, midZ, this.mats.travertine, 0, 0, 0, { castShadow: false });
  }

  /**
   * South Center: Arrival / Spawn Gateway + discrete Contact & About visitor steles.
   */
  buildArrivalGatewayAndContact() {
    // Low monumental limestone gateway piers flanking the Arrival Plaza (10_campus_masterplan.png)
    const capLampGeo = new THREE.BoxGeometry(0.95, 0.25, 0.95);
    [-12.5, 12.5].forEach((gx) => {
      this.addStaticBox(10.5, 2.2, 1.4, gx, 1.1, 58.2, this.mats.travertineSingle, 0, 0, 0, { rounded: true });
      this.addStaticBox(1.8, 3.1, 1.8, gx < 0 ? -7.2 : 7.2, 1.55, 58.2, this.mats.travertineSingle, 0, 0, 0, { rounded: true });
      const lampMat4 = new THREE.Matrix4().makeTranslation(gx < 0 ? -7.2 : 7.2, 3.18, 58.2);
      this.addToStaticBatch(capLampGeo, this.mats.warmGlow, lampMat4, { castShadow: false, receiveShadow: false });
    });
    capLampGeo.dispose();

    // Subtle limestone entry welcome signage on west pier
    const gateSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.8, 1.4),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([
          { text: 'VILLAFLOR STUDIO', size: 54, weight: 700 },
          { text: 'CREATIVE CAMPUS', small: true, size: 28, weight: 600 },
        ], '#25282b', 512, 140, 'center'),
        transparent: true,
      })
    );
    gateSign.position.set(-12.5, 1.25, 57.45);
    gateSign.rotation.y = Math.PI;
    this.scene.add(gateSign);

    // Contact & Bio visitor steles cleanly flanking the Central Boulevard at z = 36
    const steles = [
      { id: 'contact-email', x: -10.8, z: 36, badge: 'CONTACT', label: 'Contact & Email', hint: PROFILE_DATA.email, type: 'contact', accent: '#2b7a74' },
      { id: 'contact-about', x: 10.8, z: 36, badge: 'ABOUT', label: 'About James G. Villaflor', hint: 'Bio, leadership & awards', type: 'about', accent: '#c9a96e' },
    ];
    steles.forEach((s) => {
      const tex = createPlaqueTexture({
        eyebrow: s.badge,
        title: s.label,
        subtitle: s.hint,
        bg: '#202326',
        fg: '#f4f2ed',
        accent: s.accent,
        width: 480,
        height: 220,
      });
      const board = this.addStaticBox(
        3.2, 1.8, 0.4, s.x, 1.3, s.z,
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42 }),
        0, s.x < 0 ? 0.36 : -0.36, 0,
        { rounded: true }
      );
      board.mesh.userData = { action: { type: s.type } };
      this.clickables.push(board.mesh);

      this.addTrigger({
        id: s.id,
        x: s.x < 0 ? -7.2 : 7.2,
        z: s.z,
        radius: 2.6,
        label: s.label,
        badge: s.badge,
        hint: 'Press E or click',
        accent: s.accent,
        actionType: s.type,
      });
    });
  }

  /**
   * Central Plaza Roundabout island at (0, -8) with circular curb collider & wayfinding totem.
   */
  buildCentralPlazaRoundabout() {
    const rb = ROAD_LAYOUT.roundabout;

    // Raised stone curb cylinder (visual + solid physics collider so cars follow roundabout smoothly)
    const curbMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.innerRadius, rb.innerRadius + 0.25, 0.48, 36),
      this.mats.concrete
    );
    curbMesh.position.set(rb.x, 0.24, rb.z);
    curbMesh.receiveShadow = true;
    curbMesh.castShadow = true;
    this.scene.add(curbMesh);

    const grassCap = new THREE.Mesh(
      new THREE.CylinderGeometry(rb.innerRadius - 0.85, rb.innerRadius - 0.85, 0.52, 32),
      new THREE.MeshStandardMaterial({ color: 0x4e6849, roughness: 0.9 })
    );
    grassCap.position.set(rb.x, 0.26, rb.z);
    grassCap.receiveShadow = true;
    this.scene.add(grassCap);

    const rbBody = new CANNON.Body({ mass: 0, material: this.physicsWorld.defaultMaterial });
    rbBody.addShape(new CANNON.Cylinder(rb.innerRadius - 0.15, rb.innerRadius - 0.15, 1.4, 18));
    rbBody.position.set(rb.x, 0.7, rb.z);
    this.physicsWorld.world.addBody(rbBody);

    // Sculptural central limestone plinth & wayfinding monogram ring
    const plinthGeo = new THREE.CylinderGeometry(1.15, 1.35, 1.1, 20);
    this.addToStaticBatch(plinthGeo, this.mats.travertineSingle, new THREE.Matrix4().makeTranslation(rb.x, 0.9, rb.z), { castShadow: true, receiveShadow: true });
    plinthGeo.dispose();

    const signTex = createPlaqueTexture({
      eyebrow: 'CENTRAL PLAZA',
      title: 'VILLAFLOR STUDIO',
      subtitle: '↑ MUSEUM • ← LAB • → IMPACT',
      bg: '#202326',
      fg: '#f4f2ed',
      accent: '#2b7a74',
      width: 512,
      height: 180,
    });
    const signBoard = new THREE.Mesh(
      new RoundedBoxGeometry(3.8, 1.25, 0.22, 2, 0.04),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.42 })
    );
    signBoard.position.set(rb.x, 2.25, rb.z);
    signBoard.castShadow = true;
    this.scene.add(signBoard);
  }

  /**
   * North Center — Monumental Museum of Design (01_environment.png, 02_museum.png, 04_ui.png).
   * Features warm travertine massing, cantilevered concrete canopy, glass curtain wall,
   * authentic featured artworks inside the open gallery hall, organic white ribbon sculpture,
   * and the radiant drive-in Light Portal navigating to ./gallery.html.
   */
  async buildMuseumOfDesign() {
    const b = BUILDINGS.museum;
    const baseZ = b.z; // -39.5

    // Solid side gallery wings (open central hall x: -6.2..+6.2)
    this.addStaticBox(17.8, 8.2, b.d, -15.1, 4.1, baseZ, this.mats.travertine, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(17.8, 8.2, b.d, 15.1, 4.1, baseZ, this.mats.travertine, 0, 0, 0, { cameraBlock: true });
    // Solid back gallery wall
    this.addStaticBox(b.w, 8.2, 1.6, 0, 4.1, baseZ - b.d / 2 + 0.8, this.mats.travertine, 0, 0, 0, { cameraBlock: true });

    // Sculpted travertine front pier framing "Museum of Design" signage (04_ui.png)
    this.addStaticBox(7.2, 8.4, 2.2, -9.8, 4.2, -30.0, this.mats.travertineSingle, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(7.2, 8.4, 2.2, 9.8, 4.2, -30.0, this.mats.travertineSingle, 0, 0, 0, { cameraBlock: true });

    // Crisp wall-mounted architectural signage: "Museum of Design" & "VILLAFLOR STUDIO"
    const museumSign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.4, 2.8),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([
          { text: 'Museum', size: 78, weight: 600 },
          { text: 'of Design', size: 72, weight: 600 },
        ], '#202225', 512, 224, 'left'),
        transparent: true,
      })
    );
    museumSign.position.set(-9.65, 5.2, -28.86);
    this.scene.add(museumSign);

    const studioSign = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 2.2),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([
          { text: 'VILLAFLOR', size: 58, weight: 700 },
          { text: 'STUDIO', size: 52, weight: 600 },
        ], '#202225', 512, 200, 'right'),
        transparent: true,
      })
    );
    studioSign.position.set(9.65, 5.2, -28.86);
    this.scene.add(studioSign);

    // Cantilevered architectural concrete roof slab + charcoal fascia band (01_environment.png, 04_ui.png)
    this.addStaticBox(50.8, 1.15, 22.0, 0, 8.78, baseZ + 1.2, this.mats.concrete, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(51.2, 0.72, 22.4, 0, 9.48, baseZ + 1.2, this.mats.charcoal, 0, 0, 0, { castShadow: false });
    // Raised central clerestory skylight crown
    this.addStaticBox(22, 1.5, 13, 0, 10.35, baseZ - 1.2, this.mats.concrete, 0, 0, 0);
    const skylight = new THREE.Mesh(
      new THREE.BoxGeometry(19.6, 0.2, 10.2),
      new THREE.MeshStandardMaterial({
        color: 0xfff6dc,
        emissive: 0xf5ce98,
        emissiveIntensity: 0.78,
        roughness: 0.2,
      })
    );
    skylight.position.set(0, 11.15, baseZ - 1.2);
    this.scene.add(skylight);

    // Warm glazed front windows on left & right wings
    const wingGlowGeo = new THREE.PlaneGeometry(9.6, 5.4);
    [-18.6, 18.6].forEach((wx) => {
      this.addToStaticBatch(wingGlowGeo, this.mats.warmGlow, new THREE.Matrix4().makeTranslation(wx, 4.0, -30.44), { castShadow: false, receiveShadow: false });

      const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(9.8, 5.8), this.mats.glass);
      glassPane.position.set(wx, 4.0, -30.36);
      this.scene.add(glassPane);

      for (let m = -2; m <= 2; m++) {
        this.addMullionInstance(wx + m * 2.2, 4.0, -30.32, 0.14, 6.0, 0.2);
      }
      this.addMullionInstance(wx, 4.6, -30.32, 10.0, 0.14, 0.22);
    });
    wingGlowGeo.dispose();

    // Vertical charcoal-framed steel mullions framing the open central glazed atrium
    [-6.2, -3.9, 3.9, 6.2].forEach((mx) => {
      this.addMullionInstance(mx, 4.1, -30.3, 0.18, 8.2, 0.24);
    });
    this.addMullionInstance(0, 7.6, -30.3, 12.8, 0.36, 0.42);

    // Gentle drivable limestone entrance ramp
    this.addStaticBox(10.6, 0.28, 6.4, 0, 0.08, -28.5, this.mats.travertineSingle, 0.055, 0, 0, { castShadow: false });

    // Raised limestone planter boxes flanking the Museum entrance (01_environment.png, 04_ui.png)
    [-12.5, 12.5].forEach((px) => {
      this.addStaticBox(7.2, 0.85, 2.2, px, 0.425, -28.0, this.mats.concrete, 0, 0, 0, { rounded: true });
    });

    // Vertical teal-and-cream campus banners flanking the left forecourt (04_ui.png)
    const bannerTex = createBannerTexture();
    const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTex, side: THREE.DoubleSide, roughness: 0.72 });
    const bannerPoleGeo = new THREE.CylinderGeometry(0.06, 0.08, 6.8, 8);
    [-14.6, -18.2].forEach((bx) => {
      this.addToStaticBatch(bannerPoleGeo, this.mats.darkSteel, new THREE.Matrix4().makeTranslation(bx, 3.4, -24.2), { castShadow: true, receiveShadow: true });
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 3.8), bannerMat);
      banner.position.set(bx + 0.72, 4.7, -24.2);
      banner.castShadow = true;
      this.scene.add(banner);
    });
    bannerPoleGeo.dispose();

    // Interior Museum Gallery walls with 4 authentic featured portfolio works (02_museum.png)
    const interiorSamples = FEATURED_ITEMS.slice(0, 4);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.4 });
    const matteMat = new THREE.MeshStandardMaterial({ color: 0xf4f2ed, roughness: 0.85 });
    const artFrameGeo = new THREE.BoxGeometry(2.5, 3.2, 0.14);
    const artMatteGeo = new THREE.PlaneGeometry(2.26, 2.96);
    const artLocalMat4 = new THREE.Matrix4();
    const artWorldMat4 = new THREE.Matrix4();
    for (let i = 0; i < interiorSamples.length; i++) {
      const item = interiorSamples[i];
      const tex = await loadArtworkTexture(item.thumb, item.title, item.accentColor || '#2b7a74');
      const isLeft = i < 2;
      const wallX = isLeft ? -6.1 : 6.1;
      const wallZ = i % 2 === 0 ? -34.2 : -39.0;
      const rotY = isLeft ? Math.PI / 2 : -Math.PI / 2;

      const artQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0));
      const groupMat4 = new THREE.Matrix4().compose(new THREE.Vector3(wallX, 3.8, wallZ), artQuat, new THREE.Vector3(1, 1, 1));
      this.addToStaticBatch(artFrameGeo, frameMat, groupMat4, { castShadow: false, receiveShadow: true });
      artLocalMat4.makeTranslation(0, 0, 0.075);
      artWorldMat4.multiplyMatrices(groupMat4, artLocalMat4);
      this.addToStaticBatch(artMatteGeo, matteMat, artWorldMat4, { castShadow: false, receiveShadow: true });

      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(1.9, 2.5),
        new THREE.MeshBasicMaterial({ map: tex })
      );
      artLocalMat4.makeTranslation(0, 0, 0.085);
      artWorldMat4.multiplyMatrices(groupMat4, artLocalMat4);
      art.applyMatrix4(artWorldMat4);
      art.userData = { action: { type: 'project', payload: item.id } };
      this.clickables.push(art);
      this.scene.add(art);
    }
    artFrameGeo.dispose();
    artMatteGeo.dispose();

    // Minimalist sculptural white organic torus ribbon peeking through the glass (04_ui.png)
    const sculpture = new THREE.Mesh(
      new THREE.TorusKnotGeometry(1.15, 0.28, 48, 8, 2, 1),
      this.mats.galleryWhite
    );
    sculpture.position.set(2.8, 2.15, -35.8);
    sculpture.scale.set(0.9, 1.25, 0.55);
    sculpture.castShadow = true;
    this.sculptureGroup = sculpture;
    this.scene.add(sculpture);

    // Non-collidable Museum interior & soffit architectural accents (02_museum.png)
    const museumDetailGroup = new THREE.Group();
    const dummy = new THREE.Object3D();

    // 5 recessed warm soffit downlight discs beneath cantilevered front entrance overhang (no extra PointLights)
    const soffitXs = [-4.8, -2.4, 0, 2.4, 4.8];
    const soffitBezelInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.05, 16),
      this.mats.darkSteel,
      soffitXs.length
    );
    const soffitDiscInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.06, 16),
      this.mats.warmGlow,
      soffitXs.length
    );
    soffitXs.forEach((sx, i) => {
      dummy.position.set(sx, 8.18, -29.2);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      soffitBezelInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(sx, 8.17, -29.2);
      dummy.updateMatrix();
      soffitDiscInst.setMatrixAt(i, dummy.matrix);
    });
    soffitBezelInst.instanceMatrix.needsUpdate = true;
    soffitDiscInst.instanceMatrix.needsUpdate = true;
    museumDetailGroup.add(soffitBezelInst, soffitDiscInst);

    // Sleek charcoal overhead track-light rails lining left & right walls of the open central gallery hall
    const railGeo = new THREE.BoxGeometry(0.1, 0.09, 13.0);
    const hangerGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6);
    const spotPositions = [];
    [-5.4, 5.4].forEach((rx) => {
      const rail = new THREE.Mesh(railGeo, this.mats.darkSteel);
      rail.position.set(rx, 7.3, -38.0);
      museumDetailGroup.add(rail);
      [-32.4, -38.0, -43.6].forEach((hz) => {
        const hanger = new THREE.Mesh(hangerGeo, this.mats.darkSteel);
        hanger.position.set(rx, 7.75, hz);
        museumDetailGroup.add(hanger);
      });
      const aimX = rx < 0 ? -0.5 : 0.5;
      [-33.6, -36.4, -39.2, -42.0].forEach((sz) => {
        spotPositions.push({ x: rx, z: sz, aimX });
      });
    });
    const spotCanInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.075, 0.095, 0.28, 10),
      this.mats.charcoal,
      spotPositions.length
    );
    const spotLensInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.068, 0.068, 0.03, 10),
      this.mats.warmGlow,
      spotPositions.length
    );
    spotPositions.forEach((sp, i) => {
      dummy.position.set(sp.x, 7.12, sp.z);
      dummy.rotation.set(0, 0, sp.aimX);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      spotCanInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(sp.x + Math.sin(sp.aimX) * 0.13, 7.12 - Math.cos(sp.aimX) * 0.13, sp.z);
      dummy.updateMatrix();
      spotLensInst.setMatrixAt(i, dummy.matrix);
    });
    spotCanInst.instanceMatrix.needsUpdate = true;
    spotLensInst.instanceMatrix.needsUpdate = true;
    museumDetailGroup.add(spotCanInst, spotLensInst);

    // Refined upholstered gallery bench with slim charcoal steel legs tucked on the left side of the atrium
    const galleryBench = new THREE.Group();
    galleryBench.position.set(-4.2, 0, -34.2);
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0xa69b8d, roughness: 0.86, metalness: 0.02 });
    const benchCushion = new THREE.Mesh(new RoundedBoxGeometry(0.84, 0.16, 2.6, 2, 0.05), cushionMat);
    benchCushion.position.y = 0.44;
    galleryBench.add(benchCushion);
    const frameBeamGeo = new THREE.BoxGeometry(0.06, 0.06, 2.48);
    [-0.36, 0.36].forEach((fx) => {
      const topRail = new THREE.Mesh(frameBeamGeo, this.mats.charcoal);
      topRail.position.set(fx, 0.34, 0);
      galleryBench.add(topRail);
      const botRail = new THREE.Mesh(frameBeamGeo, this.mats.charcoal);
      botRail.position.set(fx, 0.05, 0);
      galleryBench.add(botRail);
    });
    const crossGeo = new THREE.BoxGeometry(0.76, 0.06, 0.06);
    const legGeo = new THREE.BoxGeometry(0.06, 0.36, 0.06);
    [-1.21, 1.21].forEach((fz) => {
      const botCross = new THREE.Mesh(crossGeo, this.mats.charcoal);
      botCross.position.set(0, 0.05, fz);
      galleryBench.add(botCross);
      [-0.36, 0.36].forEach((fx) => {
        const leg = new THREE.Mesh(legGeo, this.mats.charcoal);
        leg.position.set(fx, 0.18, fz);
        galleryBench.add(leg);
      });
    });
    museumDetailGroup.add(galleryBench);

    this.batchMeshByMaterial(museumDetailGroup);
    this.scene.add(museumDetailGroup);
    this.detailGroups.push({ group: museumDetailGroup, x: 0, z: -36, radius: 78 });

    // ===== RADIANT DRIVE-IN LIGHT PORTAL =====
    const portalCore = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 7.6),
      new THREE.MeshBasicMaterial({ color: 0xfff8e6 })
    );
    portalCore.position.set(0, 3.8, -46.8);
    portalCore.userData = { action: { type: 'museum' } };
    this.scene.add(portalCore);
    this.clickables.push(portalCore);

    const floorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(10.8, 15.0),
      new THREE.MeshBasicMaterial({
        color: 0xffecc0,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.set(0, 0.22, -37.2);
    this.scene.add(floorGlow);

    const shaftTex = createLightShaftTexture();
    const shaftSpecs = [
      { w: 10.6, h: 14, x: 0, y: 2.3, z: -31.8, rx: -Math.PI * 0.42, ry: 0, op: 0.36 },
      { w: 7.4, h: 11.5, x: -2.4, y: 2.6, z: -32.4, rx: -Math.PI * 0.38, ry: -0.16, op: 0.22 },
      { w: 7.4, h: 11.5, x: 2.4, y: 2.6, z: -32.4, rx: -Math.PI * 0.38, ry: 0.16, op: 0.22 },
    ];
    shaftSpecs.forEach((sc, idx) => {
      const mat = new THREE.MeshBasicMaterial({
        map: shaftTex,
        transparent: true,
        opacity: sc.op,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(sc.w, sc.h), mat);
      plane.position.set(sc.x, sc.y, sc.z);
      plane.rotation.set(sc.rx, sc.ry, 0);
      this.scene.add(plane);
      this.portalShafts.push({ mat, baseOpacity: sc.op, phase: idx * 1.1 });
    });

    this.portalLight = new THREE.PointLight(0xffe1a8, 42, 30, 1.65);
    this.portalLight.position.set(0, 4.4, -36.5);
    this.scene.add(this.portalLight);

    // Floating soft radial golden dust motes rising out of the museum entrance
    const moteCanvas = document.createElement('canvas');
    moteCanvas.width = 32;
    moteCanvas.height = 32;
    const mctx = moteCanvas.getContext('2d');
    const mg = mctx.createRadialGradient(16, 16, 1, 16, 16, 16);
    mg.addColorStop(0, 'rgba(255, 245, 214, 0.95)');
    mg.addColorStop(0.5, 'rgba(245, 206, 152, 0.45)');
    mg.addColorStop(1, 'rgba(245, 206, 152, 0)');
    mctx.fillStyle = mg;
    mctx.fillRect(0, 0, 32, 32);

    const moteCount = 26;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 9.0;
      motePos[i * 3 + 1] = 0.6 + Math.random() * 5.8;
      motePos[i * 3 + 2] = -39.0 + Math.random() * 11.0;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.portalMotes = new THREE.Points(
      moteGeo,
      new THREE.PointsMaterial({
        map: new THREE.CanvasTexture(moteCanvas),
        color: 0xffebb8,
        size: 0.65,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.portalMotes.visible = !this.reducedMotion;
    this.scene.add(this.portalMotes);

    // Floor trigger right outside the glass curtain wall
    this.addTrigger({
      id: 'museum-portal',
      x: 0,
      z: -24.8,
      radius: 3.6,
      label: 'Enter Museum',
      badge: 'MUSEUM',
      hint: 'Drive straight into the light — or press E',
      accent: '#1f5a56',
      actionType: 'museum',
    });
  }

  /**
   * Northwest — Creative Lab studio pavilion (05_creative_lab.png)
   * plus outdoor courtyard paint swatch pads, spinning color wheel & mood switch.
   */
  async buildCreativeLab() {
    const b = BUILDINGS.lab; // x: -44, z: -35.5, w: 24, d: 16.5

    // Main architectural pavilion shell
    this.addStaticBox(b.w, 6.2, 1.4, b.x, 3.1, b.z - b.d / 2 + 0.7, this.mats.travertine, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(1.4, 6.2, b.d, b.x - b.w / 2 + 0.7, 3.1, b.z, this.mats.travertine, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(1.4, 6.2, b.d, b.x + b.w / 2 - 0.7, 3.1, b.z, this.mats.travertine, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(b.w + 1.8, 0.9, b.d + 2.4, b.x, 6.65, b.z + 0.4, this.mats.concrete, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(b.w + 2.0, 0.42, b.d + 2.6, b.x, 7.25, b.z + 0.4, this.mats.charcoal, 0, 0, 0, { castShadow: false });

    // Front glass curtain wall with warm lit studio backdrop
    const labGlowGeo = new THREE.PlaneGeometry(b.w - 3.6, 5.2);
    this.addToStaticBatch(labGlowGeo, this.mats.warmGlow, new THREE.Matrix4().makeTranslation(b.x, 3.0, b.z - b.d / 2 + 1.55), { castShadow: false, receiveShadow: false });
    labGlowGeo.dispose();

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(b.w - 3.2, 5.6), this.mats.glass);
    glass.position.set(b.x, 3.0, b.z + b.d / 2 - 0.25);
    this.scene.add(glass);

    for (let m = -3; m <= 3; m++) {
      this.addMullionInstance(b.x + m * 3.1, 3.1, b.z + b.d / 2 - 0.22, 0.16, 6.2, 0.22);
    }

    // Lab signage mounted cleanly on the concrete fascia (zero charcoal-band clipping)
    const labSign = new THREE.Mesh(
      new THREE.PlaneGeometry(8.8, 1.35),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([
          { text: 'CREATIVE LAB', size: 68, weight: 700 },
        ], '#1f2326', 640, 112, 'center'),
        transparent: true,
      })
    );
    labSign.position.set(b.x, 6.62, b.z + b.d / 2 + 1.66);
    this.scene.add(labSign);

    // Modular interior workstations & monitors (05_creative_lab.png)
    const monTex1 = createMonitorTexture('timeline');
    const monTex2 = createMonitorTexture('model');
    const deskTopGeo = new THREE.BoxGeometry(4.2, 0.16, 1.8);
    const deskLegGeo = new THREE.BoxGeometry(3.8, 1.35, 1.4);
    [-6.2, 0, 6.2].forEach((dx, i) => {
      const deskX = b.x + dx;
      const deskZ = b.z + 1.0;
      this.addToStaticBatch(deskTopGeo, this.mats.timber, new THREE.Matrix4().makeTranslation(deskX, 1.4, deskZ), { castShadow: false, receiveShadow: true });
      this.addToStaticBatch(deskLegGeo, this.mats.teal, new THREE.Matrix4().makeTranslation(deskX, 0.68, deskZ), { castShadow: false, receiveShadow: true });
      const monitor = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 1.05, 0.08),
        new THREE.MeshBasicMaterial({ map: i % 2 === 0 ? monTex1 : monTex2 })
      );
      monitor.position.set(deskX, 2.15, deskZ - 0.25);
      this.scene.add(monitor);
    });
    deskTopGeo.dispose();
    deskLegGeo.dispose();

    // Non-collidable Creative Lab interior furnishings (05_creative_lab.png)
    const labDetailGroup = new THREE.Group();
    const chairSeatGeo = new RoundedBoxGeometry(0.62, 0.1, 0.58, 2, 0.03);
    const chairBackGeo = new RoundedBoxGeometry(0.58, 0.62, 0.09, 2, 0.03);
    const chairStemGeo = new THREE.CylinderGeometry(0.05, 0.06, 0.48, 8);
    const chairBaseGeo = new THREE.CylinderGeometry(0.36, 0.4, 0.06, 5);
    const lampBaseGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.05, 12);
    const lampArmGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.58, 8);
    const lampShadeGeo = new THREE.ConeGeometry(0.17, 0.24, 12);
    const lampBulbGeo = new THREE.SphereGeometry(0.07, 10, 8);

    [-6.2, 0, 6.2].forEach((dx, i) => {
      const deskX = b.x + dx;
      const deskZ = b.z + 1.0;

      // Minimalist office chair tucked in front of workstation
      const chair = new THREE.Group();
      chair.position.set(deskX + (i === 1 ? 0.4 : -0.35), 0, deskZ + 1.28);
      chair.rotation.y = i === 1 ? -0.22 : (i === 0 ? 0.18 : -0.14);
      const base = new THREE.Mesh(chairBaseGeo, this.mats.darkSteel);
      base.position.y = 0.06;
      chair.add(base);
      const stem = new THREE.Mesh(chairStemGeo, this.mats.darkSteel);
      stem.position.y = 0.3;
      chair.add(stem);
      const seat = new THREE.Mesh(chairSeatGeo, this.mats.charcoal);
      seat.position.y = 0.58;
      chair.add(seat);
      const back = new THREE.Mesh(chairBackGeo, this.mats.charcoal);
      back.position.set(0, 0.96, 0.28);
      back.rotation.x = 0.12;
      chair.add(back);
      labDetailGroup.add(chair);

      // Slim warm desk-lamp silhouette on the desk
      const lamp = new THREE.Group();
      lamp.position.set(deskX - 1.48, 1.48, deskZ - 0.18);
      const lBase = new THREE.Mesh(lampBaseGeo, this.mats.darkSteel);
      lBase.position.y = 0.025;
      lamp.add(lBase);
      const lArm = new THREE.Mesh(lampArmGeo, this.mats.darkSteel);
      lArm.position.set(0.08, 0.32, 0);
      lArm.rotation.z = -0.28;
      lamp.add(lArm);
      const lShade = new THREE.Mesh(lampShadeGeo, this.mats.charcoal);
      lShade.position.set(0.22, 0.56, 0);
      lShade.rotation.z = 0.45;
      lamp.add(lShade);
      const lBulb = new THREE.Mesh(lampBulbGeo, this.mats.warmGlow);
      lBulb.position.set(0.26, 0.48, 0);
      lamp.add(lBulb);
      labDetailGroup.add(lamp);
    });

    // Compact prototyping workbench along the right side wall with 3D printer & ivory ceramic vase
    const benchX = b.x + b.w / 2 - 2.25;
    const benchZ = b.z + 3.8;
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 4.4), this.mats.timber);
    benchTop.position.set(benchX, 1.32, benchZ);
    labDetailGroup.add(benchTop);
    const benchCabinet = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.24, 4.1), this.mats.teal);
    benchCabinet.position.set(benchX, 0.62, benchZ);
    labDetailGroup.add(benchCabinet);

    // Dark-frame 3D printer silhouette resting on workbench
    const printer = new THREE.Group();
    printer.position.set(benchX, 1.39, benchZ - 0.95);
    const pw = 0.88;
    const ph = 0.94;
    const pd = 0.88;
    const postGeo = new THREE.BoxGeometry(0.06, ph, 0.06);
    const railXGeo = new THREE.BoxGeometry(pw, 0.06, 0.06);
    const railZGeo = new THREE.BoxGeometry(0.06, 0.06, pd);
    [-pw / 2, pw / 2].forEach((px) => {
      [-pd / 2, pd / 2].forEach((pz) => {
        const post = new THREE.Mesh(postGeo, this.mats.darkSteel);
        post.position.set(px, ph / 2, pz);
        printer.add(post);
      });
    });
    [0.05, ph].forEach((py) => {
      [-pd / 2, pd / 2].forEach((pz) => {
        const rx = new THREE.Mesh(railXGeo, this.mats.darkSteel);
        rx.position.set(0, py, pz);
        printer.add(rx);
      });
      [-pw / 2, pw / 2].forEach((px) => {
        const rz = new THREE.Mesh(railZGeo, this.mats.darkSteel);
        rz.position.set(px, py, 0);
        printer.add(rz);
      });
    });
    const printBed = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.68), this.mats.charcoal);
    printBed.position.y = 0.12;
    printer.add(printBed);
    const gantry = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.05, 0.09), this.mats.darkSteel);
    gantry.position.set(0, 0.68, 0);
    printer.add(gantry);
    // Small ivory ceramic vase on the build plate (05_creative_lab.png)
    const vasePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.11, 0.0),
      new THREE.Vector2(0.16, 0.14),
      new THREE.Vector2(0.13, 0.28),
      new THREE.Vector2(0.08, 0.37),
      new THREE.Vector2(0.1, 0.42),
      new THREE.Vector2(0.0, 0.42),
    ];
    const vase = new THREE.Mesh(new THREE.LatheGeometry(vasePts, 14), this.mats.galleryWhite);
    vase.position.y = 0.15;
    printer.add(vase);
    labDetailGroup.add(printer);

    // Compact wooden stool beside the prototyping workbench
    const stool = new THREE.Group();
    stool.position.set(benchX - 1.15, 0, benchZ + 1.0);
    const stoolTop = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 14), this.mats.timber);
    stoolTop.position.y = 0.86;
    stool.add(stoolTop);
    const stoolLegGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.86, 6);
    for (let li = 0; li < 4; li++) {
      const a = (li / 4) * Math.PI * 2 + Math.PI / 4;
      const sl = new THREE.Mesh(stoolLegGeo, this.mats.darkSteel);
      sl.position.set(Math.cos(a) * 0.18, 0.43, Math.sin(a) * 0.18);
      stool.add(sl);
    }
    labDetailGroup.add(stool);

    this.batchMeshByMaterial(labDetailGroup);
    this.scene.add(labDetailGroup);
    this.detailGroups.push({ group: labDetailGroup, x: b.x, z: b.z, radius: 72 });

    // Kinetic Color Wheel sculpture in the Lab outdoor forecourt
    const wheelX = b.x - 7.8;
    const wheelZ = -21.5;
    const mastGeo = new THREE.CylinderGeometry(0.18, 0.24, 3.2, 12);
    this.addToStaticBatch(mastGeo, this.mats.charcoal, new THREE.Matrix4().makeTranslation(wheelX, 1.6, wheelZ), { castShadow: true, receiveShadow: true });
    mastGeo.dispose();
    this.colorWheelGroup = new THREE.Group();
    this.colorWheelGroup.position.set(wheelX, 3.3, wheelZ);
    const wheelColors = [0x1c5d58, 0x2b7a74, 0xc9a96e, 0xb83227, 0x2454b5, 0x3f6e49];
    const petalGeo = new RoundedBoxGeometry(0.85, 1.65, 0.22, 2, 0.04);
    wheelColors.forEach((col, i) => {
      const a = (i / wheelColors.length) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.28, clearcoat: 0.6 }));
      petal.position.set(Math.cos(a) * 1.45, 0, Math.sin(a) * 1.45);
      petal.rotation.y = -a + 0.35;
      petal.castShadow = true;
      this.colorWheelGroup.add(petal);
    });
    this.scene.add(this.colorWheelGroup);

    // 4 interactive car paint swatch pads cleanly spaced in the Lab courtyard
    const paints = [
      { hex: '#1c5d58', name: 'Emerald Teal', x: b.x - 2.0, z: -21.2 },
      { hex: '#b83227', name: 'Studio Crimson', x: b.x + 2.5, z: -21.2 },
      { hex: '#2454b5', name: 'Blueprint Cobalt', x: b.x + 7.0, z: -21.2 },
      { hex: '#b58a42', name: 'Champagne Gold', x: b.x + 11.2, z: -21.2 },
    ];
    paints.forEach((p) => {
      const pad = new THREE.Mesh(
        new THREE.CircleGeometry(1.75, 28),
        new THREE.MeshBasicMaterial({
          map: createPadTexture('PAINT', p.hex),
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(p.x, 0.05, p.z);
      this.scene.add(pad);
      this.paintPads.push({ x: p.x, z: p.z, radius: 1.95, hex: p.hex, name: p.name });
    });

    // Mood switch trigger pad in Lab forecourt
    this.addTrigger({
      id: 'lab-mood-pad',
      x: b.x + 2.5,
      z: -16.8,
      radius: 2.35,
      label: 'Cycle Lighting (Day / Sunset / Night)',
      badge: 'MOOD',
      hint: 'Press E or L to switch lighting mood',
      accent: '#c9a96e',
      actionType: 'mood',
    });
  }

  /**
   * Northeast — Impact & Achievements exhibition pavilion (08_impact_area.png)
   * presenting strictly verified PROFILE_DATA metrics, leadership timeline & portrait.
   */
  async buildImpactPavilion() {
    const b = BUILDINGS.impact; // x: +44, z: -35.5, w: 24, d: 16.5

    this.addStaticBox(b.w, 6.2, 1.4, b.x, 3.1, b.z - b.d / 2 + 0.7, this.mats.travertine, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(1.4, 6.2, b.d, b.x - b.w / 2 + 0.7, 3.1, b.z, this.mats.travertine, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(1.4, 6.2, b.d, b.x + b.w / 2 - 0.7, 3.1, b.z, this.mats.travertine, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(b.w + 1.8, 0.9, b.d + 2.4, b.x, 6.65, b.z + 0.4, this.mats.concrete, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(b.w + 2.0, 0.42, b.d + 2.6, b.x, 7.25, b.z + 0.4, this.mats.charcoal, 0, 0, 0, { castShadow: false });

    const impactGlowGeo = new THREE.PlaneGeometry(b.w - 3.6, 5.2);
    this.addToStaticBatch(impactGlowGeo, this.mats.warmGlow, new THREE.Matrix4().makeTranslation(b.x, 3.0, b.z - b.d / 2 + 1.55), { castShadow: false, receiveShadow: false });
    impactGlowGeo.dispose();

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(b.w - 3.2, 5.6), this.mats.glass);
    glass.position.set(b.x, 3.0, b.z + b.d / 2 - 0.25);
    this.scene.add(glass);

    // Omit center mullion so James's formal portrait behind the glass is completely unobstructed
    [-3, -2, -1, 1, 2, 3].forEach((m) => {
      this.addMullionInstance(b.x + m * 3.1, 3.1, b.z + b.d / 2 - 0.22, 0.16, 6.2, 0.22);
    });

    // Impact signage mounted cleanly on the concrete fascia (zero clipping)
    const impactSign = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 1.3),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([
          { text: 'IMPACT & ACHIEVEMENTS', size: 54, weight: 700 },
        ], '#1f2326', 780, 112, 'center'),
        transparent: true,
      })
    );
    impactSign.position.set(b.x, 6.62, b.z + b.d / 2 + 1.66);
    this.scene.add(impactSign);

    // 4 outdoor timber-framed exhibition monoliths (batched timber frame + single merged front/back plaque)
    const accentCycle = ['#1f5a56', '#c9a96e', '#2454b5', '#25282b'];
    const showcaseMetrics = PROFILE_DATA.metrics.slice(0, 4);
    const monolithPlaqueGeo = this.createDoublePlaneGeo(3.2, 4.0, 0.246);
    showcaseMetrics.forEach((m, i) => {
      const mx = b.x - 9.0 + i * 6.0;
      const mz = -22.2;
      const tex = createPlaqueTexture({
        eyebrow: m.label,
        title: m.value,
        subtitle: m.detail,
        bg: '#f4f2ed',
        fg: '#222427',
        accent: accentCycle[i % accentCycle.length],
        width: 420,
        height: 520,
      });
      this.addStaticBox(3.2, 4.0, 0.48, mx, 2.0, mz, this.mats.timber, 0, 0, 0, { rounded: false });
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.48 });
      const plaque = new THREE.Mesh(monolithPlaqueGeo, faceMat);
      plaque.position.set(mx, 2.0, mz);
      plaque.receiveShadow = true;
      plaque.userData = { action: { type: 'about' } };
      this.scene.add(plaque);
      this.clickables.push(plaque);
    });

    // Formal portrait panel inside center of pavilion
    const portraitTex = await loadArtworkTexture(PROFILE_DATA.portrait, 'JAMES G. VILLAFLOR', '#2b7a74');
    const portrait = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 4.0),
      new THREE.MeshStandardMaterial({ map: portraitTex, roughness: 0.45 })
    );
    portrait.position.set(b.x, 3.0, b.z - b.d / 2 + 1.65);
    portrait.userData = { action: { type: 'about' } };
    this.scene.add(portrait);
    this.clickables.push(portrait);

    // Non-collidable Impact & Achievements interior details (08_impact_area.png)
    const impactDetailGroup = new THREE.Group();
    const wallZ = b.z - b.d / 2 + 1.62;

    // Horizontal timeline bars flanking James's formal portrait (2022 — 2027)
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.09, 0.08), this.mats.charcoal);
    leftBar.position.set(b.x - 5.6, 2.15, wallZ);
    impactDetailGroup.add(leftBar);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.09, 0.08), this.mats.charcoal);
    rightBar.position.set(b.x + 5.6, 2.15, wallZ);
    impactDetailGroup.add(rightBar);

    const spanLabelL = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.7),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([{ text: '2022 —', size: 54, weight: 700 }], '#202225', 260, 80, 'left'),
        transparent: true,
      })
    );
    spanLabelL.position.set(b.x - 7.9, 4.55, wallZ + 0.05);
    impactDetailGroup.add(spanLabelL);

    const spanLabelR = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.7),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([{ text: '— 2027', size: 54, weight: 700 }], '#202225', 260, 80, 'right'),
        transparent: true,
      })
    );
    spanLabelR.position.set(b.x + 7.9, 4.55, wallZ + 0.05);
    impactDetailGroup.add(spanLabelR);

    // 5 brushed-brass milestone nodes mapped strictly to verified PROFILE_DATA.leadership periods
    const orderedLeadership = [...PROFILE_DATA.leadership].reverse();
    const nodeXs = [b.x - 7.4, b.x - 4.1, b.x + 3.5, b.x + 5.8, b.x + 8.1];
    const nodeGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 18);
    const stemGeo = new THREE.BoxGeometry(0.05, 0.8, 0.05);
    const cardGeo = new THREE.BoxGeometry(1.95, 0.92, 0.06);
    const cardFaceGeo = new THREE.PlaneGeometry(1.95, 0.92);
    orderedLeadership.forEach((entry, i) => {
      if (i >= nodeXs.length) return;
      const nx = nodeXs[i];
      const node = new THREE.Mesh(nodeGeo, this.mats.brass);
      node.rotation.x = Math.PI / 2;
      node.position.set(nx, 2.15, wallZ + 0.06);
      impactDetailGroup.add(node);

      const stem = new THREE.Mesh(stemGeo, this.mats.brass);
      stem.position.set(nx, 2.6, wallZ + 0.03);
      impactDetailGroup.add(stem);

      const plaqueTex = createPlaqueTexture({
        eyebrow: entry.period,
        title: entry.role.length > 22 ? `${entry.role.slice(0, 20)}…` : entry.role,
        subtitle: entry.org.split('(')[0].trim(),
        bg: '#f4f2ed',
        fg: '#222427',
        accent: '#c9a96e',
        width: 360,
        height: 170,
      });
      const cardBack = new THREE.Mesh(cardGeo, this.mats.galleryWhite);
      cardBack.position.set(nx, 3.38, wallZ + 0.06);
      impactDetailGroup.add(cardBack);
      const cardFace = new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.5 });
      const cardFront = new THREE.Mesh(cardFaceGeo, cardFace);
      cardFront.position.set(nx, 3.38, wallZ + 0.094);
      impactDetailGroup.add(cardFront);
    });

    // Refined timber-and-concrete gallery bench inside the pavilion (08_impact_area.png)
    const impactBench = new THREE.Group();
    impactBench.position.set(b.x - 4.2, 0, b.z + 2.2);
    const ibTop = new THREE.Mesh(new RoundedBoxGeometry(3.4, 0.18, 0.92, 2, 0.04), this.mats.concrete);
    ibTop.position.y = 0.48;
    impactBench.add(ibTop);
    const ibRailGeo = new THREE.BoxGeometry(3.26, 0.09, 0.09);
    [-0.36, 0.36].forEach((fz) => {
      const topR = new THREE.Mesh(ibRailGeo, this.mats.timber);
      topR.position.set(0, 0.36, fz);
      impactBench.add(topR);
      const botR = new THREE.Mesh(ibRailGeo, this.mats.timber);
      botR.position.set(0, 0.08, fz);
      impactBench.add(botR);
    });
    const ibLegGeo = new THREE.BoxGeometry(0.11, 0.4, 0.11);
    [-1.58, 1.58].forEach((fx) => {
      [-0.36, 0.36].forEach((fz) => {
        const leg = new THREE.Mesh(ibLegGeo, this.mats.timber);
        leg.position.set(fx, 0.2, fz);
        impactBench.add(leg);
      });
    });
    impactDetailGroup.add(impactBench);

    this.batchMeshByMaterial(impactDetailGroup);
    this.scene.add(impactDetailGroup);
    this.detailGroups.push({ group: impactDetailGroup, x: b.x, z: b.z, radius: 72 });

    this.addTrigger({
      id: 'impact-trigger',
      x: b.x,
      z: -16.8,
      radius: 3.1,
      label: 'Leadership Timeline & Awards',
      badge: 'IMPACT',
      hint: 'Press E or click for verified record',
      accent: '#2b7a74',
      actionType: 'about',
    });
  }

  /**
   * Southwest — Interactive Physics Playground Plaza (06_playground.png).
   * Preserves dominoes, crates, bowling pins + ball + re-rack, PLAY letters,
   * stunt ramp + hoop, and mini soccer goal + live scoreboard!
   */
  buildPlayground() {
    // Architectural "/ Playground" entry portal archway on the east plaza edge (06_playground.png)
    const archX = -15.5;
    const archZ = 21.5;
    this.addStaticBox(1.2, 4.6, 1.2, archX, 2.3, archZ - 4.4, this.mats.concrete, 0, 0, 0, { rounded: true });
    this.addStaticBox(1.2, 4.6, 1.2, archX, 2.3, archZ + 4.4, this.mats.concrete, 0, 0, 0, { rounded: true });
    this.addStaticBox(1.2, 0.9, 10.2, archX, 4.9, archZ, this.mats.concrete, 0, 0, 0, { rounded: true });
    const archSign = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 1.6),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([{ text: '/ Playground', size: 62, weight: 700 }], '#f4f2ed', 440, 140, 'center'),
        transparent: true,
      })
    );
    archSign.position.set(archX + 0.65, 4.9, archZ);
    archSign.rotation.y = Math.PI / 2;
    this.scene.add(archSign);

    // 1. Giant cream-and-teal cascading Domino arc (positioned cleanly north of stunt ramp!)
    // Single cream body + single merged front/back pip decal = 2 draws per domino (down from 6!)
    const dominoGeo = new RoundedBoxGeometry(0.42, 2.8, 1.5, 2, 0.06);
    const dominoSideMat = new THREE.MeshStandardMaterial({ color: 0xe6dfd1, roughness: 0.5 });
    const dominoFaceGeo = this.createDoublePlaneGeo(0.32, 2.68, 0.755);
    const pipPairs = [[5, 3], [6, 2], [4, 4], [3, 1], [6, 5], [2, 2], [5, 1], [4, 2]];
    pipPairs.forEach(([topP, botP], i) => {
      const t = i / (pipPairs.length - 1);
      const dx = -53.8 + t * 9.0;
      const dz = 10.6 + t * 5.2 + Math.sin(t * Math.PI) * 0.9;
      const ang = Math.atan2(5.2, 9.0) + Math.cos(t * Math.PI) * 0.16;

      const faceMat = new THREE.MeshStandardMaterial({ map: createDominoFaceTexture(topP, botP), roughness: 0.42 });
      const g = new THREE.Group();
      const bodyMesh = new THREE.Mesh(dominoGeo, dominoSideMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      const faceMesh = new THREE.Mesh(dominoFaceGeo, faceMat);
      faceMesh.receiveShadow = true;
      g.add(bodyMesh, faceMesh);
      const body = new CANNON.Body({
        mass: 2.2,
        material: this.physicsWorld.propMaterial,
        linearDamping: 0.16,
        angularDamping: 0.28,
      });
      body.addShape(new CANNON.Box(new CANNON.Vec3(0.21, 1.4, 0.75)));
      body.position.set(dx, 1.42, dz);
      body.quaternion.setFromEuler(0, ang, 0);
      this.addDynamicProp(g, body, 'domino');
    });

    // 2. Timber-and-teal modular physics Crate pyramid (x: -38..-31, z: 11..15)
    const woodCrateMat = new THREE.MeshStandardMaterial({ map: createCrateFaceTexture(false), roughness: 0.65 });
    const tealCrateMat = new THREE.MeshStandardMaterial({ map: createCrateFaceTexture(true), roughness: 0.52 });
    const crateGeo = new RoundedBoxGeometry(1.45, 1.45, 1.45, 2, 0.06);
    for (let row = 0; row < 3; row++) {
      const count = 4 - row;
      for (let col = 0; col < count; col++) {
        const cx = -38.5 + col * 1.56 + row * 0.78;
        const cz = 12.8;
        const mat = (row + col) % 2 === 0 ? woodCrateMat : tealCrateMat;
        const mesh = new THREE.Mesh(crateGeo, mat);
        const body = new CANNON.Body({ mass: 3.0, material: this.physicsWorld.propMaterial, linearDamping: 0.18 });
        body.addShape(new CANNON.Box(new CANNON.Vec3(0.725, 0.725, 0.725)));
        body.position.set(cx, 0.74 + row * 1.48, cz);
        this.addDynamicProp(mesh, body, 'crate');
      }
    }

    // 3. Lathe-turned Bowling Pins (1 single mesh per pin via height-mapped stripe texture!)
    const pinPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.35, 0.36),
      new THREE.Vector2(0.32, 0.76),
      new THREE.Vector2(0.18, 1.12),
      new THREE.Vector2(0.17, 1.32),
      new THREE.Vector2(0.24, 1.54),
      new THREE.Vector2(0.21, 1.72),
      new THREE.Vector2(0.0, 1.82),
    ];
    const pinGeo = new THREE.LatheGeometry(pinPts, 16);
    pinGeo.translate(0, -0.9, 0);
    // Remap V UV linearly to actual vertex Y height (-0.9..+0.92) for accurate neck stripes
    const pinPosAttr = pinGeo.getAttribute('position');
    const pinUvAttr = pinGeo.getAttribute('uv');
    for (let i = 0; i < pinPosAttr.count; i++) {
      pinUvAttr.setY(i, (pinPosAttr.getY(i) + 0.9) / 1.82);
    }
    pinUvAttr.needsUpdate = true;

    const pinCanvas = document.createElement('canvas');
    pinCanvas.width = 16;
    pinCanvas.height = 128;
    const pctx = pinCanvas.getContext('2d');
    pctx.fillStyle = '#f4f2ed';
    pctx.fillRect(0, 0, 16, 128);
    pctx.fillStyle = '#1f5a56';
    [0.24, 0.38].forEach((ry) => {
      const cyTop = (1 - (ry + 0.0275 + 0.9) / 1.82) * 128;
      const cyBot = (1 - (ry - 0.0275 + 0.9) / 1.82) * 128;
      pctx.fillRect(0, cyTop, 16, Math.max(1, cyBot - cyTop));
    });
    const pinTex = new THREE.CanvasTexture(pinCanvas);
    pinTex.colorSpace = THREE.SRGBColorSpace;
    const pinMat = new THREE.MeshPhysicalMaterial({ map: pinTex, roughness: 0.22, clearcoat: 0.85 });

    for (let r = 0; r < 4; r++) {
      for (let c = 0; c <= r; c++) {
        const px = -23.5 + (c - r / 2) * 1.15;
        const pz = 15.0 - r * 1.02;
        const pinMesh = new THREE.Mesh(pinGeo, pinMat);
        const body = new CANNON.Body({ mass: 1.5, material: this.physicsWorld.propMaterial, linearDamping: 0.22 });
        body.addShape(new CANNON.Box(new CANNON.Vec3(0.3, 0.9, 0.3)));
        body.position.set(px, 0.92, pz);
        this.bowlingPins.push(this.addDynamicProp(pinMesh, body, 'pin'));
      }
    }

    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 20, 20),
      new THREE.MeshPhysicalMaterial({ color: 0x1c5d58, roughness: 0.14, metalness: 0.2, clearcoat: 1.0 })
    );
    const ballBody = new CANNON.Body({ mass: 14, material: this.physicsWorld.propMaterial, linearDamping: 0.08 });
    ballBody.addShape(new CANNON.Sphere(0.9));
    ballBody.position.set(-23.5, 0.94, 21.8);
    this.addDynamicProp(ballMesh, ballBody, 'ball');

    this.addTrigger({
      id: 'bowling-rerack',
      x: -23.5,
      z: 25.4,
      radius: 2.1,
      label: 'Re-Rack Bowling Pins',
      badge: 'RACK',
      hint: 'Press E or click to reset pins',
      accent: '#2b7a74',
      actionType: 'rerack',
    });

    // 4. Sculptural knockable "PLAY" blocks (1 solid box + 1 merged front/back letter decal = 2 draws each!)
    const playDefs = [
      { ch: 'P', color: '#1f5a56', x: -39.2 },
      { ch: 'L', color: '#d4a644', x: -36.2 },
      { ch: 'A', color: '#c86a42', x: -33.2 },
      { ch: 'Y', color: '#4d7c6f', x: -30.2 },
    ];
    const playGeo = new RoundedBoxGeometry(2.05, 2.5, 0.96, 3, 0.08);
    const playFaceGeo = this.createDoublePlaneGeo(1.89, 2.34, 0.485);
    playDefs.forEach((pd) => {
      const tex = createLetterTexture(pd.ch, pd.color, '#f4f2ed', pd.color);
      const sideMat = new THREE.MeshPhysicalMaterial({ color: pd.color, roughness: 0.38, clearcoat: 0.4 });
      const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 });
      const g = new THREE.Group();
      const boxMesh = new THREE.Mesh(playGeo, sideMat);
      boxMesh.castShadow = true;
      boxMesh.receiveShadow = true;
      const decalMesh = new THREE.Mesh(playFaceGeo, faceMat);
      decalMesh.receiveShadow = true;
      g.add(boxMesh, decalMesh);
      const body = new CANNON.Body({ mass: 4.4, material: this.physicsWorld.propMaterial, linearDamping: 0.2, angularDamping: 0.34 });
      body.addShape(new CANNON.Box(new CANNON.Vec3(1.02, 1.25, 0.48)));
      body.position.set(pd.x, 1.28, 30.2);
      this.addDynamicProp(g, body, 'letter');
    });

    // 5. Compact Stunt Ramp & Teal Hoop + Mini Soccer Goal on SW flank
    this.addBoostPad({ x: -35.5, z: 21.5, dirX: -1, dirZ: 0, width: 3.4, length: 4.2 });
    this.addStaticBox(6.2, 0.48, 4.4, -39.5, 0.72, 21.5, this.mats.concrete, 0, 0, 0.28, { rounded: true });
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.28, 14, 32), this.mats.tealGloss);
    hoop.position.set(-45.5, 3.6, 21.5);
    hoop.rotation.y = Math.PI / 2;
    hoop.castShadow = true;
    this.scene.add(hoop);

    // Mini Soccer Goal + Live Scoreboard
    this.addStaticBox(0.24, 3.0, 0.24, -55.2, 1.5, 27.6, this.mats.aluminum);
    this.addStaticBox(0.24, 3.0, 0.24, -55.2, 1.5, 32.8, this.mats.aluminum);
    this.addStaticBox(0.24, 0.24, 5.4, -55.2, 3.0, 30.2, this.mats.aluminum);
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 2.8),
      new THREE.MeshBasicMaterial({ map: createNetTexture(), transparent: true, side: THREE.DoubleSide })
    );
    net.rotation.y = Math.PI / 2;
    net.position.set(-56.1, 1.4, 30.2);
    this.scene.add(net);

    this.scoreboard = createScoreboardTexture(this.goalsScored, formatLapTime(this.bestLap));
    const sbBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 2.2, 4.6),
      new THREE.MeshStandardMaterial({ map: this.scoreboard.texture, roughness: 0.42 })
    );
    sbBox.position.set(-56.0, 3.8, 22.8);
    sbBox.castShadow = true;
    this.scene.add(sbBox);

    const soccerMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 20, 20),
      new THREE.MeshPhysicalMaterial({ map: createSoccerBallTexture(), roughness: 0.45, clearcoat: 0.2 })
    );
    const soccerBody = new CANNON.Body({ mass: 3.8, material: this.physicsWorld.propMaterial, linearDamping: 0.16 });
    soccerBody.addShape(new CANNON.Sphere(0.95));
    soccerBody.position.set(-48.2, 1.0, 30.2);
    this.soccerBall = this.addDynamicProp(soccerMesh, soccerBody, 'soccer');
  }

  /**
   * Southeast — Self-contained time-trial Racing Track circuit (07_racing_track.png)
   * with Timing Pavilion/Gatehouse, raised entry barrier, and 5 sleek teal checkpoint arches.
   */
  buildRacingTrack() {
    // Timing Pavilion / Gatehouse beside controlled eastbound spur (dark mullioned glass!)
    const gh = BUILDINGS.trackGatehouse;
    this.addStaticBox(gh.w, gh.h, gh.d, gh.x, gh.h / 2, gh.z, this.mats.travertineSingle, 0, 0, 0, { cameraBlock: true });
    this.addStaticBox(gh.w + 1.4, 0.45, gh.d + 1.4, gh.x, gh.h + 0.22, gh.z, this.mats.charcoal, 0, 0, 0, { castShadow: false });
    const ghBack = new THREE.Mesh(
      new THREE.PlaneGeometry(gh.w - 1.6, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x1d2328, roughness: 0.72 })
    );
    ghBack.position.set(gh.x, 1.75, gh.z + gh.d / 2 + 0.02);
    this.scene.add(ghBack);
    const ghStripGeo = new THREE.PlaneGeometry(gh.w - 2.0, 0.14);
    this.addToStaticBatch(ghStripGeo, this.mats.warmGlow, new THREE.Matrix4().makeTranslation(gh.x, 2.65, gh.z + gh.d / 2 + 0.03), { castShadow: false, receiveShadow: false });
    ghStripGeo.dispose();
    const ghGlass = new THREE.Mesh(new THREE.PlaneGeometry(gh.w - 1.6, 2.3), this.mats.glass);
    ghGlass.position.set(gh.x, 1.75, gh.z + gh.d / 2 + 0.05);
    this.scene.add(ghGlass);
    [-2.0, 0, 2.0].forEach((mx) => {
      this.addMullionInstance(gh.x + mx, 1.75, gh.z + gh.d / 2 + 0.06, 0.12, 2.4, 0.14);
    });
    const ghSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.1),
      new THREE.MeshBasicMaterial({
        map: createWallSignTexture([{ text: 'Track', size: 64, weight: 700 }], '#f4f2ed', 256, 100, 'center'),
        transparent: true,
      })
    );
    ghSign.position.set(gh.x, gh.h + 0.22, gh.z + gh.d / 2 + 0.74);
    this.scene.add(ghSign);

    // Back-straight boost pad on north straight heading East
    this.addBoostPad({ x: 42, z: 7.5, dirX: 1, dirZ: 0, width: 3.4, length: 4.8 });

    // 5 Sleek angled charcoal-and-teal illuminated Checkpoint Arches (07_racing_track.png)
    // Teal legs & non-start beams are batched into this.mats.teal; checker start beam & beacons stay individual.
    const checkerTex = createCheckeredTexture();
    const span = 7.4;
    const archLegGeo = new RoundedBoxGeometry(0.46, 4.4, 0.56, 2, 0.05);
    const archBeamGeo = new RoundedBoxGeometry(span + 0.3, 0.52, 0.58, 2, 0.04);
    const startBeamGeo = new RoundedBoxGeometry(span + 0.3, 0.68, 0.58, 2, 0.04);
    const stripGeo = new THREE.BoxGeometry(span - 1.2, 0.14, 0.62);
    const gateMat4 = new THREE.Matrix4();
    const partMat4 = new THREE.Matrix4();
    const worldMat4 = new THREE.Matrix4();

    TRACK_GATES.forEach((gd) => {
      const gateQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, gd.rotY, 0));
      gateMat4.compose(new THREE.Vector3(gd.x, 0, gd.z), gateQuat, new THREE.Vector3(1, 1, 1));

      [-span / 2, span / 2].forEach((px) => {
        partMat4.compose(
          new THREE.Vector3(px, 2.15, 0),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, px < 0 ? -0.14 : 0.14)),
          new THREE.Vector3(1, 1, 1)
        );
        worldMat4.multiplyMatrices(gateMat4, partMat4);
        this.addToStaticBatch(archLegGeo, this.mats.teal, worldMat4, { castShadow: true, receiveShadow: true });
      });

      const g = new THREE.Group();
      g.position.set(gd.x, 0, gd.z);
      g.rotation.y = gd.rotY;

      if (gd.isStart) {
        const beam = new THREE.Mesh(
          startBeamGeo,
          new THREE.MeshStandardMaterial({ map: checkerTex, roughness: 0.4 })
        );
        beam.position.set(0, 4.28, 0);
        beam.castShadow = true;
        g.add(beam);
      } else {
        partMat4.makeTranslation(0, 4.28, 0);
        worldMat4.multiplyMatrices(gateMat4, partMat4);
        this.addToStaticBatch(archBeamGeo, this.mats.teal, worldMat4, { castShadow: true, receiveShadow: true });
      }

      const beaconMat = new THREE.MeshStandardMaterial({
        color: gd.isStart ? 0xf5ce98 : 0xe2e8f0,
        emissive: gd.isStart ? 0xd9a760 : 0x5eead4,
        emissiveIntensity: gd.isStart ? 1.0 : 0.45,
      });
      const strip = new THREE.Mesh(stripGeo, beaconMat);
      strip.position.set(0, 3.88, 0);
      g.add(strip);

      this.scene.add(g);
      this.trackGates.push({
        idx: gd.idx,
        x: gd.x,
        z: gd.z,
        radius: 4.5,
        isStart: gd.isStart,
        beaconMat,
        cleared: false,
      });
    });
    archLegGeo.dispose();
    archBeamGeo.dispose();
  }

  setNightFactor(t) {
    for (const lamp of this.emissiveLamps) {
      lamp.mat.emissiveIntensity = lamp.dayIntensity + (lamp.nightIntensity - lamp.dayIntensity) * t;
    }
    if (this.portalLight) {
      this.portalLight.intensity = 42 + t * 50;
    }
  }

  updateProximityLOD(carPos) {
    if (!carPos) return;
    for (let i = 0; i < this.detailGroups.length; i++) {
      const g = this.detailGroups[i];
      g.group.visible = Math.hypot(carPos.x - g.x, carPos.z - g.z) < g.radius;
    }
    if (this.portalMotes) {
      this.portalMotes.visible = !this.reducedMotion && Math.hypot(carPos.x, carPos.z + 36) < 85;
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
      tr.ringMesh.scale.setScalar(1 + Math.sin(time * 2.6 + i * 0.8) * 0.04);
    }

    for (const shaft of this.portalShafts) {
      shaft.mat.opacity = shaft.baseOpacity * (0.9 + Math.sin(time * 1.8 + shaft.phase) * 0.1);
    }
    if (this.portalMotes && this.portalMotes.visible) {
      const attr = this.portalMotes.geometry.getAttribute('position');
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + dt * 0.44;
        let z = attr.getZ(i) + dt * 0.6;
        if (y > 6.8 || z > -27.5) {
          y = 0.6 + Math.random() * 1.1;
          z = -39.5 + Math.random() * 2.0;
        }
        attr.setY(i, y);
        attr.setZ(i, z);
      }
      attr.needsUpdate = true;
    }

    if (this.colorWheelGroup) {
      this.colorWheelGroup.rotation.y += dt * (this.reducedMotion ? 0.1 : 0.42);
    }
    if (this.sculptureGroup && !this.reducedMotion) {
      this.sculptureGroup.rotation.y += dt * 0.18;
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

    // Bowling pin knockdown detection
    let knocked = 0;
    for (const pin of this.bowlingPins) {
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(pin.body.quaternion);
      if (up.y < 0.65 || pin.body.position.y < 0.45) knocked++;
    }
    if (knocked > this.bowlingReported && knocked >= 3) {
      this.bowlingReported = knocked;
      if (knocked >= 10) {
        this.spawnConfetti(-23.5, 2.0, 15.0, 34);
        this.callbacks.onGoal?.('STRIKE! All 10 bowling pins knocked!');
      } else {
        this.callbacks.onToast?.(`Pins knocked: ${knocked} / 10`);
      }
    }

    // Soccer goal detection (goal net at x = -55.2, z = 27.6..32.8)
    if (this.goalCooldown > 0) this.goalCooldown -= dt;
    if (this.soccerRespawnTimer > 0) {
      this.soccerRespawnTimer -= dt;
      if (this.soccerRespawnTimer <= 0 && this.soccerBall) {
        this.soccerBall.body.position.set(-48.2, 1.1, 30.2);
        this.soccerBall.body.velocity.set(0, 0, 0);
        this.soccerBall.body.angularVelocity.set(0, 0, 0);
        this.soccerBall.body.wakeUp();
      }
    }
    if (this.soccerBall && this.goalCooldown <= 0) {
      const bp = this.soccerBall.body.position;
      if (bp.x < -54.8 && bp.x > -58.0 && bp.z > 27.2 && bp.z < 33.2 && bp.y < 3.6) {
        this.goalCooldown = 3.8;
        this.soccerRespawnTimer = 2.2;
        this.goalsScored++;
        this.refreshScoreboard();
        this.spawnConfetti(-55.2, 2.2, 30.2, 32);
        this.callbacks.onGoal?.(`GOAAAL! Playground total: ${this.goalsScored}`);
      }
    }

    if (!carPos) return;

    // Drive-into-the-light Museum Portal Sensor
    if (!this.museumEntered && Math.abs(carPos.x) < 5.6 && carPos.z < -31.8 && carPos.z > -46.8) {
      this.museumEntered = true;
      this.callbacks.onEnterMuseum?.();
      return;
    }

    // Boost Pads
    for (const pad of this.boostPads) {
      if (pad.cooldown > 0) {
        pad.cooldown -= dt;
        continue;
      }
      if (Math.abs(carPos.x - pad.x) < pad.halfW && Math.abs(carPos.z - pad.z) < pad.halfD && carPos.y < 2.5) {
        pad.cooldown = 0.85;
        onBoostTrigger?.(pad.dirX, pad.dirZ);
        this.callbacks.onBoostPad?.();
      }
    }

    // Stunt Hoop Sensor
    if (this.hoopCooldown > 0) this.hoopCooldown -= dt;
    if (this.hoopCooldown <= 0 && Math.abs(carPos.x + 45.5) < 1.8 && Math.abs(carPos.z - 21.5) < 3.0 && carPos.y > 1.6 && carPos.y < 6.8) {
      this.hoopCooldown = 2.5;
      this.spawnConfetti(-45.5, 3.6, 21.5, 30);
      this.callbacks.onGoal?.('HOOP CLEARED! Stunt bonus!');
    }

    // Creative Lab Paint Swatch Pads
    if (this.paintCooldown > 0) this.paintCooldown -= dt;
    if (this.paintCooldown <= 0) {
      for (const pp of this.paintPads) {
        if (Math.hypot(carPos.x - pp.x, carPos.z - pp.z) < pp.radius) {
          this.paintCooldown = 1.3;
          this.spawnConfetti(pp.x, 1.2, pp.z, 22);
          this.callbacks.onPaintCar?.(pp.hex, pp.name);
          break;
        }
      }
    }

    // 5-gate SE Racing Track timing logic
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
        this.gateCooldown = 0.65;
        if (!this.lapActive) {
          this.lapActive = true;
          this.lapTime = 0;
          this.nextGateIdx = 1;
          this.trackGates.forEach((g, idx) => {
            g.cleared = idx === 0;
            g.beaconMat.color.setHex(idx === 0 ? 0x5eead4 : 0xe2e8f0);
            g.beaconMat.emissive.setHex(idx === 0 ? 0x1f5a56 : 0xf5ce98);
            g.beaconMat.emissiveIntensity = idx === 1 ? 1.4 : (idx === 0 ? 0.9 : 0.35);
          });
          this.callbacks.onCheckpoint?.(0);
          this.callbacks.onToast?.('Lap started! Follow the 5 gates clockwise.');
        } else if (this.nextGateIdx === 0) {
          const finalTime = this.lapTime;
          this.lapActive = false;
          const isNewBest = !this.bestLap || finalTime < this.bestLap;
          if (isNewBest) this.saveBestLap(finalTime);
          this.spawnConfetti(TRACK_GATES[0].x, 3.8, TRACK_GATES[0].z, 40);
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
          targetGate.beaconMat.color.setHex(0x5eead4);
          targetGate.beaconMat.emissive.setHex(0x1f5a56);
          targetGate.beaconMat.emissiveIntensity = 0.9;
          this.callbacks.onCheckpoint?.(this.nextGateIdx);
          this.nextGateIdx = (this.nextGateIdx + 1) % this.trackGates.length;
          const nextG = this.trackGates[this.nextGateIdx];
          if (nextG) nextG.beaconMat.emissiveIntensity = 1.45;
        }
      }
    }
  }

  resetLapVisuals() {
    this.trackGates.forEach((g) => {
      g.cleared = false;
      g.beaconMat.color.setHex(g.isStart ? 0xf5ce98 : 0xe2e8f0);
      g.beaconMat.emissive.setHex(g.isStart ? 0xd9a760 : 0x5eead4);
      g.beaconMat.emissiveIntensity = g.isStart ? 1.0 : 0.45;
    });
  }

  getActiveTrigger(carPos) {
    let best = null;
    let bestDist = Infinity;
    for (const tr of this.triggers) {
      const dist = Math.hypot(carPos.x - tr.x, carPos.z - tr.z);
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
