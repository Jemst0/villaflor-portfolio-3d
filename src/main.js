import { SoundEngine } from './audio/SoundEngine.js';
import { UIManager } from './ui/UIManager.js';
import { World } from './world/World.js';

async function bootstrap() {
  const canvas = document.getElementById('webgl-canvas');
  const minimap = document.getElementById('minimap');
  const soundEngine = new SoundEngine();

  let world = null;

  const ui = new UIManager(soundEngine, {
    onWarp: (zoneKey) => world?.warpTo(zoneKey),
    onReset: () => world?.resetAll(),
    onToggleCamera: () => world?.toggleCamera(),
    onCycleMood: () => world?.cycleMood(),
    onRerackBowling: () => world?.zones?.rerackBowling(),
    onControlChange: (partial) => world?.setControls(partial),
    onControlClear: () => world?.clearControls(),
    onModalStateChange: (isOpen) => {
      if (isOpen) world?.clearControls();
    },
  });

  world = new World(canvas, minimap, soundEngine, {
    onTriggerChange: (trigger) => ui.setTrigger(trigger),
    onTelemetry: (kmh, zone) => ui.updateTelemetry(kmh, zone),
    onLapUpdate: (state) => ui.updateLapHud(state),
    onAction: (type, payload) => ui.handleAction(type, payload),
    onEnterMuseum: () => ui.enterMuseumGallery(),
    onReturnFromMuseum: () => ui.playMuseumExitFade(),
    onToast: (msg) => ui.showToast(msg),
  });

  try {
    await world.init((pct, status) => ui.setLoading(pct, status));
    setTimeout(() => ui.hideLoader(), 260);
  } catch (err) {
    console.error('Failed to initialize 3D world:', err);
    ui.showFallback();
  }
}

bootstrap();
