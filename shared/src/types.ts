export type PlayerRole = 'mover' | 'arms';
export type CharacterId = 'milo' | 'theo';
export type GameMode = 'adventure' | 'chaos' | 'endless';

export type CharacterExpression =
  | 'happy'
  | 'confused'
  | 'surprised'
  | 'frustrated'
  | 'laughing'
  | 'shocked'
  | 'celebrating'
  | 'disappointed';

export type CharacterAnimation =
  | 'idle'
  | 'walking'
  | 'running'
  | 'jumping'
  | 'falling'
  | 'grabbing'
  | 'pulling'
  | 'throwing'
  | 'victory'
  | 'failure';

export type CosmeticId =
  | 'starlight_hatpin'
  | 'brass_goggles'
  | 'velvet_cape'
  | 'golden_monocle'
  | 'clockwork_badge'
  | 'rainbow_gloves';

export interface CosmeticItem {
  id: CosmeticId;
  name: string;
  description: string;
  requiredStars: number;
  forCharacter: 'milo' | 'theo' | 'both';
}

export interface RoomPlayer {
  playerId: string;
  name: string;
  role: PlayerRole;
  ready: boolean;
  isHost: boolean;
  connected: boolean;
  cosmetics: CosmeticId[];
}

export type RoomStatus = 'lobby' | 'playing' | 'paused' | 'level_complete' | 'game_over';

export interface RoomState {
  roomCode: string;
  mode: GameMode;
  levelIndex: number;
  chaosVariant: number;
  status: RoomStatus;
  pausedBy: string | null;
  players: RoomPlayer[];
  unlockedCosmetics: CosmeticId[];
  totalStars: number;
  bestEndlessScore: number;
}

export interface MoverInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  sprint: boolean;
}

export interface ArmsInput {
  aimX: number; // -1..1
  aimY: number; // -1..1
  grab: boolean;
  throwRequested: boolean;
}

export type LevelTheme = 'workshop' | 'canyon' | 'kitchen' | 'factory' | 'tower' | 'chaos' | 'endless';

export interface PlatformDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'solid' | 'bouncy' | 'slippery' | 'conveyor' | 'moving' | 'seesaw' | 'bridge_plank' | 'door' | 'foam_pad';
  color?: number;
  label?: string;
  conveyorSpeed?: number;
  bounceFactor?: number;
  friction?: number;
  moveAxis?: 'x' | 'y';
  moveRange?: number;
  moveSpeed?: number;
  requiresSwitchId?: string;
  doorId?: string;
  openOffsetY?: number;
}

export type PropKind =
  | 'crate'
  | 'heavy_crate'
  | 'ball'
  | 'cheese'
  | 'jelly'
  | 'meatball'
  | 'butter'
  | 'banana_peel'
  | 'cupboard_door'
  | 'spoon_key'
  | 'power_core'
  | 'vase'
  | 'anvil'
  | 'rubber_duck';

export interface PropDef {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  w: number;
  h: number;
  shape: 'rect' | 'circle';
  density?: number;
  restitution?: number;
  friction?: number;
  grabbable?: boolean;
  fragile?: boolean;
  isKeyItem?: boolean;
  spawnerLoop?: boolean;
  spawnIntervalMs?: number;
  initialVx?: number;
}

export interface RopeDef {
  id: string;
  anchorX: number;
  anchorY: number;
  segments: number;
  segmentLength: number;
}

export interface SwitchDef {
  id: string;
  kind: 'pressure_plate' | 'lever' | 'socket';
  x: number;
  y: number;
  w: number;
  h: number;
  targetDoorId?: string;
  targetPlatformId?: string;
  requiresPropKind?: PropKind;
  toggleConveyorIds?: string[];
  label?: string;
}

export interface CollectibleDef {
  id: string;
  x: number;
  y: number;
  kind: 'star' | 'gear';
}

export interface HazardDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'lava' | 'steam' | 'scrap_chute';
}

export interface CheckpointDef {
  id: string;
  x: number;
  y: number;
}

export interface TutorialHint {
  x: number;
  y: number;
  title: string;
  body: string;
  forRole?: PlayerRole;
}

export interface LevelDef {
  id: string;
  index: number;
  name: string;
  subtitle: string;
  objectiveText?: string;
  theme: LevelTheme;
  width: number;
  height: number;
  pitY: number;
  spawn: { x: number; y: number };
  exit: { x: number; y: number; w: number; h: number; requiresDoorId?: string; requiresSwitchId?: string };
  parTimeSec: number;
  timeLimitSec?: number;
  platforms: PlatformDef[];
  props: PropDef[];
  ropes: RopeDef[];
  switches: SwitchDef[];
  collectibles: CollectibleDef[];
  hazards: HazardDef[];
  checkpoints?: CheckpointDef[];
  tutorialHints?: TutorialHint[];
}

export interface CreatureSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  grounded: boolean;
  facing: -1 | 1;
  leftHand: { x: number; y: number; grabbing: boolean };
  rightHand: { x: number; y: number; grabbing: boolean };
  heldPropId: string | null;
  heldRopeId: string | null;
  tugStrain: number; // 0..1
  slipping: boolean;
  dizzy: boolean;
  miloExpr: CharacterExpression;
  miloAnim: CharacterAnimation;
  theoExpr: CharacterExpression;
  theoAnim: CharacterAnimation;
}

export interface BodySnapshot {
  id: string;
  kind: PropKind | 'platform';
  x: number;
  y: number;
  angle: number;
  w: number;
  h: number;
  shape: 'rect' | 'circle';
  broken?: boolean;
}

export interface RopeSnapshot {
  id: string;
  points: Array<{ x: number; y: number }>;
}

export type RandomDisasterType =
  | 'banana_drop'
  | 'wind_gust'
  | 'bouncy_fever'
  | 'magnet_glitch'
  | 'butter_slick';

export interface ActiveDisasterInfo {
  type: RandomDisasterType;
  label: string;
  remainingMs: number;
}

export interface PhysicsSnapshot {
  tick: number;
  elapsedMs: number;
  timeRemainingMs: number | null;
  score: number;
  lives: number;
  maxLives: number;
  activeCheckpointId: string | null;
  nearbyTarget: { x: number; y: number; kind: 'prop' | 'rope' | 'lever'; label: string } | null;
  collectiblesTaken: string[];
  totalCollectibles: number;
  progressRatio: number;
  creature: CreatureSnapshot;
  bodies: BodySnapshot[];
  ropes: RopeSnapshot[];
  switches: Record<string, boolean>;
  doors: Record<string, number>;
  conveyorDirs: Record<string, number>;
  activeDisaster: ActiveDisasterInfo | null;
  chaosLabel?: string;
  endlessWave?: number;
  endlessHeight?: number;
}

export interface GameEventPayload {
  type:
    | 'jump'
    | 'land'
    | 'grab'
    | 'throw'
    | 'slip'
    | 'bounce'
    | 'switch'
    | 'collect'
    | 'door_open'
    | 'disaster'
    | 'bonk'
    | 'vase_break'
    | 'checkpoint'
    | 'respawn'
    | 'reaction';
  x?: number;
  y?: number;
  label?: string;
  who?: CharacterId;
  expr?: CharacterExpression;
}

export interface LevelResultPayload {
  outcome: 'complete' | 'game_over';
  mode: GameMode;
  levelIndex: number;
  levelName: string;
  stars: number;
  score: number;
  elapsedMs: number;
  collectiblesCount: number;
  totalCollectibles: number;
  reason?: string;
  newlyUnlockedCosmetic?: CosmeticItem | null;
  isNewBest?: boolean;
}

// Socket.IO contracts
export interface ClientToServerEvents {
  create_room: (
    payload: { playerName: string; mode?: GameMode; cosmetics?: CosmeticId[] },
    ack: (res: { ok: boolean; room?: RoomState; playerId?: string; error?: string }) => void
  ) => void;
  join_room: (
    payload: { roomCode: string; playerName: string; playerId?: string; cosmetics?: CosmeticId[] },
    ack: (res: { ok: boolean; room?: RoomState; playerId?: string; error?: string }) => void
  ) => void;
  quick_match: (
    payload: { playerName: string; cosmetics?: CosmeticId[] },
    ack: (res: { ok: boolean; room?: RoomState; playerId?: string; matched?: boolean; error?: string }) => void
  ) => void;
  reconnect_room: (
    payload: { roomCode: string; playerId: string },
    ack: (res: { ok: boolean; room?: RoomState; snapshot?: PhysicsSnapshot | null; error?: string }) => void
  ) => void;
  select_role: (payload: { role: PlayerRole }) => void;
  toggle_ready: (payload: { ready: boolean }) => void;
  update_room_config: (payload: { mode?: GameMode; levelIndex?: number; chaosVariant?: number }) => void;
  update_cosmetics: (payload: { cosmetics: CosmeticId[] }) => void;
  start_game: () => void;
  mover_input: (payload: MoverInput) => void;
  arms_input: (payload: ArmsInput) => void;
  pause_game: (payload: { paused: boolean }) => void;
  retry_level: () => void;
  next_level: () => void;
  return_lobby: () => void;
  leave_room: () => void;
  send_emote: (payload: { expr: CharacterExpression; label: string }) => void;
}

export interface ServerToClientEvents {
  room_state: (room: RoomState) => void;
  game_started: (payload: { mode: GameMode; level: LevelDef; snapshot: PhysicsSnapshot }) => void;
  physics_snapshot: (snapshot: PhysicsSnapshot) => void;
  game_event: (ev: GameEventPayload) => void;
  level_result: (result: LevelResultPayload) => void;
  partner_disconnected: (payload: { name: string; role: PlayerRole; reconnectGraceSec: number }) => void;
  partner_reconnected: (payload: { name: string; role: PlayerRole }) => void;
  emote_event: (payload: { who: CharacterId; expr: CharacterExpression; label: string }) => void;
  room_error: (payload: { message: string }) => void;
}
