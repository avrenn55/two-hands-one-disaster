import Matter from 'matter-js';
import {
  ActiveDisasterInfo,
  ArmsInput,
  BodySnapshot,
  CharacterAnimation,
  CharacterExpression,
  GameEventPayload,
  GameMode,
  LevelDef,
  MoverInput,
  PhysicsSnapshot,
  PlatformDef,
  PropDef,
  PropKind,
  RandomDisasterType,
  RopeSnapshot,
} from './types';

interface TrackedProp {
  id: string;
  def: PropDef;
  body: Matter.Body;
  broken: boolean;
  latchedOpen?: boolean;
}

interface TrackedPlatform {
  def: PlatformDef;
  body: Matter.Body;
  originX: number;
  originY: number;
  openProgress: number;
  conveyorDir: number;
}

interface TrackedRope {
  id: string;
  segments: Matter.Body[];
}

export interface WorldCallbacks {
  onEvent: (ev: GameEventPayload) => void;
  onLevelComplete: (score: number, collectiblesTaken: string[], elapsedMs: number) => void;
  onGameOver: (reason: string, score: number, collectiblesTaken: string[], elapsedMs: number) => void;
}

const STEP_MS = 1000 / 60;
const ARM_REACH = 118;

export class PhysicsWorld {
  public readonly mode: GameMode;
  public readonly level: LevelDef;
  private readonly callbacks: WorldCallbacks;

  private engine: Matter.Engine;
  private creature: Matter.Body;
  private platforms: TrackedPlatform[] = [];
  private props: TrackedProp[] = [];
  private ropes: TrackedRope[] = [];
  private switches: Record<string, boolean> = {};
  private switchCooldowns: Record<string, number> = {};
  private collectiblesTaken = new Set<string>();
  private spawnerTimers: Record<string, number> = {};

  private moverInput: MoverInput = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    sprint: false,
  };
  private armsInput: ArmsInput = {
    aimX: 0,
    aimY: 0,
    grab: false,
    throwRequested: false,
  };

  private prevJump = false;
  private prevGrab = false;
  private coyoteMs = 0;
  private jumpBufferMs = 0;
  private grounded = false;
  private groundedPlatform: TrackedPlatform | null = null;
  private facing: -1 | 1 = 1;

  private armOffset = { x: 46, y: 2 };
  private heldProp: TrackedProp | null = null;
  private heldConstraint: Matter.Constraint | null = null;
  private heldRope: { ropeId: string; segment: Matter.Body } | null = null;
  private ropeConstraint: Matter.Constraint | null = null;
  private throwAnimMs = 0;

  private slipMs = 0;
  private dizzyMs = 0;
  private tugStrain = 0;
  private activeDisaster: ActiveDisasterInfo | null = null;
  private nextDisasterAtMs = 15000;
  private endlessSpawnTimerMs = 0;
  private endlessWave = 1;
  private endlessStarRespawnMs = 0;

  private readonly maxLives: number;
  private lives: number;
  private activeCheckpointId: string | null = null;
  private respawnPoint: { x: number; y: number };
  private respawnInvulnMs = 0;

  private tickCount = 0;
  private elapsedMs = 0;
  private score = 0;
  private ended = false;

  private miloExpr: CharacterExpression = 'happy';
  private theoExpr: CharacterExpression = 'happy';
  private exprHoldMs = 0;

  constructor(mode: GameMode, level: LevelDef, callbacks: WorldCallbacks) {
    this.mode = mode;
    this.level = level;
    this.callbacks = callbacks;
    this.maxLives = mode === 'adventure' ? 3 : 1;
    this.lives = this.maxLives;
    this.respawnPoint = { x: level.spawn.x, y: level.spawn.y };

    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 1.15, scale: 0.001 },
    });

    this.creature = Matter.Bodies.rectangle(level.spawn.x, level.spawn.y, 52, 68, {
      label: 'creature',
      chamfer: { radius: 20 },
      density: 0.0028,
      friction: 0.02,
      frictionStatic: 0.01,
      frictionAir: 0.012,
      restitution: 0.08,
    });
    Matter.Composite.add(this.engine.world, this.creature);

    this.buildLevel();
    this.bindCollisions();
  }

  private buildLevel(): void {
    // 1. Platforms
    for (const p of this.level.platforms) {
      if (p.kind === 'bridge_plank') {
        const plank = Matter.Bodies.rectangle(p.x, p.y, p.w, p.h, {
          label: `platform:${p.id}`,
          density: 0.003,
          friction: 0.7,
          frictionAir: 0.03,
          restitution: 0.1,
        });
        const leftAnchor = Matter.Constraint.create({
          pointA: { x: p.x - p.w * 0.42, y: p.y - 36 },
          bodyB: plank,
          pointB: { x: -p.w * 0.42, y: 0 },
          stiffness: 0.18,
          damping: 0.18,
          length: 36,
        });
        const rightAnchor = Matter.Constraint.create({
          pointA: { x: p.x + p.w * 0.42, y: p.y - 36 },
          bodyB: plank,
          pointB: { x: p.w * 0.42, y: 0 },
          stiffness: 0.18,
          damping: 0.18,
          length: 36,
        });
        Matter.Composite.add(this.engine.world, [plank, leftAnchor, rightAnchor]);
        this.platforms.push({
          def: p,
          body: plank,
          originX: p.x,
          originY: p.y,
          openProgress: 0,
          conveyorDir: 1,
        });
      } else if (p.kind === 'seesaw') {
        const seesaw = Matter.Bodies.rectangle(p.x, p.y, p.w, p.h, {
          label: `platform:${p.id}`,
          density: 0.0035,
          friction: 0.75,
          frictionAir: 0.03,
        });
        const pivot = Matter.Constraint.create({
          pointA: { x: p.x, y: p.y },
          bodyB: seesaw,
          pointB: { x: 0, y: 0 },
          stiffness: 1,
          length: 0,
        });
        Matter.Composite.add(this.engine.world, [seesaw, pivot]);
        this.platforms.push({
          def: p,
          body: seesaw,
          originX: p.x,
          originY: p.y,
          openProgress: 0,
          conveyorDir: 1,
        });
      } else {
        const body = Matter.Bodies.rectangle(p.x, p.y, p.w, p.h, {
          label: `platform:${p.id}`,
          isStatic: true,
          friction: p.friction ?? (p.kind === 'slippery' ? 0.02 : 0.65),
          restitution: p.kind === 'bouncy' || p.kind === 'foam_pad' ? 0.25 : 0.08,
        });
        Matter.Composite.add(this.engine.world, body);
        this.platforms.push({
          def: p,
          body,
          originX: p.x,
          originY: p.y,
          openProgress: 0,
          conveyorDir: 1,
        });
      }
    }

    // 2. Props
    for (const pr of this.level.props) {
      this.spawnProp(pr, pr.id);
      if (pr.spawnerLoop) {
        this.spawnerTimers[pr.id] = pr.spawnIntervalMs ?? 5500;
      }
    }

    // 3. Ropes
    for (const r of this.level.ropes) {
      const segments: Matter.Body[] = [];
      let prevBody: Matter.Body | null = null;
      for (let i = 0; i < r.segments; i++) {
        const seg = Matter.Bodies.circle(r.anchorX, r.anchorY + (i + 1) * r.segmentLength, 11, {
          label: `rope:${r.id}:${i}`,
          density: 0.0018,
          frictionAir: 0.012,
          collisionFilter: { mask: 0x0000 },
        });
        segments.push(seg);
        Matter.Composite.add(this.engine.world, seg);

        const link = prevBody
          ? Matter.Constraint.create({
              bodyA: prevBody,
              bodyB: seg,
              stiffness: 0.92,
              damping: 0.05,
              length: r.segmentLength,
            })
          : Matter.Constraint.create({
              pointA: { x: r.anchorX, y: r.anchorY },
              bodyB: seg,
              stiffness: 0.95,
              damping: 0.05,
              length: r.segmentLength,
            });
        Matter.Composite.add(this.engine.world, link);
        prevBody = seg;
      }
      this.ropes.push({ id: r.id, segments });
    }

    // 4. Switches initial state
    for (const sw of this.level.switches) {
      this.switches[sw.id] = false;
      this.switchCooldowns[sw.id] = 0;
    }
  }

  private spawnProp(def: PropDef, id: string, overrideX?: number, overrideY?: number): TrackedProp {
    const x = overrideX ?? def.x;
    const y = overrideY ?? def.y;
    const opts: Matter.IBodyDefinition = {
      label: `prop:${id}`,
      density: def.density ?? 0.002,
      restitution: def.restitution ?? 0.25,
      friction: def.friction ?? 0.55,
      frictionAir: 0.012,
    };

    const body =
      def.shape === 'circle'
        ? Matter.Bodies.circle(x, y, def.w * 0.5, opts)
        : Matter.Bodies.rectangle(x, y, def.w, def.h, {
            ...opts,
            chamfer: def.kind === 'cupboard_door' ? undefined : { radius: 6 },
          });

    if (def.initialVx) {
      Matter.Body.setVelocity(body, { x: def.initialVx, y: 0 });
    }

    Matter.Composite.add(this.engine.world, body);

    if (def.kind === 'cupboard_door') {
      const hinge = Matter.Constraint.create({
        pointA: { x: x, y: y - def.h * 0.45 },
        bodyB: body,
        pointB: { x: 0, y: -def.h * 0.45 },
        stiffness: 0.98,
        length: 0,
      });
      Matter.Composite.add(this.engine.world, hinge);
    }

    const tracked: TrackedProp = { id, def, body, broken: false };
    this.props.push(tracked);
    return tracked;
  }

  private bindCollisions(): void {
    Matter.Events.on(this.engine, 'collisionStart', (event) => {
      if (this.ended) return;
      for (const pair of event.pairs) {
        const { bodyA, bodyB } = pair;
        this.handleCollisionPair(bodyA, bodyB);
        this.handleCollisionPair(bodyB, bodyA);
      }
    });
  }

  private handleCollisionPair(a: Matter.Body, b: Matter.Body): void {
    if (a === this.creature) {
      if (b.label.startsWith('platform:')) {
        const pid = b.label.replace('platform:', '');
        const plat = this.platforms.find((p) => p.def.id === pid);
        if (plat && (plat.def.kind === 'bouncy' || plat.def.kind === 'foam_pad')) {
          const factor = plat.def.bounceFactor ?? 1.45;
          Matter.Body.setVelocity(this.creature, {
            x: this.creature.velocity.x,
            y: -11.5 * factor,
          });
          this.setReaction('laughing', 'surprised', 900);
          this.callbacks.onEvent({
            type: 'bounce',
            x: this.creature.position.x,
            y: this.creature.position.y + 25,
          });
        } else if (this.creature.velocity.y > 4.5) {
          this.callbacks.onEvent({
            type: 'land',
            x: this.creature.position.x,
            y: this.creature.position.y + 30,
          });
        }
      } else if (b.label.startsWith('prop:')) {
        const pid = b.label.replace('prop:', '');
        const prop = this.props.find((p) => p.id === pid);
        if (prop?.def.kind === 'banana_peel' || prop?.def.kind === 'butter') {
          if (this.slipMs <= 0) {
            this.slipMs = 1500;
            this.dizzyMs = 1600;
            Matter.Body.setAngularVelocity(this.creature, (Math.random() > 0.5 ? 1 : -1) * 0.24);
            Matter.Body.setVelocity(this.creature, {
              x: this.creature.velocity.x * 1.4 + this.facing * 4,
              y: -4.2,
            });
            this.setReaction('shocked', 'laughing', 1400);
            this.callbacks.onEvent({
              type: 'slip',
              x: this.creature.position.x,
              y: this.creature.position.y,
              label: 'WHOOPS!',
            });
          }
        } else if (prop?.def.kind === 'meatball') {
          const speed = Math.hypot(prop.body.velocity.x, prop.body.velocity.y);
          if (speed > 2.2) {
            Matter.Body.setVelocity(this.creature, {
              x: prop.body.velocity.x * 1.1,
              y: -5.5,
            });
            this.dizzyMs = 900;
            this.setReaction('surprised', 'shocked', 1000);
            this.callbacks.onEvent({
              type: 'bonk',
              x: this.creature.position.x,
              y: this.creature.position.y,
              label: 'MEATBALL BONK!',
            });
          }
        }
      }
    }

    if (a.label.startsWith('prop:')) {
      const pid = a.label.replace('prop:', '');
      const prop = this.props.find((p) => p.id === pid);
      if (prop && prop.def.fragile && !prop.broken && b !== this.creature) {
        const impact = Math.hypot(prop.body.velocity.x, prop.body.velocity.y);
        if (impact > 7.8 && this.heldProp?.id !== prop.id) {
          prop.broken = true;
          this.releaseHold();
          this.setReaction('shocked', 'disappointed', 2000);
          this.callbacks.onEvent({
            type: 'vase_break',
            x: prop.body.position.x,
            y: prop.body.position.y,
            label: 'SMASH!',
          });
          this.triggerGameOver('The Enchanted Vase shattered!');
        }
      }
    }
  }

  public setMoverInput(input: MoverInput): void {
    this.moverInput = input;
  }

  public setArmsInput(input: ArmsInput): void {
    this.armsInput = input;
  }

  public setReaction(milo: CharacterExpression, theo: CharacterExpression, durationMs = 1100): void {
    this.miloExpr = milo;
    this.theoExpr = theo;
    this.exprHoldMs = Math.max(this.exprHoldMs, durationMs);
  }

  public step(): void {
    if (this.ended) return;

    this.tickCount++;
    this.elapsedMs += STEP_MS;
    if (this.respawnInvulnMs > 0) {
      this.respawnInvulnMs = Math.max(0, this.respawnInvulnMs - STEP_MS);
    }

    this.updatePlatforms();
    this.updateCupboardLatches();
    this.updateGrounded();
    this.applyMoverPhysics();
    this.applyArmsPhysics();
    this.updateSwitches();
    this.updateSpawnersAndDisasters();

    Matter.Engine.update(this.engine, STEP_MS);

    this.checkTriggers();
    this.updateExpressions();
  }

  private updateCupboardLatches(): void {
    for (const pr of this.props) {
      if (pr.def.kind !== 'cupboard_door') continue;
      if (!pr.latchedOpen && pr.body.angle > 0.45 && this.heldProp?.id !== pr.id) {
        pr.latchedOpen = true;
        this.callbacks.onEvent({
          type: 'switch',
          x: pr.body.position.x,
          y: pr.body.position.y,
          label: 'CUPBOARD LATCHED!',
        });
      }
      if (pr.latchedOpen && this.heldProp?.id !== pr.id) {
        const targetAngle = 1.02;
        const nextAngle = pr.body.angle + (targetAngle - pr.body.angle) * 0.18;
        Matter.Body.setAngle(pr.body, nextAngle);
        Matter.Body.setAngularVelocity(pr.body, 0);
      }
    }
  }

  private updatePlatforms(): void {
    const t = this.elapsedMs / 1000;
    for (const plat of this.platforms) {
      if (plat.def.kind === 'moving') {
        const range = plat.def.moveRange ?? 100;
        const speed = plat.def.moveSpeed ?? 1.4;
        const offset = Math.sin(t * speed) * range;
        const nx = plat.def.moveAxis === 'x' ? plat.originX + offset : plat.originX;
        const ny = plat.def.moveAxis === 'y' ? plat.originY + offset : plat.originY;
        const vx = nx - plat.body.position.x;
        const vy = ny - plat.body.position.y;
        Matter.Body.setPosition(plat.body, { x: nx, y: ny });
        Matter.Body.setVelocity(plat.body, { x: vx, y: vy });
      } else if (plat.def.kind === 'door' && plat.def.doorId) {
        const isOpen = this.isDoorOpen(plat.def.doorId);
        const target = isOpen ? 1 : 0;
        plat.openProgress += (target - plat.openProgress) * 0.1;
        const openOffsetY = plat.def.openOffsetY ?? -130;
        Matter.Body.setPosition(plat.body, {
          x: plat.originX,
          y: plat.originY + openOffsetY * plat.openProgress,
        });
      } else if (plat.def.kind === 'seesaw') {
        Matter.Body.setAngularVelocity(
          plat.body,
          plat.body.angularVelocity - plat.body.angle * 0.015
        );
      }
    }
  }

  private isDoorOpen(doorId: string): boolean {
    const linked = this.level.switches.filter((s) => s.targetDoorId === doorId);
    if (linked.length === 0) return false;
    return linked.some((s) => this.switches[s.id]);
  }

  private updateGrounded(): void {
    const cx = this.creature.position.x;
    const cy = this.creature.position.y;
    const footY = cy + 35;

    let hit: TrackedPlatform | null = null;
    for (const plat of this.platforms) {
      const b = plat.body;
      const halfW = plat.def.w * 0.5 + 16;
      const halfH = plat.def.h * 0.5;
      if (
        Math.abs(cx - b.position.x) <= halfW &&
        footY >= b.position.y - halfH - 8 &&
        footY <= b.position.y + 16 &&
        this.creature.velocity.y >= -1.2
      ) {
        hit = plat;
        break;
      }
    }

    let standingOnProp = false;
    if (!hit) {
      for (const pr of this.props) {
        if (pr.broken || pr.id === this.heldProp?.id) continue;
        const b = pr.body;
        if (
          Math.abs(cx - b.position.x) <= pr.def.w * 0.5 + 14 &&
          footY >= b.position.y - pr.def.h * 0.5 - 8 &&
          footY <= b.position.y + 12 &&
          this.creature.velocity.y >= -1.0
        ) {
          standingOnProp = true;
          break;
        }
      }
    }

    this.grounded = Boolean(hit || standingOnProp);
    this.groundedPlatform = hit;
    if (this.grounded) {
      this.coyoteMs = 135;
    } else {
      this.coyoteMs = Math.max(0, this.coyoteMs - STEP_MS);
    }
  }

  private applyMoverPhysics(): void {
    const jumpPressed = this.moverInput.jump && !this.prevJump;
    this.prevJump = this.moverInput.jump;
    if (jumpPressed) {
      this.jumpBufferMs = 120;
    } else {
      this.jumpBufferMs = Math.max(0, this.jumpBufferMs - STEP_MS);
    }

    if (this.slipMs > 0) this.slipMs = Math.max(0, this.slipMs - STEP_MS);
    if (this.dizzyMs > 0) this.dizzyMs = Math.max(0, this.dizzyMs - STEP_MS);

    const dir = (this.moverInput.right ? 1 : 0) - (this.moverInput.left ? 1 : 0);
    if (dir !== 0) this.facing = dir > 0 ? 1 : -1;

    if (this.heldRope) {
      if (dir !== 0) {
        Matter.Body.applyForce(this.creature, this.creature.position, {
          x: dir * 0.0022,
          y: 0,
        });
      }
      Matter.Body.setAngularVelocity(
        this.creature,
        this.creature.angularVelocity * 0.88 - this.creature.angle * 0.045
      );
      return;
    }

    const onSlippery =
      this.slipMs > 0 ||
      this.groundedPlatform?.def.kind === 'slippery' ||
      this.activeDisaster?.type === 'butter_slick';

    let conveyorVx = 0;
    if (this.groundedPlatform?.def.kind === 'conveyor') {
      conveyorVx =
        (this.groundedPlatform.def.conveyorSpeed ?? 2.2) * this.groundedPlatform.conveyorDir;
    }
    const platformVx =
      this.groundedPlatform?.def.kind === 'moving' ? this.groundedPlatform.body.velocity.x : 0;
    const surfaceVx = conveyorVx + platformVx;

    const maxSpeed = this.moverInput.sprint ? 7.0 : 5.0;
    const relVx = this.creature.velocity.x - surfaceVx;
    let nextRelVx = relVx;

    if (dir !== 0) {
      const targetRelVx = dir * maxSpeed;
      const reversing = dir * relVx < -0.15;
      if (onSlippery) {
        const slipAccel = reversing ? 0.14 : 0.085;
        nextRelVx = relVx + (targetRelVx - relVx) * slipAccel;
      } else if (this.grounded) {
        const stepRate = reversing ? 0.36 : 0.21;
        nextRelVx = relVx + (targetRelVx - relVx) * stepRate;
      } else {
        const airRate = reversing ? 0.2 : 0.13;
        nextRelVx = relVx + (targetRelVx - relVx) * airRate;
      }
    } else {
      if (onSlippery) {
        nextRelVx = relVx * 0.988;
      } else if (this.grounded) {
        nextRelVx = relVx * 0.81;
        if (Math.abs(nextRelVx) < 0.04) nextRelVx = 0;
      } else {
        nextRelVx = relVx * 0.94;
      }
    }

    Matter.Body.setVelocity(this.creature, {
      x: surfaceVx + nextRelVx,
      y: this.creature.velocity.y,
    });

    if (this.activeDisaster?.type === 'wind_gust') {
      Matter.Body.applyForce(this.creature, this.creature.position, {
        x: 0.0011,
        y: 0,
      });
    }

    if (this.jumpBufferMs > 0 && this.coyoteMs > 0) {
      Matter.Body.setVelocity(this.creature, {
        x: this.creature.velocity.x,
        y: -11.6,
      });
      this.jumpBufferMs = 0;
      this.coyoteMs = 0;
      this.grounded = false;
      this.callbacks.onEvent({
        type: 'jump',
        x: this.creature.position.x,
        y: this.creature.position.y + 30,
      });
    }

    if (
      this.grounded &&
      dir === 0 &&
      Math.abs(nextRelVx) < 0.05 &&
      this.slipMs <= 0 &&
      Math.abs(this.creature.angle) < 0.025
    ) {
      Matter.Body.setAngularVelocity(
        this.creature,
        this.creature.angularVelocity * 0.65 - this.creature.angle * 0.12
      );
    } else {
      const uprightGain = this.slipMs > 0 ? 0.018 : 0.12;
      const leanTarget = Math.max(-0.14, Math.min(0.14, (nextRelVx / 6.8) * 0.12));
      const angleErr = this.creature.angle - leanTarget;
      Matter.Body.setAngularVelocity(
        this.creature,
        this.creature.angularVelocity * 0.78 - angleErr * uprightGain
      );
    }
  }

  private applyArmsPhysics(): void {
    if (this.throwAnimMs > 0) this.throwAnimMs = Math.max(0, this.throwAnimMs - STEP_MS);

    const aimMag = Math.hypot(this.armsInput.aimX, this.armsInput.aimY);
    const targetOffsetX =
      aimMag > 0.1 ? (this.armsInput.aimX / Math.max(1, aimMag)) * ARM_REACH : this.facing * 46;
    const targetOffsetY =
      aimMag > 0.1 ? (this.armsInput.aimY / Math.max(1, aimMag)) * ARM_REACH : 4;

    this.armOffset.x += (targetOffsetX - this.armOffset.x) * 0.22;
    this.armOffset.y += (targetOffsetY - this.armOffset.y) * 0.22;

    const handWorldX = this.creature.position.x + this.armOffset.x;
    const handWorldY = this.creature.position.y + this.armOffset.y;

    const grabPressed = this.armsInput.grab && !this.prevGrab;
    this.prevGrab = this.armsInput.grab;

    if (grabPressed || this.armsInput.throwRequested) {
      if (this.heldProp || this.heldRope) {
        this.throwOrRelease(aimMag > 0.2);
      } else {
        this.tryGrabOrInteract(handWorldX, handWorldY);
      }
    }

    if (this.heldConstraint && this.heldProp) {
      this.heldConstraint.pointA = {
        x: this.armOffset.x * 0.85,
        y: this.armOffset.y * 0.85,
      };
      const stretch = Math.hypot(
        this.heldProp.body.position.x - handWorldX,
        this.heldProp.body.position.y - handWorldY
      );
      this.tugStrain = Math.min(1, Math.max(0, (stretch - 24) / 70));
      if (this.tugStrain > 0.72 && Math.random() < 0.03) {
        this.setReaction('frustrated', 'frustrated', 900);
      }
    } else if (this.heldRope) {
      const moveDir = (this.moverInput.right ? 1 : 0) - (this.moverInput.left ? 1 : 0);
      this.tugStrain = Math.abs(moveDir) * 0.45;
    } else {
      this.tugStrain = Math.max(0, this.tugStrain - 0.08);
    }
  }

  private tryGrabOrInteract(handX: number, handY: number): void {
    // 1. Wall levers
    for (const sw of this.level.switches) {
      if (sw.kind !== 'lever') continue;
      if ((this.switchCooldowns[sw.id] ?? 0) > 0) continue;
      const dist = Math.min(
        Math.hypot(sw.x - handX, sw.y - handY),
        Math.hypot(sw.x - this.creature.position.x, sw.y - this.creature.position.y)
      );
      if (dist <= 98) {
        this.switches[sw.id] = !this.switches[sw.id];
        this.switchCooldowns[sw.id] = 450;
        if (sw.toggleConveyorIds) {
          for (const cid of sw.toggleConveyorIds) {
            const p = this.platforms.find((pl) => pl.def.id === cid);
            if (p) p.conveyorDir *= -1;
          }
        }
        this.setReaction('surprised', 'happy', 900);
        this.callbacks.onEvent({
          type: 'switch',
          x: sw.x,
          y: sw.y,
          label: sw.targetDoorId ? 'GATE SWITCHED!' : 'BELT REVERSED!',
        });
        if (sw.targetDoorId && this.switches[sw.id]) {
          this.callbacks.onEvent({ type: 'door_open', x: sw.x, y: sw.y });
        }
        return;
      }
    }

    // 2. Ropes (generous 118px reach)
    let bestRope: { ropeId: string; seg: Matter.Body; dist: number } | null = null;
    for (const r of this.ropes) {
      for (let i = 2; i < r.segments.length; i++) {
        const seg = r.segments[i];
        const d = Math.min(
          Math.hypot(seg.position.x - handX, seg.position.y - handY),
          Math.hypot(seg.position.x - this.creature.position.x, seg.position.y - this.creature.position.y)
        );
        if (d <= 118 && (!bestRope || d < bestRope.dist)) {
          bestRope = { ropeId: r.id, seg, dist: d };
        }
      }
    }
    if (bestRope) {
      this.heldRope = { ropeId: bestRope.ropeId, segment: bestRope.seg };
      this.ropeConstraint = Matter.Constraint.create({
        bodyA: this.creature,
        pointA: { x: 0, y: -18 },
        bodyB: bestRope.seg,
        stiffness: 0.72,
        damping: 0.08,
        length: 12,
      });
      Matter.Composite.add(this.engine.world, this.ropeConstraint);
      this.setReaction('surprised', 'happy', 800);
      this.callbacks.onEvent({ type: 'grab', x: bestRope.seg.position.x, y: bestRope.seg.position.y });
      return;
    }

    // 3. Grabbable props
    let bestProp: { prop: TrackedProp; dist: number } | null = null;
    for (const pr of this.props) {
      if (pr.broken || pr.def.grabbable === false) continue;
      if (pr.def.kind === 'banana_peel' || pr.def.kind === 'butter') continue;
      const d = Math.min(
        Math.hypot(pr.body.position.x - handX, pr.body.position.y - handY),
        Math.hypot(pr.body.position.x - this.creature.position.x, pr.body.position.y - this.creature.position.y) - 10
      );
      if (d <= 112 && (!bestProp || d < bestProp.dist)) {
        bestProp = { prop: pr, dist: d };
      }
    }

    if (bestProp) {
      this.heldProp = bestProp.prop;
      bestProp.prop.latchedOpen = false;
      const stiffness = bestProp.prop.def.kind === 'anvil' ? 0.16 : 0.34;
      this.heldConstraint = Matter.Constraint.create({
        bodyA: this.creature,
        pointA: { x: this.armOffset.x * 0.85, y: this.armOffset.y * 0.85 },
        bodyB: bestProp.prop.body,
        pointB: { x: 0, y: 0 },
        stiffness,
        damping: 0.14,
        length: 6,
      });
      Matter.Composite.add(this.engine.world, this.heldConstraint);
      this.callbacks.onEvent({
        type: 'grab',
        x: bestProp.prop.body.position.x,
        y: bestProp.prop.body.position.y,
      });
    }
  }

  private findNearbyTarget(
    handX: number,
    handY: number
  ): { x: number; y: number; kind: 'prop' | 'rope' | 'lever'; label: string } | null {
    if (this.heldProp || this.heldRope) return null;

    for (const sw of this.level.switches) {
      if (sw.kind !== 'lever') continue;
      const dist = Math.min(
        Math.hypot(sw.x - handX, sw.y - handY),
        Math.hypot(sw.x - this.creature.position.x, sw.y - this.creature.position.y)
      );
      if (dist <= 98) {
        return { x: sw.x, y: sw.y, kind: 'lever', label: sw.label || 'FLIP LEVER' };
      }
    }

    let bestRope: { x: number; y: number; dist: number } | null = null;
    for (const r of this.ropes) {
      for (let i = 2; i < r.segments.length; i++) {
        const seg = r.segments[i];
        const d = Math.min(
          Math.hypot(seg.position.x - handX, seg.position.y - handY),
          Math.hypot(seg.position.x - this.creature.position.x, seg.position.y - this.creature.position.y)
        );
        if (d <= 118 && (!bestRope || d < bestRope.dist)) {
          bestRope = { x: seg.position.x, y: seg.position.y, dist: d };
        }
      }
    }
    if (bestRope) {
      return { x: bestRope.x, y: bestRope.y, kind: 'rope', label: 'GRAB ROPE' };
    }

    let bestProp: { x: number; y: number; kind: PropKind; dist: number } | null = null;
    for (const pr of this.props) {
      if (pr.broken || pr.def.grabbable === false) continue;
      if (pr.def.kind === 'banana_peel' || pr.def.kind === 'butter') continue;
      const d = Math.min(
        Math.hypot(pr.body.position.x - handX, pr.body.position.y - handY),
        Math.hypot(pr.body.position.x - this.creature.position.x, pr.body.position.y - this.creature.position.y) - 10
      );
      if (d <= 112 && (!bestProp || d < bestProp.dist)) {
        bestProp = { x: pr.body.position.x, y: pr.body.position.y, kind: pr.def.kind, dist: d };
      }
    }
    if (bestProp) {
      const label =
        bestProp.kind === 'cupboard_door'
          ? 'PULL DOOR'
          : bestProp.kind === 'spoon_key' || bestProp.kind === 'power_core'
          ? 'GRAB KEY'
          : 'GRAB OBJECT';
      return { x: bestProp.x, y: bestProp.y, kind: 'prop', label };
    }
    return null;
  }

  private throwOrRelease(shouldThrow: boolean): void {
    if (this.heldRope) {
      if (this.ropeConstraint) {
        Matter.Composite.remove(this.engine.world, this.ropeConstraint);
        this.ropeConstraint = null;
      }
      Matter.Body.setVelocity(this.creature, {
        x: this.creature.velocity.x * 1.25,
        y: Math.min(-5.5, this.creature.velocity.y - 2.5),
      });
      this.heldRope = null;
      this.throwAnimMs = 350;
      this.callbacks.onEvent({ type: 'throw', x: this.creature.position.x, y: this.creature.position.y });
      return;
    }

    if (this.heldProp) {
      const prop = this.heldProp;
      this.releaseHold();
      if (shouldThrow) {
        const mag = Math.max(0.5, Math.hypot(this.armsInput.aimX, this.armsInput.aimY));
        const nx = this.armsInput.aimX / mag;
        const ny = this.armsInput.aimY / mag;
        const power = prop.def.kind === 'anvil' ? 5.5 : prop.def.kind === 'heavy_crate' ? 8.5 : 13.5;
        Matter.Body.setVelocity(prop.body, {
          x: this.creature.velocity.x + nx * power,
          y: ny * power - 3.2,
        });
        this.throwAnimMs = 450;
        this.callbacks.onEvent({ type: 'throw', x: prop.body.position.x, y: prop.body.position.y });
      }
    }
  }

  private releaseHold(): void {
    if (this.heldConstraint) {
      Matter.Composite.remove(this.engine.world, this.heldConstraint);
      this.heldConstraint = null;
    }
    if (this.ropeConstraint) {
      Matter.Composite.remove(this.engine.world, this.ropeConstraint);
      this.ropeConstraint = null;
    }
    this.heldProp = null;
    this.heldRope = null;
  }

  private updateSwitches(): void {
    for (const sw of this.level.switches) {
      if ((this.switchCooldowns[sw.id] ?? 0) > 0) {
        this.switchCooldowns[sw.id] = Math.max(0, this.switchCooldowns[sw.id] - STEP_MS);
      }
      if (sw.kind === 'lever') continue;

      const wasActive = this.switches[sw.id];
      let activeNow = false;

      if (sw.requiresPropKind) {
        for (const pr of this.props) {
          if (pr.broken || pr.def.kind !== sw.requiresPropKind) continue;
          if (
            Math.abs(pr.body.position.x - sw.x) <= sw.w * 0.65 &&
            Math.abs(pr.body.position.y - sw.y) <= 65
          ) {
            activeNow = true;
            break;
          }
        }
      } else {
        if (
          Math.abs(this.creature.position.x - sw.x) <= sw.w * 0.6 &&
          Math.abs(this.creature.position.y - sw.y) <= 65
        ) {
          activeNow = true;
        }
        if (!activeNow) {
          for (const pr of this.props) {
            if (pr.broken) continue;
            if (
              Math.abs(pr.body.position.x - sw.x) <= sw.w * 0.65 &&
              Math.abs(pr.body.position.y - sw.y) <= 65
            ) {
              activeNow = true;
              break;
            }
          }
        }
      }

      this.switches[sw.id] = activeNow;
      if (!wasActive && activeNow) {
        this.score += 150;
        this.setReaction('happy', 'celebrating', 1100);
        this.callbacks.onEvent({
          type: 'switch',
          x: sw.x,
          y: sw.y,
          label: sw.targetDoorId ? 'DOOR UNLOCKED!' : 'SWITCH ACTIVATED!',
        });
        if (sw.targetDoorId) {
          this.callbacks.onEvent({ type: 'door_open', x: sw.x, y: sw.y });
        }
      }
    }
  }

  private updateSpawnersAndDisasters(): void {
    for (const prDef of this.level.props) {
      if (!prDef.spawnerLoop) continue;
      this.spawnerTimers[prDef.id] -= STEP_MS;
      if (this.spawnerTimers[prDef.id] <= 0) {
        this.spawnerTimers[prDef.id] = prDef.spawnIntervalMs ?? 6000;
        const existing = this.props.filter((p) => p.def.id === prDef.id);
        if (existing.length >= 3) {
          const oldest = existing[0];
          if (this.heldProp?.id !== oldest.id) {
            Matter.Composite.remove(this.engine.world, oldest.body);
            this.props = this.props.filter((p) => p.id !== oldest.id);
          }
        }
        this.spawnProp(prDef, `${prDef.id}_${this.tickCount}`);
      }
    }

    if (this.activeDisaster) {
      this.activeDisaster.remainingMs -= STEP_MS;
      if (this.activeDisaster.remainingMs <= 0) {
        if (this.activeDisaster.type === 'bouncy_fever') {
          for (const pr of this.props) {
            pr.body.restitution = pr.def.restitution ?? 0.25;
          }
        }
        this.activeDisaster = null;
      }
    }

    if (this.mode === 'endless') {
      this.score += 0.25;
      this.endlessSpawnTimerMs += STEP_MS;
      this.endlessStarRespawnMs += STEP_MS;
      const interval = Math.max(2200, 5200 - this.endlessWave * 280);
      if (this.endlessSpawnTimerMs >= interval) {
        this.endlessSpawnTimerMs = 0;
        this.endlessWave++;
        const dropX = 240 + Math.random() * 1220;
        const kinds: PropKind[] = ['meatball', 'banana_peel', 'jelly', 'cheese'];
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        const extraDef: PropDef = {
          id: `end_drop_${this.tickCount}`,
          kind,
          x: dropX,
          y: 70,
          w: kind === 'banana_peel' ? 38 : 50,
          h: kind === 'banana_peel' ? 22 : 50,
          shape: kind === 'meatball' || kind === 'cheese' ? 'circle' : 'rect',
          density: 0.0022,
          restitution: kind === 'jelly' ? 0.9 : 0.45,
          grabbable: kind !== 'banana_peel',
          initialVx: (Math.random() - 0.5) * 4,
        };
        this.spawnProp(extraDef, extraDef.id);
        if (this.props.length > 14) {
          const oldest = this.props.find((p) => p.id.startsWith('end_drop_') && p.id !== this.heldProp?.id);
          if (oldest) {
            Matter.Composite.remove(this.engine.world, oldest.body);
            this.props = this.props.filter((p) => p.id !== oldest.id);
          }
        }
      }
      if (this.endlessStarRespawnMs >= 9000) {
        this.endlessStarRespawnMs = 0;
        this.collectiblesTaken.clear();
      }
    }

    const allowDisasters = !(this.mode === 'adventure' && this.level.index === 0 && this.elapsedMs < 14000);
    if (allowDisasters && this.elapsedMs >= this.nextDisasterAtMs && !this.activeDisaster) {
      this.nextDisasterAtMs = this.elapsedMs + 16000 + Math.random() * 8000;
      this.triggerRandomDisaster();
    }
  }

  private triggerRandomDisaster(): void {
    const types: RandomDisasterType[] = ['banana_drop', 'wind_gust', 'bouncy_fever', 'butter_slick'];
    const pick = types[Math.floor(Math.random() * types.length)];
    let label = 'CHAOS EVENT!';

    if (pick === 'banana_drop') {
      label = 'BANANA PEEL DROP!';
      const dropX = Math.max(120, Math.min(this.level.width - 120, this.creature.position.x + this.facing * 120));
      const peelDef: PropDef = {
        id: `banana_${this.tickCount}`,
        kind: 'banana_peel',
        x: dropX,
        y: Math.max(80, this.creature.position.y - 180),
        w: 38,
        h: 20,
        shape: 'rect',
        density: 0.001,
        restitution: 0.2,
        grabbable: false,
      };
      this.spawnProp(peelDef, peelDef.id);
      this.activeDisaster = { type: pick, label, remainingMs: 3500 };
    } else if (pick === 'wind_gust') {
      label = 'PLAYFUL WIND GUST!';
      this.activeDisaster = { type: pick, label, remainingMs: 4200 };
    } else if (pick === 'bouncy_fever') {
      label = 'BOUNCY FEVER!';
      for (const pr of this.props) {
        pr.body.restitution = 0.95;
      }
      this.activeDisaster = { type: pick, label, remainingMs: 5500 };
    } else if (pick === 'butter_slick') {
      label = 'SLIPPERY BOOTS!';
      this.activeDisaster = { type: pick, label, remainingMs: 4200 };
    }

    this.setReaction('surprised', 'laughing', 1200);
    this.callbacks.onEvent({
      type: 'disaster',
      x: this.creature.position.x,
      y: this.creature.position.y - 60,
      label,
    });
  }

  private handleMistake(reason: string): void {
    if (this.respawnInvulnMs > 0) return;

    if (this.lives > 1) {
      this.lives--;
      this.releaseHold();
      this.slipMs = 0;
      this.dizzyMs = 0;
      this.tugStrain = 0;
      this.respawnInvulnMs = 950;
      Matter.Body.setPosition(this.creature, { ...this.respawnPoint });
      Matter.Body.setVelocity(this.creature, { x: 0, y: 0 });
      Matter.Body.setAngle(this.creature, 0);
      Matter.Body.setAngularVelocity(this.creature, 0);
      this.setReaction('shocked', 'surprised', 1100);
      this.callbacks.onEvent({
        type: 'respawn',
        x: this.respawnPoint.x,
        y: this.respawnPoint.y,
        label: `CHECKPOINT RESPAWN! (${this.lives} ♥)`,
      });
      return;
    }

    this.triggerGameOver(reason);
  }

  private checkTriggers(): void {
    const cx = this.creature.position.x;
    const cy = this.creature.position.y;

    // 0. Checkpoints (Adventure)
    if (this.level.checkpoints) {
      for (const cp of this.level.checkpoints) {
        if (this.activeCheckpointId === cp.id) continue;
        if (Math.abs(cx - cp.x) <= 62 && Math.abs(cy - cp.y) <= 95) {
          this.activeCheckpointId = cp.id;
          this.respawnPoint = { x: cp.x, y: cp.y - 42 };
          this.setReaction('celebrating', 'happy', 900);
          this.callbacks.onEvent({
            type: 'checkpoint',
            x: cp.x,
            y: cp.y - 36,
            label: 'CHECKPOINT SAVED!',
          });
        }
      }
    }

    // 1. Collectibles
    for (const c of this.level.collectibles) {
      if (this.collectiblesTaken.has(c.id)) continue;
      const dist = Math.hypot(cx - c.x, cy - c.y);
      if (dist <= 52) {
        this.collectiblesTaken.add(c.id);
        this.score += 250;
        this.setReaction('celebrating', 'happy', 1000);
        this.callbacks.onEvent({ type: 'collect', x: c.x, y: c.y, label: '+250!' });
      }
    }

    // 2. Key items falling out of world -> respawn safely before pit checks
    for (const pr of this.props) {
      if (pr.def.isKeyItem && !pr.broken && pr.body.position.y > this.level.pitY) {
        Matter.Body.setPosition(pr.body, { x: pr.def.x, y: pr.def.y });
        Matter.Body.setVelocity(pr.body, { x: 0, y: 0 });
        Matter.Body.setAngularVelocity(pr.body, 0);
      }
    }

    // 3. Time limit (Chaos mode)
    if (this.level.timeLimitSec && this.elapsedMs >= this.level.timeLimitSec * 1000) {
      this.triggerGameOver('Time ran out!');
      return;
    }

    // 4. Pit fall
    if (cy > this.level.pitY) {
      this.handleMistake('Tumbled into the abyss!');
      return;
    }

    // 5. Hazards
    for (const h of this.level.hazards) {
      if (Math.abs(cx - h.x) <= h.w * 0.5 && Math.abs(cy - h.y) <= h.h * 0.5 + 22) {
        this.handleMistake(
          h.kind === 'lava' ? 'Took an unintended magma bath!' : 'Fell into the scrap chute!'
        );
        return;
      }
    }

    // 6. Exit Portal (Adventure & Chaos)
    if (this.mode !== 'endless') {
      const ex = this.level.exit;
      const doorUnlocked = !ex.requiresDoorId || this.isDoorOpen(ex.requiresDoorId);
      if (
        doorUnlocked &&
        Math.abs(cx - ex.x) <= ex.w * 0.65 &&
        Math.abs(cy - ex.y) <= ex.h * 0.65
      ) {
        this.ended = true;
        this.releaseHold();
        this.miloExpr = 'celebrating';
        this.theoExpr = 'celebrating';
        const timeBonus = Math.max(0, Math.round((this.level.parTimeSec * 1000 - this.elapsedMs) / 40));
        const finalScore = Math.round(this.score + 500 + timeBonus);
        this.callbacks.onLevelComplete(finalScore, Array.from(this.collectiblesTaken), this.elapsedMs);
      }
    }
  }

  private triggerGameOver(reason: string): void {
    if (this.ended) return;
    this.ended = true;
    this.releaseHold();
    this.miloExpr = 'disappointed';
    this.theoExpr = 'shocked';
    this.callbacks.onGameOver(
      reason,
      Math.round(this.score),
      Array.from(this.collectiblesTaken),
      this.elapsedMs
    );
  }

  private updateExpressions(): void {
    if (this.exprHoldMs > 0) {
      this.exprHoldMs = Math.max(0, this.exprHoldMs - STEP_MS);
      return;
    }
    if (this.tugStrain > 0.65) {
      this.miloExpr = 'frustrated';
      this.theoExpr = 'frustrated';
    } else if (Math.abs(this.creature.angle) > 0.45) {
      this.miloExpr = 'surprised';
      this.theoExpr = 'confused';
    } else if (this.creature.velocity.y > 7.5) {
      this.miloExpr = 'shocked';
      this.theoExpr = 'surprised';
    } else {
      this.miloExpr = 'happy';
      this.theoExpr = 'happy';
    }
  }

  private deriveAnimations(): { miloAnim: CharacterAnimation; theoAnim: CharacterAnimation } {
    if (this.ended) {
      const won = this.miloExpr === 'celebrating';
      return {
        miloAnim: won ? 'victory' : 'failure',
        theoAnim: won ? 'victory' : 'failure',
      };
    }

    const surfaceVx =
      (this.groundedPlatform?.def.kind === 'conveyor'
        ? (this.groundedPlatform.def.conveyorSpeed ?? 2.2) * this.groundedPlatform.conveyorDir
        : 0) +
      (this.groundedPlatform?.def.kind === 'moving' ? this.groundedPlatform.body.velocity.x : 0);
    const relSpeed = Math.abs(this.creature.velocity.x - surfaceVx);

    let miloAnim: CharacterAnimation = 'idle';
    if (!this.grounded && this.creature.velocity.y < -1.5) miloAnim = 'jumping';
    else if (!this.grounded && this.creature.velocity.y > 2.2) miloAnim = 'falling';
    else if (relSpeed > 4.9) miloAnim = 'running';
    else if (relSpeed > 0.35) miloAnim = 'walking';

    let theoAnim: CharacterAnimation = 'idle';
    if (this.throwAnimMs > 0) theoAnim = 'throwing';
    else if (this.tugStrain > 0.45) theoAnim = 'pulling';
    else if (this.heldProp || this.heldRope) theoAnim = 'grabbing';

    return { miloAnim, theoAnim };
  }

  public getSnapshot(): PhysicsSnapshot {
    const { miloAnim, theoAnim } = this.deriveAnimations();
    const cx = this.creature.position.x;
    const cy = this.creature.position.y;
    const hx = cx + this.armOffset.x;
    const hy = cy + this.armOffset.y;

    const bodies: BodySnapshot[] = [];
    for (const pr of this.props) {
      bodies.push({
        id: pr.id,
        kind: pr.def.kind,
        x: Math.round(pr.body.position.x * 10) / 10,
        y: Math.round(pr.body.position.y * 10) / 10,
        angle: Math.round(pr.body.angle * 1000) / 1000,
        w: pr.def.w,
        h: pr.def.h,
        shape: pr.def.shape,
        broken: pr.broken,
      });
    }
    for (const pl of this.platforms) {
      if (pl.def.kind === 'moving' || pl.def.kind === 'seesaw' || pl.def.kind === 'bridge_plank') {
        bodies.push({
          id: pl.def.id,
          kind: 'platform',
          x: Math.round(pl.body.position.x * 10) / 10,
          y: Math.round(pl.body.position.y * 10) / 10,
          angle: Math.round(pl.body.angle * 1000) / 1000,
          w: pl.def.w,
          h: pl.def.h,
          shape: 'rect',
        });
      }
    }

    const ropes: RopeSnapshot[] = this.ropes.map((r) => ({
      id: r.id,
      points: r.segments.map((s) => ({
        x: Math.round(s.position.x),
        y: Math.round(s.position.y),
      })),
    }));

    const doors: Record<string, number> = {};
    const conveyorDirs: Record<string, number> = {};
    for (const pl of this.platforms) {
      if (pl.def.kind === 'door' && pl.def.doorId) {
        doors[pl.def.doorId] = Math.round(pl.openProgress * 100) / 100;
      }
      if (pl.def.kind === 'conveyor') {
        conveyorDirs[pl.def.id] = pl.conveyorDir;
      }
    }

    const progressRatio =
      this.mode === 'endless'
        ? Math.min(1, this.elapsedMs / 120000)
        : Math.max(0, Math.min(1, (cx - this.level.spawn.x) / Math.max(1, this.level.exit.x - this.level.spawn.x)));

    const nearby = this.findNearbyTarget(hx, hy);

    return {
      tick: this.tickCount,
      elapsedMs: Math.round(this.elapsedMs),
      timeRemainingMs: this.level.timeLimitSec
        ? Math.max(0, Math.round(this.level.timeLimitSec * 1000 - this.elapsedMs))
        : null,
      score: Math.round(this.score),
      lives: this.lives,
      maxLives: this.maxLives,
      activeCheckpointId: this.activeCheckpointId,
      nearbyTarget: nearby
        ? {
            x: Math.round(nearby.x),
            y: Math.round(nearby.y),
            kind: nearby.kind,
            label: nearby.label,
          }
        : null,
      collectiblesTaken: Array.from(this.collectiblesTaken),
      totalCollectibles: this.level.collectibles.length,
      progressRatio: Math.round(progressRatio * 1000) / 1000,
      creature: {
        x: Math.round(cx * 10) / 10,
        y: Math.round(cy * 10) / 10,
        vx: Math.round(this.creature.velocity.x * 100) / 100,
        vy: Math.round(this.creature.velocity.y * 100) / 100,
        angle: Math.round(this.creature.angle * 1000) / 1000,
        grounded: this.grounded,
        facing: this.facing,
        leftHand: {
          x: Math.round(hx - 14),
          y: Math.round(hy - 4),
          grabbing: Boolean(this.heldProp || this.heldRope),
        },
        rightHand: {
          x: Math.round(hx + 14),
          y: Math.round(hy + 4),
          grabbing: Boolean(this.heldProp || this.heldRope),
        },
        heldPropId: this.heldProp?.id ?? null,
        heldRopeId: this.heldRope?.ropeId ?? null,
        tugStrain: Math.round(this.tugStrain * 100) / 100,
        slipping: this.slipMs > 0,
        dizzy: this.dizzyMs > 0,
        miloExpr: this.miloExpr,
        miloAnim,
        theoExpr: this.theoExpr,
        theoAnim,
      },
      bodies,
      ropes,
      switches: { ...this.switches },
      doors,
      conveyorDirs,
      activeDisaster: this.activeDisaster ? { ...this.activeDisaster } : null,
      chaosLabel: this.mode === 'chaos' ? this.level.name : undefined,
      endlessWave: this.mode === 'endless' ? this.endlessWave : undefined,
    };
  }
}
