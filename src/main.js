import { SoundEngine } from './audio/SoundEngine.js';
import { UIManager } from './ui/UIManager.js';
import { World } from './world/World.js';

function isWebGLAvailable() {
  try {
    const test = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (test.getContext('webgl2') || test.getContext('webgl')));
  } catch {
    return false;
  }
}

async function bootstrap() {
  const canvas = document.getElementById('webgl-canvas');
  const minimap = document.getElementById('minimap');
  const soundEngine = new SoundEngine();

  let world = null;

  const ui = new UIManager(soundEngine, {
    onWarp: (zoneKey) => world?.warpTo(zoneKey),
    onReset: () => world?.resetAll(),
    onSetCameraMode: (mode) => world?.setCameraMode(mode),
    onCycleCamera: () => world?.cycleCameraMode(),
    onSetMood: (idx) => world?.setMood(idx),
    onCycleMood: () => world?.cycleMood(),
    onSetQuality: (key) => world?.applyQualityProfile(key, { manual: true }),
    onRenderFullMap: (canvasEl) => world?.renderFullMap(canvasEl),
    onRerackBowling: () => world?.zones?.rerackBowling(),
    onControlChange: (partial) => world?.setControls(partial),
    onControlClear: () => world?.clearControls(),
    onModalStateChange: (isOpen) => {
      if (isOpen) world?.clearControls();
      world?.setPaused(isOpen);
    },
  });

  const params = new URLSearchParams(window.location.search);
  if (params.get('fallback') === '1' || !isWebGLAvailable()) {
    ui.showFallback();
    return;
  }

  world = new World(canvas, minimap, soundEngine, {
    onTriggerChange: (trigger) => ui.setTrigger(trigger),
    onZoneChange: (zoneKey) => ui.setZoneCard(zoneKey),
    onTelemetry: (kmh, zoneLabel) => ui.updateTelemetry(kmh, zoneLabel),
    onLapUpdate: (state) => ui.updateLapHud(state),
    onStats: (stats) => ui.updatePerfHud(stats),
    onQualityChange: (profile) => ui.syncQuality(profile.key),
    onMoodChange: (mood) => ui.syncMood(mood.key),
    onCameraChange: (mode) => ui.syncCameraMode(mode),
    onAction: (type, payload) => ui.handleAction(type, payload),
    onEnterMuseum: () => ui.enterMuseumGallery(),
    onReturnFromMuseum: () => ui.playMuseumExitFade(),
    onContextLost: () => ui.showFallback(),
    onToast: (msg) => ui.showToast(msg),
  });

  try {
    await world.init((pct, status) => ui.setLoading(pct, status));
    setTimeout(() => ui.hideLoader(), 220);
  } catch (err) {
    console.error('Failed to initialize 3D campus:', err);
    ui.showFallback();
  }
}

bootstrap();
