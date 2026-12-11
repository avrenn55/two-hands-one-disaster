import Phaser from 'phaser';
import {
  ArmsInput,
  BodySnapshot,
  CharacterExpression,
  CharacterId,
  CosmeticId,
  GameEventPayload,
  LevelDef,
  MoverInput,
  PhysicsSnapshot,
  PlayerRole,
} from '@two-hands/shared';
import { SharedCreatureRig } from './SharedCreatureRig';
import { soundEngine } from '../services/audio';

export interface SceneTouchState {
  mover: MoverInput;
  arms: ArmsInput;
}

export class GameScene extends Phaser.Scene {
  private level: LevelDef | null = null;
  private localRole: PlayerRole = 'mover';
  private localDualMode = false;
  private tutorialsVisible = true;
  private rig: SharedCreatureRig | null = null;

  private bgLayer: Phaser.GameObjects.Graphics | null = null;
  private staticLayer: Phaser.GameObjects.Graphics | null = null;
  private dynamicLayer: Phaser.GameObjects.Graphics | null = null;
  private ropeLayer: Phaser.GameObjects.Graphics | null = null;
  private portalLayer: Phaser.GameObjects.Graphics | null = null;
  private hintContainer: Phaser.GameObjects.Container | null = null;
  private tutorialCards: Phaser.GameObjects.Container[] = [];
  private nearbyTargetBadge: Phaser.GameObjects.Text | null = null;

  private bodySprites = new Map<string, Phaser.GameObjects.Container>();
  private collectibleNodes = new Map<string, Phaser.GameObjects.Container>();
  private latestSnapshot: PhysicsSnapshot | null = null;
  private animTime = 0;

  private keys: {
    w?: Phaser.Input.Keyboard.Key;
    a?: Phaser.Input.Keyboard.Key;
    s?: Phaser.Input.Keyboard.Key;
    d?: Phaser.Input.Keyboard.Key;
    space?: Phaser.Input.Keyboard.Key;
    shiftL?: Phaser.Input.Keyboard.Key;
    up?: Phaser.Input.Keyboard.Key;
    down?: Phaser.Input.Keyboard.Key;
    left?: Phaser.Input.Keyboard.Key;
    right?: Phaser.Input.Keyboard.Key;
    shiftR?: Phaser.Input.Keyboard.Key;
    enter?: Phaser.Input.Keyboard.Key;
  } = {};

  private touchInput: SceneTouchState = {
    mover: { left: false, right: false, up: false, down: false, jump: false, sprint: false },
    arms: { aimX: 0, aimY: 0, grab: false, throwRequested: false },
  };
  private inputSendAccum = 0;
  private lastMoverSig = '';
  private lastArmsSig = '';
  private onMoverSend: ((input: MoverInput) => void) | null = null;
  private onArmsSend: ((input: ArmsInput) => void) | null = null;
  private prevGrabKey = false;
  private miloCosmetics: CosmeticId[] = [];
  private theoCosmetics: CosmeticId[] = [];
  private isPaused = false;

  // Idle background stage for menus before match starts
  private menuMilo: Phaser.GameObjects.Container | null = null;

  constructor() {
    super({ key: 'GameScene' });
  }

  public create(): void {
    this.setupKeyboard();
    this.drawMenuBackdrop();
  }

  private setupKeyboard(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    this.keys = {
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W, false),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A, false),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S, false),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D, false),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE, false),
      shiftL: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT, false),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP, false),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN, false),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT, false),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT, false),
      enter: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER, false),
    };
    // Track exact Right Shift via window key events so Left Shift never triggers Right Shift!
    window.addEventListener('keydown', (e) => {
      if (e.code === 'ShiftRight') {
        this.touchInput.arms.grab = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'ShiftRight') {
        this.touchInput.arms.grab = false;
      }
    });
    window.addEventListener('blur', () => {
      this.touchInput.mover = { left: false, right: false, up: false, down: false, jump: false, sprint: false };
      this.touchInput.arms = { aimX: 0, aimY: 0, grab: false, throwRequested: false };
    });
  }

  public bindInputEmitters(
    onMover: (input: MoverInput) => void,
    onArms: (input: ArmsInput) => void
  ): void {
    this.onMoverSend = onMover;
    this.onArmsSend = onArms;
  }

  public setTouchState(partial: Partial<SceneTouchState>): void {
    if (partial.mover) this.touchInput.mover = { ...partial.mover };
    if (partial.arms) this.touchInput.arms = { ...partial.arms };
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
  }

  public setTutorialsVisible(visible: boolean): void {
    this.tutorialsVisible = visible;
    for (const card of this.tutorialCards) {
      card.setVisible(visible);
    }
  }

  public setCosmetics(milo: CosmeticId[], theo: CosmeticId[]): void {
    this.miloCosmetics = milo;
    this.theoCosmetics = theo;
    this.rig?.setCosmetics(milo, theo);
  }

  public drawMenuBackdrop(): void {
    this.clearLevelObjects();
    this.level = null;
    this.localDualMode = false;
    this.cameras.main.stopFollow();
    this.cameras.main.setScroll(0, 0);
    this.cameras.main.setBounds(0, 0, 1280, 720);

    const g = this.add.graphics();
    g.fillGradientStyle(0x1b1236, 0x1b1236, 0x2e1c59, 0x211542, 1);
    g.fillRect(0, 0, 1600, 960);

    // Subtle festive spotlights
    g.fillStyle(0xffd166, 0.08);
    g.fillCircle(280, 160, 220);
    g.fillStyle(0x2ec4b6, 0.08);
    g.fillCircle(980, 180, 240);
    this.bgLayer = g;
  }

  public startLevel(
    level: LevelDef,
    initialSnapshot: PhysicsSnapshot,
    role: PlayerRole,
    localDualMode = false
  ): void {
    this.clearLevelObjects();
    this.level = level;
    this.localRole = role;
    this.localDualMode = localDualMode;
    this.latestSnapshot = initialSnapshot;
    this.isPaused = false;
    this.lastMoverSig = '';
    this.lastArmsSig = '';
    this.prevGrabKey = false;

    this.bgLayer = this.add.graphics().setDepth(0);
    this.staticLayer = this.add.graphics().setDepth(5);
    this.portalLayer = this.add.graphics().setDepth(8);
    this.ropeLayer = this.add.graphics().setDepth(14);
    this.dynamicLayer = this.add.graphics().setDepth(16);
    this.hintContainer = this.add.container(0, 0).setDepth(12);

    this.drawThemeBackground(level);
    this.drawStaticPlatformsAndHints(level);
    this.createCollectibles(level);

    this.rig = new SharedCreatureRig(
      this,
      initialSnapshot.creature.x,
      initialSnapshot.creature.y
    );
    this.rig.setCosmetics(this.miloCosmetics, this.theoCosmetics);
    this.rig.applySnapshot(initialSnapshot.creature);

    // Camera setup
    this.cameras.main.setBounds(0, 0, level.width, level.height + 120);
    this.cameras.main.centerOn(initialSnapshot.creature.x, initialSnapshot.creature.y);
  }

  private clearLevelObjects(): void {
    this.bgLayer?.destroy();
    this.staticLayer?.destroy();
    this.dynamicLayer?.destroy();
    this.ropeLayer?.destroy();
    this.portalLayer?.destroy();
    this.hintContainer?.destroy();
    this.menuMilo?.destroy();
    this.bgLayer = null;
    this.staticLayer = null;
    this.dynamicLayer = null;
    this.ropeLayer = null;
    this.portalLayer = null;
    this.hintContainer = null;
    this.tutorialCards = [];
    this.nearbyTargetBadge?.destroy();
    this.nearbyTargetBadge = null;

    this.bodySprites.forEach((c) => c.destroy());
    this.bodySprites.clear();
    this.collectibleNodes.forEach((c) => c.destroy());
    this.collectibleNodes.clear();

    if (this.rig) {
      this.rig.miloPuppet.destroy();
      this.rig.theoPuppet.destroy();
      this.rig = null;
    }
    // Clear remaining graphics/containers cleanly
    this.children.removeAll(true);
  }

  public applySnapshot(snap: PhysicsSnapshot): void {
    this.latestSnapshot = snap;
    this.rig?.applySnapshot(snap.creature);

    // Update collectibles visibility
    for (const [id, node] of this.collectibleNodes.entries()) {
      node.setVisible(!snap.collectiblesTaken.includes(id));
    }
  }

  public handleGameEvent(ev: GameEventPayload): void {
    switch (ev.type) {
      case 'jump':
        soundEngine.play('jump');
        this.spawnBurst(ev.x ?? 0, ev.y ?? 0, 0x2ec4b6, 6);
        break;
      case 'land':
        soundEngine.play('land');
        this.spawnBurst(ev.x ?? 0, ev.y ?? 0, 0xffe5b4, 5);
        break;
      case 'grab':
        soundEngine.play('grab');
        this.spawnBurst(ev.x ?? 0, ev.y ?? 0, 0xffd166, 6);
        break;
      case 'throw':
        soundEngine.play('throw');
        break;
      case 'slip':
        soundEngine.play('slip');
        this.showFloatingPopup(ev.x ?? 0, (ev.y ?? 0) - 55, ev.label || 'WHOOPS!', '#ffd166');
        this.rig?.miloPuppet.showBubble('💫', 'WHOOPS!');
        break;
      case 'bounce':
        soundEngine.play('bounce');
        this.spawnBurst(ev.x ?? 0, ev.y ?? 0, 0xff6b9d, 8);
        break;
      case 'switch':
        soundEngine.play('switch');
        this.showFloatingPopup(ev.x ?? 0, (ev.y ?? 0) - 50, ev.label || 'CLICK!', '#80ffdb');
        break;
      case 'collect':
        soundEngine.play('collect');
        this.spawnBurst(ev.x ?? 0, ev.y ?? 0, 0xffd166, 12);
        this.showFloatingPopup(ev.x ?? 0, (ev.y ?? 0) - 35, ev.label || '+250!', '#ffd166');
        break;
      case 'door_open':
        soundEngine.play('door_open');
        this.cameras.main.shake(140, 0.004);
        break;
      case 'disaster':
        soundEngine.play('disaster');
        this.cameras.main.shake(180, 0.005);
        this.showFloatingPopup(ev.x ?? 0, (ev.y ?? 0) - 65, ev.label || 'CHAOS!', '#ff6b6b');
        break;
      case 'bonk':
        soundEngine.play('bonk');
        this.cameras.main.shake(160, 0.006);
        this.showFloatingPopup(ev.x ?? 0, (ev.y ?? 0) - 55, ev.label || 'BONK!', '#ff9f1c');
        break;
      case 'vase_break':
        soundEngine.play('vase_break');
        this.cameras.main.shake(260, 0.01);
        this.spawnBurst(ev.x ?? 0, ev.y ?? 0, 0x64dfdf, 18);
        this.showFloatingPopup(ev.x ?? 0, (ev.y ?? 0) - 45, 'SMASH!', '#ff595e');
        break;
      case 'checkpoint':
        soundEngine.play('checkpoint');
        this.spawnBurst(ev.x ?? 0, ev.y ?? 0, 0x06d6a0, 12);
        this.showFloatingPopup(ev.x ?? 0, (ev.y ?? 0) - 55, ev.label || 'CHECKPOINT!', '#80ffdb');
        this.rig?.miloPuppet.showBubble('🚩', 'SAVED!');
        break;
      case 'respawn':
        soundEngine.play('respawn');
        this.cameras.main.shake(140, 0.004);
        this.spawnBurst(ev.x ?? 0, ev.y ?? 0, 0x72efdd, 10);
        this.showFloatingPopup(ev.x ?? 0, (ev.y ?? 0) - 55, ev.label || 'RESPAWN!', '#ffd166');
        break;
    }
  }

  public showEmote(who: CharacterId, expr: CharacterExpression, label: string): void {
    if (!this.rig) return;
    const puppet = who === 'milo' ? this.rig.miloPuppet : this.rig.theoPuppet;
    puppet.setExpression(expr);
    const emojiMap: Record<CharacterExpression, string> = {
      happy: '😄',
      confused: '😵‍💫',
      surprised: '😲',
      frustrated: '😤',
      laughing: '😂',
      shocked: '😱',
      celebrating: '🎉',
      disappointed: '😅',
    };
    puppet.showBubble(emojiMap[expr] ?? '✨', label);
  }

  private spawnBurst(x: number, y: number, color: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.add.circle(x, y, 4 + Math.random() * 3, color, 0.95).setDepth(30);
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const spd = 25 + Math.random() * 55;
      this.tweens.add({
        targets: p,
        x: x + Math.cos(ang) * spd,
        y: y + Math.sin(ang) * spd - 12,
        alpha: 0,
        scale: 0.2,
        duration: 420,
        onComplete: () => p.destroy(),
      });
    }
  }

  private showFloatingPopup(x: number, y: number, text: string, color: string): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: 'Fredoka, Nunito, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color,
        stroke: '#160d26',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(40);

    this.tweens.add({
      targets: t,
      y: y - 48,
      alpha: 0,
      duration: 1150,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
  }

  public update(_time: number, delta: number): void {
    const dt = Math.min(0.05, Math.max(0.001, delta / 1000));
    this.animTime += dt;
    if (!this.level || !this.rig) return;

    // Immediate edge-triggered input dispatch (zero input lag!) + 30Hz steady hold heartbeat
    if (!this.isPaused) {
      this.inputSendAccum += delta;
      const forceSend = this.inputSendAccum >= 32;
      if (forceSend) this.inputSendAccum = 0;
      this.emitPlayerInputs(forceSend);
    }

    this.rig.update(delta);

    // Frame-rate-independent smooth camera tracking with gentle velocity look-ahead
    const pos = this.rig.getPosition();
    const vel = this.rig.getVelocity();
    const cam = this.cameras.main;
    const lookAheadX = Math.max(-75, Math.min(75, vel.vx * 9));
    const targetScrollX = pos.x + lookAheadX - cam.width * 0.48;
    const targetScrollY = pos.y - cam.height * 0.56;
    const camKx = 1 - Math.exp(-8.5 * dt);
    const camKy = 1 - Math.exp(-7.0 * dt);
    cam.scrollX += (targetScrollX - cam.scrollX) * camKx;
    cam.scrollY += (targetScrollY - cam.scrollY) * camKy;

    if (this.latestSnapshot) {
      this.renderDynamicWorld(this.latestSnapshot, dt);
    }
  }

  private emitPlayerInputs(forceHeartbeat: boolean): void {
    const emitMover = this.localDualMode || this.localRole === 'mover';
    const emitArms = this.localDualMode || this.localRole === 'arms';

    if (emitMover && this.onMoverSend) {
      const m = this.touchInput.mover;
      const payload: MoverInput = {
        left: Boolean(this.keys.a?.isDown || m.left),
        right: Boolean(this.keys.d?.isDown || m.right),
        up: Boolean(this.keys.w?.isDown || m.up),
        down: Boolean(this.keys.s?.isDown || m.down),
        jump: Boolean(this.keys.space?.isDown || this.keys.w?.isDown || m.jump),
        sprint: Boolean(this.keys.shiftL?.isDown || m.sprint),
      };
      const dir = (payload.right ? 1 : 0) - (payload.left ? 1 : 0);
      this.rig?.setLocalMoverHint(dir, payload.sprint);

      const sig = `${+payload.left}${+payload.right}${+payload.up}${+payload.down}${+payload.jump}${+payload.sprint}`;
      if (sig !== this.lastMoverSig || forceHeartbeat) {
        this.lastMoverSig = sig;
        this.onMoverSend(payload);
      }
    }

    if (emitArms && this.onArmsSend) {
      const a = this.touchInput.arms;
      const kx = (this.keys.right?.isDown ? 1 : 0) - (this.keys.left?.isDown ? 1 : 0);
      const ky = (this.keys.down?.isDown ? 1 : 0) - (this.keys.up?.isDown ? 1 : 0);
      const aimX = Math.abs(kx) > 0 ? kx : a.aimX;
      const aimY = Math.abs(ky) > 0 ? ky : a.aimY;
      const grabDown = Boolean(a.grab || this.keys.enter?.isDown);
      const throwReq = grabDown && !this.prevGrabKey && Boolean(this.latestSnapshot?.creature.heldPropId);
      this.prevGrabKey = grabDown;

      const payload: ArmsInput = {
        aimX,
        aimY,
        grab: grabDown,
        throwRequested: throwReq || a.throwRequested,
      };
      this.touchInput.arms.throwRequested = false;

      const sig = `${aimX.toFixed(2)},${aimY.toFixed(2)},${+grabDown},${+payload.throwRequested}`;
      if (sig !== this.lastArmsSig || forceHeartbeat) {
        this.lastArmsSig = sig;
        this.onArmsSend(payload);
      }
    }
  }

  private drawThemeBackground(level: LevelDef): void {
    const g = this.bgLayer!;
    g.clear();
    const W = level.width;
    const H = level.height + 160;

    const themeColors: Record<LevelDef['theme'], [number, number, number]> = {
      workshop: [0x261742, 0x3f2668, 0xffd166],
      canyon: [0x2a1e5c, 0xf27d52, 0xffcb77],
      kitchen: [0x3d2438, 0x6f435a, 0xffe8d6],
      factory: [0x172433, 0x263f59, 0x4cc9f0],
      tower: [0x140f2d, 0x2e1959, 0xf72585],
      chaos: [0x2d1447, 0x5c205e, 0xff9f1c],
      endless: [0x1b143b, 0x431854, 0x72efdd],
    };
    const [topC, botC, accent] = themeColors[level.theme];

    g.fillGradientStyle(topC, topC, botC, botC, 1);
    g.fillRect(0, 0, W, H);

    // Rich storybook silhouettes & soft cinematic spotlights
    for (let x = 160; x < W; x += 360) {
      g.fillStyle(accent, 0.06);
      g.fillCircle(x, 180 + (x % 90), 190);
    }

    if (level.theme === 'kitchen') {
      // Giant checkerboard backsplash tiles!
      g.fillStyle(0xffffff, 0.05);
      for (let x = 0; x < W; x += 120) {
        for (let y = 0; y < H; y += 120) {
          if (((x / 120) + (y / 120)) % 2 === 0) {
            g.fillRect(x, y, 120, 120);
          }
        }
      }
    } else if (level.theme === 'factory' || level.theme === 'tower') {
      // Giant background clockwork gears
      g.lineStyle(6, 0x8ecae6, 0.09);
      for (let x = 240; x < W; x += 440) {
        g.strokeCircle(x, 260, 110);
        g.strokeCircle(x + 140, 340, 70);
      }
    } else if (level.theme === 'canyon') {
      // Layered canyon cliffs & clouds
      g.fillStyle(0xffffff, 0.14);
      for (let x = 180; x < W; x += 420) {
        g.fillEllipse(x, 140 + (x % 60), 180, 52);
      }
      g.fillStyle(0x4a2040, 0.35);
      for (let x = 0; x < W; x += 300) {
        g.fillTriangle(x, H, x + 150, 420 + (x % 80), x + 320, H);
      }
    } else {
      // Workshop curtains & twinkling stars
      g.fillStyle(0xffd166, 0.2);
      for (let x = 80; x < W; x += 170) {
        g.fillCircle(x, 90 + ((x * 7) % 240), 3);
      }
    }
  }

  private drawStaticPlatformsAndHints(level: LevelDef): void {
    const g = this.staticLayer!;
    g.clear();

    for (const p of level.platforms) {
      if (p.kind === 'moving' || p.kind === 'seesaw' || p.kind === 'bridge_plank' || p.kind === 'door') {
        continue;
      }

      const x = p.x - p.w * 0.5;
      const y = p.y - p.h * 0.5;

      if (p.kind === 'foam_pad' || p.kind === 'bouncy') {
        g.fillStyle(p.kind === 'foam_pad' ? 0x2ec4b6 : 0xff595e, 1);
        g.lineStyle(3, 0x1a2642, 1);
        g.fillRoundedRect(x, y, p.w, p.h, 14);
        g.strokeRoundedRect(x, y, p.w, p.h, 14);
        g.fillStyle(0xffffff, 0.3);
        g.fillRoundedRect(x + 8, y + 4, p.w - 16, 8, 4);
      } else if (p.kind === 'slippery') {
        g.fillStyle(0xffe066, 1);
        g.lineStyle(2.5, 0xd4a017, 1);
        g.fillRoundedRect(x, y, p.w, p.h, 6);
        g.strokeRoundedRect(x, y, p.w, p.h, 6);
      } else if (p.kind === 'conveyor') {
        g.fillStyle(0x33415c, 1);
        g.lineStyle(3, 0x1a2642, 1);
        g.fillRoundedRect(x, y, p.w, p.h, 12);
        g.strokeRoundedRect(x, y, p.w, p.h, 12);
      } else {
        // Rich storybook wood / stone / counter styling
        const fill =
          level.theme === 'kitchen'
            ? 0xf4e4d7
            : level.theme === 'factory'
              ? 0x415a77
              : level.theme === 'canyon'
                ? 0x9e5b3e
                : 0x6b4f3b;
        const cap =
          level.theme === 'kitchen'
            ? 0x98c1d9
            : level.theme === 'factory'
              ? 0xffb703
              : level.theme === 'canyon'
                ? 0xd48c46
                : 0x2ec4b6;

        g.fillStyle(fill, 1);
        g.lineStyle(3, 0x1b1426, 1);
        g.fillRoundedRect(x, y, p.w, p.h, 10);
        g.strokeRoundedRect(x, y, p.w, p.h, 10);
        // Top trim strip
        if (p.w > 60 && p.h >= 24) {
          g.fillStyle(cap, 0.9);
          g.fillRoundedRect(x + 3, y + 2, p.w - 6, Math.min(12, p.h * 0.35), 5);
        }
      }

      if (p.label && this.hintContainer) {
        const lbl = this.add
          .text(p.x, p.y, p.label, {
            fontFamily: 'Fredoka, Nunito, sans-serif',
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#160d26',
            strokeThickness: 3,
          })
          .setOrigin(0.5);
        this.hintContainer.add(lbl);
      }
    }

    // Hazards
    for (const h of level.hazards) {
      const hx = h.x - h.w * 0.5;
      const hy = h.y - h.h * 0.5;
      g.fillStyle(h.kind === 'lava' ? 0xff4d4d : 0x5c2b29, 0.92);
      g.fillRoundedRect(hx, hy, h.w, h.h, 10);
      g.fillStyle(0xffbe0b, 0.65);
      for (let bx = hx + 20; bx < hx + h.w - 20; bx += 42) {
        g.fillCircle(bx, hy + 10, 8);
      }
    }

    // Switches wires (visual connection to linked doors / conveyors) + labels
    g.lineStyle(3, 0xffd166, 0.35);
    for (const sw of level.switches) {
      if (sw.targetDoorId) {
        const door = level.platforms.find((p) => p.doorId === sw.targetDoorId);
        if (door) {
          this.drawDashedLine(g, sw.x, sw.y, door.x, door.y + door.h * 0.25, 10, 8);
        }
      }
      if (sw.toggleConveyorIds) {
        for (const cid of sw.toggleConveyorIds) {
          const conv = level.platforms.find((p) => p.id === cid);
          if (conv) {
            this.drawDashedLine(g, sw.x, sw.y, conv.x, conv.y, 10, 8);
          }
        }
      }
      if (sw.label && this.hintContainer) {
        const swLbl = this.add
          .text(sw.x, sw.y - 38, sw.label, {
            fontFamily: 'Fredoka, Nunito, sans-serif',
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#ffd166',
            backgroundColor: '#160d26bb',
            padding: { x: 6, y: 3 },
          })
          .setOrigin(0.5);
        this.hintContainer.add(swLbl);
      }
    }

    if (level.exit.x > 0 && this.hintContainer) {
      const exitLbl = this.add
        .text(level.exit.x, level.exit.y - level.exit.h * 0.65, 'EXIT PORTAL', {
          fontFamily: 'Fredoka, Nunito, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#80ffdb',
          backgroundColor: '#160d26cc',
          padding: { x: 7, y: 3 },
        })
        .setOrigin(0.5);
      this.hintContainer.add(exitLbl);
    }

    // Tutorial signs
    this.tutorialCards = [];
    if (level.tutorialHints && this.hintContainer) {
      for (const hint of level.tutorialHints) {
        const card = this.add.container(hint.x, hint.y);
        const bg = this.add.graphics();
        const border = hint.forRole === 'mover' ? 0xf28c28 : hint.forRole === 'arms' ? 0x2ec4b6 : 0xffd166;
        bg.fillStyle(0x1f1438, 0.9);
        bg.lineStyle(3, border, 1);
        bg.fillRoundedRect(-145, -42, 290, 84, 16);
        bg.strokeRoundedRect(-145, -42, 290, 84, 16);

        const title = this.add
          .text(0, -18, hint.title, {
            fontFamily: 'Fredoka, Nunito, sans-serif',
            fontSize: '15px',
            fontStyle: 'bold',
            color: hint.forRole === 'mover' ? '#ffb703' : hint.forRole === 'arms' ? '#72efdd' : '#ffe599',
          })
          .setOrigin(0.5);

        const body = this.add
          .text(0, 12, hint.body, {
            fontFamily: 'Nunito, sans-serif',
            fontSize: '13px',
            color: '#fff6e5',
            align: 'center',
            wordWrap: { width: 264 },
          })
          .setOrigin(0.5);

        card.add([bg, title, body]);
        card.setVisible(this.tutorialsVisible);
        this.tutorialCards.push(card);
        this.hintContainer.add(card);
      }
    }
  }

  private drawDashedLine(
    g: Phaser.GameObjects.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    dashLen: number,
    gapLen: number
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const total = Math.hypot(dx, dy);
    if (total < 1) return;
    const step = dashLen + gapLen;
    for (let dist = 0; dist < total; dist += step) {
      const a = dist / total;
      const b = Math.min(1, (dist + dashLen) / total);
      g.lineBetween(x1 + dx * a, y1 + dy * a, x1 + dx * b, y1 + dy * b);
    }
  }

  private createCollectibles(level: LevelDef): void {
    for (const c of level.collectibles) {
      const box = this.add.container(c.x, c.y).setDepth(14);
      const g = this.add.graphics();
      if (c.kind === 'star') {
        g.fillStyle(0xffd166, 1);
        g.lineStyle(2.5, 0x9b5de5, 1);
        this.drawStar(g, 0, 0, 5, 18, 8);
        g.fillPath();
        g.strokePath();
      } else {
        g.fillStyle(0x72efdd, 1);
        g.lineStyle(2.5, 0x1a2642, 1);
        g.fillCircle(0, 0, 15);
        g.strokeCircle(0, 0, 15);
        g.fillStyle(0x1a2642, 1);
        g.fillCircle(0, 0, 6);
      }
      box.add(g);
      this.tweens.add({
        targets: box,
        y: c.y - 8,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      this.collectibleNodes.set(c.id, box);
    }
  }

  private drawStar(
    g: Phaser.GameObjects.Graphics,
    cx: number,
    cy: number,
    spikes: number,
    outerR: number,
    innerR: number
  ): void {
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    g.beginPath();
    g.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      g.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      g.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    g.closePath();
  }

  private renderDynamicWorld(snap: PhysicsSnapshot, dt: number): void {
    if (!this.level) return;

    // 1. Exit Portal & Doors & Switches & Conveyor Arrows
    const pg = this.portalLayer!;
    pg.clear();

    if (this.level.exit.x > 0) {
      const ex = this.level.exit;
      const unlocked = !ex.requiresDoorId || (snap.doors[ex.requiresDoorId] ?? 0) > 0.6;
      pg.fillStyle(unlocked ? 0x2ec4b6 : 0x5c4b73, 0.35);
      pg.fillEllipse(ex.x, ex.y, ex.w, ex.h);
      pg.lineStyle(4, unlocked ? 0x80ffdb : 0xff6b6b, 0.95);
      pg.strokeEllipse(ex.x, ex.y, ex.w * 0.86, ex.h * 0.86);
      pg.fillStyle(0xffffff, 0.5);
      pg.fillCircle(
        ex.x + Math.cos(this.animTime * 4) * 18,
        ex.y + Math.sin(this.animTime * 4) * 24,
        5
      );
    }

    // Doors
    for (const pl of this.level.platforms) {
      if (pl.kind === 'door' && pl.doorId) {
        const prog = snap.doors[pl.doorId] ?? 0;
        const dy = pl.y + (pl.openOffsetY ?? -130) * prog;
        pg.fillStyle(0xff9f1c, 1);
        pg.lineStyle(3, 0x1a2642, 1);
        pg.fillRoundedRect(pl.x - pl.w * 0.5, dy - pl.h * 0.5, pl.w, pl.h, 8);
        pg.strokeRoundedRect(pl.x - pl.w * 0.5, dy - pl.h * 0.5, pl.w, pl.h, 8);
        pg.fillStyle(0xffd166, 1);
        pg.fillCircle(pl.x, dy, 8);
      } else if (pl.kind === 'conveyor') {
        const dir = snap.conveyorDirs[pl.id] ?? 1;
        const shift = ((this.animTime * 45 * dir) % 36 + 36) % 36;
        pg.lineStyle(3, 0xffd166, 0.9);
        for (let ax = pl.x - pl.w * 0.44 + shift; ax < pl.x + pl.w * 0.44; ax += 36) {
          pg.lineBetween(ax - 6 * dir, pl.y - 6, ax + 5 * dir, pl.y);
          pg.lineBetween(ax + 5 * dir, pl.y, ax - 6 * dir, pl.y + 6);
        }
      }
    }

    // Switches
    for (const sw of this.level.switches) {
      const active = Boolean(snap.switches[sw.id]);
      if (sw.kind === 'lever') {
        // Lever base + tilting handle
        pg.fillStyle(0x2b2d42, 1);
        pg.fillRoundedRect(sw.x - 16, sw.y + 12, 32, 14, 5);
        const tilt = active ? 20 : -20;
        pg.lineStyle(6, 0xc9d2de, 1);
        pg.lineBetween(sw.x, sw.y + 14, sw.x + tilt, sw.y - 24);
        pg.fillStyle(active ? 0x06d6a0 : 0xff595e, 1);
        pg.fillCircle(sw.x + tilt, sw.y - 24, 11);
      } else {
        const pressY = active ? sw.y + 5 : sw.y;
        pg.fillStyle(active ? 0x06d6a0 : 0xff9f1c, 1);
        pg.lineStyle(2.5, 0x1a2642, 1);
        pg.fillRoundedRect(sw.x - sw.w * 0.5, pressY - sw.h * 0.5, sw.w, sw.h, 6);
        pg.strokeRoundedRect(sw.x - sw.w * 0.5, pressY - sw.h * 0.5, sw.w, sw.h, 6);
      }
    }

    // 2. Ropes
    const rg = this.ropeLayer!;
    rg.clear();
    for (const rDef of this.level.ropes) {
      const rSnap = snap.ropes.find((r) => r.id === rDef.id);
      if (!rSnap || rSnap.points.length === 0) continue;

      rg.fillStyle(0xffd166, 1);
      rg.fillCircle(rDef.anchorX, rDef.anchorY, 8);

      rg.lineStyle(7, 0xd4a373, 1);
      let px = rDef.anchorX;
      let py = rDef.anchorY;
      for (const pt of rSnap.points) {
        rg.lineBetween(px, py, pt.x, pt.y);
        px = pt.x;
        py = pt.y;
      }
      // Grab knot at rope tip
      const grabbed = snap.creature.heldRopeId === rDef.id;
      rg.fillStyle(grabbed ? 0x06d6a0 : 0xff9f1c, 1);
      rg.lineStyle(2.5, 0x1a2642, 1);
      rg.fillCircle(px, py, 12);
      rg.strokeCircle(px, py, 12);
    }

    // 3. Dynamic Bodies (Props & moving/seesaw/bridge platforms) with frame-rate-independent smoothing
    const kBody = 1 - Math.exp(-20 * dt);
    const seenIds = new Set<string>();
    for (const b of snap.bodies) {
      if (b.broken) continue;
      seenIds.add(b.id);
      let container = this.bodySprites.get(b.id);
      if (!container) {
        container = this.createBodyVisual(b);
        container.rotation = b.angle;
        this.bodySprites.set(b.id, container);
      }
      container.x += (b.x - container.x) * kBody;
      container.y += (b.y - container.y) * kBody;
      const angleDiff = Phaser.Math.Angle.Wrap(b.angle - container.rotation);
      container.rotation += angleDiff * kBody;
    }

    for (const [id, c] of this.bodySprites.entries()) {
      if (!seenIds.has(id)) {
        c.destroy();
        this.bodySprites.delete(id);
      }
    }

    // Checkpoints
    if (this.level.checkpoints) {
      for (const cp of this.level.checkpoints) {
        const active = snap.activeCheckpointId === cp.id;
        pg.lineStyle(4, 0xedf2f4, 1);
        pg.lineBetween(cp.x, cp.y, cp.x, cp.y - 68);
        pg.fillStyle(active ? 0x06d6a0 : 0x7b6d8d, 1);
        pg.lineStyle(2, 0x1a2642, 1);
        const wave = active ? Math.sin(this.animTime * 7) * 4 : 0;
        pg.fillTriangle(cp.x + 2, cp.y - 66, cp.x + 36, cp.y - 54 + wave, cp.x + 2, cp.y - 42);
        pg.strokeTriangle(cp.x + 2, cp.y - 66, cp.x + 36, cp.y - 54 + wave, cp.x + 2, cp.y - 42);
      }
    }

    // 4. Arm Aim Ring, Grab Magic Tether & Nearby Target Highlight
    const dg = this.dynamicLayer!;
    dg.clear();
    const showArmAim = this.localRole === 'arms' || this.localDualMode;
    const hx = (snap.creature.leftHand.x + snap.creature.rightHand.x) * 0.5;
    const hy = (snap.creature.leftHand.y + snap.creature.rightHand.y) * 0.5;
    if (showArmAim) {
      dg.lineStyle(2.5, 0x72efdd, 0.65);
      dg.strokeCircle(hx, hy, 22 + Math.sin(this.animTime * 8) * 3);
    }

    if (snap.creature.heldPropId) {
      const heldBody = snap.bodies.find((b) => b.id === snap.creature.heldPropId);
      if (heldBody) {
        dg.lineStyle(4, 0x80ffdb, 0.55);
        dg.lineBetween(hx, hy, heldBody.x, heldBody.y);
      }
    }

    if (snap.nearbyTarget && (showArmAim || snap.nearbyTarget.kind === 'lever')) {
      const nt = snap.nearbyTarget;
      const pulse = 28 + Math.sin(this.animTime * 9) * 5;
      dg.lineStyle(3, 0xffd166, 0.85);
      dg.strokeCircle(nt.x, nt.y, pulse);
      if (!this.nearbyTargetBadge) {
        this.nearbyTargetBadge = this.add
          .text(nt.x, nt.y - 40, nt.label, {
            fontFamily: 'Fredoka, Nunito, sans-serif',
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#ffd166',
            backgroundColor: '#160d26dd',
            padding: { x: 6, y: 2 },
          })
          .setOrigin(0.5)
          .setDepth(35);
      }
      this.nearbyTargetBadge.setPosition(nt.x, nt.y - 42).setText(nt.label).setVisible(true);
    } else if (this.nearbyTargetBadge) {
      this.nearbyTargetBadge.setVisible(false);
    }
  }

  private createBodyVisual(b: BodySnapshot): Phaser.GameObjects.Container {
    const c = this.add.container(b.x, b.y).setDepth(15);
    const g = this.add.graphics();

    if (b.kind === 'platform') {
      g.fillStyle(0xb07d4f, 1);
      g.lineStyle(3, 0x1a2642, 1);
      g.fillRoundedRect(-b.w * 0.5, -b.h * 0.5, b.w, b.h, 8);
      g.strokeRoundedRect(-b.w * 0.5, -b.h * 0.5, b.w, b.h, 8);
      g.fillStyle(0xffd166, 0.9);
      g.fillCircle(0, 0, 5);
    } else if (b.kind === 'crate' || b.kind === 'heavy_crate') {
      const color = b.kind === 'heavy_crate' ? 0x6c757d : 0xd48c46;
      g.fillStyle(color, 1);
      g.lineStyle(3, 0x1a2642, 1);
      g.fillRoundedRect(-b.w * 0.5, -b.h * 0.5, b.w, b.h, 8);
      g.strokeRoundedRect(-b.w * 0.5, -b.h * 0.5, b.w, b.h, 8);
      g.lineStyle(3, b.kind === 'heavy_crate' ? 0xffd166 : 0x8c5223, 0.85);
      g.lineBetween(-b.w * 0.38, -b.h * 0.38, b.w * 0.38, b.h * 0.38);
      g.lineBetween(-b.w * 0.38, b.h * 0.38, b.w * 0.38, -b.h * 0.38);
    } else if (b.kind === 'jelly') {
      g.fillStyle(0xff4d6d, 0.88);
      g.lineStyle(3, 0x800f2f, 1);
      g.fillRoundedRect(-b.w * 0.5, -b.h * 0.5, b.w, b.h, 14);
      g.strokeRoundedRect(-b.w * 0.5, -b.h * 0.5, b.w, b.h, 14);
      g.fillStyle(0xffffff, 0.45);
      g.fillEllipse(-b.w * 0.18, -b.h * 0.2, 16, 8);
    } else if (b.kind === 'cheese') {
      g.fillStyle(0xffd166, 1);
      g.lineStyle(3, 0xd48c17, 1);
      g.fillCircle(0, 0, b.w * 0.5);
      g.strokeCircle(0, 0, b.w * 0.5);
      g.fillStyle(0xf4a261, 0.85);
      g.fillCircle(-8, -7, 6);
      g.fillCircle(10, 4, 5);
      g.fillCircle(-4, 11, 4);
    } else if (b.kind === 'meatball') {
      g.fillStyle(0x8d4a2b, 1);
      g.lineStyle(3, 0x3b1d12, 1);
      g.fillCircle(0, 0, b.w * 0.5);
      g.strokeCircle(0, 0, b.w * 0.5);
      g.fillStyle(0xb5653d, 1);
      g.fillCircle(-7, -6, 6);
      g.fillCircle(8, 5, 4);
    } else if (b.kind === 'banana_peel') {
      g.fillStyle(0xffe066, 1);
      g.lineStyle(2, 0xb58900, 1);
      g.fillEllipse(0, 2, b.w, b.h);
      g.strokeEllipse(0, 2, b.w, b.h);
    } else if (b.kind === 'cupboard_door') {
      g.fillStyle(0x9c6644, 1);
      g.lineStyle(3, 0x3d2213, 1);
      g.fillRoundedRect(-b.w * 0.5, -b.h * 0.5, b.w, b.h, 6);
      g.strokeRoundedRect(-b.w * 0.5, -b.h * 0.5, b.w, b.h, 6);
      g.fillStyle(0xffd166, 1);
      g.fillCircle(-b.w * 0.5 - 4, 24, 6);
    } else if (b.kind === 'spoon_key') {
      g.fillStyle(0xdbe2ef, 1);
      g.lineStyle(2.5, 0x1a2642, 1);
      g.fillRoundedRect(-26, -6, 42, 12, 5);
      g.fillEllipse(18, 0, 24, 20);
      g.strokeEllipse(18, 0, 24, 20);
    } else if (b.kind === 'power_core') {
      g.fillStyle(0x00f5d4, 0.92);
      g.lineStyle(3, 0xffd166, 1);
      g.fillCircle(0, 0, b.w * 0.5);
      g.strokeCircle(0, 0, b.w * 0.5);
      g.fillStyle(0xffffff, 0.8);
      g.fillCircle(-5, -5, 6);
    } else if (b.kind === 'vase') {
      g.fillStyle(0x72efdd, 1);
      g.lineStyle(3, 0x5e60ce, 1);
      g.fillRoundedRect(-18, -22, 36, 44, 14);
      g.strokeRoundedRect(-18, -22, 36, 44, 14);
      g.fillStyle(0xffd166, 1);
      g.fillRect(-13, -24, 26, 7);
    } else if (b.kind === 'anvil') {
      g.fillStyle(0x3a3f4b, 1);
      g.lineStyle(3, 0x14161a, 1);
      g.fillRoundedRect(-32, -20, 64, 22, 6);
      g.fillRoundedRect(-20, 0, 40, 22, 4);
      g.strokeRoundedRect(-32, -20, 64, 22, 6);
    } else if (b.kind === 'rubber_duck') {
      g.fillStyle(0xffd166, 1);
      g.lineStyle(2, 0x1a2642, 1);
      g.fillCircle(0, 2, 14);
      g.fillCircle(6, -9, 9);
      g.fillStyle(0xf77f00, 1);
      g.fillTriangle(14, -10, 22, -7, 14, -4);
    } else {
      g.fillStyle(0x4cc9f0, 1);
      g.lineStyle(2.5, 0x1a2642, 1);
      g.fillCircle(0, 0, b.w * 0.5);
      g.strokeCircle(0, 0, b.w * 0.5);
    }

    c.add(g);
    return c;
  }
}
