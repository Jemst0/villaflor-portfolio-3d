import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import * as CANNON from 'cannon-es';
import { Car } from './Car.js';
import { Zones } from './Zones.js';
import { Landscaping } from './Landscaping.js';
import { QualityManager } from './QualityManager.js';
import {
  GROUND_SIZE,
  WORLD_LIMIT,
  ZONE_WARPS,
  detectZoneKey,
  getZoneLabel,
  renderCampusMap2D,
} from './CampusMap.js';
import { createGroundBumpAndRoughness, createGroundTexture } from './TextureFactory.js';

export { ZONE_WARPS };

export const MOODS = [
  {
    key: 'day',
    label: 'Day',
    bg: new THREE.Color(0xb8cbe0),
    fogDensity: 0.0038,
    sunColor: new THREE.Color(0xfff4e2),
    sunIntensity: 2.1,
    sunOffset: new THREE.Vector3(32, 46, 26),
    fillColor: new THREE.Color(0x9ec4ff),
    fillIntensity: 0.56,
    hemiSky: new THREE.Color(0xdceaff),
    hemiGround: new THREE.Color(0x52624a),
    hemiIntensity: 0.82,
    envIntensity: 0.56,
    exposure: 1.0,
    headlight: 0.03,
    nightFactor: 0,
    skyElevation: 30,
    skyAzimuth: 145,
    turbidity: 4.5,
    rayleigh: 1.35,
    mie: 0.004,
    starOpacity: 0,
  },
  {
    key: 'sunset',
    label: 'Sunset',
    bg: new THREE.Color(0xd99268),
    fogDensity: 0.0056,
    sunColor: new THREE.Color(0xffb46b),
    sunIntensity: 1.75,
    sunOffset: new THREE.Vector3(44, 16, -22),
    fillColor: new THREE.Color(0x8894d8),
    fillIntensity: 0.52,
    hemiSky: new THREE.Color(0xffcca2),
    hemiGround: new THREE.Color(0x4b3f35),
    hemiIntensity: 0.72,
    envIntensity: 0.4,
    exposure: 0.99,
    headlight: 0.34,
    nightFactor: 0.6,
    skyElevation: 6.5,
    skyAzimuth: 118,
    turbidity: 7.8,
    rayleigh: 2.5,
    mie: 0.008,
    starOpacity: 0.14,
  },
  {
    key: 'night',
    label: 'Night',
    bg: new THREE.Color(0x101520),
    fogDensity: 0.0078,
    sunColor: new THREE.Color(0x82a4ff),
    sunIntensity: 0.6,
    sunOffset: new THREE.Vector3(-24, 34, 20),
    fillColor: new THREE.Color(0x3a4a7a),
    fillIntensity: 0.36,
    hemiSky: new THREE.Color(0x314066),
    hemiGround: new THREE.Color(0x181c20),
    hemiIntensity: 0.46,
    envIntensity: 0.22,
    exposure: 0.92,
    headlight: 0.7,
    nightFactor: 1.0,
    skyElevation: -4,
    skyAzimuth: 145,
    turbidity: 2.0,
    rayleigh: 0.6,
    mie: 0.002,
    starOpacity: 0.85,
  },
];

export const CAMERA_MODES = ['chase', 'hood', 'isometric'];

function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Main Three.js + cannon-es world orchestrator for Villaflor Studio 3D.
 * Implements elevated third-person chase camera with wall collision pull-in,
 * optional hood & isometric modes, adaptive quality scaling, lighting moods,
 * WebGL context-loss handling, and Dota/LoL click-to-move autopilot.
 */
export class World {
  constructor(canvas, minimapCanvas, soundEngine, callbacks = {}) {
    this.canvas = canvas;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas?.getContext('2d') || null;
    this.soundEngine = soundEngine;
    this.callbacks = callbacks;

    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    this.qualityManager = new QualityManager();
    this.cameraMode = 'chase';
    this.chaseDistance = 7.6;
    this.chaseHeight = 3.2;
    this.chaseHeading = Math.PI; // yaw=0 faces -Z, car.getHeading() returns Math.PI
    this.cameraRay = new THREE.Ray();
    this.cameraHit = new THREE.Vector3();

    this.activeTrigger = null;
    this.lastTriggerId = null;
    this.lastZoneKey = 'spawn';
    this.transitioningOut = false;
    this.paused = false;
    this.contextLost = false;

    this.moodIndex = 1; // Signature Golden Sunset default (matches 01–07 mockups)
    this.currentNightFactor = MOODS[1].nightFactor;
    this.currentHeadlight = MOODS[1].headlight;
    this.currentSkyElev = MOODS[1].skyElevation;
    this.currentStarOpacity = MOODS[1].starOpacity;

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

    // Click-to-move autopilot state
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

    this.cameraTarget = new THREE.Vector3(0, 1.3, 47);
    this.cameraDesired = new THREE.Vector3(0, 4.4, 60);
    this.lookAhead = new THREE.Vector3();
    this.shakeIntensity = 0;
    this.stars = null;
    this.sky = null;
    this.sunVector = new THREE.Vector3();
    this.groundMesh = null;
    this.rendererInfoName = 'Unknown GPU';

    this.statsTimer = 0;
    this.frameCount = 0;
    this.frameAccum = 0;

    this.rafId = 0;
    this.clock = new THREE.Clock();
    this.elapsed = 0;
  }

  async init(onProgress) {
    onProgress?.(10, 'Initializing WebGL renderer…');

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });

    // Read renderer string for adaptive quality heuristic & diagnostics
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      this.rendererInfoName = dbg
        ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
        : (gl.getParameter(gl.RENDERER) || 'WebGL');
    } catch {
      this.rendererInfoName = 'WebGL';
    }

    if (!this.qualityManager.manualLock) {
      this.qualityManager.setProfile(
        this.qualityManager.detectDefaultProfile(this.rendererInfoName),
        { manual: false }
      );
    }

    const startProfile = this.qualityManager.getProfile();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, startProfile.dprCap));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = startProfile.shadowEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = MOODS[this.moodIndex].exposure;

    const mood = MOODS[this.moodIndex];
    this.scene = new THREE.Scene();
    this.scene.background = mood.bg.clone();
    this.scene.fog = new THREE.FogExp2(mood.bg.getHex(), mood.fogDensity);

    // Physical atmospheric Sky dome
    this.sky = new Sky();
    this.sky.scale.setScalar(480);
    this.scene.add(this.sky);
    this.applySkyParams(mood);

    this.buildStars();

    // Studio environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = mood.envIntensity * startProfile.envIntensityScale;
    pmrem.dispose();

    // Elevated third-person chase camera defaults (Section 1.7)
    this.camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.35, startProfile.drawDistance);
    this.camera.position.set(0, 4.4, 60.2);

    this.hemiLight = new THREE.HemisphereLight(mood.hemiSky, mood.hemiGround, mood.hemiIntensity);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(mood.sunColor, mood.sunIntensity);
    this.sunLight.position.copy(mood.sunOffset);
    this.sunLight.castShadow = startProfile.shadowEnabled;
    this.sunLight.shadow.mapSize.set(startProfile.shadowMapSize, startProfile.shadowMapSize);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 160;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(mood.fillColor, mood.fillIntensity);
    this.fillLight.position.set(-28, 22, -20);
    this.scene.add(this.fillLight);

    // Masterplan ground plane (220 × 220 synced to CampusMap.js)
    onProgress?.(22, 'Laying campus roads & travertine plazas…');
    const maxTexSize = Math.min(this.renderer.capabilities.maxTextureSize || 2048, startProfile.groundTexSize);
    const groundTex = createGroundTexture(maxTexSize);
    const groundBump = createGroundBumpAndRoughness();
    this.groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
      new THREE.MeshStandardMaterial({
        map: groundTex,
        bumpMap: groundBump,
        bumpScale: 0.035,
        roughness: 0.88,
        metalness: 0.03,
      })
    );
    this.groundMesh.rotation.x = -Math.PI / 2;
    this.groundMesh.receiveShadow = true;
    this.scene.add(this.groundMesh);

    this.buildWaypointMarker();

    // Instanced tropical landscaping & horizon hills
    this.landscaping = new Landscaping(this.scene);
    this.landscaping.setVegetationRatio(startProfile.vegRatio);
    this.landscaping.setNightFactor(this.currentNightFactor);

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
    world.addContactMaterial(new CANNON.ContactMaterial(carMaterial, propMaterial, { friction: 0.25, restitution: 0.24 }));

    this.physicsWorld = { world, defaultMaterial, carMaterial, propMaterial };

    const groundBody = new CANNON.Body({ mass: 0, material: defaultMaterial });
    groundBody.addShape(new CANNON.Plane());
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(groundBody);

    // Original Emerald-Teal Compact Sports Coupe
    this.car = new Car(this.scene, this.physicsWorld, this.soundEngine, {
      reducedMotion: this.reducedMotion,
      onLand: ({ airTime, distance }) => {
        this.addCameraShake(Math.min(0.38, airTime * 0.24));
        if (airTime > 0.55) {
          this.callbacks.onToast?.(`AIRTIME ${airTime.toFixed(1)}s • ${Math.round(distance)}m jump!`);
        }
      },
      onImpact: (intensity) => {
        this.addCameraShake(intensity * 0.2);
      },
    });
    this.car.applyQuality(startProfile);
    this.car.setHeadlightIntensity(this.currentHeadlight);

    // Architectural Campus Zones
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
        this.callbacks.onToast?.(`Coupe painted: ${name}`);
      },
      onMoodCycle: () => this.cycleMood(),
      onBoostPad: () => {
        this.soundEngine.playBoostPad();
        this.addCameraShake(0.14);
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
    this.zones.setNightFactor(this.currentNightFactor);

    // Return smoothly from gallery.html outside Museum facing South
    const params = new URLSearchParams(window.location.search);
    if (params.get('from') === 'museum') {
      this.car.teleportTo(0, -23.5, Math.PI);
      this.chaseHeading = 0; // facing +Z South
      this.snapCameraImmediate();
      this.callbacks.onReturnFromMuseum?.();
      window.history.replaceState({}, document.title, window.location.pathname);
    } else {
      this.car.teleportTo(ZONE_WARPS.spawn.x, ZONE_WARPS.spawn.z, ZONE_WARPS.spawn.yaw);
      this.chaseHeading = Math.PI; // facing -Z North
      this.snapCameraImmediate();
    }

    this.callbacks.onQualityChange?.(startProfile);
    this.callbacks.onMoodChange?.(mood);
    this.callbacks.onCameraChange?.(this.cameraMode);
    this.callbacks.onZoneChange?.(detectZoneKey(this.car.getPosition()));

    // Event bindings & WebGL context recovery
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointermove', this.handlePointerMove);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: true });

    onProgress?.(100, 'Campus ready.');
    this.start();
  }

  applyQualityProfile(profileKey, { manual = true } = {}) {
    const profile = this.qualityManager.setProfile(profileKey, { manual });
    if (this.renderer) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.dprCap));
      this.renderer.shadowMap.enabled = profile.shadowEnabled;
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.sunLight) {
      this.sunLight.castShadow = profile.shadowEnabled;
      if (this.sunLight.shadow.mapSize.x !== profile.shadowMapSize) {
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
        this.sunLight.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      }
    }
    if (this.camera) {
      this.camera.far = profile.drawDistance;
      this.camera.updateProjectionMatrix();
    }
    this.landscaping?.setVegetationRatio(profile.vegRatio);
    this.car?.applyQuality(profile);
    this.callbacks.onQualityChange?.(profile);
    return profile;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (!this.paused) {
      this.clock.getDelta(); // avoid large jump after unpause
    }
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
    const count = 160;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 170 + Math.random() * 140;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      pos[i * 3 + 1] = Math.cos(phi) * r + 15;
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, transparent: true, opacity: this.currentStarOpacity, depthWrite: false })
    );
    this.scene.add(this.stars);
  }

  buildWaypointMarker() {
    this.waypointGroup = new THREE.Group();
    this.waypointGroup.visible = false;

    this.waypointRing = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.12, 32),
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    this.waypointRing.rotation.x = -Math.PI / 2;
    this.waypointRing.position.y = 0.08;
    this.waypointGroup.add(this.waypointRing);

    this.waypointRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.72, 32),
      new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    this.waypointRipple.rotation.x = -Math.PI / 2;
    this.waypointRipple.position.y = 0.09;
    this.waypointGroup.add(this.waypointRipple);

    this.waypointArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.62, 4),
      new THREE.MeshStandardMaterial({
        color: 0x2dd4bf,
        emissive: 0x1f5a56,
        emissiveIntensity: 0.75,
        roughness: 0.25,
      })
    );
    this.waypointArrow.rotation.x = Math.PI;
    this.waypointArrow.position.y = 1.4;
    this.waypointGroup.add(this.waypointArrow);

    this.scene.add(this.waypointGroup);
  }

  setMoveTarget(x, z, { boost = false, ping = true } = {}) {
    const cx = THREE.MathUtils.clamp(x, WORLD_LIMIT.minX + 1.5, WORLD_LIMIT.maxX - 1.5);
    const cz = THREE.MathUtils.clamp(z, WORLD_LIMIT.minZ + 1.5, WORLD_LIMIT.maxZ - 1.5);
    this.moveTarget = { x: cx, z: cz, boost: Boolean(boost) };
    this.stuckTimer = 0;

    if (this.waypointGroup) {
      this.waypointGroup.position.set(cx, 0, cz);
      this.waypointGroup.visible = true;
      const colorHex = boost ? 0xf59e0b : 0x2dd4bf;
      this.waypointRing.material.color.setHex(colorHex);
      this.waypointRipple.material.color.setHex(boost ? 0xffd166 : 0x5eead4);
      this.waypointArrow.material.color.setHex(colorHex);
      this.waypointArrow.material.emissive.setHex(boost ? 0xd97706 : 0x1f5a56);
      if (ping) this.waypointRippleAge = 0;
    }
  }

  clearMoveTarget() {
    this.moveTarget = null;
    this.isPointerDriving = false;
    this.activePointerId = null;
    this.stuckTimer = 0;
    this.recoveryTimer = 0;
    if (this.waypointGroup) this.waypointGroup.visible = false;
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

    if (dist < 2.0 && !this.isPointerDriving) {
      this.clearMoveTarget();
      return { forward: false, backward: false, left: false, right: false, brake: false, boost: false, brakeScale: 0.78 };
    }

    if (this.recoveryTimer > 0) {
      this.recoveryTimer -= dt;
      return { forward: false, backward: true, left: false, right: false, brake: false, boost: false, steerOverride: this.recoverySteer, throttleScale: 0.8 };
    }

    const quat = this.car.chassisBody.quaternion;
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(quat);
    const dotF = dx * forward.x + dz * forward.z;
    const dotR = dx * right.x + dz * right.z;
    const angle = Math.atan2(dotR, dotF);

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

    const steerOverride = THREE.MathUtils.clamp(-angle * 1.45, -0.52, 0.52);

    if (!this.isPointerDriving && dist < 7.5 && speed > dist * 1.55) {
      return {
        forward: false,
        backward: false,
        left: false,
        right: false,
        brake: false,
        boost: false,
        steerOverride,
        brakeScale: THREE.MathUtils.clamp((speed - dist * 1.55) / 8, 0.2, 0.82),
      };
    }

    let throttleScale = dist < 8.0 && !this.isPointerDriving
      ? THREE.MathUtils.clamp((dist - 1.2) / 6.8, 0.34, 1.0)
      : 1.0;
    if (Math.abs(angle) > 1.1) throttleScale *= 0.65;

    const wantBoost = Boolean(this.moveTarget.boost && dist > 8.0 && Math.abs(angle) < 0.45);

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

    return { forward: true, backward: false, left: false, right: false, brake: false, boost: wantBoost, steerOverride, throttleScale };
  }

  getGroundPointFromEvent(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    // Reject upward/shallow horizon rays in chase/hood mode so clicks stay predictable
    if (this.raycaster.ray.direction.y > -0.025) return null;
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.planeHit)) return null;
    const carPos = this.car.getPosition();
    if (this.planeHit.distanceTo(carPos) > 95) return null;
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
    this.shakeIntensity = Math.min(0.45, this.shakeIntensity + amount);
  }

  setMood(index) {
    this.moodIndex = ((index % MOODS.length) + MOODS.length) % MOODS.length;
    const mood = MOODS[this.moodIndex];
    this.soundEngine.playChime();
    this.callbacks.onMoodChange?.(mood);
    this.callbacks.onToast?.(`Lighting: ${mood.label}`);
  }

  cycleMood() {
    this.setMood(this.moodIndex + 1);
  }

  setCameraMode(mode) {
    if (!CAMERA_MODES.includes(mode)) return this.cameraMode;
    this.cameraMode = mode;
    if (mode === 'chase') {
      this.chaseDistance = 7.6;
      this.chaseHeight = 3.2;
      this.chaseHeading = this.car.getHeading();
    }
    this.callbacks.onCameraChange?.(this.cameraMode);
    return this.cameraMode;
  }

  cycleCameraMode() {
    const idx = (CAMERA_MODES.indexOf(this.cameraMode) + 1) % CAMERA_MODES.length;
    const next = this.setCameraMode(CAMERA_MODES[idx]);
    const labels = {
      chase: 'Third-person chase camera',
      hood: 'Hood camera view',
      isometric: 'Elevated isometric overview',
    };
    this.callbacks.onToast?.(`Camera: ${labels[next]}`);
    return next;
  }

  toggleCamera() {
    return this.cycleCameraMode();
  }

  snapCameraImmediate() {
    const pos = this.car.getPosition();
    const backX = -Math.sin(this.chaseHeading);
    const backZ = -Math.cos(this.chaseHeading);
    this.camera.position.set(
      pos.x + backX * this.chaseDistance,
      pos.y + this.chaseHeight,
      pos.z + backZ * this.chaseDistance
    );
    this.cameraTarget.set(
      pos.x - backX * 4.5,
      pos.y + 1.15,
      pos.z - backZ * 4.5
    );
    this.camera.lookAt(this.cameraTarget);
  }

  resolveCameraCollision(pivot, desired) {
    const dir = desired.clone().sub(pivot);
    const maxDist = dir.length();
    if (maxDist < 0.1) return desired;
    dir.normalize();
    this.cameraRay.set(pivot, dir);

    let closest = maxDist;
    for (const box of this.zones.cameraColliders) {
      if (this.cameraRay.intersectBox(box, this.cameraHit)) {
        const hitDist = pivot.distanceTo(this.cameraHit) - 0.85;
        if (hitDist > 1.8 && hitDist < closest) {
          closest = hitDist;
        }
      }
    }
    if (closest < maxDist) {
      return pivot.clone().addScaledVector(dir, closest);
    }
    return desired;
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
    if (type === 'reset') {
      this.resetAll();
      return;
    }
    if (type === 'museum' || type === 'archive') {
      this.triggerMuseumEntry();
      return;
    }
    this.callbacks.onAction?.(type, payload);
  }

  renderFullMap(canvasEl) {
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;
    renderCampusMap2D(ctx, canvasEl.width, canvasEl.height, {
      carPos: this.car ? this.car.getPosition() : ZONE_WARPS.spawn,
      heading: this.car ? this.car.getHeading() : Math.PI,
      moveTarget: this.moveTarget,
      activeZone: this.lastZoneKey,
      isNight: this.moodIndex === 2,
      showLabels: true,
      circular: false,
    });
  }

  start() {
    this.clock.start();
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      if (this.contextLost || this.paused) return;

      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.elapsed += dt;

      // Adaptive quality monitor with hysteresis
      const steppedDown = this.qualityManager.recordFrame(dt);
      if (steppedDown) {
        this.applyQualityProfile(steppedDown.key, { manual: false });
        this.callbacks.onToast?.(`Graphics auto-tuned to ${steppedDown.label} for smooth motion`);
      }

      this.physicsWorld.world.step(1 / 60, dt, 3);

      const carPosBefore = this.car.getPosition();
      const driveControls = this.computeAutopilotControls(dt, carPosBefore);
      const telemetry = this.car.update(dt, driveControls);
      const carPos = this.car.getPosition();
      const heading = this.car.getHeading();

      // Waypoint ping animation
      if (this.waypointGroup && this.waypointGroup.visible) {
        this.waypointRippleAge += dt;
        const rp = this.waypointRippleAge / 0.55;
        if (rp < 1) {
          this.waypointRipple.scale.setScalar(0.45 + rp * 1.6);
          this.waypointRipple.material.opacity = (1 - rp) * 0.85;
        } else {
          this.waypointRipple.material.opacity = 0;
        }
        const bob = this.reducedMotion ? 0 : Math.sin(this.elapsed * 5.0) * 0.2;
        this.waypointArrow.position.y = 1.4 + bob;
        this.waypointArrow.rotation.y += dt * 1.8;
      }

      this.zones.update(dt, this.elapsed, carPos, (dirX, dirZ) => {
        this.car.applyBoostPad(dirX, dirZ, 16);
      });
      this.zones.updateProximityLOD(carPos);

      // Smoothly transition lighting mood + sky + emissives
      const mood = MOODS[this.moodIndex];
      const profile = this.qualityManager.getProfile();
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
      const targetEnv = mood.envIntensity * profile.envIntensityScale;
      this.scene.environmentIntensity += (targetEnv - this.scene.environmentIntensity) * moodLerp;
      this.renderer.toneMappingExposure += (mood.exposure - this.renderer.toneMappingExposure) * moodLerp;

      this.currentNightFactor += (mood.nightFactor - this.currentNightFactor) * moodLerp;
      this.zones.setNightFactor(this.currentNightFactor);
      this.landscaping.setNightFactor(this.currentNightFactor);
      this.currentHeadlight += (mood.headlight - this.currentHeadlight) * moodLerp;
      this.car.setHeadlightIntensity(this.currentHeadlight);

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

      // ===== CAMERA RIG =====
      const lookLerp = this.reducedMotion ? 1 : 1 - Math.pow(0.008, dt);
      const isPortrait = this.camera.aspect < 0.85;
      const baseChaseFov = isPortrait ? 68 : 54;
      let targetFov = baseChaseFov;

      if (this.cameraMode === 'chase') {
        // Only rotate chase heading smoothly while moving forward or turning gently (prevents reverse whip)
        if (telemetry.forwardSpeed > -0.8) {
          const delta = shortestAngleDelta(this.chaseHeading, heading);
          const turnRate = this.reducedMotion ? 1 : Math.min(1, dt * (telemetry.speed > 1.5 ? 5.2 : 2.2));
          this.chaseHeading += delta * turnRate;
        }
        const backX = -Math.sin(this.chaseHeading);
        const backZ = -Math.cos(this.chaseHeading);
        const pivot = new THREE.Vector3(carPos.x, carPos.y + 1.1, carPos.z);

        const rawDesired = new THREE.Vector3(
          carPos.x + backX * this.chaseDistance,
          carPos.y + this.chaseHeight,
          carPos.z + backZ * this.chaseDistance
        );
        const safeDesired = this.resolveCameraCollision(pivot, rawDesired);
        this.cameraDesired.copy(safeDesired);
        this.camera.position.lerp(this.cameraDesired, lookLerp);

        const laX = THREE.MathUtils.clamp(telemetry.velocity.x * 0.14, -2.2, 2.2);
        const laZ = THREE.MathUtils.clamp(telemetry.velocity.z * 0.14, -2.2, 2.2);
        this.lookAhead.lerp(new THREE.Vector3(laX, 0, laZ), Math.min(1, dt * 4.5));

        this.cameraTarget.lerp(
          new THREE.Vector3(
            carPos.x - backX * 4.6 + this.lookAhead.x * 0.5,
            carPos.y + 1.15,
            carPos.z - backZ * 4.6 + this.lookAhead.z * 0.5
          ),
          lookLerp
        );
        targetFov = baseChaseFov + (this.reducedMotion ? 0 : Math.min(6, (telemetry.speed / 28) * 4.2 + (telemetry.isBoosting ? 2.0 : 0)));
      } else if (this.cameraMode === 'hood') {
        const quat = this.car.chassisBody.quaternion;
        const hoodPos = new THREE.Vector3(0, 1.16, -0.35).applyQuaternion(quat).add(carPos);
        const hoodLook = new THREE.Vector3(0, 0.92, -16).applyQuaternion(quat).add(carPos);
        this.camera.position.copy(hoodPos);
        this.cameraTarget.copy(hoodLook);
        targetFov = 62;
      } else {
        // Elevated angled isometric overview
        const laX = THREE.MathUtils.clamp(telemetry.velocity.x * 0.16, -3.0, 3.0);
        const laZ = THREE.MathUtils.clamp(telemetry.velocity.z * 0.16, -3.0, 3.0);
        this.lookAhead.lerp(new THREE.Vector3(laX, 0, laZ), Math.min(1, dt * 4.5));
        this.cameraDesired.set(carPos.x + 15 + this.lookAhead.x * 0.4, 17, carPos.z + 19 + this.lookAhead.z * 0.4);
        this.camera.position.lerp(this.cameraDesired, lookLerp);
        this.cameraTarget.lerp(new THREE.Vector3(carPos.x + this.lookAhead.x, 1.1, carPos.z + this.lookAhead.z), lookLerp);
        targetFov = 42;
      }

      if (Math.abs(targetFov - this.camera.fov) > 0.05) {
        this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
        this.camera.updateProjectionMatrix();
      }

      if (this.shakeIntensity > 0.004) {
        this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
        this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
        this.shakeIntensity *= Math.pow(0.004, dt);
      } else {
        this.shakeIntensity = 0;
      }
      this.camera.lookAt(this.cameraTarget);

      this.sunLight.position.set(carPos.x + mood.sunOffset.x, mood.sunOffset.y, carPos.z + mood.sunOffset.z);
      this.sunLight.target.position.set(carPos.x, 0, carPos.z);

      const trigger = this.zones.getActiveTrigger(carPos);
      if (trigger?.id !== this.lastTriggerId) {
        this.lastTriggerId = trigger?.id || null;
        this.activeTrigger = trigger;
        if (trigger) this.soundEngine.playChime();
        this.callbacks.onTriggerChange?.(trigger);
      }

      const zoneKey = detectZoneKey(carPos);
      if (zoneKey !== this.lastZoneKey) {
        this.lastZoneKey = zoneKey;
        this.callbacks.onZoneChange?.(zoneKey);
      }

      this.callbacks.onTelemetry?.(Math.round(telemetry.speed * 3.6), getZoneLabel(zoneKey), zoneKey);
      this.drawMinimap(carPos, heading);

      this.renderer.render(this.scene, this.camera);

      // Periodic read-only profiling telemetry for validation & diagnostics
      this.frameCount++;
      this.frameAccum += dt;
      this.statsTimer += dt;
      if (this.statsTimer >= 0.3) {
        const avgMs = this.frameCount > 0 ? (this.frameAccum / this.frameCount) * 1000 : 16.7;
        const stats = {
          fps: Math.round(1000 / Math.max(1, avgMs)),
          frameMs: Number(avgMs.toFixed(1)),
          drawCalls: this.renderer.info.render.calls,
          triangles: this.renderer.info.render.triangles,
          geometries: this.renderer.info.memory.geometries,
          textures: this.renderer.info.memory.textures,
          quality: profile.key,
          cameraMode: this.cameraMode,
          mood: mood.key,
          zone: zoneKey,
          gpu: this.rendererInfoName,
          carPos: { x: Number(carPos.x.toFixed(1)), z: Number(carPos.z.toFixed(1)) },
        };
        window.__VILLAFLOR_STATS__ = stats;
        this.callbacks.onStats?.(stats);
        this.statsTimer = 0;
        this.frameCount = 0;
        this.frameAccum = 0;
      }
    };
    tick();
  }

  drawMinimap(carPos, heading) {
    if (!this.minimapCtx || !this.minimapCanvas) return;
    renderCampusMap2D(this.minimapCtx, this.minimapCanvas.width, this.minimapCanvas.height, {
      carPos,
      heading,
      moveTarget: this.moveTarget,
      activeZone: this.lastZoneKey,
      isNight: this.moodIndex === 2,
      showLabels: false,
      circular: true,
    });
  }

  warpTo(zoneKey) {
    const dest = ZONE_WARPS[zoneKey];
    if (!dest) return;
    this.zones.museumEntered = false;
    this.transitioningOut = false;
    this.clearMoveTarget();
    this.car.teleportTo(dest.x, dest.z, dest.yaw);
    this.chaseHeading = this.car.getHeading();
    this.snapCameraImmediate();
    this.soundEngine.playChime();
    this.callbacks.onToast?.(`Moved to ${dest.label}`);
  }

  resetAll() {
    this.transitioningOut = false;
    this.clearMoveTarget();
    this.zones.resetDynamicProps();
    const s = ZONE_WARPS.spawn;
    this.car.teleportTo(s.x, s.z, s.yaw);
    this.chaseHeading = this.car.getHeading();
    this.chaseDistance = 7.6;
    this.snapCameraImmediate();
    this.callbacks.onToast?.('Car & playground props reset!');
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

  handleVisibilityChange = () => {
    this.paused = document.hidden;
    if (!this.paused) this.clock.getDelta();
  };

  handleContextLost = (e) => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLost?.();
  };

  handleContextRestored = () => {
    this.contextLost = false;
    this.clock.getDelta();
    this.callbacks.onToast?.('3D view restored');
  };

  handleResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const p = this.qualityManager.getProfile();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, p.dprCap));
    this.renderer.setSize(w, h);
  };

  handleWheel = (e) => {
    if (this.cameraMode !== 'chase' || this.paused) return;
    this.chaseDistance = THREE.MathUtils.clamp(this.chaseDistance + Math.sign(e.deltaY) * 0.65, 5.4, 11.2);
  };

  handleContextMenu = (e) => e.preventDefault();

  handlePointerDown = (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    this.soundEngine.unlock();

    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    if (e.button === 0) {
      const hits = this.raycaster.intersectObjects(this.zones.clickables, false);
      if (hits.length > 0 && hits[0].object.userData.action) {
        const action = hits[0].object.userData.action;
        this.soundEngine.playChime();
        this.executeWorldAction(action.type, action.payload);
        return;
      }
    }

    const hit = this.getGroundPointFromEvent(e);
    if (!hit) return;

    const now = performance.now();
    const clickDist = Math.hypot(e.clientX - this.lastGroundClickPos.x, e.clientY - this.lastGroundClickPos.y);
    const isDoubleClick = now - this.lastGroundClickTime < 320 && clickDist < 42;
    this.lastGroundClickTime = now;
    this.lastGroundClickPos.set(e.clientX, e.clientY);

    this.isPointerDriving = true;
    this.activePointerId = e.pointerId;
    this.setMoveTarget(hit.x, hit.z, { boost: Boolean(e.shiftKey || isDoubleClick), ping: true });
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  handlePointerMove = (e) => {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    if (this.isPointerDriving && e.pointerId === this.activePointerId) {
      const hit = this.getGroundPointFromEvent(e);
      if (hit) {
        this.setMoveTarget(hit.x, hit.z, {
          boost: Boolean(e.shiftKey || this.moveTarget?.boost),
          ping: false,
        });
      }
      return;
    }

    const hits = this.raycaster.intersectObjects(this.zones.clickables, false);
    const nextHover = hits.length > 0 ? hits[0].object : null;
    if (nextHover !== this.hoveredMesh) {
      if (this.hoveredMesh) this.hoveredMesh.scale.copy(this.hoveredBaseScale);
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
