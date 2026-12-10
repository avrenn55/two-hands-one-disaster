import Phaser from 'phaser';
import {
  CharacterAnimation,
  CharacterExpression,
  CharacterId,
  CosmeticId,
} from '@two-hands/shared';

export class CharacterPuppet extends Phaser.GameObjects.Container {
  public readonly character: CharacterId;
  private expression: CharacterExpression = 'happy';
  private animation: CharacterAnimation = 'idle';
  private cosmetics: CosmeticId[] = [];

  private bodyGroup: Phaser.GameObjects.Container;
  private headGroup: Phaser.GameObjects.Container;
  private leftArm: Phaser.GameObjects.Container;
  private rightArm: Phaser.GameObjects.Container;
  private leftLeg: Phaser.GameObjects.Graphics;
  private rightLeg: Phaser.GameObjects.Graphics;
  private faceGraphics: Phaser.GameObjects.Graphics;
  private cosmeticGraphics: Phaser.GameObjects.Graphics;
  private capeGraphics: Phaser.GameObjects.Graphics;
  private bubbleContainer: Phaser.GameObjects.Container;

  private blinkOpen = true;
  private blinkTimer = 0;
  private nextBlinkAt = 2400;
  private animTime = Math.random() * 10;
  private bubbleTimer: Phaser.Time.TimerEvent | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number, character: CharacterId) {
    super(scene, x, y);
    this.character = character;

    this.bodyGroup = scene.add.container(0, 0);
    this.capeGraphics = scene.add.graphics();
    this.leftLeg = scene.add.graphics();
    this.rightLeg = scene.add.graphics();
    this.leftArm = scene.add.container(-22, -26);
    this.rightArm = scene.add.container(22, -26);
    this.headGroup = scene.add.container(0, -64);
    this.faceGraphics = scene.add.graphics();
    this.cosmeticGraphics = scene.add.graphics();
    this.bubbleContainer = scene.add.container(0, -118);
    this.bubbleContainer.setVisible(false);

    this.buildStaticParts();
    this.redrawFace();
    this.redrawCosmetics();

    this.add(this.bodyGroup);
    this.add(this.bubbleContainer);
    scene.add.existing(this);
  }

  private buildStaticParts(): void {
    // Legs (exact Secret Bestie palette: Milo teal trousers, Theo brown overalls)
    const legColor = this.character === 'milo' ? 0x2b7a78 : 0x6b4423;
    this.leftLeg.fillStyle(legColor, 1);
    this.leftLeg.fillRoundedRect(-16, 12, 13, 28, 6);
    this.leftLeg.fillStyle(0x1f162b, 1);
    this.leftLeg.fillRoundedRect(-18, 34, 17, 10, 5);

    this.rightLeg.fillStyle(legColor, 1);
    this.rightLeg.fillRoundedRect(3, 12, 13, 28, 6);
    this.rightLeg.fillStyle(0x1f162b, 1);
    this.rightLeg.fillRoundedRect(1, 34, 17, 10, 5);

    // Arms (Milo orange sleeves + teal magic spark; Theo green checked sleeves + invention gloves)
    const sleeveColor = this.character === 'milo' ? 0xf28c28 : 0x2f7d4d;
    const drawArm = (container: Phaser.GameObjects.Container, side: -1 | 1) => {
      const g = this.scene.add.graphics();
      g.fillStyle(sleeveColor, 1);
      g.fillRoundedRect(side === -1 ? -8 : -4, 0, 12, 26, 6);

      if (this.character === 'theo') {
        // Theo's Invention Gloves (brass cuff + padded teal-copper gauntlet)
        g.fillStyle(0xc88a32, 1);
        g.fillRoundedRect(side === -1 ? -10 : -6, 20, 16, 7, 3);
        g.fillStyle(0x2ec4b6, 1);
        g.fillCircle(side === -1 ? -2 : 2, 31, 8.5);
        g.lineStyle(2, 0xffd166, 1);
        g.strokeCircle(side === -1 ? -2 : 2, 31, 8.5);
      } else {
        g.fillStyle(0xf8cfb4, 1);
        g.fillCircle(side === -1 ? -2 : 2, 30, 7);
        if (side === 1) {
          g.fillStyle(0x2ec4b6, 0.9);
          g.fillCircle(8, 24, 4.5);
          g.fillStyle(0xffffff, 0.9);
          g.fillCircle(8, 24, 2);
        }
      }
      container.add(g);
    };
    drawArm(this.leftArm, -1);
    drawArm(this.rightArm, 1);

    // Torso
    const torso = this.scene.add.graphics();
    if (this.character === 'milo') {
      // Bright orange shirt
      torso.fillStyle(0xf28c28, 1);
      torso.fillRoundedRect(-22, -32, 44, 48, 12);
      // Dark suspenders
      torso.fillStyle(0x252033, 1);
      torso.fillRect(-14, -32, 7, 46);
      torso.fillRect(7, -32, 7, 46);
      // Gold suspender clips
      torso.fillStyle(0xffd166, 1);
      torso.fillRect(-15, 2, 9, 5);
      torso.fillRect(6, 2, 9, 5);
      // Teal trousers waistband
      torso.fillStyle(0x2b7a78, 1);
      torso.fillRoundedRect(-21, 8, 42, 12, 5);
      // Black bow tie
      torso.fillStyle(0x191522, 1);
      torso.fillTriangle(0, -24, -12, -30, -12, -18);
      torso.fillTriangle(0, -24, 12, -30, 12, -18);
      torso.fillCircle(0, -24, 4);
    } else {
      // Green checked shirt
      torso.fillStyle(0x2f7d4d, 1);
      torso.fillRoundedRect(-22, -32, 44, 48, 12);
      torso.lineStyle(2, 0x1e5633, 0.78);
      for (let gx = -16; gx <= 16; gx += 8) {
        torso.lineBetween(gx, -30, gx, 14);
      }
      for (let gy = -24; gy <= 8; gy += 8) {
        torso.lineBetween(-20, gy, 20, gy);
      }
      // Brown overalls
      torso.fillStyle(0x7a4e2a, 1);
      torso.fillRoundedRect(-20, -10, 40, 28, 8);
      torso.fillRect(-15, -32, 8, 24);
      torso.fillRect(7, -32, 8, 24);
      // Gold buttons + chest pocket + gear & wrench
      torso.fillStyle(0xffd166, 1);
      torso.fillCircle(-11, -12, 3);
      torso.fillCircle(11, -12, 3);
      torso.fillStyle(0x5c381c, 1);
      torso.fillRoundedRect(-10, -4, 20, 15, 4);
      torso.fillStyle(0xffd166, 1);
      torso.fillCircle(-4, -5, 4);
      torso.fillStyle(0xc9d2de, 1);
      torso.fillRect(4, -10, 4, 8);
    }

    // Head base + ears + cheeks
    const headBase = this.scene.add.graphics();
    headBase.fillStyle(0xf5c4a3, 1);
    headBase.fillCircle(-32, 0, 7);
    headBase.fillCircle(32, 0, 7);
    headBase.fillStyle(0xf8cfb4, 1);
    headBase.fillCircle(0, 0, 32);
    headBase.fillStyle(0xff8fa3, 0.38);
    headBase.fillEllipse(-17, 10, 12, 7);
    headBase.fillEllipse(17, 10, 12, 7);

    // Hair & Hat
    const hairHat = this.scene.add.graphics();
    if (this.character === 'milo') {
      // Soft brown tuft under top hat
      hairHat.fillStyle(0x5a3822, 1);
      hairHat.fillEllipse(0, -19, 54, 20);
      hairHat.fillCircle(-24, -10, 9);
      hairHat.fillCircle(24, -10, 9);
      // Large black magician top hat
      hairHat.fillStyle(0x1b1726, 1);
      hairHat.fillEllipse(0, -24, 78, 18);
      hairHat.fillRoundedRect(-24, -66, 48, 44, { tl: 10, tr: 10, bl: 2, br: 2 });
      // Golden hat band
      hairHat.fillStyle(0xf4b942, 1);
      hairHat.fillRect(-24, -34, 48, 8);
    } else {
      // Fluffy dark brown hair
      hairHat.fillStyle(0x462917, 1);
      hairHat.fillEllipse(0, -22, 62, 28);
      hairHat.fillCircle(-22, -16, 13);
      hairHat.fillCircle(22, -16, 13);
      hairHat.fillCircle(-10, -30, 14);
      hairHat.fillCircle(10, -29, 14);
      hairHat.fillTriangle(-4, -40, 8, -46, 14, -30);
    }

    this.headGroup.add([headBase, this.faceGraphics, hairHat, this.cosmeticGraphics]);
    this.bodyGroup.add([
      this.capeGraphics,
      this.leftLeg,
      this.rightLeg,
      this.leftArm,
      this.rightArm,
      torso,
      this.headGroup,
    ]);
  }

  public setExpression(expr: CharacterExpression): void {
    if (this.expression === expr) return;
    this.expression = expr;
    this.redrawFace();
  }

  public setAnimation(anim: CharacterAnimation): void {
    this.animation = anim;
  }

  public setCosmetics(cosmetics: CosmeticId[]): void {
    this.cosmetics = [...cosmetics];
    this.redrawCosmetics();
  }

  public showBubble(emoji: string, label: string): void {
    this.bubbleContainer.removeAll(true);

    const bg = this.scene.add.graphics();
    bg.fillStyle(0x1f1235, 0.96);
    bg.lineStyle(2.5, 0xffd166, 1);
    bg.fillRoundedRect(-72, -24, 144, 42, 14);
    bg.strokeRoundedRect(-72, -24, 144, 42, 14);
    bg.fillTriangle(-7, 18, 7, 18, 0, 26);

    const txt = this.scene.add.text(0, -3, `${emoji} ${label}`, {
      fontFamily: 'Fredoka, Nunito, sans-serif',
      fontSize: '14px',
      color: '#fff6e5',
      fontStyle: 'bold',
    });
    txt.setOrigin(0.5);

    this.bubbleContainer.add([bg, txt]);
    this.bubbleContainer.setVisible(true);
    this.bubbleContainer.setScale(0.6);
    this.bubbleContainer.setAlpha(1);

    this.scene.tweens.add({
      targets: this.bubbleContainer,
      scale: 1,
      duration: 200,
      ease: 'Back.easeOut',
    });

    if (this.bubbleTimer) this.bubbleTimer.remove();
    this.bubbleTimer = this.scene.time.delayedCall(2200, () => {
      this.scene.tweens.add({
        targets: this.bubbleContainer,
        alpha: 0,
        duration: 260,
        onComplete: () => this.bubbleContainer.setVisible(false),
      });
    });
  }

  private redrawFace(): void {
    const g = this.faceGraphics;
    g.clear();

    // Eyes across all 8 expressions
    const drawEye = (cx: number, cy: number) => {
      if (!this.blinkOpen || this.expression === 'laughing' || this.expression === 'celebrating') {
        g.lineStyle(3, 0x3b2214, 1);
        new Phaser.Curves.QuadraticBezier(
          new Phaser.Math.Vector2(cx - 6, cy + 2),
          new Phaser.Math.Vector2(cx, cy - 6),
          new Phaser.Math.Vector2(cx + 6, cy + 2)
        ).draw(g);
        return;
      }

      const eyeRadius = this.expression === 'shocked' || this.expression === 'surprised' ? 9.5 : 8;
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx, cy, eyeRadius);

      g.fillStyle(0x4a2815, 1);
      const pupilSize = this.expression === 'shocked' ? 3.8 : 5.2;
      const offsetX = this.expression === 'confused' ? 1.5 : 0;
      const offsetY = this.expression === 'frustrated' ? 1 : 0;
      g.fillCircle(cx + offsetX, cy + offsetY, pupilSize);

      g.fillStyle(0x140b08, 1);
      g.fillCircle(cx + offsetX, cy + offsetY, pupilSize * 0.55);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(cx - 2 + offsetX, cy - 2 + offsetY, 1.8);
    };

    drawEye(-12, -2);
    drawEye(12, -2);

    // Eyebrows
    g.lineStyle(2.8, 0x3d2213, 1);
    if (this.expression === 'surprised' || this.expression === 'shocked') {
      g.lineBetween(-19, -16, -7, -19);
      g.lineBetween(7, -19, 19, -16);
    } else if (this.expression === 'frustrated') {
      g.lineBetween(-18, -16, -6, -10);
      g.lineBetween(6, -10, 18, -16);
    } else if (this.expression === 'confused') {
      g.lineBetween(-18, -13, -7, -11);
      g.lineBetween(7, -18, 18, -13);
    } else if (this.expression === 'disappointed') {
      g.lineBetween(-18, -11, -7, -15);
      g.lineBetween(7, -15, 18, -11);
    } else {
      g.lineBetween(-18, -12, -7, -13);
      g.lineBetween(7, -13, 18, -12);
    }

    // Button nose
    g.fillStyle(0xe8a182, 1);
    g.fillEllipse(0, 6, 6, 4);

    // Mouth
    g.lineStyle(2.8, 0x4a241d, 1);
    if (this.expression === 'happy' || this.expression === 'celebrating') {
      new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(-9, 13),
        new Phaser.Math.Vector2(0, 22),
        new Phaser.Math.Vector2(9, 13)
      ).draw(g);
    } else if (this.expression === 'laughing') {
      g.fillStyle(0xb83b5e, 1);
      g.fillEllipse(0, 15, 16, 11);
      g.strokeEllipse(0, 15, 16, 11);
    } else if (this.expression === 'surprised') {
      g.fillStyle(0xb83b5e, 1);
      g.fillCircle(0, 16, 5.5);
    } else if (this.expression === 'shocked') {
      g.fillStyle(0x9e2a48, 1);
      g.fillEllipse(0, 16, 13, 12);
      g.strokeEllipse(0, 16, 13, 12);
    } else if (this.expression === 'frustrated') {
      g.lineBetween(-9, 16, -3, 14);
      g.lineBetween(-3, 14, 3, 17);
      g.lineBetween(3, 17, 9, 14);
    } else if (this.expression === 'confused') {
      g.lineBetween(-7, 15, 7, 13);
    } else if (this.expression === 'disappointed') {
      new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(-8, 19),
        new Phaser.Math.Vector2(0, 11),
        new Phaser.Math.Vector2(8, 19)
      ).draw(g);
    }
  }

  private redrawCosmetics(): void {
    const cg = this.cosmeticGraphics;
    cg.clear();
    this.capeGraphics.clear();

    if (this.cosmetics.includes('velvet_cape')) {
      this.capeGraphics.fillStyle(0x8e1b44, 0.96);
      this.capeGraphics.lineStyle(2, 0xffd166, 0.9);
      this.capeGraphics.fillTriangle(-24, -30, 24, -30, -34, 34);
      this.capeGraphics.fillTriangle(-24, -30, 24, -30, 34, 34);
      this.capeGraphics.strokeTriangle(-24, -30, 24, -30, 34, 34);
    }

    if (this.cosmetics.includes('starlight_hatpin') && this.character === 'milo') {
      cg.fillStyle(0xffd166, 1);
      cg.fillCircle(14, -46, 5.5);
      cg.fillStyle(0x2ec4b6, 1);
      cg.fillCircle(14, -46, 2.5);
    }

    if (this.cosmetics.includes('brass_goggles') && this.character === 'theo') {
      cg.fillStyle(0xc88a32, 1);
      cg.fillRoundedRect(-22, -26, 18, 12, 5);
      cg.fillRoundedRect(4, -26, 18, 12, 5);
      cg.fillStyle(0x64dfdf, 0.88);
      cg.fillCircle(-13, -20, 4);
      cg.fillCircle(13, -20, 4);
    }

    if (this.cosmetics.includes('golden_monocle')) {
      cg.lineStyle(2.5, 0xffd166, 1);
      cg.strokeCircle(12, -2, 9);
      cg.lineBetween(21, 0, 25, 16);
    }

    if (this.cosmetics.includes('clockwork_badge') && this.character === 'theo') {
      cg.fillStyle(0xffd166, 1);
      cg.fillCircle(-14, 48, 5);
    }

    if (this.cosmetics.includes('rainbow_gloves') && this.character === 'theo') {
      cg.lineStyle(2.5, 0xff595e, 0.95);
      cg.strokeCircle(0, -18, 2);
    }
  }

  public tick(delta: number, speedScale = 1): void {
    const dt = Math.min(0.05, delta / 1000);
    this.animTime += dt * (this.animation === 'walking' || this.animation === 'running' ? Math.max(0.45, speedScale) : 1);
    this.blinkTimer += delta;

    if (this.blinkOpen && this.blinkTimer >= this.nextBlinkAt) {
      this.blinkOpen = false;
      this.blinkTimer = 0;
      this.redrawFace();
    } else if (!this.blinkOpen && this.blinkTimer >= 130) {
      this.blinkOpen = true;
      this.blinkTimer = 0;
      this.nextBlinkAt = 2100 + Math.random() * 2500;
      this.redrawFace();
    }

    const t = this.animTime;
    let tBodyY = 0;
    let tBodyRot = 0;
    let tLeftLegY = 0;
    let tRightLegY = 0;
    let tLeftArmRot = 0;
    let tRightArmRot = 0;
    let tHeadRot = 0;

    switch (this.animation) {
      case 'victory':
        tBodyY = -Math.abs(Math.sin(t * 7)) * 14;
        tLeftArmRot = -2.3 + Math.sin(t * 9) * 0.25;
        tRightArmRot = 2.3 - Math.sin(t * 9) * 0.25;
        tHeadRot = Math.sin(t * 5) * 0.08;
        break;
      case 'failure':
        tBodyY = 5 + Math.sin(t * 2) * 1.5;
        tLeftArmRot = 0.22;
        tRightArmRot = -0.22;
        tHeadRot = -0.09 + Math.sin(t * 2.5) * 0.03;
        break;
      case 'walking': {
        const amp = Math.min(1, Math.max(0.35, speedScale));
        tBodyY = -Math.abs(Math.sin(t * 9)) * 4 * amp;
        tLeftLegY = Math.sin(t * 9) * 4 * amp;
        tRightLegY = -Math.sin(t * 9) * 4 * amp;
        tLeftArmRot = Math.sin(t * 9) * 0.4 * amp;
        tRightArmRot = -Math.sin(t * 9) * 0.4 * amp;
        tHeadRot = Math.sin(t * 4.5) * 0.04 * amp;
        break;
      }
      case 'running':
        tBodyY = -Math.abs(Math.sin(t * 13)) * 5.5;
        tBodyRot = 0.09;
        tLeftLegY = Math.sin(t * 13) * 5.5;
        tRightLegY = -Math.sin(t * 13) * 5.5;
        tLeftArmRot = Math.sin(t * 13) * 0.72;
        tRightArmRot = -Math.sin(t * 13) * 0.72;
        tHeadRot = Math.sin(t * 6.5) * 0.06;
        break;
      case 'jumping':
        tBodyY = -6;
        tLeftArmRot = -1.5;
        tRightArmRot = 1.5;
        tHeadRot = -0.05;
        break;
      case 'falling':
        tBodyY = Math.sin(t * 16) * 2;
        tLeftArmRot = -2.3 + Math.sin(t * 18) * 0.35;
        tRightArmRot = 2.3 - Math.sin(t * 18) * 0.35;
        tHeadRot = Math.sin(t * 12) * 0.08;
        break;
      case 'grabbing':
        tBodyY = Math.sin(t * 5) * 2;
        tLeftArmRot = -0.9;
        tRightArmRot = 0.9;
        tHeadRot = 0.05;
        break;
      case 'pulling':
        tBodyY = Math.sin(t * 11) * 3;
        tBodyRot = -0.14;
        tLeftArmRot = -1.35 + Math.sin(t * 12) * 0.25;
        tRightArmRot = -1.2 + Math.sin(t * 12) * 0.25;
        tHeadRot = -0.06;
        break;
      case 'throwing':
        tBodyY = -4;
        tBodyRot = 0.14;
        tLeftArmRot = -0.5;
        tRightArmRot = -2.1;
        tHeadRot = 0.08;
        break;
      default:
        // idle
        tBodyY = Math.sin(t * 2.5) * 2.5;
        tLeftArmRot = Math.sin(t * 2.5) * 0.07;
        tRightArmRot = -Math.sin(t * 2.5) * 0.07;
        tHeadRot = Math.sin(t * 1.5) * 0.025;
        break;
    }

    // Frame-rate-independent smooth pose blending across animation transitions
    const k = 1 - Math.exp(-18 * dt);
    this.bodyGroup.y += (tBodyY - this.bodyGroup.y) * k;
    this.bodyGroup.rotation += (tBodyRot - this.bodyGroup.rotation) * k;
    this.leftLeg.y += (tLeftLegY - this.leftLeg.y) * k;
    this.rightLeg.y += (tRightLegY - this.rightLeg.y) * k;
    this.leftArm.rotation += (tLeftArmRot - this.leftArm.rotation) * k;
    this.rightArm.rotation += (tRightArmRot - this.rightArm.rotation) * k;
    this.headGroup.rotation += (tHeadRot - this.headGroup.rotation) * k;
  }
}
