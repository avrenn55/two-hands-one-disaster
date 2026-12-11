import { Server, Socket } from 'socket.io';
import {
  ADVENTURE_LEVELS,
  ArmsInput,
  CHAOS_LEVELS,
  ClientToServerEvents,
  COSMETIC_CATALOG,
  CosmeticId,
  ENDLESS_LEVEL,
  GameMode,
  LevelDef,
  LevelResultPayload,
  MoverInput,
  PlayerRole,
  RoomPlayer,
  RoomState,
  ServerToClientEvents,
} from '@two-hands/shared';
import { PhysicsWorld } from './physicsWorld';

interface InternalPlayer extends RoomPlayer {
  socketId: string;
  disconnectTimer: NodeJS.Timeout | null;
}

interface InternalRoom {
  roomCode: string;
  isPublic: boolean;
  mode: GameMode;
  levelIndex: number;
  chaosVariant: number;
  status: RoomState['status'];
  pausedBy: string | null;
  players: InternalPlayer[];
  hostId: string;
  unlockedCosmetics: Set<CosmeticId>;
  totalStars: number;
  bestEndlessScore: number;
  world: PhysicsWorld | null;
  tickTimer: NodeJS.Timeout | null;
  tickParity: number;
}

const RECONNECT_GRACE_SEC = 45;

function generateCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function generatePlayerId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(min, Math.min(max, v));
}

export class RoomManager {
  private io: Server<ClientToServerEvents, ServerToClientEvents>;
  private rooms = new Map<string, InternalRoom>();
  private socketToRoom = new Map<string, { roomCode: string; playerId: string }>();

  constructor(io: Server<ClientToServerEvents, ServerToClientEvents>) {
    this.io = io;
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public registerSocket(socket: Socket<ClientToServerEvents, ServerToClientEvents>): void {
    socket.on('create_room', (payload, ack) => {
      try {
        this.detachSocket(socket);
        const name = (payload?.playerName || 'Player 1').trim().slice(0, 18) || 'Player 1';
        const mode: GameMode =
          payload?.mode === 'chaos' || payload?.mode === 'endless' ? payload.mode : 'adventure';

        let code = generateCode();
        while (this.rooms.has(code)) code = generateCode();

        const playerId = generatePlayerId();
        const player: InternalPlayer = {
          playerId,
          socketId: socket.id,
          name,
          role: 'mover',
          ready: false,
          isHost: true,
          connected: true,
          cosmetics: Array.isArray(payload?.cosmetics) ? payload.cosmetics.slice(0, 4) : [],
          disconnectTimer: null,
        };

        const room: InternalRoom = {
          roomCode: code,
          isPublic: false,
          mode,
          levelIndex: 0,
          chaosVariant: 0,
          status: 'lobby',
          pausedBy: null,
          players: [player],
          hostId: playerId,
          unlockedCosmetics: new Set(),
          totalStars: 0,
          bestEndlessScore: 0,
          world: null,
          tickTimer: null,
          tickParity: 0,
        };

        this.rooms.set(code, room);
        this.socketToRoom.set(socket.id, { roomCode: code, playerId });
        socket.join(code);

        const publicState = this.toPublicRoom(room);
        ack({ ok: true, room: publicState, playerId });
        this.io.to(code).emit('room_state', publicState);
      } catch {
        ack({ ok: false, error: 'Failed to create room.' });
      }
    });

    socket.on('join_room', (payload, ack) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        ack({ ok: false, error: `Room "${code}" not found.` });
        return;
      }

      // Check if reconnecting by playerId
      if (payload?.playerId) {
        const existing = room.players.find((p) => p.playerId === payload.playerId);
        if (existing) {
          this.handleReconnect(socket, room, existing);
          ack({ ok: true, room: this.toPublicRoom(room), playerId: existing.playerId });
          return;
        }
      }

      if (room.players.length >= 2) {
        ack({ ok: false, error: 'Room is already full (2/2 players).' });
        return;
      }

      if (room.status !== 'lobby') {
        ack({ ok: false, error: 'Match already in progress.' });
        return;
      }

      this.detachSocket(socket);
      const name = (payload?.playerName || 'Player 2').trim().slice(0, 18) || 'Player 2';
      const playerId = generatePlayerId();
      const hostRole = room.players[0]?.role ?? 'mover';
      const assignedRole: PlayerRole = hostRole === 'mover' ? 'arms' : 'mover';

      const player: InternalPlayer = {
        playerId,
        socketId: socket.id,
        name,
        role: assignedRole,
        ready: false,
        isHost: false,
        connected: true,
        cosmetics: Array.isArray(payload?.cosmetics) ? payload.cosmetics.slice(0, 4) : [],
        disconnectTimer: null,
      };

      room.players.push(player);
      this.socketToRoom.set(socket.id, { roomCode: code, playerId });
      socket.join(code);

      const publicState = this.toPublicRoom(room);
      ack({ ok: true, room: publicState, playerId });
      this.io.to(code).emit('room_state', publicState);
    });

    socket.on('quick_match', (payload, ack) => {
      try {
        this.detachSocket(socket);
        const rawName = (payload?.playerName || '').trim().slice(0, 18);

        for (const room of this.rooms.values()) {
          if (
            room.isPublic &&
            room.status === 'lobby' &&
            room.players.length === 1 &&
            room.players[0].connected
          ) {
            const name = rawName || 'Player 2';
            const playerId = generatePlayerId();
            const hostRole = room.players[0].role;
            const assignedRole: PlayerRole = hostRole === 'mover' ? 'arms' : 'mover';
            const player: InternalPlayer = {
              playerId,
              socketId: socket.id,
              name,
              role: assignedRole,
              ready: false,
              isHost: false,
              connected: true,
              cosmetics: Array.isArray(payload?.cosmetics) ? payload.cosmetics.slice(0, 4) : [],
              disconnectTimer: null,
            };
            room.players.push(player);
            this.socketToRoom.set(socket.id, { roomCode: room.roomCode, playerId });
            socket.join(room.roomCode);

            const publicState = this.toPublicRoom(room);
            ack({ ok: true, room: publicState, playerId, matched: true });
            this.io.to(room.roomCode).emit('room_state', publicState);
            return;
          }
        }

        let code = generateCode();
        while (this.rooms.has(code)) code = generateCode();
        const name = rawName || 'Player 1';
        const playerId = generatePlayerId();
        const player: InternalPlayer = {
          playerId,
          socketId: socket.id,
          name,
          role: 'mover',
          ready: false,
          isHost: true,
          connected: true,
          cosmetics: Array.isArray(payload?.cosmetics) ? payload.cosmetics.slice(0, 4) : [],
          disconnectTimer: null,
        };
        const room: InternalRoom = {
          roomCode: code,
          isPublic: true,
          mode: 'adventure',
          levelIndex: 0,
          chaosVariant: 0,
          status: 'lobby',
          pausedBy: null,
          players: [player],
          hostId: playerId,
          unlockedCosmetics: new Set(),
          totalStars: 0,
          bestEndlessScore: 0,
          world: null,
          tickTimer: null,
          tickParity: 0,
        };
        this.rooms.set(code, room);
        this.socketToRoom.set(socket.id, { roomCode: code, playerId });
        socket.join(code);

        const publicState = this.toPublicRoom(room);
        ack({ ok: true, room: publicState, playerId, matched: false });
        this.io.to(code).emit('room_state', publicState);
      } catch {
        ack({ ok: false, error: 'Quick match failed. Please try creating a private room.' });
      }
    });

    socket.on('reconnect_room', (payload, ack) => {
      const code = (payload?.roomCode || '').trim().toUpperCase();
      const room = this.rooms.get(code);
      if (!room) {
        ack({ ok: false, error: 'Room no longer exists.' });
        return;
      }
      const existing = room.players.find((p) => p.playerId === payload?.playerId);
      if (!existing) {
        ack({ ok: false, error: 'Session expired.' });
        return;
      }
      this.handleReconnect(socket, room, existing);
      ack({
        ok: true,
        room: this.toPublicRoom(room),
        snapshot: room.world ? room.world.getSnapshot() : null,
      });
    });

    socket.on('select_role', (payload) => {
      const ctx = this.getContext(socket);
      if (!ctx || ctx.room.status !== 'lobby') return;
      const desiredRole: PlayerRole = payload?.role === 'arms' ? 'arms' : 'mover';
      if (ctx.player.role === desiredRole) return;

      const partner = ctx.room.players.find((p) => p.playerId !== ctx.player.playerId);
      if (partner) {
        if (partner.ready && ctx.player.ready) return;
        partner.role = ctx.player.role;
        partner.ready = false;
      }
      ctx.player.role = desiredRole;
      ctx.player.ready = false;
      this.broadcastRoom(ctx.room);
    });

    socket.on('toggle_ready', (payload) => {
      const ctx = this.getContext(socket);
      if (!ctx || ctx.room.status !== 'lobby') return;
      ctx.player.ready = Boolean(payload?.ready);
      this.broadcastRoom(ctx.room);
    });

    socket.on('update_room_config', (payload) => {
      const ctx = this.getContext(socket);
      if (!ctx || !ctx.player.isHost || ctx.room.status !== 'lobby') return;
      if (payload.mode === 'adventure' || payload.mode === 'chaos' || payload.mode === 'endless') {
        ctx.room.mode = payload.mode;
      }
      if (typeof payload.levelIndex === 'number') {
        ctx.room.levelIndex = Math.max(0, Math.min(ADVENTURE_LEVELS.length - 1, Math.floor(payload.levelIndex)));
      }
      if (typeof payload.chaosVariant === 'number') {
        ctx.room.chaosVariant = Math.max(0, Math.min(CHAOS_LEVELS.length - 1, Math.floor(payload.chaosVariant)));
      }
      this.broadcastRoom(ctx.room);
    });

    socket.on('update_cosmetics', (payload) => {
      const ctx = this.getContext(socket);
      if (!ctx) return;
      const requested = Array.isArray(payload?.cosmetics) ? payload.cosmetics : [];
      ctx.player.cosmetics = requested.filter((id) => ctx.room.unlockedCosmetics.has(id));
      this.broadcastRoom(ctx.room);
    });

    socket.on('start_game', () => {
      const ctx = this.getContext(socket);
      if (!ctx || !ctx.player.isHost || ctx.room.status !== 'lobby') return;
      const { room } = ctx;
      if (room.players.length < 2 || room.players.some((p) => !p.connected)) {
        socket.emit('room_error', { message: 'Need 2 connected players to start!' });
        return;
      }
      if (room.players.some((p) => !p.ready)) {
        socket.emit('room_error', { message: 'Both Milo and Theo must click Ready first!' });
        return;
      }
      const roles = new Set(room.players.map((p) => p.role));
      if (!roles.has('mover') || !roles.has('arms')) {
        socket.emit('room_error', { message: 'One player must be Milo (Movement) and one Theo (Arms).' });
        return;
      }
      this.startMatch(room);
    });

    socket.on('mover_input', (payload: MoverInput) => {
      const ctx = this.getContext(socket);
      if (!ctx || ctx.room.status !== 'playing' || !ctx.room.world) return;
      // Server-side role validation: only Mover can control movement!
      if (ctx.player.role !== 'mover') return;
      ctx.room.world.setMoverInput({
        left: Boolean(payload?.left),
        right: Boolean(payload?.right),
        up: Boolean(payload?.up),
        down: Boolean(payload?.down),
        jump: Boolean(payload?.jump),
        sprint: Boolean(payload?.sprint),
      });
    });

    socket.on('arms_input', (payload: ArmsInput) => {
      const ctx = this.getContext(socket);
      if (!ctx || ctx.room.status !== 'playing' || !ctx.room.world) return;
      // Server-side role validation: only Arms can control arms!
      if (ctx.player.role !== 'arms') return;
      ctx.room.world.setArmsInput({
        aimX: clamp(Number(payload?.aimX ?? 0), -1, 1),
        aimY: clamp(Number(payload?.aimY ?? 0), -1, 1),
        grab: Boolean(payload?.grab),
        throwRequested: Boolean(payload?.throwRequested),
      });
    });

    socket.on('pause_game', (payload) => {
      const ctx = this.getContext(socket);
      if (!ctx) return;
      if (payload?.paused && ctx.room.status === 'playing') {
        ctx.room.status = 'paused';
        ctx.room.pausedBy = ctx.player.name;
        this.broadcastRoom(ctx.room);
      } else if (!payload?.paused && ctx.room.status === 'paused') {
        if (ctx.room.players.every((p) => p.connected)) {
          ctx.room.status = 'playing';
          ctx.room.pausedBy = null;
          this.broadcastRoom(ctx.room);
        }
      }
    });

    socket.on('retry_level', () => {
      const ctx = this.getContext(socket);
      if (!ctx) return;
      if (ctx.room.status === 'game_over' || ctx.room.status === 'level_complete' || ctx.room.status === 'paused') {
        if (ctx.room.players.length === 2 && ctx.room.players.every((p) => p.connected)) {
          this.startMatch(ctx.room);
        }
      }
    });

    socket.on('next_level', () => {
      const ctx = this.getContext(socket);
      if (!ctx) return;
      if (ctx.room.status !== 'level_complete') return;
      if (ctx.room.mode === 'adventure') {
        ctx.room.levelIndex = (ctx.room.levelIndex + 1) % ADVENTURE_LEVELS.length;
      } else if (ctx.room.mode === 'chaos') {
        ctx.room.chaosVariant = (ctx.room.chaosVariant + 1) % CHAOS_LEVELS.length;
      }
      if (ctx.room.players.length === 2 && ctx.room.players.every((p) => p.connected)) {
        this.startMatch(ctx.room);
      }
    });

    socket.on('return_lobby', () => {
      const ctx = this.getContext(socket);
      if (!ctx) return;
      this.stopSimulation(ctx.room);
      ctx.room.status = 'lobby';
      ctx.room.pausedBy = null;
      for (const p of ctx.room.players) {
        p.ready = false;
      }
      this.broadcastRoom(ctx.room);
    });

    socket.on('send_emote', (payload) => {
      const ctx = this.getContext(socket);
      if (!ctx) return;
      const who = ctx.player.role === 'mover' ? 'milo' : 'theo';
      if (ctx.room.world) {
        if (who === 'milo') {
          ctx.room.world.setReaction(payload.expr, 'happy', 1300);
        } else {
          ctx.room.world.setReaction('happy', payload.expr, 1300);
        }
      }
      this.io.to(ctx.room.roomCode).emit('emote_event', {
        who,
        expr: payload.expr,
        label: (payload.label || '').slice(0, 24),
      });
    });

    socket.on('leave_room', () => {
      this.detachSocket(socket, true);
    });

    socket.on('disconnect', () => {
      this.detachSocket(socket, false);
    });
  }

  private getLevelForRoom(room: InternalRoom): LevelDef {
    if (room.mode === 'endless') return ENDLESS_LEVEL;
    if (room.mode === 'chaos') return CHAOS_LEVELS[room.chaosVariant % CHAOS_LEVELS.length];
    return ADVENTURE_LEVELS[room.levelIndex % ADVENTURE_LEVELS.length];
  }

  private startMatch(room: InternalRoom): void {
    this.stopSimulation(room);
    const level = this.getLevelForRoom(room);

    const world = new PhysicsWorld(room.mode, level, {
      onEvent: (ev) => {
        this.io.to(room.roomCode).emit('game_event', ev);
      },
      onLevelComplete: (score, collectiblesTaken, elapsedMs) => {
        this.finishMatch(room, 'complete', score, collectiblesTaken, elapsedMs);
      },
      onGameOver: (reason, score, collectiblesTaken, elapsedMs) => {
        this.finishMatch(room, 'game_over', score, collectiblesTaken, elapsedMs, reason);
      },
    });

    room.world = world;
    room.status = 'playing';
    room.pausedBy = null;
    room.tickParity = 0;

    const initialSnapshot = world.getSnapshot();
    this.broadcastRoom(room);
    this.io.to(room.roomCode).emit('game_started', {
      mode: room.mode,
      level,
      snapshot: initialSnapshot,
    });

    let lastTime = performance.now();
    let accumMs = 0;
    const FIXED_STEP_MS = 1000 / 60;

    room.tickTimer = setInterval(() => {
      if (room.status !== 'playing' || !room.world) {
        lastTime = performance.now();
        return;
      }
      const now = performance.now();
      const deltaMs = Math.min(80, Math.max(0, now - lastTime));
      lastTime = now;
      accumMs += deltaMs;

      let stepped = false;
      let guard = 0;
      while (accumMs >= FIXED_STEP_MS && guard < 4) {
        room.world.step();
        accumMs -= FIXED_STEP_MS;
        room.tickParity++;
        stepped = true;
        guard++;
      }

      if (stepped && room.tickParity % 2 === 0) {
        this.io.to(room.roomCode).emit('physics_snapshot', room.world.getSnapshot());
      }
    }, 10);
  }

  private finishMatch(
    room: InternalRoom,
    outcome: 'complete' | 'game_over',
    score: number,
    collectiblesTaken: string[],
    elapsedMs: number,
    reason?: string
  ): void {
    this.stopSimulation(room);
    const level = this.getLevelForRoom(room);
    room.status = outcome === 'complete' ? 'level_complete' : 'game_over';

    let stars = 0;
    let newlyUnlocked = null;
    let isNewBest = false;

    if (outcome === 'complete') {
      stars = 1;
      if (elapsedMs <= level.parTimeSec * 1000) stars++;
      if (collectiblesTaken.length >= level.collectibles.length) stars++;
      room.totalStars += stars;

      for (const item of COSMETIC_CATALOG) {
        if (room.totalStars >= item.requiredStars && !room.unlockedCosmetics.has(item.id)) {
          room.unlockedCosmetics.add(item.id);
          newlyUnlocked = item;
        }
      }
    }

    if (room.mode === 'endless' && score > room.bestEndlessScore) {
      room.bestEndlessScore = score;
      isNewBest = true;
    }

    const result: LevelResultPayload = {
      outcome,
      mode: room.mode,
      levelIndex: room.levelIndex,
      levelName: level.name,
      stars,
      score,
      elapsedMs: Math.round(elapsedMs),
      collectiblesCount: collectiblesTaken.length,
      totalCollectibles: level.collectibles.length,
      reason,
      newlyUnlockedCosmetic: newlyUnlocked,
      isNewBest,
    };

    this.broadcastRoom(room);
    this.io.to(room.roomCode).emit('level_result', result);
  }

  private stopSimulation(room: InternalRoom): void {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }
  }

  private handleReconnect(
    socket: Socket<ClientToServerEvents, ServerToClientEvents>,
    room: InternalRoom,
    player: InternalPlayer
  ): void {
    this.detachSocket(socket);
    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }
    player.socketId = socket.id;
    player.connected = true;
    this.socketToRoom.set(socket.id, { roomCode: room.roomCode, playerId: player.playerId });
    socket.join(room.roomCode);

    if (room.status === 'paused' && room.players.every((p) => p.connected)) {
      room.status = 'playing';
      room.pausedBy = null;
    }

    this.broadcastRoom(room);
    this.io.to(room.roomCode).emit('partner_reconnected', {
      name: player.name,
      role: player.role,
    });

    if (room.world && (room.status === 'playing' || room.status === 'paused')) {
      socket.emit('game_started', {
        mode: room.mode,
        level: this.getLevelForRoom(room),
        snapshot: room.world.getSnapshot(),
      });
    }
  }

  private detachSocket(
    socket: Socket<ClientToServerEvents, ServerToClientEvents>,
    explicitLeave = false
  ): void {
    const mapping = this.socketToRoom.get(socket.id);
    if (!mapping) return;
    this.socketToRoom.delete(socket.id);

    const room = this.rooms.get(mapping.roomCode);
    if (!room) return;
    socket.leave(room.roomCode);

    const player = room.players.find((p) => p.playerId === mapping.playerId);
    if (!player) return;

    if (explicitLeave || room.status === 'lobby') {
      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
      room.players = room.players.filter((p) => p.playerId !== player.playerId);
      if (room.players.length === 0) {
        this.stopSimulation(room);
        this.rooms.delete(room.roomCode);
        return;
      }
      if (player.isHost) {
        room.players[0].isHost = true;
        room.hostId = room.players[0].playerId;
      }
      if (room.status !== 'lobby') {
        this.stopSimulation(room);
        room.status = 'lobby';
        room.world = null;
      }
      this.broadcastRoom(room);
      return;
    }

    // Active match disconnect: keep seat & pause for grace period
    player.connected = false;
    if (room.status === 'playing') {
      room.status = 'paused';
      room.pausedBy = `${player.name} (Disconnected)`;
    }
    this.broadcastRoom(room);
    this.io.to(room.roomCode).emit('partner_disconnected', {
      name: player.name,
      role: player.role,
      reconnectGraceSec: RECONNECT_GRACE_SEC,
    });

    player.disconnectTimer = setTimeout(() => {
      room.players = room.players.filter((p) => p.playerId !== player.playerId);
      if (room.players.length === 0) {
        this.stopSimulation(room);
        this.rooms.delete(room.roomCode);
        return;
      }
      if (player.isHost) {
        room.players[0].isHost = true;
        room.hostId = room.players[0].playerId;
      }
      this.stopSimulation(room);
      room.status = 'lobby';
      room.pausedBy = null;
      room.world = null;
      room.players[0].ready = false;
      this.io.to(room.roomCode).emit('room_error', {
        message: `${player.name} did not reconnect in time. Returned to lobby.`,
      });
      this.broadcastRoom(room);
    }, RECONNECT_GRACE_SEC * 1000);
  }

  private getContext(socket: Socket) {
    const mapping = this.socketToRoom.get(socket.id);
    if (!mapping) return null;
    const room = this.rooms.get(mapping.roomCode);
    if (!room) return null;
    const player = room.players.find((p) => p.playerId === mapping.playerId);
    if (!player) return null;
    return { room, player };
  }

  private toPublicRoom(room: InternalRoom): RoomState {
    return {
      roomCode: room.roomCode,
      mode: room.mode,
      levelIndex: room.levelIndex,
      chaosVariant: room.chaosVariant,
      status: room.status,
      pausedBy: room.pausedBy,
      players: room.players.map((p) => ({
        playerId: p.playerId,
        name: p.name,
        role: p.role,
        ready: p.ready,
        isHost: p.isHost,
        connected: p.connected,
        cosmetics: [...p.cosmetics],
      })),
      unlockedCosmetics: Array.from(room.unlockedCosmetics),
      totalStars: room.totalStars,
      bestEndlessScore: room.bestEndlessScore,
    };
  }

  private broadcastRoom(room: InternalRoom): void {
    this.io.to(room.roomCode).emit('room_state', this.toPublicRoom(room));
  }
}
