import * as THREE from 'three';

/**
 * Instanced tropical & architectural landscaping for Villaflor Studio 3D.
 * Uses THREE.InstancedMesh for palms, shade trees, ornamental grasses, bollards,
 * wood-and-concrete benches, and weathered boulders so the entire campus reads as
 * richly designed while adding only ~14 draw calls total.
 */
export class Landscaping {
  constructor(scene) {
    this.scene = scene;
    this.vegGroups = []; // { mesh, fullCount }
    this.bollardGlowMat = null;
    this.dummy = new THREE.Object3D();
    this.build();
  }

  build() {
    this.buildHorizonHills();
    this.buildPalms();
    this.buildShadeTrees();
    this.buildShrubs();
    this.buildBollards();
    this.buildBenches();
    this.buildBoulders();
  }

  registerVeg(mesh, fullCount) {
    this.vegGroups.push({ mesh, fullCount });
  }

  setVegetationRatio(ratio = 1) {
    const r = THREE.MathUtils.clamp(ratio, 0.25, 1);
    for (const item of this.vegGroups) {
      item.mesh.count = Math.max(1, Math.round(item.fullCount * r));
      item.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  setNightFactor(t) {
    if (this.bollardGlowMat) {
      this.bollardGlowMat.emissiveIntensity = 0.65 + t * 2.9;
    }
  }

  /**
   * Distant low-poly muted tropical hills framing the horizon (01_environment.png, 07_racing_track.png).
   */
  buildHorizonHills() {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4b634f,
      roughness: 0.96,
      metalness: 0.0,
    });
    const hillGeo = new THREE.SphereGeometry(38, 12, 8);
    const count = 20;
    const inst = new THREE.InstancedMesh(hillGeo, mat, count);
    inst.receiveShadow = false;
    inst.castShadow = false;

    let seed = 77;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.14;
      const dist = 136 + rand() * 30;
      const sy = 0.28 + rand() * 0.22;
      const sx = 1.2 + rand() * 0.7;
      this.dummy.position.set(Math.cos(a) * dist, -3, Math.sin(a) * dist);
      this.dummy.rotation.set(0, rand() * Math.PI, 0);
      this.dummy.scale.set(sx, sy, 1.0 + rand() * 0.4);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    this.scene.add(inst);
  }

  /**
   * Tropical palm trees (curved trunk + radiating frond blades) bordering the perimeter
   * loop, Museum wings, Arrival Plaza, and Track islands.
   */
  buildPalms() {
    const coords = [
      // Arrival Plaza framing
      [-15, 57], [-22, 57], [15, 57], [22, 57], [-36, 56], [36, 56], [-50, 56], [50, 56],
      // Outer West & East perimeter verges
      [-74.5, 42], [-74.5, 26], [-74.5, 10], [-74.5, -18], [-74.5, -36], [-74.5, -52],
      [74.5, 42], [74.5, 26], [74.5, 10], [74.5, -18], [74.5, -36], [74.5, -52],
      // Outer North verge behind Museum, Lab & Impact
      [-60, -64], [-40, -64], [-20, -64], [0, -64], [20, -64], [40, -64], [60, -64],
      // Boulevard & zone transitions
      [-12, 34], [12, 34], [-12, 16], [12, 28],
      // Track & Playground edges
      [39.5, 19.5], [46, 20.5], [32, 20.5], [14, 38], [58, 39],
      [-58, 39], [-20, 39], [-60, -48], [60, -48],
      // Museum side courtyards
      [-28.5, -38], [28.5, -38],
    ];

    // Softly curved, tapered, subtly ringed palm trunk (1 InstancedMesh draw call)
    const radialSegs = 7;
    const heightSegs = 10;
    const trunkHeight = 7.5;
    const trunkPositions = [];
    const trunkIndices = [];
    const trunkCenter = (t) => ({
      x: 0.62 * t * t - 0.08 * Math.sin(t * Math.PI),
      y: t * trunkHeight,
      z: 0.14 * Math.sin(t * Math.PI * 0.85),
    });

    for (let iy = 0; iy <= heightSegs; iy++) {
      const t = iy / heightSegs;
      const c = trunkCenter(t);
      const flare = Math.pow(Math.max(0, 1 - t * 4.5), 2) * 0.12;
      const crownFlare = Math.pow(Math.max(0, (t - 0.82) / 0.18), 2) * 0.035;
      const ringStep = Math.sin(t * Math.PI * 10) * 0.011;
      const r = THREE.MathUtils.lerp(0.24, 0.13, t) + flare + crownFlare + ringStep;
      for (let ir = 0; ir <= radialSegs; ir++) {
        const a = (ir / radialSegs) * Math.PI * 2;
        trunkPositions.push(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r);
      }
    }

    const ringStride = radialSegs + 1;
    for (let iy = 0; iy < heightSegs; iy++) {
      for (let ir = 0; ir < radialSegs; ir++) {
        const a = iy * ringStride + ir;
        const b = a + 1;
        const c = a + ringStride;
        const d = c + 1;
        trunkIndices.push(a, c, b);
        trunkIndices.push(b, c, d);
      }
    }

    const trunkGeo = new THREE.BufferGeometry();
    trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(trunkPositions, 3));
    trunkGeo.setIndex(trunkIndices);
    trunkGeo.computeVertexNormals();

    const trunkTip = trunkCenter(1);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5846, roughness: 0.92 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, coords.length);
    trunks.castShadow = true;
    trunks.receiveShadow = true;

    // Lightweight curved, tapered, arched palm frond with folded V-channel volume (18 tris per frond)
    const frondSegs = [
      { t: 0.00, w: 0.07, y: 0.00, lift: 0.025 },
      { t: 0.20, w: 0.34, y: 0.19, lift: 0.095 },
      { t: 0.42, w: 0.45, y: 0.14, lift: 0.120 },
      { t: 0.65, w: 0.36, y: -0.14, lift: 0.090 },
      { t: 0.84, w: 0.20, y: -0.52, lift: 0.050 },
    ];
    const frondLen = 3.75;
    const frondPositions = [];
    const frondIndices = [];

    frondSegs.forEach((seg) => {
      const z = seg.t * frondLen;
      // Left edge, raised center spine, right edge
      frondPositions.push(-seg.w, seg.y, z);
      frondPositions.push(0, seg.y + seg.lift, z);
      frondPositions.push(seg.w, seg.y, z);
    });
    // Pointed tip vertex at t = 1.0
    const tipIndex = frondSegs.length * 3;
    frondPositions.push(0, -0.94, frondLen);

    for (let i = 0; i < frondSegs.length - 1; i++) {
      const l0 = i * 3;
      const c0 = l0 + 1;
      const r0 = l0 + 2;
      const l1 = l0 + 3;
      const c1 = l0 + 4;
      const r1 = l0 + 5;
      // Top-facing normals (+Y) along the arched V-channel
      frondIndices.push(l0, l1, c0, l1, c1, c0);
      frondIndices.push(c0, c1, r0, c1, r1, r0);
    }
    const lastL = (frondSegs.length - 1) * 3;
    frondIndices.push(lastL, tipIndex, lastL + 1);
    frondIndices.push(lastL + 1, tipIndex, lastL + 2);

    const frondGeo = new THREE.BufferGeometry();
    frondGeo.setAttribute('position', new THREE.Float32BufferAttribute(frondPositions, 3));
    frondGeo.setIndex(frondIndices);
    frondGeo.computeVertexNormals();

    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x45633f,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const frondsPerPalm = 7;
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, coords.length * frondsPerPalm);
    fronds.castShadow = true;

    const crownPos = new THREE.Vector3();
    let fIdx = 0;
    coords.forEach(([x, z], i) => {
      const s = 0.82 + ((i * 37) % 10) * 0.045;
      const leanX = (((i * 19) % 7) - 3) * 0.022;
      const leanZ = (((i * 23) % 7) - 3) * 0.022;
      const rotY = (i * 1.7) % (Math.PI * 2);

      this.dummy.position.set(x, 0, z);
      this.dummy.rotation.set(leanX, rotY, leanZ);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      trunks.setMatrixAt(i, this.dummy.matrix);

      // Exact world-space crown tip transformed from the curved trunk endpoint
      crownPos.set(trunkTip.x, trunkTip.y - 0.12, trunkTip.z).applyMatrix4(this.dummy.matrix);

      for (let f = 0; f < frondsPerPalm; f++) {
        const fa = (f / frondsPerPalm) * Math.PI * 2 + rotY + (f % 2) * 0.12;
        // Two-tier natural pitch variation (upper young crown + lower drooping outer ring)
        const pitch = f % 2 === 0 ? -0.18 : 0.16;
        const roll = (((f * 7 + i) % 5) - 2) * 0.05;
        const lenScale = 0.88 + (f % 3) * 0.11;
        this.dummy.position.copy(crownPos);
        this.dummy.rotation.set(pitch, fa, roll, 'YXZ');
        this.dummy.scale.set(s * 0.96, s, s * lenScale);
        this.dummy.updateMatrix();
        fronds.setMatrixAt(fIdx++, this.dummy.matrix);
      }
    });

    trunks.instanceMatrix.needsUpdate = true;
    fronds.instanceMatrix.needsUpdate = true;
    this.scene.add(trunks, fronds);
    this.registerVeg(trunks, coords.length);
    this.registerVeg(fronds, coords.length * frondsPerPalm);
  }

  /**
   * Broad-canopy architectural shade trees in muted greens (#49634B family).
   */
  buildShadeTrees() {
    const coords = [
      // Roundabout Central Plaza island (wide clear sightline north to Museum!)
      [-4.6, -8.0], [4.6, -8.0],
      // Flanking Museum forecourt
      [-20, -22.5], [20, -22.5], [-29, -20.5], [29, -20.5],
      // Around Creative Lab & Impact pavilions
      [-59, -36], [59, -36], [-58, -19], [58, -19],
      // Around Playground & Track lawns
      [-59, 8], [-12, 12], [60, 4], [24, 38],
      // Boulevard & corners
      [-11, 41], [11, 41], [-22, 41], [22, 41],
      [-58, 56], [58, 56], [-12, -50], [12, -50],
    ];

    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 3.6, 8);
    trunkGeo.translate(0, 1.8, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.92 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, coords.length);
    trunks.castShadow = true;

    const canopyGeo = new THREE.DodecahedronGeometry(1.85, 1);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x49634b, roughness: 0.85 });
    const puffs = new THREE.InstancedMesh(canopyGeo, canopyMat, coords.length * 2);
    puffs.castShadow = true;
    puffs.receiveShadow = true;

    let pIdx = 0;
    coords.forEach(([x, z], i) => {
      const s = 0.8 + ((i * 29) % 7) * 0.075;
      this.dummy.position.set(x, 0, z);
      this.dummy.rotation.set(0, i * 1.1, 0);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      trunks.setMatrixAt(i, this.dummy.matrix);

      // Lower wide canopy
      this.dummy.position.set(x, 4.15 * s, z);
      this.dummy.rotation.set(0.1, i * 0.7, 0.05);
      this.dummy.scale.set(1.25 * s, 0.78 * s, 1.15 * s);
      this.dummy.updateMatrix();
      puffs.setMatrixAt(pIdx++, this.dummy.matrix);

      // Offset upper crown
      this.dummy.position.set(x + Math.cos(i) * 0.7 * s, 4.95 * s, z + Math.sin(i) * 0.6 * s);
      this.dummy.rotation.set(0, i * 1.3, 0);
      this.dummy.scale.set(0.85 * s, 0.65 * s, 0.82 * s);
      this.dummy.updateMatrix();
      puffs.setMatrixAt(pIdx++, this.dummy.matrix);
    });

    trunks.instanceMatrix.needsUpdate = true;
    puffs.instanceMatrix.needsUpdate = true;
    this.scene.add(trunks, puffs);
    this.registerVeg(trunks, coords.length);
    this.registerVeg(puffs, coords.length * 2);
  }

  /**
   * Low ornamental tropical planter shrubs & grasses bordering walkways and plazas.
   */
  buildShrubs() {
    const coords = [
      // Roundabout island ring
      [0, -11.4], [3.2, -9.8], [3.2, -6.2], [0, -4.6], [-3.2, -6.2], [-3.2, -9.8],
      // Museum terrace beds
      [-11.5, -28.6], [-14.2, -28.6], [-17, -28.6], [11.5, -28.6], [14.2, -28.6], [17, -28.6],
      [-7.8, -28.6], [7.8, -28.6],
      // Arrival plaza beds
      [-9.5, 55.2], [9.5, 55.2], [-9.2, 41], [9.2, 41],
      // Boulevard borders
      [-9.0, 26], [9.0, 26], [-9.0, 14], [9.0, 14],
      // Lab & Impact front beds
      [-52, -25.6], [-36, -25.6], [36, -25.6], [52, -25.6],
      // Playground borders
      [-54, 7.5], [-20, 7.5], [-54, 34.5], [-22, 34.5],
      // Track central island bed
      [35, 20.5], [43, 19.2], [44, 22], [37.5, 22.4],
    ];

    const geo = new THREE.DodecahedronGeometry(0.75, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x557348, roughness: 0.88 });
    const inst = new THREE.InstancedMesh(geo, mat, coords.length);
    inst.receiveShadow = true;

    coords.forEach(([x, z], i) => {
      const s = 0.72 + ((i * 17) % 6) * 0.14;
      this.dummy.position.set(x, 0.36 * s, z);
      this.dummy.rotation.set(0, i * 0.9, 0);
      this.dummy.scale.set(1.35 * s, 0.68 * s, 1.15 * s);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    this.scene.add(inst);
    this.registerVeg(inst, coords.length);
  }

  /**
   * Warm architectural charcoal bollard lights with soft glowing slits (#F5CE98).
   */
  buildBollards() {
    const coords = [
      // Museum approach promenade
      [-6.8, -22], [6.8, -22], [-6.8, -26.5], [6.8, -26.5],
      // Central Plaza roundabout rim
      [0, -14.8], [0, -1.2], [-6.8, -8], [6.8, -8],
      // Central Boulevard sidewalks
      [-6.6, 12], [6.6, 12], [-6.6, 24], [6.6, 24], [-6.6, 36], [6.6, 36],
      // Arrival Plaza
      [-8.5, 51], [8.5, 51],
      // Creative Lab & Impact paths
      [-49, -15.5], [-39, -15.5], [39, -15.5], [49, -15.5],
      // Playground corners
      [-17, 18], [-17, 29], [-55, 18], [-55, 29],
      // Racing Track edges
      [19, 13], [19, 28], [32, 3], [48, 3], [61.5, 20.5], [38, 38],
    ];

    const postGeo = new THREE.BoxGeometry(0.22, 0.95, 0.22);
    postGeo.translate(0, 0.475, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x25282b, roughness: 0.45, metalness: 0.65 });
    const posts = new THREE.InstancedMesh(postGeo, postMat, coords.length);
    posts.castShadow = true;

    const glowGeo = new THREE.BoxGeometry(0.23, 0.16, 0.23);
    glowGeo.translate(0, 0.8, 0);
    this.bollardGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff3d1,
      emissive: 0xf5ce98,
      emissiveIntensity: 0.65,
      roughness: 0.2,
    });
    const glows = new THREE.InstancedMesh(glowGeo, this.bollardGlowMat, coords.length);

    coords.forEach(([x, z], i) => {
      this.dummy.position.set(x, 0, z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      posts.setMatrixAt(i, this.dummy.matrix);
      glows.setMatrixAt(i, this.dummy.matrix);
    });
    posts.instanceMatrix.needsUpdate = true;
    glows.instanceMatrix.needsUpdate = true;
    this.scene.add(posts, glows);
  }

  /**
   * Architectural concrete-and-teak outdoor benches (01_environment.png & 06_playground.png).
   */
  buildBenches() {
    const benches = [
      { x: 0, z: -12.6, ry: 0 },
      { x: 0, z: -3.4, ry: Math.PI },
      { x: -12.2, z: -26.2, ry: 0 },
      { x: 12.2, z: -26.2, ry: 0 },
      { x: -7.5, z: 30, ry: Math.PI / 2 },
      { x: 7.5, z: 30, ry: -Math.PI / 2 },
      { x: -34, z: 34.5, ry: 0 },
      { x: -51, z: 9.2, ry: Math.PI },
      { x: -35, z: -24.5, ry: 0 },
      { x: 35, z: -24.5, ry: 0 },
    ];

    const baseGeo = new THREE.BoxGeometry(2.1, 0.36, 0.56);
    baseGeo.translate(0, 0.18, 0);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xb9b8b3, roughness: 0.78 });
    const bases = new THREE.InstancedMesh(baseGeo, baseMat, benches.length);
    bases.castShadow = true;
    bases.receiveShadow = true;

    const slatGeo = new THREE.BoxGeometry(2.2, 0.1, 0.62);
    slatGeo.translate(0, 0.42, 0);
    const slatMat = new THREE.MeshStandardMaterial({ color: 0x8f6239, roughness: 0.72 });
    const slats = new THREE.InstancedMesh(slatGeo, slatMat, benches.length);
    slats.castShadow = true;

    benches.forEach((b, i) => {
      this.dummy.position.set(b.x, 0, b.z);
      this.dummy.rotation.set(0, b.ry, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      bases.setMatrixAt(i, this.dummy.matrix);
      slats.setMatrixAt(i, this.dummy.matrix);
    });
    bases.instanceMatrix.needsUpdate = true;
    slats.instanceMatrix.needsUpdate = true;
    this.scene.add(bases, slats);
  }

  /**
   * Weathered granite boulders accenting track island and landscape corners.
   */
  buildBoulders() {
    const coords = [
      [35, 22.8], [43, 19.6], [47.5, 23.0],
      [-58, -19], [58, -19], [-24, -47], [24, -47],
      [-74, 0], [74, 0], [-42, 57], [42, 57],
    ];
    const geo = new THREE.DodecahedronGeometry(0.9, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x7e7a72, roughness: 0.92 });
    const inst = new THREE.InstancedMesh(geo, mat, coords.length);
    inst.castShadow = true;
    inst.receiveShadow = true;

    coords.forEach(([x, z], i) => {
      const s = 0.75 + ((i * 13) % 5) * 0.2;
      this.dummy.position.set(x, 0.36 * s, z);
      this.dummy.rotation.set(i * 0.5, i * 1.1, 0.2);
      this.dummy.scale.set(1.25 * s, 0.72 * s, 1.0 * s);
      this.dummy.updateMatrix();
      inst.setMatrixAt(i, this.dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    this.scene.add(inst);
  }
}
