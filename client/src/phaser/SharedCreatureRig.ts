import Phaser from 'phaser';
import { CosmeticId, CreatureSnapshot } from '@two-hands/shared';
import { CharacterPuppet } from './CharacterPuppet';

/**
 * Renders the Shared Magical Creature ("Wobblekins") plus Milo & Theo riding
 * on top, using frame-rate-independent velocity-guided interpolation, local
 * input responsiveness prediction, smooth hand/arm tracking, and speed-synced
 * animations with zero micro-jitter.
 */
export class SharedCreatureRig {
  private scene: Phaser.Scene;
  private root: Phaser.GameObjects.Container;
  private creatureGraphic: Phaser.GameObjects.Graphics;
  private armsGraphic: Phaser.GameObjects.Graphics;
  private effectsGraphic: Phaser.GameObjects.Graphics;
  public readonly miloPuppet: CharacterPuppet;
  public readonly theoPuppet: CharacterPuppet;

  // Authoritative server target state
  private targetX = 0;
  private targetY = 0;
  private targetVx = 0; // px per 60Hz tick
  private targetVy = 0;
  private targetAngle = 0;
  private targetLeftHand = { x: 0, y: 0, grabbing: false };
  private targetRightHand = { x: 0, y: 0, grabbing: false };

  // Smoothly simulated & rendered state
  private simX = 0;
  private simY = 0;
  private simVx = 0;
  private simVy = 0;
  private simAngle = 0;
  private leftHandPos = { x: 0, y: 0, grabbing: false };
  private rightHandPos = { x: 0, y: 0, grabbing: false };
  private visualFacing = 1;

  // Local Mover prediction hint (0ms visual input response!)
  private localMoverDir = 0;
  private localMoverSprint = false;
  private hasLocalMoverHint = false;

  private latestState: CreatureSnapshot | null = null;
  private animT = 0;
  private footPhase = 0;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.scene = scene;
    this.targetX = x;
    this.targetY = y;
    this.simX = x;
    this.simY = y;
    this.targetLeftHand = { x: x + 36, y: y - 4, grabbing: false };
    this.targetRightHand = { x: x + 48, y: y + 6, grabbing: false };
    this.leftHandPos = { ...this.targetLeftHand };
    this.rightHandPos = { ...this.targetRightHand };

    this.armsGraphic = scene.add.graphics();
    this.armsGraphic.setDepth(18);

    this.root = scene.add.container(x, y);
    this.root.setDepth(20);

    this.creatureGraphic = scene.add.graphics();
    this.effectsGraphic = scene.add.graphics();

    // Milo & Theo mounted in their enchanted tandem saddle on the creature's back!
    this.miloPuppet = new CharacterPuppet(scene, -19, -46, 'milo');
    this.miloPuppet.setScale(0.56);

    this.theoPuppet = new CharacterPuppet(scene, 20, -46, 'theo');
    this.theoPuppet.setScale(0.56);

    this.root.add([this.miloPuppet, this.theoPuppet, this.creatureGraphic, this.effectsGraphic]);
    this.drawCreatureBody(1, false, false, 0);
  }

  public setCosmetics(miloCosmetics: CosmeticId[], theoCosmetics: CosmeticId[]): void {
    this.miloPuppet.setCosmetics(miloCosmetics);
    this.theoPuppet.setCosmetics(theoCosmetics);
  }

  public setLocalMoverHint(dir: number, sprint: boolean): void {
    this.hasLocalMoverHint = true;
    this.localMoverDir = dir;
    this.localMoverSprint = sprint;
  }

  public applySnapshot(snap: CreatureSnapshot): void {
    this.latestState = snap;
    this.targetX = snap.x;
    this.targetY = snap.y;
    this.targetVx = snap.vx;
    this.targetVy = snap.vy;
    this.targetAngle = snap.angle;
    this.targetLeftHand = { ...snap.leftHand };
    this.targetRightHand = { ...snap.rightHand };

    // Large teleport guard (e.g. respawn/level reset)
    if (Math.hypot(this.targetX - this.simX, this.targetY - this.simY) > 160) {
      this.simX = this.targetX;
      this.simY = this.targetY;
      this.simVx = this.targetVx;
      this.simVy = this.targetVy;
      this.simAngle = this.targetAngle;
      this.leftHandPos = { ...this.targetLeftHand };
      this.rightHandPos = { ...this.targetRightHand };
    }

    this.miloPuppet.setExpression(snap.miloExpr);
    this.miloPuppet.setAnimation(snap.miloAnim);
    this.theoPuppet.setExpression(snap.theoExpr);
    this.theoPuppet.setAnimation(snap.theoAnim);
  }

  public getPosition(): { x: number; y: number } {
    return { x: this.root.x, y: this.root.y };
  }

  public getVelocity(): { vx: number; vy: number } {
    return { vx: this.simVx, vy: this.simVy };
  }

  public update(delta: number): void {
    const dt = Math.min(0.05, Math.max(0.001, delta / 1000));
    const ticks = dt * 60; // normalized 60Hz steps for velocity units (px/tick)
    this.animT += dt;

    const grounded = this.latestState?.grounded ?? true;
    const slipping = this.latestState?.slipping ?? false;

    // 1. Velocity-guided dead reckoning + smooth server reconciliation (zero 30Hz sawtooth!)
    if (this.hasLocalMoverHint && grounded && !slipping && !this.latestState?.heldRopeId) {
      const maxSpd = this.localMoverSprint ? 7.0 : 5.0;
      const desiredVx = this.localMoverDir * maxSpd;
      const predRate = 1 - Math.exp(-(this.localMoverDir !== 0 ? 12 : 13) * dt);
      const predictedVx = this.simVx + (desiredVx - this.simVx) * predRate;
      const serverBlend = 1 - Math.exp(-14 * dt);
      this.simVx = predictedVx + (this.targetVx - predictedVx) * serverBlend;
    } else {
      const velBlend = 1 - Math.exp(-20 * dt);
      this.simVx += (this.targetVx - this.simVx) * velBlend;
    }

    const vyBlend = 1 - Math.exp(-20 * dt);
    this.simVy += (this.targetVy - this.simVy) * vyBlend;

    // Advance smooth rendered position using velocity between snapshots
    this.simX += this.simVx * ticks;
    this.simY += this.simVy * ticks;

    // Advance server target shadow slightly so reconciliation tracks smoothly during steady motion
    const errX = this.targetX - this.simX;
    const errY = this.targetY - this.simY;
    const errDist = Math.hypot(errX, errY);

    if (errDist < 0.3 && Math.abs(this.targetVx) < 0.05 && Math.abs(this.targetVy) < 0.05) {
      // Lock cleanly at rest with zero shimmer
      this.simX = this.targetX;
      this.simY = this.targetY;
      this.simVx = 0;
      this.simVy = 0;
    } else {
      const corrRate = errDist > 45 ? 22 : errDist > 12 ? 15 : 10;
      const kCorr = 1 - Math.exp(-corrRate * dt);
      this.simX += errX * kCorr;
      this.simY += errY * kCorr;
    }

    // Smooth angle & shortest-path rotation
    const kRot = 1 - Math.exp(-16 * dt);
    this.simAngle += (this.targetAngle - this.simAngle) * kRot;

    this.root.x = this.simX;
    this.root.y = this.simY;
    this.root.rotation = this.simAngle;

    // 2. Smoothly interpolate both articulated hands & gloves
    const kHand = 1 - Math.exp(-22 * dt);
    this.leftHandPos.x += (this.targetLeftHand.x - this.leftHandPos.x) * kHand;
    this.leftHandPos.y += (this.targetLeftHand.y - this.leftHandPos.y) * kHand;
    this.leftHandPos.grabbing = this.targetLeftHand.grabbing;

    this.rightHandPos.x += (this.targetRightHand.x - this.rightHandPos.x) * kHand;
    this.rightHandPos.y += (this.targetRightHand.y - this.rightHandPos.y) * kHand;
    this.rightHandPos.grabbing = this.targetRightHand.grabbing;

    // 3. Smooth turnaround facing transition
    const targetFacing = this.latestState?.facing ?? 1;
    const kFace = 1 - Math.exp(-18 * dt);
    this.visualFacing += (targetFacing - this.visualFacing) * kFace;
    const renderFacing: -1 | 1 = this.visualFacing >= 0 ? 1 : -1;
    const scaleMag = Math.max(0.18, Math.abs(this.visualFacing)) * 0.56;

    this.miloPuppet.scaleX = renderFacing * scaleMag;
    this.theoPuppet.scaleX = renderFacing * scaleMag;

    const speedRatio = Math.min(1.2, Math.abs(this.simVx) / 5.0);
    this.miloPuppet.tick(delta, speedRatio);
    this.theoPuppet.tick(delta, speedRatio);

    if (grounded && Math.abs(this.simVx) > 0.25) {
      this.footPhase += Math.abs(this.simVx) * 2.9 * dt;
    }

    const tugStrain = this.latestState?.tugStrain ?? 0;
    this.drawCreatureBody(renderFacing, !grounded, slipping, this.simVx);
    this.drawArmsAndGloves();
    this.drawStatusEffects(tugStrain, this.latestState?.dizzy ?? false);
  }

  private drawCreatureBody(facing: -1 | 1, airborne: boolean, slipping: boolean, vx: number): void {
    const g = this.creatureGraphic;
    g.clear();

    const speedFactor = Math.min(1, Math.abs(vx) / 3.5);
    const walkBounce = !airborne && Math.abs(vx) > 0.25 ? Math.sin(this.footPhase) * 4 * speedFactor : 0;

    // Enchanted saddle cushion under Milo & Theo
    g.fillStyle(0x3b235a, 1);
    g.lineStyle(2.5, 0xffd166, 0.9);
    g.fillRoundedRect(-28, -32, 56, 14, 7);
    g.strokeRoundedRect(-28, -32, 56, 14, 7);

    // Bouncy magical boots
    const footSpread = airborne ? 13 : 11;
    g.fillStyle(0x1f162b, 1);
    g.fillRoundedRect(-footSpread - 11, 22 + walkBounce, 18, 13, 6);
    g.fillRoundedRect(footSpread - 7, 22 - walkBounce, 18, 13, 6);
    // Milo's teal magic glow under feet
    g.fillStyle(0x2ec4b6, Math.abs(vx) > 0.6 || airborne ? 0.65 : 0.25);
    g.fillEllipse(0, 35, 44, 8);

    // Plump squishy rounded creature torso (teal-purple enchanted plush body)
    g.fillStyle(0x4ea8de, 1);
    g.lineStyle(3.2, 0x1a2642, 1);
    g.fillRoundedRect(-27, -24, 54, 52, 22);
    g.strokeRoundedRect(-27, -24, 54, 52, 22);

    // Soft belly highlight
    g.fillStyle(0xa8e6cf, 0.85);
    g.fillEllipse(facing * 3, 7, 30, 26);

    // Cute wobbly creature ears/horns
    g.fillStyle(0x7400b8, 1);
    g.fillCircle(-22, -20, 7);
    g.fillCircle(22, -20, 7);

    // Big expressive googly eyes on the creature itself!
    const eyeBaseX = facing * 6;
    for (const dx of [-10, 10]) {
      const ex = eyeBaseX + dx;
      const ey = -8;
      g.fillStyle(0xffffff, 1);
      g.fillCircle(ex, ey, 8.5);
      g.lineStyle(2, 0x1a2642, 1);
      g.strokeCircle(ex, ey, 8.5);

      const pupilDx = facing * 2 + (slipping ? Math.sin(this.animT * 20) * 3 : 0);
      const pupilDy = slipping ? Math.cos(this.animT * 20) * 3 : 0;
      g.fillStyle(0x1a2642, 1);
      g.fillCircle(ex + pupilDx, ey + pupilDy, 4);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(ex + pupilDx - 1.5, ey + pupilDy - 1.5, 1.5);
    }

    // Creature mouth (funny wobbly grin or "O" when slipping)
    g.lineStyle(2.5, 0x1a2642, 1);
    if (slipping || airborne) {
      g.fillStyle(0xff6b6b, 1);
      g.fillCircle(eyeBaseX, 8, 5);
    } else {
      new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(eyeBaseX - 8, 5),
        new Phaser.Math.Vector2(eyeBaseX, 12),
        new Phaser.Math.Vector2(eyeBaseX + 8, 5)
      ).draw(g);
    }
  }

  private drawArmsAndGloves(): void {
    const ag = this.armsGraphic;
    ag.clear();

    const drawSingleArm = (shoulderOffsetX: number, hand: { x: number; y: number; grabbing: boolean }) => {
      const sx = this.root.x + shoulderOffsetX;
      const sy = this.root.y - 4;
      const midX = (sx + hand.x) * 0.5;
      const midY = (sy + hand.y) * 0.5 + 14;

      // Rubbery cartoon arm curve
      ag.lineStyle(11, 0x1a2642, 1);
      new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(sx, sy),
        new Phaser.Math.Vector2(midX, midY),
        new Phaser.Math.Vector2(hand.x, hand.y)
      ).draw(ag);

      ag.lineStyle(7, 0x56cfe1, 1);
      new Phaser.Curves.QuadraticBezier(
        new Phaser.Math.Vector2(sx, sy),
        new Phaser.Math.Vector2(midX, midY),
        new Phaser.Math.Vector2(hand.x, hand.y)
      ).draw(ag);

      // Theo's Invention Glove at the tip!
      ag.fillStyle(hand.grabbing ? 0xff9f1c : 0x2ec4b6, 1);
      ag.lineStyle(2.8, 0x1a2642, 1);
      ag.fillCircle(hand.x, hand.y, hand.grabbing ? 13 : 11);
      ag.strokeCircle(hand.x, hand.y, hand.grabbing ? 13 : 11);

      // Brass cuff ring
      ag.fillStyle(0xffd166, 1);
      ag.fillCircle(hand.x, hand.y, 4.5);

      if (hand.grabbing) {
        ag.lineStyle(2, 0xffd166, 0.85);
        ag.strokeCircle(hand.x, hand.y, 17 + Math.sin(this.animT * 14) * 2);
      }
    };

    drawSingleArm(-18, this.leftHandPos);
    drawSingleArm(18, this.rightHandPos);
  }

  private drawStatusEffects(tugStrain: number, dizzy: boolean): void {
    const eg = this.effectsGraphic;
    eg.clear();

    if (dizzy) {
      for (let i = 0; i < 3; i++) {
        const a = this.animT * 5 + (i * Math.PI * 2) / 3;
        const sx = Math.cos(a) * 32;
        const sy = -76 + Math.sin(a) * 10;
        eg.fillStyle(0xffd166, 1);
        eg.fillCircle(sx, sy, 4);
      }
    }

    if (tugStrain > 0.45) {
      eg.fillStyle(0x72efdd, 0.9);
      const dropY = -68 - ((this.animT * 24) % 12);
      eg.fillCircle(-36, dropY, 4);
      eg.fillCircle(36, dropY - 4, 4);
    }
  }
}
