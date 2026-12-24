import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as CANNON from 'cannon-es';
import { WORLD_LIMIT } from './CampusMap.js';
import {
  createContactShadowTexture,
  createHeadlightBeamTexture,
  createLicensePlateTexture,
  createTireTreadTexture,
} from './TextureFactory.js';

function getRelativeMatrix(obj, root) {
  const mat = new THREE.Matrix4();
  const chain = [];
  let cur = obj;
  while (cur && cur !== root) {
    cur.updateMatrix();
    chain.push(cur.matrix);
    cur = cur.parent;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    mat.multiply(chain[i]);
  }
  return mat;
}

function mergeMeshGroup(meshes, material, { castShadow = false, receiveShadow = false, root = null } = {}) {
  const geos = [];
  for (const m of meshes) {
    let g = m.geometry.clone();
    if (root) {
      g.applyMatrix4(getRelativeMatrix(m, root));
    } else {
      m.updateMatrix();
      g.applyMatrix4(m.matrix);
    }
    if (g.index) {
      const nonIndexed = g.toNonIndexed();
      g.dispose();
      g = nonIndexed;
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    if (!g.getAttribute('uv')) {
      const posCount = g.getAttribute('position').count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
    }
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        g.deleteAttribute(attrName);
      }
    }
    geos.push(g);
  }
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  if (!merged) {
    throw new Error('mergeMeshGroup: failed to merge geometries');
  }
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/**
 * Original Villaflor Studio emerald-teal compact sports coupe (03_car.png & 04_ui.png).
 * Maintains cannon-es RaycastVehicle physics invariant:
 *   indexForwardAxis = 2, front wheels at -Z -> positive engineForce drives forward (-Z).
 */
export class Car {
  constructor(scene, physicsWorld, soundEngine, options = {}) {
    this.scene = scene;
    this.physicsWorld = physicsWorld;
    this.soundEngine = soundEngine;
    this.reducedMotion = Boolean(options.reducedMotion);
    this.onLand = options.onLand || null;
    this.onImpact = options.onImpact || null;

    this.chassisBody = null;
    this.vehicle = null;
    this.mesh = null;
    this.bodyMat = null;
    this.tailLightMat = null;
    this.headlightBeamMats = [];
    this.headlightSpot = null;
    this.flameMeshes = [];
    this.wheelMeshes = [];
    this.contactShadow = null;

    this.currentSteer = 0;
    this.upsideDownTimer = 0;
    this.airTime = 0;
    this.takeoffPos = new THREE.Vector3();
    this.wasAirborne = false;

    this.particles = [];
    this.particlesEnabled = !this.reducedMotion;
    this.particleSpawnAcc = 0;

    this.skidMarks = [];
    this.maxSkids = 72;
    this.skidIndex = 0;
    this.lastSkidPos = new THREE.Vector3(999, 0, 999);

    this.spawnX = 0;
    this.spawnZ = 52.5;

    this.buildPhysics();
    this.buildVisuals();
    this.buildParticles();
    this.buildSkidMarks();
  }

  buildPhysics() {
    const chassisShape = new CANNON.Box(new CANNON.Vec3(0.98, 0.36, 2.08));
    this.chassisBody = new CANNON.Body({
      mass: 175,
      linearDamping: 0.14,
      angularDamping: 0.52,
      material: this.physicsWorld.carMaterial,
    });
    this.chassisBody.addShape(chassisShape, new CANNON.Vec3(0, 0.16, 0));
    this.chassisBody.position.set(this.spawnX, 1.35, this.spawnZ);

    this.chassisBody.addEventListener('collide', (e) => {
      const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (impact > 2.2) {
        this.soundEngine.playImpact(Math.min(1, impact / 16));
      }
      if (impact > 3.8) {
        this.onImpact?.(Math.min(1, impact / 16));
      }
    });

    this.vehicle = new CANNON.RaycastVehicle({
      chassisBody: this.chassisBody,
      indexRightAxis: 0,
      indexUpAxis: 1,
      indexForwardAxis: 2,
    });

    const wheelOptions = {
      radius: 0.42,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 42,
      suspensionRestLength: 0.38,
      frictionSlip: 2.8,
      dampingRelaxation: 3.0,
      dampingCompression: 4.8,
      maxSuspensionForce: 110000,
      rollInfluence: 0.08,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(0, 0, 0),
      maxSuspensionTravel: 0.28,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    };

    // Front wheels (-Z is forward so yaw=0 faces North toward Central Plaza & Museum)
    const wheelCoords = [
      { x: 0.98, y: -0.08, z: -1.36 },  // front right
      { x: -0.98, y: -0.08, z: -1.36 }, // front left
      { x: 1.0, y: -0.08, z: 1.32 },    // rear right
      { x: -1.0, y: -0.08, z: 1.32 },   // rear left
    ];

    wheelCoords.forEach((p) => {
      wheelOptions.chassisConnectionPointLocal.set(p.x, p.y, p.z);
      this.vehicle.addWheel(wheelOptions);
    });

    this.vehicle.addToWorld(this.physicsWorld.world);
  }

  buildVisuals() {
    this.mesh = new THREE.Group();

    // Signature deep metallic emerald-teal paint (03_car.png & 04_ui.png)
    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x1c5d58,
      roughness: 0.19,
      metalness: 0.48,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1f2226, roughness: 0.54, metalness: 0.34 });
    const diffuserMat = new THREE.MeshStandardMaterial({ color: 0x171a1d, roughness: 0.46, metalness: 0.42 });
    const smokedBezelMat = new THREE.MeshStandardMaterial({ color: 0x14171a, roughness: 0.22, metalness: 0.55 });
    const alloyMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.28, metalness: 0.85 });
    const rotorMat = new THREE.MeshStandardMaterial({ color: 0x8d939b, roughness: 0.34, metalness: 0.84 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: 0x2b7a74, roughness: 0.32, metalness: 0.4 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce1e6, roughness: 0.14, metalness: 0.94 });
    const wheelWellMat = new THREE.MeshStandardMaterial({ color: 0x0e1012, roughness: 0.94, metalness: 0.05, side: THREE.DoubleSide });
    // Darker recessed interior so seats add subtle depth without popping out as flat blocks
    const interiorMat = new THREE.MeshStandardMaterial({ color: 0x111417, roughness: 0.9, metalness: 0.06 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x091118,
      roughness: 0.04,
      metalness: 0.24,
      transparent: true,
      opacity: 0.78,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });
    const drlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe6f2ff, emissiveIntensity: 1.75 });
    this.tailLightMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444, emissiveIntensity: 0.95 });

    // Helper: loft rings progressing front (-Z) -> rear (+Z) with outward normals.
    // Each ring traverses bottom -> right -> top -> left -> bottom (CCW viewed from -Z, CW viewed from +Z).
    const buildLoft = (rings, capStart = true, capEnd = true) => {
      const segs = rings[0].length;
      const positions = [];
      const indices = [];

      for (let i = 0; i < rings.length; i++) {
        const ring = rings[i];
        for (let j = 0; j < segs; j++) {
          positions.push(ring[j][0], ring[j][1], ring[j][2]);
        }
      }

      for (let i = 0; i < rings.length - 1; i++) {
        const r0 = i * segs;
        const r1 = (i + 1) * segs;
        for (let j = 0; j < segs; j++) {
          const j1 = (j + 1) % segs;
          indices.push(r0 + j, r0 + j1, r1 + j);
          indices.push(r0 + j1, r1 + j1, r1 + j);
        }
      }

      const addCap = (ring, outwardRear) => {
        const base = positions.length / 3;
        let cy = 0;
        let cz = 0;
        for (let j = 0; j < segs; j++) {
          cy += ring[j][1];
          cz += ring[j][2];
        }
        cy /= segs;
        cz /= segs;
        positions.push(0, cy, cz);
        for (let j = 0; j < segs; j++) {
          positions.push(ring[j][0], ring[j][1], ring[j][2]);
        }
        for (let j = 0; j < segs; j++) {
          const j1 = (j + 1) % segs;
          if (outwardRear) {
            indices.push(base, base + 1 + j, base + 1 + j1);
          } else {
            indices.push(base, base + 1 + j1, base + 1 + j);
          }
        }
      };

      if (capStart) addCap(rings[0], false);
      if (capEnd) addCap(rings[rings.length - 1], true);

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    // 1. Continuous sculpted fuselage body shell with integrated rounded wheel-arch fenders,
    // coke-bottle door waist, sculpted hood valley, muscular rear haunches & ducktail lip.
    const bodyStations = [
      { z: -2.14, hw: 0.72, yb: -0.11, yt: 0.13, dip: 0.00, rShoulder: 0.09 },
      { z: -2.02, hw: 0.88, yb: -0.15, yt: 0.22, dip: 0.02, rShoulder: 0.10 },
      { z: -1.82, hw: 0.96, yb: -0.17, yt: 0.29, dip: 0.035, rShoulder: 0.10 },
      { z: -1.58, hw: 0.995, yb: -0.17, yt: 0.345, dip: 0.045, rShoulder: 0.10 },
      { z: -1.36, hw: 1.01, yb: -0.165, yt: 0.365, dip: 0.05, rShoulder: 0.10 }, // front fender apex
      { z: -1.06, hw: 0.985, yb: -0.17, yt: 0.36, dip: 0.04, rShoulder: 0.095 },
      { z: -0.74, hw: 0.955, yb: -0.175, yt: 0.355, dip: 0.02, rShoulder: 0.09 }, // cowl / waist entry
      { z: -0.35, hw: 0.935, yb: -0.175, yt: 0.358, dip: 0.01, rShoulder: 0.085 },
      { z: 0.12, hw: 0.938, yb: -0.175, yt: 0.365, dip: 0.01, rShoulder: 0.085 },
      { z: 0.62, hw: 0.97, yb: -0.175, yt: 0.388, dip: 0.015, rShoulder: 0.095 },
      { z: 1.02, hw: 1.025, yb: -0.17, yt: 0.415, dip: 0.022, rShoulder: 0.105 },
      { z: 1.32, hw: 1.045, yb: -0.165, yt: 0.422, dip: 0.024, rShoulder: 0.11 }, // rear haunch apex
      { z: 1.62, hw: 1.01, yb: -0.165, yt: 0.398, dip: 0.018, rShoulder: 0.105 },
      { z: 1.86, hw: 0.96, yb: -0.155, yt: 0.39, dip: 0.008, rShoulder: 0.095 },
      { z: 2.00, hw: 0.90, yb: -0.135, yt: 0.428, dip: -0.012, rShoulder: 0.075 }, // integrated ducktail crest
      { z: 2.08, hw: 0.85, yb: -0.115, yt: 0.365, dip: 0.00, rShoulder: 0.07 },
      { z: 2.12, hw: 0.77, yb: -0.09, yt: 0.21, dip: 0.00, rShoulder: 0.06 },
    ];

    const bodyRings = bodyStations.map((st) => {
      const { z, hw, yb, yt, dip, rShoulder } = st;
      const h = yt - yb;
      const yDeck = yt - dip;
      // Cross-section from bottom-center -> right rocker -> right flare -> rounded shoulder -> top deck -> left mirror
      return [
        [0, yb, z],
        [hw * 0.62, yb, z],
        [hw * 0.88, yb + h * 0.06, z],
        [hw * 0.965, yb + h * 0.24, z],
        [hw * 1.0, yb + h * 0.50, z],
        [hw * 0.98, yb + h * 0.74, z],
        [hw * (0.935 - rShoulder * 0.25), yb + h * 0.90, z],
        [hw * (0.835 - rShoulder * 0.35), yt - h * 0.02, z],
        [hw * 0.54, yt, z],
        [0, yDeck, z],
        [-hw * 0.54, yt, z],
        [-hw * (0.835 - rShoulder * 0.35), yt - h * 0.02, z],
        [-hw * (0.935 - rShoulder * 0.25), yb + h * 0.90, z],
        [-hw * 0.98, yb + h * 0.74, z],
        [-hw * 1.0, yb + h * 0.50, z],
        [-hw * 0.965, yb + h * 0.24, z],
        [-hw * 0.88, yb + h * 0.06, z],
        [-hw * 0.62, yb, z],
      ];
    });

    const bodyShell = new THREE.Mesh(buildLoft(bodyRings, true, true), this.bodyMat);
    bodyShell.castShadow = true;
    bodyShell.receiveShadow = true;
    this.mesh.add(bodyShell);

    // Subtle integrated dark wheel-arch liners recessed safely inside the fenders for realistic depth
    const archGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.22, 14, 1, true, 0, Math.PI);
    archGeo.rotateZ(Math.PI / 2);
    [
      { x: 0.86, y: -0.06, z: -1.36 },
      { x: -0.86, y: -0.06, z: -1.36 },
      { x: 0.88, y: -0.06, z: 1.32 },
      { x: -0.88, y: -0.06, z: 1.32 },
    ].forEach((aw) => {
      const liner = new THREE.Mesh(archGeo, wheelWellMat);
      liner.position.set(aw.x, aw.y, aw.z);
      this.mesh.add(liner);
    });

    // Low dark charcoal aero rocker skirts tucked flush along the pinched waist
    [-0.93, 0.93].forEach((x) => {
      const skirt = new THREE.Mesh(new RoundedBoxGeometry(0.11, 0.08, 1.88, 2, 0.025), trimMat);
      skirt.position.set(x, -0.175, -0.02);
      this.mesh.add(skirt);
    });

    // Front chin splitter + wide slatted intake grille + sculpted corner air curtains
    const splitter = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.075, 0.46, 2, 0.03), trimMat);
    splitter.position.set(0, -0.175, -1.96);
    this.mesh.add(splitter);

    const grille = new THREE.Mesh(new RoundedBoxGeometry(1.12, 0.22, 0.14, 2, 0.03), trimMat);
    grille.position.set(0, -0.04, -2.07);
    this.mesh.add(grille);
    [-0.07, 0.0, 0.07].forEach((sy) => {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.02, 0.14), diffuserMat);
      slat.position.set(0, sy - 0.04, -2.09);
      this.mesh.add(slat);
    });
    [-0.71, 0.71].forEach((dx) => {
      const duct = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.21, 0.12, 2, 0.025), trimMat);
      duct.position.set(dx, -0.035, -2.04);
      duct.rotation.y = dx > 0 ? -0.26 : 0.26;
      this.mesh.add(duct);
    });

    // 2. Strongly tapered fastback cabin greenhouse (base ~1.54 wide -> roof crown ~1.20 wide)
    // Eliminates the boxy stepped look from the rear chase camera view (03_car.png & 04_ui.png).
    const cabinStations = [
      { z: -0.78, yb: 0.32, yt: 0.36, bhw: 0.70, thw: 0.62, crown: 0.01 },
      { z: -0.58, yb: 0.33, yt: 0.56, bhw: 0.75, thw: 0.60, crown: 0.022 },
      { z: -0.32, yb: 0.33, yt: 0.79, bhw: 0.77, thw: 0.59, crown: 0.030 },
      { z: -0.02, yb: 0.34, yt: 0.925, bhw: 0.77, thw: 0.60, crown: 0.036 },
      { z: 0.34, yb: 0.345, yt: 0.935, bhw: 0.77, thw: 0.605, crown: 0.038 },
      { z: 0.68, yb: 0.35, yt: 0.875, bhw: 0.765, thw: 0.59, crown: 0.034 },
      { z: 1.02, yb: 0.36, yt: 0.725, bhw: 0.745, thw: 0.565, crown: 0.028 },
      { z: 1.32, yb: 0.365, yt: 0.545, bhw: 0.70, thw: 0.535, crown: 0.020 },
      { z: 1.56, yb: 0.355, yt: 0.405, bhw: 0.63, thw: 0.48, crown: 0.010 },
    ];

    const makeCabinRing = (st, inset = 0) => {
      const { z, yb, yt, bhw, thw, crown } = st;
      const b = Math.max(0.1, bhw - inset);
      const t = Math.max(0.1, thw - inset);
      const h = Math.max(0.01, yt - yb);
      // Smooth convex tumblehome sides curving inward toward the crowned roof
      const m1x = b + (t - b) * 0.24 + 0.025;
      const m2x = b + (t - b) * 0.68 + 0.018;
      return [
        [0, yb, z],
        [b, yb, z],
        [m1x, yb + h * 0.36, z],
        [m2x, yb + h * 0.74, z],
        [t, yt - 0.015, z],
        [t * 0.55, yt + crown * 0.78, z],
        [0, yt + crown, z],
        [-t * 0.55, yt + crown * 0.78, z],
        [-t, yt - 0.015, z],
        [-m2x, yb + h * 0.74, z],
        [-m1x, yb + h * 0.36, z],
        [-b, yb, z],
      ];
    };

    const cabinGlass = new THREE.Mesh(buildLoft(cabinStations.map((st) => makeCabinRing(st, 0)), true, true), glassMat);
    cabinGlass.castShadow = true;
    this.mesh.add(cabinGlass);

    // Contoured metallic emerald-teal roof crown hugging the exact cabin tumblehome curve
    const roofStations = cabinStations.filter((st) => st.z >= -0.04 && st.z <= 0.70);
    const roofRings = roofStations.map((st) => {
      const t = st.thw + 0.008;
      const yt = st.yt + 0.008;
      const c = st.crown + 0.01;
      const yUnder = yt - 0.028;
      return [
        [0, yUnder, st.z],
        [t * 0.96, yUnder, st.z],
        [t * 1.02, yt - 0.01, st.z],
        [t * 0.56, yt + c * 0.78, st.z],
        [0, yt + c, st.z],
        [-t * 0.56, yt + c * 0.78, st.z],
        [-t * 1.02, yt - 0.01, st.z],
        [-t * 0.96, yUnder, st.z],
      ];
    });
    const roofCap = new THREE.Mesh(buildLoft(roofRings, true, true), this.bodyMat);
    roofCap.castShadow = true;
    this.mesh.add(roofCap);

    // Sleek painted fastback A-pillar -> roof-rail -> C-pillar haunch arches framing the dark glass
    [-1, 1].forEach((side) => {
      const archCurve = new THREE.CatmullRomCurve3(
        cabinStations.map((st) => new THREE.Vector3(side * (st.thw + 0.006), st.yt - 0.012, st.z))
      );
      const archGeo = new THREE.TubeGeometry(archCurve, 22, 0.036, 8, false);
      const archMesh = new THREE.Mesh(archGeo, this.bodyMat);
      archMesh.castShadow = true;
      this.mesh.add(archMesh);

      // Subtle dark rear quarter C-pillar outer blend into the body shoulder
      const haunchCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.59, 0.87, 0.68),
        new THREE.Vector3(side * 0.635, 0.72, 1.02),
        new THREE.Vector3(side * 0.68, 0.53, 1.32),
        new THREE.Vector3(side * 0.71, 0.39, 1.58),
      ]);
      const haunchPillar = new THREE.Mesh(new THREE.TubeGeometry(haunchCurve, 14, 0.044, 8, false), this.bodyMat);
      haunchPillar.castShadow = true;
      this.mesh.add(haunchPillar);
    });

    // Subtle darkened interior seats & steering wheel (recessed so they never look boxy from behind)
    const seatTub = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.16, 1.15, 2, 0.04), interiorMat);
    seatTub.position.set(0, 0.39, 0.16);
    this.mesh.add(seatTub);

    [-0.32, 0.32].forEach((sx) => {
      const seat = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.34, 0.12, 2, 0.05), interiorMat);
      seat.position.set(sx, 0.52, 0.28);
      seat.rotation.x = -0.24;
      this.mesh.add(seat);
    });
    const steering = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 6, 14), interiorMat);
    steering.position.set(-0.32, 0.58, -0.22);
    steering.rotation.x = 0.42;
    this.mesh.add(steering);

    // Sculpted aerodynamic side mirrors
    [-0.95, 0.95].forEach((x) => {
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.075), trimMat);
      stalk.position.set(x * 0.91, 0.46, -0.42);
      this.mesh.add(stalk);
      const housing = new THREE.Mesh(new RoundedBoxGeometry(0.21, 0.11, 0.14, 2, 0.04), trimMat);
      housing.position.set(x * 1.0, 0.50, -0.42);
      housing.castShadow = true;
      this.mesh.add(housing);
    });

    // Rear diffuser + brushed chrome accent trim + twin chrome exhaust tips + nitro boost cones
    const diffuser = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.22, 0.20, 3, 0.05), diffuserMat);
    diffuser.position.set(0, -0.09, 2.04);
    this.mesh.add(diffuser);

    // Thin brushed chrome horizontal accent bar along the upper rear diffuser lip
    const diffuserChromeTrim = new THREE.Mesh(new RoundedBoxGeometry(1.38, 0.022, 0.05, 2, 0.008), chromeMat);
    diffuserChromeTrim.position.set(0, 0.02, 2.13);
    this.mesh.add(diffuserChromeTrim);

    // Subtle vertical diffuser aero strakes
    [-0.24, 0, 0.24].forEach((fx) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.16, 0.08), trimMat);
      fin.position.set(fx, -0.10, 2.125);
      this.mesh.add(fin);
    });

    const flameGeo = new THREE.ConeGeometry(0.11, 0.95, 10);
    flameGeo.rotateX(Math.PI / 2);
    [-0.52, 0.52].forEach((ex) => {
      const tipOuter = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.105, 0.16, 2, 0.03), chromeMat);
      tipOuter.position.set(ex, -0.095, 2.10);
      this.mesh.add(tipOuter);
      const tipInner = new THREE.Mesh(new RoundedBoxGeometry(0.19, 0.062, 0.17, 2, 0.02), trimMat);
      tipInner.position.set(ex, -0.095, 2.105);
      this.mesh.add(tipInner);

      const flameMat = new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(ex, -0.095, 2.62);
      flame.visible = false;
      flame.userData.noMerge = true;
      this.mesh.add(flame);
      this.flameMeshes.push(flame);
    });

    // Crisp JV trunk badge mounted flush on the rear deck fascia (04_ui.png)
    const badgeTex = createLicensePlateTexture('JV');
    const badgeMat = new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.26, metalness: 0.38 });
    const badgeBezel = new THREE.Mesh(new RoundedBoxGeometry(0.45, 0.17, 0.026, 2, 0.01), smokedBezelMat);
    badgeBezel.position.set(0, 0.19, 2.115);
    this.mesh.add(badgeBezel);
    const rearBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.15), badgeMat);
    rearBadge.position.set(0, 0.19, 2.13);
    rearBadge.userData.noMerge = true;
    this.mesh.add(rearBadge);

    // Sharp angular front LED DRL headlights + sleek contoured wrap-around rear LED light-blades
    const beamTex = createHeadlightBeamTexture();
    [-0.66, 0.66].forEach((x) => {
      const side = Math.sign(x);
      // Front smoked headlight housing hugging the curved nose
      const hlHousing = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.11, 0.22, 2, 0.03), smokedBezelMat);
      hlHousing.position.set(x, 0.20, -1.96);
      hlHousing.rotation.y = side > 0 ? -0.26 : 0.26;
      this.mesh.add(hlHousing);

      const hlLed = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.032, 0.05), drlMat);
      hlLed.position.set(x, 0.195, -2.065);
      hlLed.rotation.y = side > 0 ? -0.26 : 0.26;
      this.mesh.add(hlLed);

      const hlTick = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.05), drlMat);
      hlTick.position.set(x + side * 0.145, 0.225, -2.01);
      hlTick.rotation.y = side > 0 ? -0.26 : 0.26;
      hlTick.rotation.z = side > 0 ? 0.42 : -0.42;
      this.mesh.add(hlTick);

      // Sleek wrap-around smoked rear taillight bezel + signature dual LED light-blade (04_ui.png)
      const tlGroup = new THREE.Group();
      tlGroup.position.set(side * 0.56, 0.275, 2.075);
      tlGroup.rotation.y = side * 0.14;

      const tlBezel = new THREE.Mesh(new RoundedBoxGeometry(0.54, 0.11, 0.085, 2, 0.025), smokedBezelMat);
      tlGroup.add(tlBezel);

      // Upper continuous red light-blade
      const tlTopBar = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.026, 0.03, 1, 0.008), this.tailLightMat);
      tlTopBar.position.set(0, 0.022, 0.035);
      tlGroup.add(tlTopBar);

      // Outer vertical wrap return corner connecting upper & lower blades
      const tlCorner = new THREE.Mesh(new RoundedBoxGeometry(0.032, 0.068, 0.032, 1, 0.008), this.tailLightMat);
      tlCorner.position.set(side * 0.215, 0.0, 0.032);
      tlGroup.add(tlCorner);

      // Shorter lower return blade angled sleekly inward
      const tlLowerBar = new THREE.Mesh(new RoundedBoxGeometry(0.30, 0.022, 0.028, 1, 0.008), this.tailLightMat);
      tlLowerBar.position.set(side * 0.08, -0.024, 0.035);
      tlLowerBar.rotation.z = side * 0.04;
      tlGroup.add(tlLowerBar);

      // Side wrap-around amber/red blade edge hugging the rear quarter fender
      const tlWrap = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.056, 0.052, 2, 0.018), smokedBezelMat);
      tlWrap.position.set(side * 0.28, 0.005, -0.05);
      tlWrap.rotation.y = side * 0.62;
      tlGroup.add(tlWrap);
      const tlWrapLed = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.02), this.tailLightMat);
      tlWrapLed.position.set(side * 0.295, 0.008, -0.042);
      tlWrapLed.rotation.y = side * 0.62;
      tlGroup.add(tlWrapLed);

      this.mesh.add(tlGroup);

      const beamMat = new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        opacity: 0.04,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 8.2), beamMat);
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(x, -0.44, -6.0);
      beam.userData.noMerge = true;
      this.mesh.add(beam);
      this.headlightBeamMats.push(beamMat);
    });

    // Batch static chassis meshes by exact material reference to cut draw calls
    const batchGroups = new Map();
    const toRemove = [];
    const disposedGeos = new Set();
    const collectStatic = (node) => {
      for (const child of node.children) {
        if (child.isMesh) {
          if (
            child.userData.noMerge ||
            this.flameMeshes.includes(child) ||
            this.headlightBeamMats.includes(child.material) ||
            child === rearBadge
          ) {
            continue;
          }
          let list = batchGroups.get(child.material);
          if (!list) {
            list = [];
            batchGroups.set(child.material, list);
          }
          list.push(child);
        } else if (child.isGroup) {
          collectStatic(child);
        }
      }
    };
    collectStatic(this.mesh);

    for (const [mat, meshes] of batchGroups.entries()) {
      if (meshes.length <= 1) continue;
      const castShadow = meshes.some((m) => m.castShadow);
      const receiveShadow = meshes.some((m) => m.receiveShadow);
      const merged = mergeMeshGroup(meshes, mat, { castShadow, receiveShadow, root: this.mesh });
      this.mesh.add(merged);
      for (const m of meshes) {
        toRemove.push(m);
        disposedGeos.add(m.geometry);
      }
    }
    for (const m of toRemove) {
      if (m.parent) m.parent.remove(m);
    }
    for (const g of disposedGeos) {
      g.dispose();
    }
    for (const child of [...this.mesh.children]) {
      if (child.isGroup && child.children.length === 0) {
        this.mesh.remove(child);
      }
    }

    // Headlight SpotLight (ramps up in Sunset / Night)
    this.headlightSpot = new THREE.SpotLight(0xffe9be, 0, 38, Math.PI / 5, 0.52, 1.35);
    this.headlightSpot.position.set(0, 0.42, -1.95);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, -0.35, -16);
    this.mesh.add(spotTarget);
    this.headlightSpot.target = spotTarget;
    this.mesh.add(this.headlightSpot);

    this.scene.add(this.mesh);

    // Soft contact shadow blob synced beneath the coupe
    const shadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 5.2), shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(this.spawnX, 0.035, this.spawnZ);
    this.scene.add(this.contactShadow);

    // Low-profile tires + dark gunmetal 7-spoke alloy rims + brake rotors & teal calipers
    const treadTex = createTireTreadTexture();
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x181a1c,
      roughness: 0.88,
      bumpMap: treadTex,
      bumpScale: 0.025,
    });

    const tireGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const barrelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.36, 20);
    barrelGeo.rotateZ(Math.PI / 2);
    const rotorGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.375, 16);
    rotorGeo.rotateZ(Math.PI / 2);
    const caliperGeo = new THREE.BoxGeometry(0.38, 0.12, 0.09);
    const spokeGeo = new THREE.BoxGeometry(0.39, 0.52, 0.045);
    const lugGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.4, 10);
    lugGeo.rotateZ(Math.PI / 2);

    const alloyParts = [];
    for (let s = 0; s < 7; s++) {
      const spoke = new THREE.Mesh(spokeGeo, alloyMat);
      spoke.rotation.x = (s / 7) * Math.PI * 2;
      alloyParts.push(spoke);
    }
    alloyParts.push(new THREE.Mesh(lugGeo, alloyMat));
    const alloyGeo = mergeMeshGroup(alloyParts, alloyMat).geometry;
    spokeGeo.dispose();
    lugGeo.dispose();

    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      tire.receiveShadow = true;
      group.add(tire);

      group.add(new THREE.Mesh(barrelGeo, trimMat));
      group.add(new THREE.Mesh(rotorGeo, rotorMat));

      const caliper = new THREE.Mesh(caliperGeo, caliperMat);
      caliper.position.set(0, 0.05, -0.12);
      group.add(caliper);

      group.add(new THREE.Mesh(alloyGeo, alloyMat));

      this.wheelMeshes.push(group);
      this.scene.add(group);
    }
  }

  buildParticles() {
    const geo = new THREE.DodecahedronGeometry(0.2, 0);
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe6dfd3,
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.5,
      });
    }
  }

  buildSkidMarks() {
    const geo = new THREE.PlaneGeometry(0.3, 0.8);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x161719,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    for (let i = 0; i < 120; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.position.y = 0.025;
      this.scene.add(m);
      this.skidMarks.push(m);
    }
  }

  applyQuality(profile) {
    this.maxSkids = profile.maxSkids;
    this.particlesEnabled = Boolean(profile.particles) && !this.reducedMotion;
    for (let i = this.maxSkids; i < this.skidMarks.length; i++) {
      this.skidMarks[i].visible = false;
    }
  }

  spawnSkidPair(yaw) {
    if (this.reducedMotion || this.maxSkids <= 0) return;
    const offsets = [
      new THREE.Vector3(1.0, 0, 1.32),
      new THREE.Vector3(-1.0, 0, 1.32),
    ];
    offsets.forEach((off) => {
      off.applyQuaternion(this.mesh.quaternion).add(this.mesh.position);
      const quad = this.skidMarks[this.skidIndex % this.maxSkids];
      this.skidIndex = (this.skidIndex + 1) % this.maxSkids;
      quad.position.set(off.x, 0.025, off.z);
      quad.rotation.y = yaw;
      quad.visible = true;
    });
  }

  spawnParticle(pos, colorHex = 0xe6dfd3, scale = 0.65, opacity = 0.48) {
    if (!this.particlesEnabled) return;
    const p = this.particles.find((item) => item.life <= 0);
    if (!p) return;

    p.life = 0.38 + Math.random() * 0.22;
    p.maxLife = p.life;
    p.mesh.visible = true;
    p.mesh.position.copy(pos);
    p.mesh.position.y = Math.max(0.16, p.mesh.position.y);
    p.mesh.scale.setScalar(scale);
    p.mesh.material.color.setHex(colorHex);
    p.mesh.material.opacity = opacity;
    p.vel.set(
      (Math.random() - 0.5) * 2.1,
      0.9 + Math.random() * 1.3,
      (Math.random() - 0.5) * 2.1
    );
  }

  spawnDustRing(center, count = 8) {
    if (!this.particlesEnabled) return;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      this.spawnParticle(
        new THREE.Vector3(center.x + Math.cos(angle) * 1.25, 0.22, center.z + Math.sin(angle) * 1.25),
        0xe5ddd0,
        0.85,
        0.58
      );
    }
  }

  setBodyColor(hex) {
    if (this.bodyMat) {
      this.bodyMat.color.set(hex);
    }
  }

  setHeadlightIntensity(level) {
    this.headlightBeamMats.forEach((mat) => {
      mat.opacity = level;
    });
    if (this.headlightSpot) {
      this.headlightSpot.intensity = level > 0.2 ? (level - 0.14) * 52 : 0;
    }
  }

  applyBoostPad(dirX, dirZ, speedBoost = 16) {
    const v = this.chassisBody.velocity;
    v.x += dirX * speedBoost;
    v.z += dirZ * speedBoost;
    const horiz = Math.hypot(v.x, v.z);
    if (horiz > 36) {
      const scale = 36 / horiz;
      v.x *= scale;
      v.z *= scale;
    }
    this.chassisBody.wakeUp();
    for (let i = 0; i < 8; i++) {
      this.spawnParticle(
        new THREE.Vector3(
          this.mesh.position.x + (Math.random() - 0.5) * 1.5,
          0.32,
          this.mesh.position.z + (Math.random() - 0.5) * 1.5
        ),
        0x5eead4,
        1.1,
        0.85
      );
    }
  }

  update(dt, controls) {
    const vel = this.chassisBody.velocity;
    const speed = vel.length();

    const forwardVec = new THREE.Vector3(0, 0, -1).applyQuaternion(this.chassisBody.quaternion);
    const rightVec = new THREE.Vector3(1, 0, 0).applyQuaternion(this.chassisBody.quaternion);
    const threeVel = new THREE.Vector3(vel.x, vel.y, vel.z);
    const forwardSpeed = threeVel.dot(forwardVec);
    const lateralSpeed = Math.abs(threeVel.dot(rightVec));

    const speedFactor = Math.min(1, speed / 28);
    const maxSteer = 0.56 - speedFactor * 0.26;
    const hasSteerOverride = Number.isFinite(controls.steerOverride);
    const targetSteer = hasSteerOverride
      ? THREE.MathUtils.clamp(controls.steerOverride, -maxSteer, maxSteer)
      : (controls.left ? maxSteer : controls.right ? -maxSteer : 0);
    const steerRate = targetSteer === 0 ? 13 : (hasSteerOverride ? 11 : 9.5);
    this.currentSteer += (targetSteer - this.currentSteer) * Math.min(1, dt * steerRate);

    // CRITICAL: positive engineForce drives forward toward -Z (North when yaw=0)
    const isBoosting = Boolean(controls.boost && controls.forward);
    const throttleScale = Number.isFinite(controls.throttleScale) ? THREE.MathUtils.clamp(controls.throttleScale, 0, 1) : 1;
    const baseForce = (isBoosting ? 1480 : 880) * throttleScale;
    let engineForce = 0;
    let frontBrake = 0;
    let rearBrake = 0;

    if (controls.forward) {
      if (forwardSpeed < -1.5) {
        frontBrake = 32;
        rearBrake = 32;
      } else {
        engineForce = baseForce;
      }
    } else if (controls.backward) {
      if (forwardSpeed > 1.5) {
        frontBrake = 32;
        rearBrake = 32;
      } else {
        engineForce = -baseForce * 0.72;
      }
    } else if (!controls.brake) {
      const arrivalBrake = Number.isFinite(controls.brakeScale) ? THREE.MathUtils.clamp(controls.brakeScale, 0, 1) * 28 : 0;
      frontBrake = Math.max(2.2, arrivalBrake);
      rearBrake = Math.max(2.2, arrivalBrake);
    }

    const maxSpeed = isBoosting ? 34 : 23;
    if (speed > maxSpeed) engineForce *= 0.22;

    const isHandbrakeDrift = Boolean(controls.brake && speed > 4.0);
    if (controls.brake) {
      frontBrake = isHandbrakeDrift ? 5 : 28;
      rearBrake = isHandbrakeDrift ? 26 : 36;
    }
    this.vehicle.wheelInfos[0].frictionSlip = isHandbrakeDrift ? 3.0 : 2.8;
    this.vehicle.wheelInfos[1].frictionSlip = isHandbrakeDrift ? 3.0 : 2.8;
    this.vehicle.wheelInfos[2].frictionSlip = isHandbrakeDrift ? 0.92 : 2.8;
    this.vehicle.wheelInfos[3].frictionSlip = isHandbrakeDrift ? 0.92 : 2.8;

    this.vehicle.setSteeringValue(this.currentSteer, 0);
    this.vehicle.setSteeringValue(this.currentSteer, 1);
    for (let i = 0; i < 4; i++) {
      this.vehicle.applyEngineForce(engineForce, i);
    }
    this.vehicle.setBrake(frontBrake, 0);
    this.vehicle.setBrake(frontBrake, 1);
    this.vehicle.setBrake(rearBrake, 2);
    this.vehicle.setBrake(rearBrake, 3);

    if (isBoosting && speed < maxSpeed) {
      this.chassisBody.velocity.x += forwardVec.x * 5.6 * dt;
      this.chassisBody.velocity.z += forwardVec.z * 5.6 * dt;
    }

    if (isBoosting && speed > 2) {
      this.soundEngine.playBoost();
    }

    // Clamp cleanly inside campus boundaries
    const pos = this.chassisBody.position;
    if (pos.x < WORLD_LIMIT.minX) {
      pos.x = WORLD_LIMIT.minX;
      this.chassisBody.velocity.x = Math.abs(this.chassisBody.velocity.x) * 0.35;
    } else if (pos.x > WORLD_LIMIT.maxX) {
      pos.x = WORLD_LIMIT.maxX;
      this.chassisBody.velocity.x = -Math.abs(this.chassisBody.velocity.x) * 0.35;
    }
    if (pos.z < WORLD_LIMIT.minZ) {
      pos.z = WORLD_LIMIT.minZ;
      this.chassisBody.velocity.z = Math.abs(this.chassisBody.velocity.z) * 0.35;
    } else if (pos.z > WORLD_LIMIT.maxZ) {
      pos.z = WORLD_LIMIT.maxZ;
      this.chassisBody.velocity.z = -Math.abs(this.chassisBody.velocity.z) * 0.35;
    }

    // Auto-upright if flipped
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.chassisBody.quaternion);
    if (up.y < 0.2) {
      this.upsideDownTimer += dt;
      if (this.upsideDownTimer > 1.4) {
        this.upright();
        this.upsideDownTimer = 0;
      }
    } else {
      this.upsideDownTimer = 0;
    }

    this.mesh.position.copy(this.chassisBody.position);
    this.mesh.quaternion.copy(this.chassisBody.quaternion);

    let wheelsInContact = 0;
    for (let i = 0; i < this.vehicle.wheelInfos.length; i++) {
      this.vehicle.updateWheelTransform(i);
      const wi = this.vehicle.wheelInfos[i];
      if (wi.isInContact) wheelsInContact++;
      this.wheelMeshes[i].position.copy(wi.worldTransform.position);
      this.wheelMeshes[i].quaternion.copy(wi.worldTransform.quaternion);
    }

    const isAirborne = wheelsInContact === 0 && pos.y > 1.4;
    if (isAirborne) {
      if (!this.wasAirborne) {
        this.takeoffPos.copy(pos);
        this.airTime = 0;
      }
      this.airTime += dt;
    } else if (this.wasAirborne && this.airTime > 0.4) {
      const distance = Math.hypot(pos.x - this.takeoffPos.x, pos.z - this.takeoffPos.z);
      this.soundEngine.playLanding(Math.min(1, this.airTime));
      this.spawnDustRing(pos, 8);
      this.onLand?.({ airTime: this.airTime, distance });
      this.airTime = 0;
    }
    this.wasAirborne = isAirborne;

    const yaw = this.getHeading();
    const heightAboveGround = Math.max(0, pos.y - 1.0);
    this.contactShadow.position.set(pos.x, 0.035, pos.z);
    this.contactShadow.rotation.z = yaw - Math.PI;
    this.contactShadow.scale.setScalar(1 + Math.min(0.85, heightAboveGround * 0.14));
    this.contactShadow.material.opacity = Math.max(0.14, 0.72 - heightAboveGround * 0.12);

    this.flameMeshes.forEach((flame) => {
      flame.visible = isBoosting && this.particlesEnabled;
      if (flame.visible) {
        flame.scale.set(0.95, 0.95, 0.78 + Math.random() * 0.6);
      }
    });

    this.tailLightMat.emissiveIntensity = controls.brake || controls.backward ? 3.2 : 0.95;

    const isDrifting = !isAirborne && (isHandbrakeDrift || (lateralSpeed > 3.6 && speed > 5.5));
    if (isDrifting) {
      this.soundEngine.updateDrift(Math.min(1, lateralSpeed / 9.5 + (isHandbrakeDrift ? 0.35 : 0)));
      if (this.mesh.position.distanceTo(this.lastSkidPos) > 0.62) {
        this.spawnSkidPair(yaw);
        this.lastSkidPos.copy(this.mesh.position);
      }
    } else {
      this.soundEngine.updateDrift(0);
    }

    this.particleSpawnAcc += dt;
    if ((isBoosting || isDrifting) && speed > 2.4 && this.particleSpawnAcc > 0.05) {
      this.particleSpawnAcc = 0;
      const rearOffset = new THREE.Vector3((Math.random() - 0.5) * 1.1, 0.18, 2.25).applyQuaternion(this.mesh.quaternion);
      this.spawnParticle(
        this.mesh.position.clone().add(rearOffset),
        isBoosting ? 0x5eead4 : 0xe5dfd3,
        isBoosting ? 0.85 : 0.7,
        isBoosting ? 0.7 : 0.45
      );
    }

    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      const t = p.life / p.maxLife;
      p.mesh.scale.setScalar(0.35 + (1 - t) * 1.05);
      p.mesh.material.opacity = t * 0.55;
    }

    this.soundEngine.updateEngine(speed, isBoosting, controls.forward || controls.backward);

    return {
      speed,
      forwardSpeed,
      velocity: threeVel,
      isBoosting,
      isDrifting,
      isAirborne,
    };
  }

  getPosition() {
    return this.mesh.position;
  }

  getHeading() {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.chassisBody.quaternion);
    return Math.atan2(forward.x, forward.z);
  }

  upright() {
    const yaw = this.getHeading();
    this.chassisBody.position.y += 1.4;
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);
    this.chassisBody.quaternion.setFromEuler(0, yaw - Math.PI, 0);
    this.chassisBody.wakeUp();
  }

  teleportTo(x, z, yaw = 0) {
    this.chassisBody.position.set(x, 1.45, z);
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);
    this.chassisBody.quaternion.setFromEuler(0, yaw, 0);
    this.chassisBody.wakeUp();
    this.mesh.position.copy(this.chassisBody.position);
    this.mesh.quaternion.copy(this.chassisBody.quaternion);
    this.lastSkidPos.set(999, 0, 999);
    this.airTime = 0;
    this.wasAirborne = false;
  }
}
