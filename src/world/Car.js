import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as CANNON from 'cannon-es';
import { WORLD_LIMIT } from './CampusMap.js';
import {
  createContactShadowTexture,
  createHeadlightBeamTexture,
  createLicensePlateTexture,
  createTireTreadTexture,
} from './TextureFactory.js';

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

    // Signature deep metallic emerald-teal paint (03_car.png)
    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x1c5d58,
      roughness: 0.2,
      metalness: 0.46,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x202327, roughness: 0.56, metalness: 0.32 });
    const diffuserMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.48, metalness: 0.4 });
    const alloyMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.28, metalness: 0.85 });
    const rotorMat = new THREE.MeshStandardMaterial({ color: 0x8d939b, roughness: 0.34, metalness: 0.84 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: 0x2b7a74, roughness: 0.32, metalness: 0.4 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.16, metalness: 0.92 });
    const interiorMat = new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.78, metalness: 0.08 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x101820,
      roughness: 0.05,
      metalness: 0.18,
      transparent: true,
      opacity: 0.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    const drlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xe6f2ff, emissiveIntensity: 1.7 });
    this.tailLightMat = new THREE.MeshStandardMaterial({ color: 0x8a1c1c, emissive: 0xef4444, emissiveIntensity: 0.95 });

    // Sculpted wide low lower body tub
    const lowerTub = new THREE.Mesh(new RoundedBoxGeometry(1.94, 0.46, 4.18, 4, 0.14), this.bodyMat);
    lowerTub.position.set(0, 0.02, 0.02);
    lowerTub.castShadow = true;
    lowerTub.receiveShadow = true;
    this.mesh.add(lowerTub);

    // Sculpted upper beltline deck
    const upperDeck = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.26, 3.84, 3, 0.1), this.bodyMat);
    upperDeck.position.set(0, 0.26, 0.04);
    upperDeck.castShadow = true;
    this.mesh.add(upperDeck);

    // Long sculpted sports coupe hood tapering toward nose
    const hood = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.2, 1.56, 3, 0.08), this.bodyMat);
    hood.position.set(0, 0.31, -1.24);
    hood.rotation.x = 0.095;
    hood.castShadow = true;
    this.mesh.add(hood);

    // Subtle hood power creases
    [-0.44, 0.44].forEach((cx) => {
      const crease = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.05, 1.24, 2, 0.02), this.bodyMat);
      crease.position.set(cx, 0.4, -1.16);
      crease.rotation.x = 0.095;
      this.mesh.add(crease);
    });

    // Flared front & rear wheel-arch haunches
    const haunchGeo = new RoundedBoxGeometry(0.28, 0.24, 1.12, 3, 0.09);
    [
      { x: 0.94, y: 0.24, z: -1.32 },
      { x: -0.94, y: 0.24, z: -1.32 },
      { x: 0.98, y: 0.27, z: 1.28 },
      { x: -0.98, y: 0.27, z: 1.28 },
    ].forEach((h) => {
      const arch = new THREE.Mesh(haunchGeo, this.bodyMat);
      arch.position.set(h.x, h.y, h.z);
      arch.castShadow = true;
      this.mesh.add(arch);
    });

    // Low dark charcoal aero rocker skirts
    [-0.96, 0.96].forEach((x) => {
      const skirt = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.09, 2.02, 2, 0.025), trimMat);
      skirt.position.set(x, -0.18, -0.02);
      this.mesh.add(skirt);
    });

    // Front chin splitter + wide slatted intake grille + corner air ducts
    const splitter = new THREE.Mesh(new RoundedBoxGeometry(1.98, 0.08, 0.48, 2, 0.03), trimMat);
    splitter.position.set(0, -0.19, -2.0);
    this.mesh.add(splitter);

    const grille = new THREE.Mesh(new RoundedBoxGeometry(1.18, 0.24, 0.14, 2, 0.03), trimMat);
    grille.position.set(0, -0.04, -2.05);
    this.mesh.add(grille);
    [-0.08, 0.0, 0.08].forEach((sy) => {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.022, 0.15), diffuserMat);
      slat.position.set(0, sy - 0.04, -2.07);
      this.mesh.add(slat);
    });
    [-0.76, 0.76].forEach((dx) => {
      const duct = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.24, 0.12, 2, 0.02), trimMat);
      duct.position.set(dx, -0.04, -2.03);
      this.mesh.add(duct);
    });

    // Fastback coupe cabin silhouette using extruded side profile (sleek & aerodynamic!)
    const cabShape = new THREE.Shape();
    cabShape.moveTo(-0.84, 0.0);    // windshield base
    cabShape.quadraticCurveTo(-0.35, 0.56, 0.08, 0.62); // front roof apex
    cabShape.lineTo(0.45, 0.6);     // roof crown
    cabShape.quadraticCurveTo(0.95, 0.52, 1.56, 0.04);  // fastback taper
    cabShape.lineTo(1.56, 0.0);
    cabShape.closePath();

    const cabGeo = new THREE.ExtrudeGeometry(cabShape, {
      depth: 1.46,
      bevelEnabled: true,
      bevelSize: 0.06,
      bevelThickness: 0.06,
      bevelSegments: 3,
    });
    cabGeo.translate(0, 0, -0.73);
    cabGeo.rotateY(-Math.PI / 2); // align front windshield toward -Z

    const cabinGlass = new THREE.Mesh(cabGeo, glassMat);
    cabinGlass.position.set(0, 0.34, 0.24);
    cabinGlass.castShadow = true;
    this.mesh.add(cabinGlass);

    // Metallic emerald-teal roof cap & subtle rear spoiler lip
    const roofCap = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.075, 1.08, 3, 0.03), this.bodyMat);
    roofCap.position.set(0, 0.96, 0.22);
    roofCap.rotation.x = -0.04;
    roofCap.castShadow = true;
    this.mesh.add(roofCap);

    const lip = new THREE.Mesh(new RoundedBoxGeometry(1.58, 0.065, 0.22, 2, 0.02), this.bodyMat);
    lip.position.set(0, 0.44, 1.98);
    lip.rotation.x = 0.24;
    this.mesh.add(lip);

    // Subtle interior seats & steering wheel visible through tinted glass
    [-0.36, 0.36].forEach((sx) => {
      const seat = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.44, 0.16, 2, 0.04), interiorMat);
      seat.position.set(sx, 0.56, 0.32);
      seat.rotation.x = -0.18;
      this.mesh.add(seat);
    });
    const steering = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 6, 14), trimMat);
    steering.position.set(-0.36, 0.62, -0.2);
    steering.rotation.x = 0.4;
    this.mesh.add(steering);

    // Sculpted aerodynamic side mirrors
    [-0.98, 0.98].forEach((x) => {
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.08), trimMat);
      stalk.position.set(x * 0.92, 0.48, -0.42);
      this.mesh.add(stalk);
      const housing = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.12, 0.15, 2, 0.04), trimMat);
      housing.position.set(x * 1.02, 0.52, -0.42);
      housing.castShadow = true;
      this.mesh.add(housing);
    });

    // Rear diffuser + twin chrome-trimmed exhaust tips + nitro boost cones
    const diffuser = new THREE.Mesh(new RoundedBoxGeometry(1.78, 0.24, 0.22, 2, 0.04), diffuserMat);
    diffuser.position.set(0, -0.12, 2.08);
    this.mesh.add(diffuser);

    const flameGeo = new THREE.ConeGeometry(0.12, 0.95, 10);
    flameGeo.rotateX(Math.PI / 2);
    [-0.58, 0.58].forEach((ex) => {
      const tipOuter = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.11, 0.16, 2, 0.02), chromeMat);
      tipOuter.position.set(ex, -0.12, 2.15);
      this.mesh.add(tipOuter);
      const tipInner = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.065, 0.17), trimMat);
      tipInner.position.set(ex, -0.12, 2.155);
      this.mesh.add(tipInner);

      const flameMat = new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(ex, -0.12, 2.68);
      flame.visible = false;
      this.mesh.add(flame);
      this.flameMeshes.push(flame);
    });

    // Rear JV badge plate (04_ui.png)
    const badgeTex = createLicensePlateTexture('JV');
    const badgeMat = new THREE.MeshStandardMaterial({ map: badgeTex, roughness: 0.28, metalness: 0.4 });
    const rearBadge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.17, 0.03), badgeMat);
    rearBadge.position.set(0, 0.18, 2.12);
    this.mesh.add(rearBadge);

    // Sharp angular front LED DRL headlights + rear LED taillight blades
    const beamTex = createHeadlightBeamTexture();
    [-0.7, 0.7].forEach((x) => {
      const hlHousing = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.12, 0.24, 2, 0.03), trimMat);
      hlHousing.position.set(x, 0.2, -1.94);
      hlHousing.rotation.y = x > 0 ? -0.22 : 0.22;
      this.mesh.add(hlHousing);

      const hlLed = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.042, 0.06), drlMat);
      hlLed.position.set(x, 0.2, -2.06);
      hlLed.rotation.y = x > 0 ? -0.22 : 0.22;
      this.mesh.add(hlLed);

      // Rear sculpted horizontal LED taillights
      const tlHousing = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.11, 0.12, 2, 0.025), trimMat);
      tlHousing.position.set(x * 0.94, 0.28, 2.08);
      this.mesh.add(tlHousing);
      const tlLed = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.042, 0.04), this.tailLightMat);
      tlLed.position.set(x * 0.94, 0.28, 2.13);
      this.mesh.add(tlLed);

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
      this.mesh.add(beam);
      this.headlightBeamMats.push(beamMat);
    });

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

      for (let s = 0; s < 7; s++) {
        const spoke = new THREE.Mesh(spokeGeo, alloyMat);
        spoke.rotation.x = (s / 7) * Math.PI * 2;
        group.add(spoke);
      }
      group.add(new THREE.Mesh(lugGeo, alloyMat));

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
