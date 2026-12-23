import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import * as CANNON from 'cannon-es';
import { Car } from './Car.js';
import { Zones } from './Zones.js';
import { createGroundBumpAndRoughness, createGroundTexture } from './TextureFactory.js';

export const ZONE_WARPS = {
  spawn: { x: 0, z: 7.5, yaw: 0, label: 'Spawn' },
  museum: { x: 0, z: -22, yaw: 0, label: 'Museum' },
  lab: { x: -29, z: -38, yaw: Math.PI / 2, label: 'Design Lab' },
  playground: { x: 18, z: 0, yaw: -Math.PI / 2, label: 'Playground' },
  track: { x: 35, z: -31, yaw: -Math.PI / 2, label: 'Test Track' },
  impact: { x: -24, z: 0, yaw: Math.PI / 2, label: 'Impact' },
  contact: { x: 0, z: 24, yaw: Math.PI, label: 'Contact' },
};

const MOODS = [
  {
    key: 'day',
    label: 'Studio Day',
    bg: new THREE.Color(0xb8cbe0),
    fogDensity: 0.0052,
    sunColor: new THREE.Color(0xfff5e4),
    sunIntensity: 2.1,
    sunOffset: new THREE.Vector3(28, 42, 24),
    fillColor: new THREE.Color(0x9ec4ff),
    fillIntensity: 0.55,
    hemiSky: new THREE.Color(0xdceaff),
    hemiGround: new THREE.Color(0x6b7054),
    hemiIntensity: 0.78,
    envIntensity: 0.52,
    exposure: 1.0,
    headlight: 0.04,
    nightFactor: 0,
    skyElevation: 32,
    skyAzimuth: 145,
    turbidity: 4.5,
    rayleigh: 1.4,
    mie: 0.004,
    starOpacity: 0,
  },
  {
    key: 'sunset',
    label: 'Golden Sunset',
    bg: new THREE.Color(0xd99068),
    fogDensity: 0.0075,
    sunColor: new THREE.Color(0xffb870),
    sunIntensity: 1.65,
    sunOffset: new THREE.Vector3(38, 16, -18),
    fillColor: new THREE.Color(0x8894d8),
    fillIntensity: 0.5,
    hemiSky: new THREE.Color(0xffc99e),
    hemiGround: new THREE.Color(0x524034),
    hemiIntensity: 0.68,
    envIntensity: 0.36,
    exposure: 0.98,
    headlight: 0.32,
    nightFactor: 0.55,
    skyElevation: 6,
    skyAzimuth: 118,
    turbidity: 8.0,
    rayleigh: 2.6,
    mie: 0.008,
    starOpacity: 0.12,
  },
  {
    key: 'night',
    label: 'Studio Night',
    bg: new THREE.Color(0x101424),
    fogDensity: 0.011,
    sunColor: new THREE.Color(0x82a4ff),
    sunIntensity: 0.55,
    sunOffset: new THREE.Vector3(-22, 34, 18),
    fillColor: new THREE.Color(0x3a4a7a),
    fillIntensity: 0.35,
    hemiSky: new THREE.Color(0x31406b),
    hemiGround: new THREE.Color(0x181a1f),
    hemiIntensity: 0.44,
    envIntensity: 0.18,
    exposure: 0.9,
    headlight: 0.68,
    nightFactor: 1,
    skyElevation: -4,
    skyAzimuth: 145,
    turbidity: 2.0,
    rayleigh: 0.6,
    mie: 0.002,
    starOpacity: 0.85,
  },
];

/**
 * Main Three.js + cannon-es world orchestrator with realistic atmospheric Sky,
 * PBR ground maps, starfield, lighting moods, and Museum light-portal transition.
 */
export class World {
  constructor(canvas, minimapCanvas, soundEngine, callbacks = {}) {
    this.canvas = canvas;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas?.getContext('2d') || null;
    this.soundEngine = soundEngine;
    this.callbacks = callbacks;

    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    this.wideCamera = false;
    this.activeTrigger = null;
    this.lastTriggerId = null;
    this.transitioningOut = false;

    this.moodIndex = 0;
    this.currentNightFactor = 0;
    this.currentHeadlight = 0.04;
    this.currentSkyElev = MOODS[0].skyElevation;
    this.currentStarOpacity = 0;

    this.controls = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      brake: false,
      boost: false,
    };

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.planeHit = new THREE.Vector3();
    this.hoveredMesh = null;
    this.hoveredBaseScale = new THREE.Vector3(1, 1, 1);

    // Dota / LoL click-to-move autopilot state
    this.moveTarget = null;
    this.isPointerDriving = false;
    this.activePointerId = null;
    this.lastGroundClickTime = 0;
    this.lastGroundClickPos = new THREE.Vector2();
    this.waypointGroup = null;
    this.waypointRing = null;
    this.waypointRipple = null;
    this.waypointArrow = null;
    this.waypointRippleAge = 99;
    this.stuckTimer = 0;
    this.recoveryTimer = 0;
    this.recoverySteer = 0.45;

    this.cameraTarget = new THREE.Vector3();
    this.cameraDesired = new THREE.Vector3();
    this.lookAhead = new THREE.Vector3();
    this.shakeIntensity = 0;
    this.dustPoints = null;
    this.stars = null;
    this.sky = null;
    this.sunVector = new THREE.Vector3();

    this.rafId = 0;
    this.clock = new THREE.Clock();
    this.elapsed = 0;
  }

  async init(onProgress) {
    onProgress?.(10, 'Initializing realistic WebGL renderer…');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = MOODS[0].exposure;

    this.scene = new THREE.Scene();
    this.scene.background = MOODS[0].bg.clone();
    this.scene.fog = new THREE.FogExp2(MOODS[0].bg.getHex(), MOODS[0].fogDensity);

    // Physical atmospheric Sky dome
    this.sky = new Sky();
    this.sky.scale.setScalar(450);
    this.scene.add(this.sky);
    this.applySkyParams(MOODS[0]);

    // Subtle overhead starfield for Studio Night
    this.buildStars();

    // Studio environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = MOODS[0].envIntensity;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 520);
    this.camera.position.set(16, 17, 26);

    // Warm-vs-cool realistic lighting rig
    this.hemiLight = new THREE.HemisphereLight(MOODS[0].hemiSky, MOODS[0].hemiGround, MOODS[0].hemiIntensity);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(MOODS[0].sunColor, MOODS[0].sunIntensity);
    this.sunLight.position.set(28, 42, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 140;
    const d = 40;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(MOODS[0].fillColor, MOODS[0].fillIntensity);
    this.fillLight.position.set(-26, 22, -20);
    this.scene.add(this.fillLight);

    // Ground plane with 4K albedo + tiled micro-surface bump/roughness grain
    onProgress?.(22, 'Laying limestone plazas & park asphalt…');
    const maxTexSize = this.renderer.capabilities.maxTextureSize || 2048;
    const groundTex = createGroundTexture(maxTexSize);
    const groundBump = createGroundBumpAndRoughness();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({
        map: groundTex,
        bumpMap: groundBump,
        bumpScale: 0.04,
        roughness: 0.88,
        metalness: 0.03,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    this.buildAmbientDust();
    this.buildWaypointMarker();

    // Physics world
    const world = new CANNON.World();
    world.gravity.set(0, -18, 0);
    world.broadphase = new CANNON.SAPBroadphase(world);
    world.allowSleep = true;
    world.defaultContactMaterial.friction = 0.35;

    const defaultMaterial = new CANNON.Material('ground');
    const carMaterial = new CANNON.Material('car');
    const propMaterial = new CANNON.Material('prop');

    world.addContactMaterial(new CANNON.ContactMaterial(defaultMaterial, carMaterial, { friction: 0.35, restitution: 0.05 }));
    world.addContactMaterial(new CANNON.ContactMaterial(defaultMaterial, propMaterial, { friction: 0.48, restitution: 0.12 }));
    world.addContactMaterial(new CANNON.ContactMaterial(carMaterial, propMaterial, { friction: 0.25, restitution: 0.28 }));

    this.physicsWorld = { world, defaultMaterial, carMaterial, propMaterial };

    const groundBody = new CANNON.Body({ mass: 0, material: defaultMaterial });
    groundBody.addShape(new CANNON.Plane());
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(groundBody);

    // Car & Zones
    this.car = new Car(this.scene, this.physicsWorld, this.soundEngine, {
      reducedMotion: this.reducedMotion,
      onLand: ({ airTime, distance }) => {
        this.addCameraShake(Math.min(0.45, airTime * 0.28));
        if (airTime > 0.55) {
          this.callbacks.onToast?.(`AIRTIME ${airTime.toFixed(1)}s • ${Math.round(distance)}m jump!`);
        }
      },
      onImpact: (intensity) => {
        this.addCameraShake(intensity * 0.24);
      },
    });

    this.zones = new Zones(this.scene, this.physicsWorld, {
      reducedMotion: this.reducedMotion,
      onToast: (msg) => this.callbacks.onToast?.(msg),
      onGoal: (msg) => {
        this.soundEngine.playGoalFanfare();
        this.callbacks.onToast?.(msg);
      },
      onPaintCar: (hex, name) => {
        this.car.setBodyColor(hex);
        this.soundEngine.playPaintSplash();
        this.callbacks.onToast?.(`Car painted: ${name}`);
      },
      onMoodCycle: () => this.cycleMood(),
      onBoostPad: () => {
        this.soundEngine.playBoostPad();
        this.addCameraShake(0.18);
      },
      onCheckpoint: (idx) => {
        this.soundEngine.playCheckpoint(idx);
      },
      onLapUpdate: (state) => {
        this.callbacks.onLapUpdate?.(state);
      },
      onEnterMuseum: () => {
        this.triggerMuseumEntry();
      },
    });
    await this.zones.buildAll(onProgress);

    // If returning from gallery.html, park car outside the Museum facing South
    const params = new URLSearchParams(window.location.search);
    if (params.get('from') === 'museum') {
      this.car.teleportTo(0, -25, Math.PI);
      this.camera.position.set(11.5, 13.5, -7.5);
      this.cameraTarget.set(0, 1.2, -25);
      this.callbacks.onReturnFromMuseum?.();
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    window.addEventListener('resize', this.handleResize);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);

    onProgress?.(100, 'Ready to drive!');
    this.start();
  }

  applySkyParams(mood) {
    const uniforms = this.sky.material.uniforms;
    uniforms.turbidity.value = mood.turbidity;
    uniforms.rayleigh.value = mood.rayleigh;
    uniforms.mieCoefficient.value = mood.mie;
    uniforms.mieDirectionalG.value = 0.8;

    const phi = THREE.MathUtils.degToRad(90 - mood.skyElevation);
    const theta = THREE.MathUtils.degToRad(mood.skyAzimuth);
    this.sunVector.setFromSphericalCoords(1, phi, theta);
    uniforms.sunPosition.value.copy(this.sunVector);
  }

  buildStars() {
    const count = 180;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 160 + Math.random() * 140;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r + 15;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.stars = new THREE.Points(geo, mat);
    this.scene.add(this.stars);
  }

  buildAmbientDust() {
    const count = 75;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 120;
      positions[i * 3 + 1] = 1.6 + Math.random() * 13;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 16);
    g.addColorStop(0, 'rgba(255, 248, 228, 0.85)');
    g.addColorStop(1, 'rgba(255, 248, 228, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);

    const mat = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c),
      size: 0.6,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      color: 0xffe8be,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.dustPoints.visible = !this.reducedMotion;
    this.scene.add(this.dustPoints);
  }

  buildWaypointMarker() {
    this.waypointGroup = new THREE.Group();
    this.waypointGroup.visible = false;

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.waypointRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 32), ringMat);
    this.waypointRing.rotation.x = -Math.PI / 2;
    this.waypointRing.position.y = 0.08;
    this.waypointGroup.add(this.waypointRing);

    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.waypointRipple = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 32), rippleMat);
    this.waypointRipple.rotation.x = -Math.PI / 2;
    this.waypointRipple.position.y = 0.09;
    this.waypointGroup.add(this.waypointRipple);

    const arrowMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    this.waypointArrow = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.68, 4), arrowMat);
    this.waypointArrow.rotation.x = Math.PI;
    this.waypointArrow.position.y = 1.45;
    this.waypointGroup.add(this.waypointArrow);

    this.scene.add(this.waypointGroup);
  }

  setMoveTarget(x, z, { boost = false, ping = true } = {}) {
    const cx = THREE.MathUtils.clamp(x, -70, 70);
    const cz = THREE.MathUtils.clamp(z, -70, 70);
    this.moveTarget = { x: cx, z: cz, boost: Boolean(boost) };
    this.stuckTimer = 0;

    if (this.waypointGroup) {
      this.waypointGroup.position.set(cx, 0, cz);
      this.waypointGroup.visible = true;
      const colorHex = boost ? 0xf59e0b : 0x22c55e;
      this.waypointRing.material.color.setHex(colorHex);
      this.waypointRipple.material.color.setHex(boost ? 0xffd166 : 0x4ade80);
      this.waypointArrow.material.color.setHex(colorHex);
      this.waypointArrow.material.emissive.setHex(boost ? 0xd97706 : 0x16a34a);
      if (ping) {
        this.waypointRippleAge = 0;
      }
    }
  }

  clearMoveTarget() {
    this.moveTarget = null;
    this.isPointerDriving = false;
    this.activePointerId = null;
    this.stuckTimer = 0;
    this.recoveryTimer = 0;
    if (this.waypointGroup) {
      this.waypointGroup.visible = false;
    }
  }

  hasManualInput() {
    const c = this.controls;
    return Boolean(c.forward || c.backward || c.left || c.right || c.brake);
  }

  computeAutopilotControls(dt, carPos) {
    if (!this.moveTarget || this.hasManualInput() || this.transitioningOut) {
      return this.controls;
    }

    const dx = this.moveTarget.x - carPos.x;
    const dz = this.moveTarget.z - carPos.z;
    const dist = Math.hypot(dx, dz);
    const speed = this.car.chassisBody.velocity.length();

    // Arrived cleanly at waypoint
    if (dist < 1.9 && !this.isPointerDriving) {
      this.clearMoveTarget();
      return {
        forward: false,
        backward: false,
        left: false,
        right: false,
        brake: false,
        boost: false,
        brakeScale: 0.75,
      };
    }

    // Brief reverse-and-turn recovery if stuck against a column/wall
    if (this.recoveryTimer > 0) {
      this.recoveryTimer -= dt;
      return {
        forward: false,
        backward: true,
        left: false,
        right: false,
        brake: false,
        boost: false,
        steerOverride: this.recoverySteer,
        throttleScale: 0.8,
      };
    }

    const quat = this.car.chassisBody.quaternion;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
    const dotF = dx * forward.x + dz * forward.z;
    const dotR = dx * right.x + dz * right.z;
    const angle = Math.atan2(dotR, dotF); // + = target is to car's right, - = left

    // Tight reverse if target is right behind the car
    if (dist < 8.5 && Math.abs(angle) > 2.25) {
      const revAngle = angle > 0 ? Math.PI - angle : -Math.PI - angle;
      return {
        forward: false,
        backward: true,
        left: false,
        right: false,
        brake: false,
        boost: false,
        steerOverride: THREE.MathUtils.clamp(revAngle * 1.4, -0.52, 0.52),
        throttleScale: THREE.MathUtils.clamp((dist - 1.2) / 6, 0.35, 0.9),
      };
    }

    // Smooth forward steering (-angle turns right when target is on right)
    const steerOverride = THREE.MathUtils.clamp(-angle * 1.45, -0.52, 0.52);

    // Arrival braking so car stops right on the ping instead of overshooting
    if (!this.isPointerDriving && dist < 7.2 && speed > dist * 1.55) {
      return {
        forward: false,
        backward: false,
        left: false,
        right: false,
        brake: false,
        boost: false,
        steerOverride,
        brakeScale: THREE.MathUtils.clamp((speed - dist * 1.55) / 8, 0.2, 0.8),
      };
    }

    let throttleScale = dist < 8.0 && !this.isPointerDriving
      ? THREE.MathUtils.clamp((dist - 1.2) / 6.8, 0.32, 1.0)
      : 1.0;
    if (Math.abs(angle) > 1.1) throttleScale *= 0.65;

    const wantBoost = Boolean(this.moveTarget.boost && dist > 8.0 && Math.abs(angle) < 0.45);

    // Stuck detection
    if (dist > 3.5 && speed < 0.55) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 0.78) {
        this.stuckTimer = 0;
        this.recoveryTimer = 0.62;
        this.recoverySteer = angle >= 0 ? -0.45 : 0.45;
      }
    } else {
      this.stuckTimer = 0;
    }

    return {
      forward: true,
      backward: false,
      left: false,
      right: false,
      brake: false,
      boost: wantBoost,
      steerOverride,
      throttleScale,
    };
  }

  getGroundPointFromEvent(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.planeHit)) return null;
    return this.planeHit;
  }

  triggerMuseumEntry() {
    if (this.transitioningOut) return;
    this.transitioningOut = true;
    this.clearMoveTarget();
    this.clearControls();
    this.soundEngine.playMuseumEnter();
    this.callbacks.onEnterMuseum?.();
  }

  addCameraShake(amount) {
    if (this.reducedMotion) return;
    this.shakeIntensity = Math.min(0.65, this.shakeIntensity + amount);
  }

  cycleMood() {
    this.moodIndex = (this.moodIndex + 1) % MOODS.length;
    const mood = MOODS[this.moodIndex];
    this.soundEngine.playChime();
    this.callbacks.onToast?.(`Lighting: ${mood.label}`);
  }

  executeWorldAction(type, payload) {
    if (type === 'mood') {
      this.cycleMood();
      return;
    }
    if (type === 'rerack') {
      this.zones.rerackBowling();
      this.soundEngine.playChime();
      return;
    }
    if (type === 'museum' || type === 'archive') {
      this.triggerMuseumEntry();
      return;
    }
    this.callbacks.onAction?.(type, payload);
  }

  start() {
    this.clock.start();
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;

      this.physicsWorld.world.step(1 / 60, dt, 3);

      const carPosBefore = this.car.getPosition();
      const driveControls = this.computeAutopilotControls(dt, carPosBefore);
      const telemetry = this.car.update(dt, driveControls);
      const carPos = this.car.getPosition();

      // Animate Dota/LoL waypoint marker & click ripple
      if (this.waypointGroup && this.waypointGroup.visible) {
        this.waypointRippleAge += dt;
        const rp = this.waypointRippleAge / 0.55;
        if (rp < 1) {
          this.waypointRipple.scale.setScalar(0.45 + rp * 1.65);
          this.waypointRipple.material.opacity = (1 - rp) * 0.9;
        } else {
          this.waypointRipple.material.opacity = 0;
        }
        const bob = this.reducedMotion ? 0 : Math.sin(this.elapsed * 5.2) * 0.22;
        this.waypointArrow.position.y = 1.45 + bob;
        this.waypointArrow.rotation.y += dt * 1.8;
      }

      this.zones.update(dt, this.elapsed, carPos, (dirX, dirZ) => {
        this.car.applyBoostPad(dirX, dirZ, 16);
      });

      // Smoothly transition lighting mood + Sky dome
      const mood = MOODS[this.moodIndex];
      const moodLerp = this.reducedMotion ? 1 : Math.min(1, dt * 2.8);
      this.scene.background.lerp(mood.bg, moodLerp);
      this.scene.fog.color.lerp(mood.bg, moodLerp);
      this.scene.fog.density += (mood.fogDensity - this.scene.fog.density) * moodLerp;
      this.sunLight.color.lerp(mood.sunColor, moodLerp);
      this.sunLight.intensity += (mood.sunIntensity - this.sunLight.intensity) * moodLerp;
      this.fillLight.color.lerp(mood.fillColor, moodLerp);
      this.fillLight.intensity += (mood.fillIntensity - this.fillLight.intensity) * moodLerp;
      this.hemiLight.color.lerp(mood.hemiSky, moodLerp);
      this.hemiLight.groundColor.lerp(mood.hemiGround, moodLerp);
      this.hemiLight.intensity += (mood.hemiIntensity - this.hemiLight.intensity) * moodLerp;
      this.scene.environmentIntensity += (mood.envIntensity - this.scene.environmentIntensity) * moodLerp;
      this.renderer.toneMappingExposure += (mood.exposure - this.renderer.toneMappingExposure) * moodLerp;

      this.currentNightFactor += (mood.nightFactor - this.currentNightFactor) * moodLerp;
      this.zones.setNightFactor(this.currentNightFactor);
      this.currentHeadlight += (mood.headlight - this.currentHeadlight) * moodLerp;
      this.car.setHeadlightIntensity(this.currentHeadlight);

      // Lerp atmospheric Sky elevation & stars
      this.currentSkyElev += (mood.skyElevation - this.currentSkyElev) * moodLerp;
      const uniforms = this.sky.material.uniforms;
      uniforms.turbidity.value += (mood.turbidity - uniforms.turbidity.value) * moodLerp;
      uniforms.rayleigh.value += (mood.rayleigh - uniforms.rayleigh.value) * moodLerp;
      const phi = THREE.MathUtils.degToRad(90 - this.currentSkyElev);
      const theta = THREE.MathUtils.degToRad(mood.skyAzimuth);
      this.sunVector.setFromSphericalCoords(1, phi, theta);
      uniforms.sunPosition.value.copy(this.sunVector);

      if (this.stars) {
        this.currentStarOpacity += (mood.starOpacity - this.currentStarOpacity) * moodLerp;
        this.stars.material.opacity = this.currentStarOpacity;
        this.stars.visible = this.currentStarOpacity > 0.02;
      }

      if (this.dustPoints && this.dustPoints.visible) {
        const posAttr = this.dustPoints.geometry.getAttribute('position');
        for (let i = 0; i < posAttr.count; i++) {
          let y = posAttr.getY(i) + Math.sin(this.elapsed * 0.6 + i) * dt * 0.25;
          let x = posAttr.getX(i) + dt * 0.35;
          if (x > 60) x = -60;
          if (y < 1.2) y = 14;
          posAttr.setXY(i, x, y);
        }
        posAttr.needsUpdate = true;
      }

      // Dynamic camera: velocity look-ahead + FOV punch + damped micro shake
      const offset = this.wideCamera
        ? new THREE.Vector3(22, 26, 30)
        : new THREE.Vector3(11.5, 13.5, 17.5);
      const lookLerp = this.reducedMotion ? 1 : 1 - Math.pow(0.015, dt);

      const laX = THREE.MathUtils.clamp(telemetry.velocity.x * 0.14, -2.8, 2.8);
      const laZ = THREE.MathUtils.clamp(telemetry.velocity.z * 0.14, -2.8, 2.8);
      this.lookAhead.lerp(new THREE.Vector3(laX, 0, laZ), this.reducedMotion ? 1 : Math.min(1, dt * 4.5));

      this.cameraDesired.set(
        carPos.x + offset.x + this.lookAhead.x * 0.45,
        offset.y,
        carPos.z + offset.z + this.lookAhead.z * 0.45
      );
      this.camera.position.lerp(this.cameraDesired, lookLerp);

      this.cameraTarget.lerp(
        new THREE.Vector3(carPos.x + this.lookAhead.x, 1.2, carPos.z + this.lookAhead.z),
        lookLerp
      );

      if (!this.reducedMotion) {
        const targetFov = 42 + Math.min(6, (telemetry.speed / 30) * 4.5 + (telemetry.isBoosting ? 2.2 : 0));
        const nextFov = this.camera.fov + (targetFov - this.camera.fov) * Math.min(1, dt * 5);
        if (Math.abs(nextFov - this.camera.fov) > 0.01) {
          this.camera.fov = nextFov;
          this.camera.updateProjectionMatrix();
        }
      }

      let sx = 0;
      let sy = 0;
      if (this.shakeIntensity > 0.005) {
        sx = (Math.random() - 0.5) * this.shakeIntensity;
        sy = (Math.random() - 0.5) * this.shakeIntensity;
        this.shakeIntensity *= Math.pow(0.004, dt);
      } else {
        this.shakeIntensity = 0;
      }
      this.camera.position.x += sx;
      this.camera.position.y += sy;
      this.camera.lookAt(this.cameraTarget);

      this.sunLight.position.set(
        carPos.x + mood.sunOffset.x,
        mood.sunOffset.y,
        carPos.z + mood.sunOffset.z
      );
      this.sunLight.target.position.set(carPos.x, 0, carPos.z);

      const trigger = this.zones.getActiveTrigger(carPos);
      if (trigger?.id !== this.lastTriggerId) {
        this.lastTriggerId = trigger?.id || null;
        this.activeTrigger = trigger;
        if (trigger) this.soundEngine.playChime();
        this.callbacks.onTriggerChange?.(trigger);
      }

      const zoneName = this.detectZone(carPos);
      this.callbacks.onTelemetry?.(Math.round(telemetry.speed * 3.6), zoneName);
      this.drawMinimap(carPos, this.car.getHeading());

      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  detectZone(pos) {
    if (pos.x < -16 && pos.z < -18) return 'Design Lab';
    if (pos.x > 16 && pos.z < -24) return 'Test Track';
    if (pos.z < -13) return 'Museum';
    if (pos.z > 18) return 'Contact';
    if (pos.x > 16) return 'Playground';
    if (pos.x < -16) return 'Impact';
    return 'Spawn';
  }

  drawMinimap(carPos, heading) {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const map = (wx, wz) => [((wx + 76) / 152) * w, ((wz + 76) / 152) * h];

    const isNight = this.moodIndex === 2;
    ctx.fillStyle = isNight ? '#1b2236' : '#566b46';
    ctx.fillRect(0, 0, w, h);

    // Asphalt roads
    ctx.fillStyle = isNight ? '#33394a' : '#3a3e45';
    const [cx, cy] = map(0, 0);
    ctx.fillRect(cx - 9, map(0, -40)[1], 18, map(0, 38)[1] - map(0, -40)[1]);
    ctx.fillRect(map(-38, 0)[0], cy - 9, map(48, 0)[0] - map(-38, 0)[0], 18);

    // NW Design Lab connectors + plaza
    ctx.fillRect(map(-38, -38)[0] - 6, map(-38, -38)[1], 12, map(-38, 0)[1] - map(-38, -38)[1]);
    ctx.fillRect(map(-38, -38)[0], map(-38, -38)[1] - 6, map(0, -38)[0] - map(-38, -38)[0], 12);
    const [dlx, dly] = map(-38, -38);
    ctx.fillStyle = '#d9cfc0';
    ctx.beginPath();
    ctx.arc(dlx, dly, 18, 0, Math.PI * 2);
    ctx.fill();

    // NE Test Track connector + oval loop
    ctx.fillStyle = '#3a3e45';
    ctx.fillRect(map(34, -31)[0] - 5, map(34, -31)[1], 10, map(34, 0)[1] - map(34, -31)[1]);
    const [ttx, tty] = map(25, -55);
    const [ttx2, tty2] = map(59, -31);
    ctx.strokeStyle = '#d9cfc0';
    ctx.lineWidth = 10;
    ctx.strokeRect(ttx, tty, ttx2 - ttx, tty2 - tty);

    // Prominent Museum Building + radiant golden entrance indicator (North)
    const [mx0, my0] = map(-16, -56);
    const [mx1, my1] = map(16, -38);
    ctx.fillStyle = '#e5dccb';
    ctx.fillRect(mx0, my0, mx1 - mx0, my1 - my0);
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2;
    ctx.strokeRect(mx0, my0, mx1 - mx0, my1 - my0);

    // Glowing entrance portal dot
    const [ex, ey] = map(0, -38);
    const glow = ctx.createRadialGradient(ex, ey, 2, ex, ey, 16);
    glow.addColorStop(0, '#fff7d1');
    glow.addColorStop(0.5, 'rgba(245, 190, 82, 0.75)');
    glow.addColorStop(1, 'rgba(245, 190, 82, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ex, ey, 16, 0, Math.PI * 2);
    ctx.fill();

    // Playground marker
    const [plx, ply] = map(44, 0);
    ctx.fillStyle = '#c98a1c';
    ctx.fillRect(plx - 8, ply - 8, 16, 16);

    // Active click-to-move waypoint & dashed route line
    const [px, py] = map(carPos.x, carPos.z);
    if (this.moveTarget) {
      const [wx, wy] = map(this.moveTarget.x, this.moveTarget.z);
      ctx.save();
      ctx.strokeStyle = this.moveTarget.boost ? 'rgba(245, 158, 11, 0.85)' : 'rgba(34, 197, 94, 0.85)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(wx, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = this.moveTarget.boost ? '#f59e0b' : '#22c55e';
      ctx.beginPath();
      ctx.arc(wx, wy, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Car arrow
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-heading + Math.PI);
    ctx.fillStyle = '#b83227';
    ctx.strokeStyle = '#faf6f0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(8, 9);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  warpTo(zoneKey) {
    const dest = ZONE_WARPS[zoneKey];
    if (!dest) return;
    this.zones.museumEntered = false;
    this.transitioningOut = false;
    this.clearMoveTarget();
    this.car.teleportTo(dest.x, dest.z, dest.yaw);
    this.soundEngine.playChime();
    this.callbacks.onToast?.(`Warped to ${dest.label}`);
  }

  resetAll() {
    this.transitioningOut = false;
    this.clearMoveTarget();
    this.zones.resetDynamicProps();
    this.car.teleportTo(0, 7.5, 0);
    this.callbacks.onToast?.('Car & park props reset!');
  }

  toggleCamera() {
    this.wideCamera = !this.wideCamera;
    return this.wideCamera;
  }

  setControls(partial) {
    Object.assign(this.controls, partial);
    if (partial.forward || partial.backward || partial.left || partial.right || partial.brake) {
      this.clearMoveTarget();
    }
  }

  clearControls() {
    Object.keys(this.controls).forEach((k) => {
      this.controls[k] = false;
    });
  }

  handleResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  handleContextMenu = (e) => {
    e.preventDefault();
  };

  handlePointerDown = (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    this.soundEngine.unlock();

    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Left-clicking interactive 3D props (Museum portal, steles, desk lamp, portrait) runs their action
    if (e.button === 0) {
      const hits = this.raycaster.intersectObjects(this.zones.clickables, false);
      if (hits.length > 0) {
        const action = hits[0].object.userData.action;
        if (action) {
          this.soundEngine.playChime();
          this.executeWorldAction(action.type, action.payload);
          return;
        }
      }
    }

    // Otherwise Dota/LoL click/right-click/tap-to-move on the ground plane
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.planeHit)) return;

    const now = performance.now();
    const clickDist = Math.hypot(
      e.clientX - this.lastGroundClickPos.x,
      e.clientY - this.lastGroundClickPos.y
    );
    const isDoubleClick = now - this.lastGroundClickTime < 320 && clickDist < 42;
    this.lastGroundClickTime = now;
    this.lastGroundClickPos.set(e.clientX, e.clientY);

    this.isPointerDriving = true;
    this.activePointerId = e.pointerId;
    this.setMoveTarget(this.planeHit.x, this.planeHit.z, {
      boost: Boolean(e.shiftKey || isDoubleClick),
      ping: true,
    });
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  handlePointerMove = (e) => {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Hold-and-drag continuously steers toward cursor/finger
    if (this.isPointerDriving && e.pointerId === this.activePointerId) {
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.planeHit)) {
        this.setMoveTarget(this.planeHit.x, this.planeHit.z, {
          boost: Boolean(e.shiftKey || this.moveTarget?.boost),
          ping: false,
        });
      }
      return;
    }

    const hits = this.raycaster.intersectObjects(this.zones.clickables, false);
    const nextHover = hits.length > 0 ? hits[0].object : null;

    if (nextHover !== this.hoveredMesh) {
      if (this.hoveredMesh) {
        this.hoveredMesh.scale.copy(this.hoveredBaseScale);
      }
      this.hoveredMesh = nextHover;
      if (this.hoveredMesh) {
        this.hoveredBaseScale.copy(this.hoveredMesh.scale);
        this.hoveredMesh.scale.multiplyScalar(1.018);
      }
    }
    this.canvas.classList.toggle('is-hovering-interactive', Boolean(nextHover));
  };

  handlePointerUp = (e) => {
    if (e.pointerId === this.activePointerId) {
      this.isPointerDriving = false;
      this.activePointerId = null;
    }
  };
}
