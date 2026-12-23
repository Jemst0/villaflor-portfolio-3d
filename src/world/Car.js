import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as CANNON from 'cannon-es';
import {
  createContactShadowTexture,
  createHeadlightBeamTexture,
  createLicensePlateTexture,
  createTireTreadTexture,
} from './TextureFactory.js';

/**
 * Realistic refined Villaflor Studio grand-tourer buggy with automotive clearcoat PBR paint,
 * beveled RoundedBoxGeometry bodywork, slatted chrome grille, "VILLAFLOR" license plates,
 * visible cabin interior (leather seats, dashboard, steering wheel), alloy wheels with
 * steel brake rotors & calipers, tire tread bump maps, and a real headlight SpotLight.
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
    this.antennaPivot = null;
    this.antennaAngle = 0;
    this.antennaVel = 0;

    this.currentSteer = 0;
    this.upsideDownTimer = 0;
    this.airTime = 0;
    this.takeoffPos = new THREE.Vector3();
    this.wasAirborne = false;

    this.particles = [];
    this.particleSpawnAcc = 0;

    this.skidMarks = [];
    this.skidIndex = 0;
    this.lastSkidPos = new THREE.Vector3(999, 0, 999);

    this.buildPhysics();
    this.buildVisuals();
    this.buildParticles();
    this.buildSkidMarks();
  }

  buildPhysics() {
    const chassisShape = new CANNON.Box(new CANNON.Vec3(1.02, 0.42, 2.05));
    this.chassisBody = new CANNON.Body({
      mass: 165,
      linearDamping: 0.14,
      angularDamping: 0.5,
      material: this.physicsWorld.carMaterial,
    });
    this.chassisBody.addShape(chassisShape, new CANNON.Vec3(0, 0.2, 0));
    this.chassisBody.position.set(0, 1.8, 7.5);

    this.chassisBody.addEventListener('collide', (e) => {
      const impact = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (impact > 2.2) {
        this.soundEngine.playImpact(Math.min(1, impact / 16));
      }
      if (impact > 3.5) {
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
      radius: 0.48,
      directionLocal: new CANNON.Vec3(0, -1, 0),
      suspensionStiffness: 38,
      suspensionRestLength: 0.44,
      frictionSlip: 2.65,
      dampingRelaxation: 2.8,
      dampingCompression: 4.4,
      maxSuspensionForce: 100000,
      rollInfluence: 0.11,
      axleLocal: new CANNON.Vec3(-1, 0, 0),
      chassisConnectionPointLocal: new CANNON.Vec3(0, 0, 0),
      maxSuspensionTravel: 0.34,
      customSlidingRotationalSpeed: -30,
      useCustomSlidingRotationalSpeed: true,
    };

    // Front wheels (-Z is forward so yaw=0 faces North/Museum)
    const wheelCoords = [
      { x: 1.08, y: -0.06, z: -1.32 },  // front right
      { x: -1.08, y: -0.06, z: -1.32 }, // front left
      { x: 1.12, y: -0.06, z: 1.32 },   // rear right
      { x: -1.12, y: -0.06, z: 1.32 },  // rear left
    ];

    wheelCoords.forEach((p) => {
      wheelOptions.chassisConnectionPointLocal.set(p.x, p.y, p.z);
      this.vehicle.addWheel(wheelOptions);
    });

    this.vehicle.addToWorld(this.physicsWorld.world);
  }

  buildVisuals() {
    this.mesh = new THREE.Group();

    // Automotive clearcoat metallic paint
    this.bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xb83227,
      roughness: 0.24,
      metalness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    const creamMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4efe6,
      roughness: 0.32,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.62, metalness: 0.25 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.72, metalness: 0.05 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e4e8, roughness: 0.16, metalness: 0.92 });
    const brushedMetalMat = new THREE.MeshStandardMaterial({ color: 0x9ca0a6, roughness: 0.34, metalness: 0.82 });
    const caliperMat = new THREE.MeshStandardMaterial({ color: 0xc83e29, roughness: 0.38, metalness: 0.2 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc99c47, roughness: 0.26, metalness: 0.84 });
    const tubeMat = new THREE.MeshPhysicalMaterial({ color: 0x1f4b9c, roughness: 0.36, metalness: 0.12, clearcoat: 0.45 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a2834,
      roughness: 0.06,
      metalness: 0.15,
      transparent: true,
      opacity: 0.52,
      reflectivity: 0.9,
      clearcoat: 1.0,
    });
    const headlightMat = new THREE.MeshStandardMaterial({ color: 0xfff8e1, emissive: 0xffdf8e, emissiveIntensity: 1.6 });
    this.tailLightMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 0.6 });

    // Beveled lower chassis body tub
    const base = new THREE.Mesh(new RoundedBoxGeometry(1.98, 0.58, 3.86, 4, 0.12), this.bodyMat);
    base.position.set(0, 0.06, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    this.mesh.add(base);

    // Sculpted sloped hood with raised power bulge
    const hood = new THREE.Mesh(new RoundedBoxGeometry(1.86, 0.22, 1.24, 3, 0.08), this.bodyMat);
    hood.position.set(0, 0.37, -1.24);
    hood.rotation.x = 0.11;
    hood.castShadow = true;
    this.mesh.add(hood);

    const hoodBulge = new THREE.Mesh(new RoundedBoxGeometry(0.92, 0.12, 1.04, 3, 0.05), this.bodyMat);
    hoodBulge.position.set(0, 0.46, -1.16);
    hoodBulge.rotation.x = 0.11;
    this.mesh.add(hoodBulge);

    // Subtle cream racing center stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 1.22), creamMat);
    stripe.position.set(0, 0.515, -1.16);
    stripe.rotation.x = 0.11;
    this.mesh.add(stripe);

    // Flared sculpted wheel-arch fenders
    const fenderGeo = new RoundedBoxGeometry(0.34, 0.18, 1.18, 3, 0.06);
    [
      { x: 1.04, z: -1.32 },
      { x: -1.04, z: -1.32 },
      { x: 1.06, z: 1.32 },
      { x: -1.06, z: 1.32 },
    ].forEach((f) => {
      const arch = new THREE.Mesh(fenderGeo, trimMat);
      arch.position.set(f.x, 0.36, f.z);
      arch.castShadow = true;
      this.mesh.add(arch);
    });

    // Side running boards
    [-1.02, 1.02].forEach((x) => {
      const step = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.09, 1.5, 2, 0.03), brushedMetalMat);
      step.position.set(x, -0.18, 0);
      this.mesh.add(step);
    });

    // Front recessed slatted grille with chrome surround
    const grilleSurround = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.34, 0.1, 2, 0.03), chromeMat);
    grilleSurround.position.set(0, 0.14, -1.91);
    this.mesh.add(grilleSurround);
    const grilleRecess = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.24, 0.08), trimMat);
    grilleRecess.position.set(0, 0.14, -1.93);
    this.mesh.add(grilleRecess);
    [-0.3, -0.15, 0, 0.15, 0.3].forEach((sx) => {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.22, 0.09), chromeMat);
      slat.position.set(sx, 0.14, -1.935);
      this.mesh.add(slat);
    });

    // Beveled bumpers & aluminum front skid plate
    const bumperGeo = new RoundedBoxGeometry(2.14, 0.22, 0.3, 3, 0.06);
    const frontBumper = new THREE.Mesh(bumperGeo, trimMat);
    frontBumper.position.set(0, -0.11, -1.97);
    frontBumper.castShadow = true;
    this.mesh.add(frontBumper);

    const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.22, 0.34), brushedMetalMat);
    skidPlate.position.set(0, -0.22, -1.92);
    skidPlate.rotation.x = 0.45;
    this.mesh.add(skidPlate);

    const rearBumper = new THREE.Mesh(bumperGeo, trimMat);
    rearBumper.position.set(0, -0.11, 1.97);
    rearBumper.castShadow = true;
    this.mesh.add(rearBumper);

    // Realistic "VILLAFLOR" license plates (front & rear)
    const plateTex = createLicensePlateTexture('VILLAFLOR');
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.35, metalness: 0.2 });
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.03), plateMat);
    frontPlate.position.set(0, -0.1, -2.13);
    frontPlate.rotation.y = Math.PI;
    this.mesh.add(frontPlate);
    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.22, 0.03), plateMat);
    rearPlate.position.set(0, -0.09, 2.13);
    this.mesh.add(rearPlate);

    // Front chrome rally bull-bar + twin round fog lamps
    const bullBarTop = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 1.44, 10), chromeMat);
    bullBarTop.rotation.z = Math.PI / 2;
    bullBarTop.position.set(0, 0.26, -2.07);
    bullBarTop.castShadow = true;
    this.mesh.add(bullBarTop);
    [-0.56, 0.56].forEach((x) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.42, 10), chromeMat);
      post.position.set(x, 0.08, -2.07);
      this.mesh.add(post);
    });
    [-0.28, 0.28].forEach((x) => {
      const fogHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.12, 14), trimMat);
      fogHousing.rotation.x = Math.PI / 2;
      fogHousing.position.set(x, 0.26, -2.08);
      this.mesh.add(fogHousing);
      const fogLens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 14), headlightMat);
      fogLens.rotation.x = Math.PI / 2;
      fogLens.position.set(x, 0.26, -2.09);
      this.mesh.add(fogLens);
    });

    // Twin rear chrome exhaust pipes + nitro flame cones
    const pipeGeo = new THREE.CylinderGeometry(0.075, 0.095, 0.4, 12);
    pipeGeo.rotateX(Math.PI / 2);
    const flameGeo = new THREE.ConeGeometry(0.17, 1.15, 10);
    flameGeo.rotateX(Math.PI / 2);
    [-0.54, 0.54].forEach((x) => {
      const pipe = new THREE.Mesh(pipeGeo, chromeMat);
      pipe.position.set(x, -0.1, 2.09);
      this.mesh.add(pipe);

      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xffaa2b,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(x, -0.1, 2.76);
      flame.visible = false;
      this.mesh.add(flame);
      this.flameMeshes.push(flame);
    });

    // Visible cabin interior (dashboard, steering wheel, twin leather bucket seats)
    const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 1.72), leatherMat);
    floorPan.position.set(0, 0.34, 0.22);
    this.mesh.add(floorPan);

    const dash = new THREE.Mesh(new RoundedBoxGeometry(1.54, 0.32, 0.44, 2, 0.05), leatherMat);
    dash.position.set(0, 0.56, -0.44);
    this.mesh.add(dash);

    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 18), trimMat);
    wheelRim.position.set(-0.4, 0.72, -0.2);
    wheelRim.rotation.x = 0.38;
    this.mesh.add(wheelRim);

    [-0.4, 0.4].forEach((sx) => {
      const seatBase = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.14, 0.52, 2, 0.04), leatherMat);
      seatBase.position.set(sx, 0.44, 0.26);
      this.mesh.add(seatBase);
      const seatBack = new THREE.Mesh(new RoundedBoxGeometry(0.48, 0.58, 0.14, 2, 0.04), leatherMat);
      seatBack.position.set(sx, 0.72, 0.5);
      seatBack.rotation.x = -0.14;
      this.mesh.add(seatBack);
    });

    // Slim cabin pillars (A/B/C) + beveled glossy roof + semi-transparent tinted glass
    const pillarGeo = new THREE.BoxGeometry(0.1, 0.72, 0.1);
    [
      [-0.78, -0.66], [0.78, -0.66],
      [-0.78, 0.2], [0.78, 0.2],
      [-0.78, 1.04], [0.78, 1.04],
    ].forEach(([px, pz]) => {
      const pillar = new THREE.Mesh(pillarGeo, trimMat);
      pillar.position.set(px, 0.72, pz);
      pillar.castShadow = true;
      this.mesh.add(pillar);
    });

    const roof = new THREE.Mesh(new RoundedBoxGeometry(1.74, 0.14, 1.94, 3, 0.05), creamMat);
    roof.position.set(0, 1.08, 0.18);
    roof.castShadow = true;
    this.mesh.add(roof);

    const glassShell = new THREE.Mesh(new RoundedBoxGeometry(1.56, 0.62, 1.72, 2, 0.04), glassMat);
    glassShell.position.set(0, 0.72, 0.18);
    this.mesh.add(glassShell);

    // Side mirrors
    [-0.98, 0.98].forEach((x) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.055, 0.07), trimMat);
      arm.position.set(x * 0.94, 0.58, -0.5);
      this.mesh.add(arm);
      const mirror = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.17, 0.12, 2, 0.03), this.bodyMat);
      mirror.position.set(x * 1.06, 0.62, -0.5);
      mirror.castShadow = true;
      this.mesh.add(mirror);
    });

    // Matte-black tubular roof rack + 4-pod LED bar + leather-capped blueprint tube & brass stylus
    const barBase = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.08, 0.14, 2, 0.02), trimMat);
    barBase.position.set(0, 1.18, -0.66);
    this.mesh.add(barBase);
    [-0.45, -0.15, 0.15, 0.45].forEach((x) => {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.12, 12), trimMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(x, 1.24, -0.67);
      this.mesh.add(pod);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.13, 12), headlightMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(x, 1.24, -0.68);
      this.mesh.add(lens);
    });

    [-0.26, 0.68].forEach((z) => {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 8), trimMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 1.19, z);
      this.mesh.add(bar);
    });
    const posterTube = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 1.72, 18), tubeMat);
    posterTube.rotation.x = Math.PI / 2;
    posterTube.position.set(-0.34, 1.34, 0.22);
    posterTube.castShadow = true;
    this.mesh.add(posterTube);
    [-0.62, 1.06].forEach((cz) => {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.12, 18), leatherMat);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(-0.34, 1.34, cz);
      this.mesh.add(cap);
    });

    const stylusShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1.4, 12), brassMat);
    stylusShaft.rotation.x = Math.PI / 2;
    stylusShaft.position.set(0.24, 1.28, 0.2);
    stylusShaft.castShadow = true;
    this.mesh.add(stylusShaft);
    const stylusTip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.22, 12), trimMat);
    stylusTip.rotation.x = -Math.PI / 2;
    stylusTip.position.set(0.24, 1.28, -0.61);
    this.mesh.add(stylusTip);

    // Tailgate spare wheel with alloy rim
    const treadTex = createTireTreadTexture();
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x1b1d20,
      roughness: 0.88,
      bumpMap: treadTex,
      bumpScale: 0.035,
    });
    const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 20), tireMat);
    spareTire.rotation.x = Math.PI / 2;
    spareTire.position.set(0, 0.38, 2.02);
    spareTire.castShadow = true;
    this.mesh.add(spareTire);
    const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.27, 14), chromeMat);
    spareRim.rotation.x = Math.PI / 2;
    spareRim.position.set(0, 0.38, 2.025);
    this.mesh.add(spareRim);

    // Springy roof antenna
    this.antennaPivot = new THREE.Group();
    this.antennaPivot.position.set(0.62, 1.14, 0.94);
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 1.1, 8), brushedMetalMat);
    whip.position.set(0, 0.55, 0);
    this.antennaPivot.add(whip);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), this.bodyMat);
    tip.position.set(0, 1.12, 0);
    this.antennaPivot.add(tip);
    this.mesh.add(this.antennaPivot);

    // Headlight dark-chrome buckets + LED halos + sleek rear LED light bar
    const beamTex = createHeadlightBeamTexture();
    [-0.72, 0.72].forEach((x) => {
      const bucket = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.22, 0.1, 2, 0.04), trimMat);
      bucket.position.set(x, 0.15, -1.92);
      this.mesh.add(bucket);
      const lens = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.16, 0.06, 2, 0.03), headlightMat);
      lens.position.set(x, 0.15, -1.95);
      this.mesh.add(lens);

      const tl = new THREE.Mesh(new RoundedBoxGeometry(0.36, 0.16, 0.08, 2, 0.03), this.tailLightMat);
      tl.position.set(x, 0.16, 1.94);
      this.mesh.add(tl);

      // Soft additive ground beam decal
      const beamMat = new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        opacity: 0.05,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 7.6), beamMat);
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(x, -0.58, -5.6);
      this.mesh.add(beam);
      this.headlightBeamMats.push(beamMat);
    });
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.05), this.tailLightMat);
    rearBar.position.set(0, 0.16, 1.94);
    this.mesh.add(rearBar);

    // Real headlight SpotLight (intensity ramps up in Sunset/Night moods)
    this.headlightSpot = new THREE.SpotLight(0xffe6aa, 0, 32, Math.PI / 5, 0.5, 1.4);
    this.headlightSpot.position.set(0, 0.45, -1.9);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, -0.4, -14);
    this.mesh.add(spotTarget);
    this.headlightSpot.target = spotTarget;
    this.mesh.add(this.headlightSpot);

    this.scene.add(this.mesh);

    // Soft contact shadow blob synced in world space
    const shadowMat = new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 5.0), shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.set(0, 0.035, 7.5);
    this.scene.add(this.contactShadow);

    // Realistic alloy wheels with tread bump, brake disc rotors & red calipers
    const tireGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.38, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const barrelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.4, 20);
    barrelGeo.rotateZ(Math.PI / 2);
    const rotorGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.415, 16);
    rotorGeo.rotateZ(Math.PI / 2);
    const caliperGeo = new THREE.BoxGeometry(0.42, 0.14, 0.11);
    const spokeGeo = new THREE.BoxGeometry(0.425, 0.54, 0.068);
    const lugGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.44, 10);
    lugGeo.rotateZ(Math.PI / 2);

    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = true;
      tire.receiveShadow = true;
      group.add(tire);

      const barrel = new THREE.Mesh(barrelGeo, trimMat);
      group.add(barrel);

      const rotor = new THREE.Mesh(rotorGeo, brushedMetalMat);
      group.add(rotor);

      const caliper = new THREE.Mesh(caliperGeo, caliperMat);
      caliper.position.set(0, 0.06, -0.14);
      group.add(caliper);

      for (let s = 0; s < 5; s++) {
        const spoke = new THREE.Mesh(spokeGeo, chromeMat);
        spoke.rotation.x = (s / 5) * Math.PI * 2;
        group.add(spoke);
      }

      const lug = new THREE.Mesh(lugGeo, brushedMetalMat);
      group.add(lug);

      this.wheelMeshes.push(group);
      this.scene.add(group);
    }
  }

  buildParticles() {
    const geo = new THREE.DodecahedronGeometry(0.22, 0);
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf4efe6,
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
        maxLife: 0.55,
      });
    }
  }

  buildSkidMarks() {
    const geo = new THREE.PlaneGeometry(0.36, 0.85);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x161618,
      transparent: true,
      opacity: 0.36,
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

  spawnSkidPair(yaw) {
    if (this.reducedMotion) return;
    const offsets = [
      new THREE.Vector3(1.12, 0, 1.32),
      new THREE.Vector3(-1.12, 0, 1.32),
    ];
    offsets.forEach((off) => {
      off.applyQuaternion(this.mesh.quaternion).add(this.mesh.position);
      const quad = this.skidMarks[this.skidIndex];
      this.skidIndex = (this.skidIndex + 1) % this.skidMarks.length;
      quad.position.set(off.x, 0.025, off.z);
      quad.rotation.y = yaw;
      quad.visible = true;
    });
  }

  spawnParticle(pos, colorHex = 0xf4efe6, scale = 0.72, opacity = 0.56) {
    if (this.reducedMotion) return;
    const p = this.particles.find((item) => item.life <= 0);
    if (!p) return;

    p.life = 0.42 + Math.random() * 0.25;
    p.maxLife = p.life;
    p.mesh.visible = true;
    p.mesh.position.copy(pos);
    p.mesh.position.y = Math.max(0.18, p.mesh.position.y);
    p.mesh.scale.setScalar(scale);
    p.mesh.material.color.setHex(colorHex);
    p.mesh.material.opacity = opacity;
    p.vel.set(
      (Math.random() - 0.5) * 2.4,
      1.2 + Math.random() * 1.6,
      (Math.random() - 0.5) * 2.4
    );
  }

  spawnDustRing(center, count = 8) {
    if (this.reducedMotion) return;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const p = new THREE.Vector3(
        center.x + Math.cos(angle) * 1.35,
        0.24,
        center.z + Math.sin(angle) * 1.35
      );
      this.spawnParticle(p, 0xe8e0d2, 1.0, 0.68);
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
      this.headlightSpot.intensity = level > 0.2 ? (level - 0.15) * 48 : 0;
    }
  }

  applyBoostPad(dirX, dirZ, speedBoost = 16) {
    const v = this.chassisBody.velocity;
    v.x += dirX * speedBoost;
    v.z += dirZ * speedBoost;
    const horiz = Math.hypot(v.x, v.z);
    if (horiz > 34) {
      const scale = 34 / horiz;
      v.x *= scale;
      v.z *= scale;
    }
    this.chassisBody.wakeUp();
    for (let i = 0; i < 10; i++) {
      const pos = new THREE.Vector3(
        this.mesh.position.x + (Math.random() - 0.5) * 1.6,
        0.35,
        this.mesh.position.z + (Math.random() - 0.5) * 1.6
      );
      this.spawnParticle(pos, 0xffd166, 1.25, 0.92);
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

    const speedFactor = Math.min(1, speed / 26);
    const maxSteer = 0.54 - speedFactor * 0.24;
    const hasSteerOverride = Number.isFinite(controls.steerOverride);
    const targetSteer = hasSteerOverride
      ? THREE.MathUtils.clamp(controls.steerOverride, -maxSteer, maxSteer)
      : (controls.left ? maxSteer : controls.right ? -maxSteer : 0);
    const steerRate = targetSteer === 0 ? 13 : (hasSteerOverride ? 11 : 9);
    this.currentSteer += (targetSteer - this.currentSteer) * Math.min(1, dt * steerRate);

    // CRITICAL: positive engineForce drives forward toward -Z (North/Museum)
    const isBoosting = Boolean(controls.boost && controls.forward);
    const throttleScale = Number.isFinite(controls.throttleScale) ? THREE.MathUtils.clamp(controls.throttleScale, 0, 1) : 1;
    const baseForce = (isBoosting ? 1350 : 780) * throttleScale;
    let engineForce = 0;
    let frontBrake = 0;
    let rearBrake = 0;

    if (controls.forward) {
      if (forwardSpeed < -1.5) {
        frontBrake = 30;
        rearBrake = 30;
      } else {
        engineForce = baseForce;
      }
    } else if (controls.backward) {
      if (forwardSpeed > 1.5) {
        frontBrake = 30;
        rearBrake = 30;
      } else {
        engineForce = -baseForce * 0.72;
      }
    } else if (!controls.brake) {
      const arrivalBrake = Number.isFinite(controls.brakeScale) ? THREE.MathUtils.clamp(controls.brakeScale, 0, 1) * 26 : 0;
      frontBrake = Math.max(2.0, arrivalBrake);
      rearBrake = Math.max(2.0, arrivalBrake);
    }

    const maxSpeed = isBoosting ? 32 : 21.5;
    if (speed > maxSpeed) {
      engineForce *= 0.22;
    }

    const isHandbrakeDrift = Boolean(controls.brake && speed > 4.0);
    if (controls.brake) {
      frontBrake = isHandbrakeDrift ? 4 : 26;
      rearBrake = isHandbrakeDrift ? 24 : 34;
    }
    this.vehicle.wheelInfos[0].frictionSlip = isHandbrakeDrift ? 2.8 : 2.65;
    this.vehicle.wheelInfos[1].frictionSlip = isHandbrakeDrift ? 2.8 : 2.65;
    this.vehicle.wheelInfos[2].frictionSlip = isHandbrakeDrift ? 0.9 : 2.65;
    this.vehicle.wheelInfos[3].frictionSlip = isHandbrakeDrift ? 0.9 : 2.65;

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
      this.chassisBody.velocity.x += forwardVec.x * 5.2 * dt;
      this.chassisBody.velocity.z += forwardVec.z * 5.2 * dt;
    }

    if (isBoosting && speed > 2) {
      this.soundEngine.playBoost();
    }

    const limit = 72;
    const pos = this.chassisBody.position;
    if (Math.abs(pos.x) > limit) {
      pos.x = Math.sign(pos.x) * limit;
      this.chassisBody.velocity.x *= -0.35;
    }
    if (Math.abs(pos.z) > limit) {
      pos.z = Math.sign(pos.z) * limit;
      this.chassisBody.velocity.z *= -0.35;
    }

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

    const isAirborne = wheelsInContact === 0 && pos.y > 1.45;
    if (isAirborne) {
      if (!this.wasAirborne) {
        this.takeoffPos.copy(pos);
        this.airTime = 0;
      }
      this.airTime += dt;
    } else if (this.wasAirborne && this.airTime > 0.42) {
      const distance = Math.hypot(pos.x - this.takeoffPos.x, pos.z - this.takeoffPos.z);
      this.soundEngine.playLanding(Math.min(1, this.airTime));
      this.spawnDustRing(pos, 8);
      this.onLand?.({ airTime: this.airTime, distance });
      this.airTime = 0;
    }
    this.wasAirborne = isAirborne;

    const yaw = this.getHeading();
    const heightAboveGround = Math.max(0, pos.y - 1.15);
    this.contactShadow.position.set(pos.x, 0.035, pos.z);
    this.contactShadow.rotation.z = yaw - Math.PI;
    const shadowScale = 1 + Math.min(0.9, heightAboveGround * 0.14);
    this.contactShadow.scale.setScalar(shadowScale);
    this.contactShadow.material.opacity = Math.max(0.14, 0.72 - heightAboveGround * 0.12);

    this.flameMeshes.forEach((flame) => {
      flame.visible = isBoosting && !this.reducedMotion;
      if (flame.visible) {
        const flicker = 0.8 + Math.random() * 0.65;
        flame.scale.set(0.95, 0.95, flicker);
        flame.material.color.setHex(Math.random() > 0.35 ? 0xffaa2b : 0xffe066);
      }
    });

    this.tailLightMat.emissiveIntensity = controls.brake || controls.backward ? 2.8 : 0.6;

    const targetLean = (controls.forward ? 0.28 : controls.backward ? -0.22 : 0) + (isBoosting ? 0.16 : 0);
    const spring = (targetLean - this.antennaAngle) * 32;
    this.antennaVel = (this.antennaVel + spring * dt) * Math.pow(0.08, dt);
    this.antennaAngle += this.antennaVel * dt;
    this.antennaPivot.rotation.x = this.antennaAngle;
    this.antennaPivot.rotation.z = this.currentSteer * 0.48;

    const isDrifting = !isAirborne && (
      lateralSpeed > 2.6 ||
      isHandbrakeDrift ||
      (isBoosting && speed > 6)
    );
    const driftIntensity = isDrifting
      ? Math.min(1, Math.max(lateralSpeed / 8, isHandbrakeDrift ? 0.72 : 0.25))
      : 0;
    this.soundEngine.updateDrift(driftIntensity);

    if (isDrifting) {
      const distSinceLastSkid = Math.hypot(pos.x - this.lastSkidPos.x, pos.z - this.lastSkidPos.z);
      if (distSinceLastSkid >= 0.55) {
        this.spawnSkidPair(yaw);
        this.lastSkidPos.set(pos.x, 0, pos.z);
      }
    }

    if ((speed > 3.5 && (controls.forward || controls.backward || isDrifting)) || (isBoosting && speed > 1.5)) {
      this.particleSpawnAcc += dt * (isBoosting ? 30 : isDrifting ? 22 : 12);
      while (this.particleSpawnAcc >= 1) {
        this.particleSpawnAcc -= 1;
        const rearOffset = new THREE.Vector3((Math.random() > 0.5 ? 0.88 : -0.88), -0.28, 1.85);
        rearOffset.applyQuaternion(this.mesh.quaternion).add(this.mesh.position);
        this.spawnParticle(
          rearOffset,
          isBoosting ? 0xffc857 : 0xebe4d6,
          isBoosting ? 1.15 : 0.72,
          isBoosting ? 0.9 : 0.52
        );
      }
    }

    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.vel.y *= 0.94;
      const ratio = p.life / p.maxLife;
      p.mesh.scale.setScalar(ratio * 1.35 + 0.2);
      p.mesh.material.opacity = ratio * 0.65;
    }

    this.soundEngine.updateEngine(speed, isBoosting);

    return {
      speed,
      forwardSpeed,
      lateralSpeed,
      isDrifting,
      isBoosting,
      isAirborne,
      velocity: { x: vel.x, y: vel.y, z: vel.z },
    };
  }

  upright() {
    const euler = new THREE.Euler().setFromQuaternion(this.mesh.quaternion, 'YXZ');
    this.teleportTo(this.chassisBody.position.x, this.chassisBody.position.z, euler.y);
  }

  teleportTo(x, z, yaw = 0) {
    this.chassisBody.position.set(x, 1.8, z);
    this.chassisBody.velocity.set(0, 0, 0);
    this.chassisBody.angularVelocity.set(0, 0, 0);
    this.chassisBody.quaternion.setFromEuler(0, yaw, 0);
    this.chassisBody.wakeUp();
    this.upsideDownTimer = 0;
    this.currentSteer = 0;
    this.airTime = 0;
    this.wasAirborne = false;
  }

  getPosition() {
    return this.chassisBody.position;
  }

  getHeading() {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.chassisBody.quaternion);
    return Math.atan2(forward.x, forward.z);
  }
}
