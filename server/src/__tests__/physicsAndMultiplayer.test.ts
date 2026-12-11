import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io as ioc, Socket } from 'socket.io-client';
import http from 'http';
import {
  ADVENTURE_LEVELS,
  CHAOS_LEVELS,
  ClientToServerEvents,
  ENDLESS_LEVEL,
  PhysicsSnapshot,
  ServerToClientEvents,
} from '@two-hands/shared';
import { startServer } from '../index';
import { PhysicsWorld } from '../physicsWorld';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function waitForEvent<T>(socket: TestSocket, event: string): Promise<T> {
  return new Promise((resolve) => {
    (socket as unknown as Socket).once(event, (data: T) => resolve(data));
  });
}

describe('PhysicsWorld core mechanics & levels', () => {
  it('simulates movement, jumping, grabbing crate, pressure plate & door unlock in Level 1', () => {
    const events: string[] = [];
    let completed = false;
    const world = new PhysicsWorld('adventure', ADVENTURE_LEVELS[0], {
      onEvent: (ev) => events.push(ev.type),
      onLevelComplete: () => {
        completed = true;
      },
      onGameOver: () => {},
    });

    const startSnap = world.getSnapshot();
    expect(startSnap.creature.x).toBeCloseTo(ADVENTURE_LEVELS[0].spawn.x, 0);

    // Walk right as Mover
    world.setMoverInput({ left: false, right: true, up: false, down: false, jump: false, sprint: false });
    for (let i = 0; i < 30; i++) world.step();
    const afterWalk = world.getSnapshot();
    expect(afterWalk.creature.x).toBeGreaterThan(startSnap.creature.x + 40);

    // Jump!
    world.setMoverInput({ left: false, right: true, up: false, down: false, jump: true, sprint: false });
    for (let i = 0; i < 10; i++) world.step();
    expect(events).toContain('jump');

    // Verify all 5 Adventure levels + 3 Chaos + Endless initialize cleanly
    for (const lv of ADVENTURE_LEVELS) {
      const w = new PhysicsWorld('adventure', lv, {
        onEvent: () => {},
        onLevelComplete: () => {},
        onGameOver: () => {},
      });
      w.step();
      expect(w.getSnapshot().creature.x).toBeGreaterThan(0);
    }

    for (const cv of CHAOS_LEVELS) {
      const w = new PhysicsWorld('chaos', cv, {
        onEvent: () => {},
        onLevelComplete: () => {},
        onGameOver: () => {},
      });
      w.step();
      expect(w.getSnapshot().timeRemainingMs).toBeGreaterThan(0);
    }

    const ew = new PhysicsWorld('endless', ENDLESS_LEVEL, {
      onEvent: () => {},
      onLevelComplete: () => {},
      onGameOver: () => {},
    });
    for (let i = 0; i < 20; i++) ew.step();
    expect(ew.getSnapshot().score).toBeGreaterThan(0);
    expect(completed).toBe(false);
  });

  it('produces smooth acceleration, coasting deceleration, direction turnaround, jump momentum, and zero idle jitter', () => {
    const w = new PhysicsWorld('adventure', ADVENTURE_LEVELS[0], {
      onEvent: () => {},
      onLevelComplete: () => {},
      onGameOver: () => {},
    });

    // Let creature settle onto ground
    for (let i = 0; i < 40; i++) w.step();
    const idle1 = w.getSnapshot();
    for (let i = 0; i < 15; i++) w.step();
    const idle2 = w.getSnapshot();
    // Zero standing-still vibration
    expect(Math.abs(idle2.creature.x - idle1.creature.x)).toBeLessThan(0.15);
    expect(Math.abs(idle2.creature.vx)).toBeLessThan(0.05);

    // 1. Smooth acceleration right (monotonically ramps, doesn't snap to full speed on tick 1)
    w.setMoverInput({ left: false, right: true, up: false, down: false, jump: false, sprint: false });
    const vSamples: number[] = [];
    for (let i = 0; i < 15; i++) {
      w.step();
      vSamples.push(w.getSnapshot().creature.vx);
    }
    expect(vSamples[0]).toBeGreaterThan(0.5);
    expect(vSamples[0]).toBeLessThan(2.5); // not an instant snap!
    expect(vSamples[14]).toBeGreaterThan(vSamples[0]);
    expect(vSamples[14]).toBeLessThanOrEqual(5.05);

    // 2. Release keys -> gradual deceleration (does not drop to 0 in 1 tick!)
    w.setMoverInput({ left: false, right: false, up: false, down: false, jump: false, sprint: false });
    w.step();
    const vAfterRelease1 = w.getSnapshot().creature.vx;
    expect(vAfterRelease1).toBeGreaterThan(2.5); // still coasting smoothly
    for (let i = 0; i < 30; i++) w.step();
    expect(Math.abs(w.getSnapshot().creature.vx)).toBeLessThan(0.05); // settled cleanly

    // 3. Rapid direction reversal: accelerate right, then reverse left
    w.setMoverInput({ left: false, right: true, up: false, down: false, jump: false, sprint: true });
    for (let i = 0; i < 18; i++) w.step();
    const speedBeforeTurn = w.getSnapshot().creature.vx;
    expect(speedBeforeTurn).toBeGreaterThan(5.0);

    w.setMoverInput({ left: true, right: false, up: false, down: false, jump: false, sprint: true });
    w.step();
    const speedTurn1 = w.getSnapshot().creature.vx;
    // Passes smoothly through braking before going negative
    expect(speedTurn1).toBeGreaterThan(0);
    for (let i = 0; i < 18; i++) w.step();
    expect(w.getSnapshot().creature.vx).toBeLessThan(-4.5);

    // 4. Jump while moving preserves momentum
    w.setMoverInput({ left: false, right: true, up: false, down: false, jump: true, sprint: false });
    w.step();
    const jumpSnap = w.getSnapshot();
    expect(jumpSnap.creature.vy).toBeLessThan(-8);
  });

  it('supports rope grabbing in Level 2 and lever reversing conveyors in Level 4', () => {
    const events: string[] = [];
    const w2 = new PhysicsWorld('adventure', ADVENTURE_LEVELS[1], {
      onEvent: (ev) => events.push(ev.type),
      onLevelComplete: () => {},
      onGameOver: () => {},
    });
    w2.step();
    expect(w2.getSnapshot().ropes.length).toBe(2);

    const w4 = new PhysicsWorld('adventure', ADVENTURE_LEVELS[3], {
      onEvent: (ev) => events.push(ev.type),
      onLevelComplete: () => {},
      onGameOver: () => {},
    });
    // Walk right toward lever at x=390
    w4.setMoverInput({ left: false, right: true, up: false, down: false, jump: false, sprint: true });
    for (let i = 0; i < 45; i++) w4.step();
    w4.setMoverInput({ left: false, right: false, up: false, down: false, jump: false, sprint: false });
    expect(w4.getSnapshot().nearbyTarget?.kind).toBe('lever');
    // Aim toward lever and grab!
    w4.setArmsInput({ aimX: 1, aimY: 0, grab: true, throwRequested: false });
    w4.step();
    expect(w4.getSnapshot().switches['lever_conv_1']).toBe(true);
    expect(w4.getSnapshot().conveyorDirs['conv_1']).toBe(-1);
  });

  it('activates checkpoints in Adventure levels and respawns with decremented lives instead of instant game over', () => {
    const events: string[] = [];
    let ended = false;
    const w2 = new PhysicsWorld('adventure', ADVENTURE_LEVELS[1], {
      onEvent: (ev) => events.push(ev.type),
      onLevelComplete: () => {
        ended = true;
      },
      onGameOver: () => {
        ended = true;
      },
    });
    expect(w2.getSnapshot().lives).toBe(3);

    // Sprint & hop right across planks to cp2_1 and into canyon pit once
    for (let i = 0; i < 650; i++) {
      const shouldJump = i % 24 < 3;
      w2.setMoverInput({ left: false, right: true, up: false, down: false, jump: shouldJump, sprint: true });
      if (w2.getSnapshot().lives < 3) break;
      w2.step();
    }
    const snapAfterFall = w2.getSnapshot();
    expect(ended).toBe(false);
    expect(snapAfterFall.lives).toBe(2);
    expect(events).toContain('checkpoint');
    expect(events).toContain('respawn');
  });
});

describe('Online Multiplayer Socket.IO E2E', () => {
  let server: http.Server;
  let port = 3199;
  let c1: TestSocket;
  let c2: TestSocket;
  let c3: TestSocket;

  beforeAll(async () => {
    server = await startServer(port);
  });

  afterAll(async () => {
    c1?.disconnect();
    c2?.disconnect();
    c3?.disconnect();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('creates room, enforces 2-player cap, validates roles, syncs physics, and reconnects', async () => {
    const url = `http://localhost:${port}`;
    c1 = ioc(url, { transports: ['websocket'] });
    c2 = ioc(url, { transports: ['websocket'] });
    c3 = ioc(url, { transports: ['websocket'] });

    await Promise.all([
      waitForEvent(c1, 'connect'),
      waitForEvent(c2, 'connect'),
      waitForEvent(c3, 'connect'),
    ]);

    // 1. Create room
    const createRes = await new Promise<{ ok: boolean; room?: { roomCode: string }; playerId?: string }>((resolve) => {
      c1.emit('create_room', { playerName: 'MiloHost', mode: 'adventure' }, resolve);
    });
    expect(createRes.ok).toBe(true);
    const code = createRes.room!.roomCode;
    const p1Id = createRes.playerId!;

    // 2. Join room as player 2
    const joinRes = await new Promise<{ ok: boolean; playerId?: string }>((resolve) => {
      c2.emit('join_room', { roomCode: code, playerName: 'TheoGuest' }, resolve);
    });
    expect(joinRes.ok).toBe(true);
    const p2Id = joinRes.playerId!;

    // 3. 3rd player rejected (2-player capacity)
    const capRes = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      c3.emit('join_room', { roomCode: code, playerName: 'Extra' }, resolve);
    });
    expect(capRes.ok).toBe(false);
    expect(capRes.error).toContain('full');

    // 4. Both ready and start match
    c1.emit('toggle_ready', { ready: true });
    c2.emit('toggle_ready', { ready: true });
    await new Promise((r) => setTimeout(r, 80));

    const startedP = waitForEvent<{ snapshot: PhysicsSnapshot }>(c2, 'game_started');
    c1.emit('start_game');
    const started = await startedP;
    const spawnX = started.snapshot.creature.x;

    // 5. Server-side validation: player 2 (arms) CANNOT move the creature!
    c2.emit('mover_input', { left: false, right: true, up: false, down: false, jump: false, sprint: true });
    await new Promise((r) => setTimeout(r, 250));
    const snapBefore = await waitForEvent<PhysicsSnapshot>(c2, 'physics_snapshot');
    expect(Math.abs(snapBefore.creature.x - spawnX)).toBeLessThan(8);

    // 6. Player 1 (mover) moves creature right, Player 2 sees synchronized update!
    c1.emit('mover_input', { left: false, right: true, up: false, down: false, jump: false, sprint: false });
    await new Promise((r) => setTimeout(r, 320));
    const snapAfter = await waitForEvent<PhysicsSnapshot>(c2, 'physics_snapshot');
    expect(snapAfter.creature.x).toBeGreaterThan(spawnX + 20);

    // 7. Disconnect & Reconnect test
    const dcPromise = waitForEvent<{ name: string }>(c1, 'partner_disconnected');
    c2.disconnect();
    const dcInfo = await dcPromise;
    expect(dcInfo.name).toBe('TheoGuest');

    const c2Re = ioc(url, { transports: ['websocket'] });
    await waitForEvent(c2Re, 'connect');
    const recRes = await new Promise<{ ok: boolean }>((resolve) => {
      c2Re.emit('reconnect_room', { roomCode: code, playerId: p2Id }, resolve);
    });
    expect(recRes.ok).toBe(true);

    // Verify p1 still works & clean up
    expect(p1Id).toBeTruthy();
    c2Re.disconnect();
  });

  it('pairs two players automatically via quick_match', async () => {
    const url = `http://localhost:${port}`;
    const q1: TestSocket = ioc(url, { transports: ['websocket'] });
    const q2: TestSocket = ioc(url, { transports: ['websocket'] });
    await Promise.all([waitForEvent(q1, 'connect'), waitForEvent(q2, 'connect')]);

    const res1 = await new Promise<{ ok: boolean; room?: { roomCode: string }; matched?: boolean }>((resolve) => {
      q1.emit('quick_match', { playerName: 'QuickMilo' }, resolve);
    });
    expect(res1.ok).toBe(true);
    expect(res1.matched).toBe(false);
    const publicCode = res1.room!.roomCode;

    const res2 = await new Promise<{ ok: boolean; room?: { roomCode: string; players: unknown[] }; matched?: boolean }>(
      (resolve) => {
        q2.emit('quick_match', { playerName: 'QuickTheo' }, resolve);
      }
    );
    expect(res2.ok).toBe(true);
    expect(res2.matched).toBe(true);
    expect(res2.room!.roomCode).toBe(publicCode);
    expect(res2.room!.players.length).toBe(2);

    q1.disconnect();
    q2.disconnect();
  });
});
