import { LevelDef } from './types';

export const ADVENTURE_LEVELS: LevelDef[] = [
  // =========================================================================
  // LEVEL 1: THE TRAINING ROOM
  // =========================================================================
  {
    id: 'level-1-training',
    index: 0,
    name: 'The Training Room',
    subtitle: 'Two brains, one wobbly body — learn the ropes!',
    objectiveText: 'Grab the Wooden Crate and drop it on the orange plate to unlock the Exit!',
    theme: 'workshop',
    width: 2250,
    height: 820,
    pitY: 880,
    spawn: { x: 180, y: 560 },
    exit: { x: 2050, y: 560, w: 80, h: 110, requiresDoorId: 'door_1' },
    parTimeSec: 55,
    platforms: [
      { id: 'floor_start', x: 350, y: 670, w: 700, h: 90, kind: 'solid' },
      // Cushioned gap with safe foam pad below so learners bounce right back!
      { id: 'foam_1', x: 780, y: 745, w: 180, h: 45, kind: 'foam_pad', bounceFactor: 1.45, label: 'SAFE FOAM' },
      { id: 'floor_mid', x: 1520, y: 670, w: 1320, h: 90, kind: 'solid' },
      // Upper star shelf
      { id: 'shelf_1', x: 1320, y: 510, w: 170, h: 28, kind: 'solid' },
      // Ceiling & walls
      { id: 'wall_left', x: 20, y: 400, w: 40, h: 820, kind: 'solid' },
      { id: 'wall_right', x: 2230, y: 400, w: 40, h: 820, kind: 'solid' },
      // Door blocking exit
      {
        id: 'door_1',
        doorId: 'door_1',
        x: 1920,
        y: 555,
        w: 36,
        h: 140,
        kind: 'door',
        openOffsetY: -135,
      },
      { id: 'door_frame_1', x: 1920, y: 420, w: 56, h: 130, kind: 'solid' },
    ],
    props: [
      {
        id: 'crate_train_1',
        kind: 'crate',
        x: 1130,
        y: 580,
        w: 62,
        h: 62,
        shape: 'rect',
        density: 0.0022,
        restitution: 0.15,
        friction: 0.65,
        grabbable: true,
      },
      {
        id: 'duck_train',
        kind: 'rubber_duck',
        x: 980,
        y: 600,
        w: 34,
        h: 34,
        shape: 'circle',
        density: 0.001,
        restitution: 0.75,
        grabbable: true,
      },
    ],
    ropes: [],
    switches: [
      {
        id: 'plate_1',
        kind: 'pressure_plate',
        x: 1650,
        y: 618,
        w: 110,
        h: 18,
        targetDoorId: 'door_1',
        label: 'DROP CRATE HERE',
      },
    ],
    collectibles: [
      { id: 'c1_1', x: 780, y: 520, kind: 'star' },
      { id: 'c1_2', x: 1320, y: 455, kind: 'star' },
      { id: 'c1_3', x: 1985, y: 580, kind: 'gear' },
    ],
    hazards: [],
    checkpoints: [
      { id: 'cp3_1', x: 770, y: 475 },
      { id: 'cp3_2', x: 1940, y: 495 },
    ],
    tutorialHints: [
      {
        x: 220,
        y: 440,
        title: 'MILO (PLAYER 1)',
        body: 'Walk with A / D and Jump with SPACE!',
        forRole: 'mover',
      },
      {
        x: 780,
        y: 410,
        title: 'TEAM JUMP!',
        body: 'Leap across the foam pit together!',
        forRole: 'mover',
      },
      {
        x: 1140,
        y: 415,
        title: 'THEO (PLAYER 2)',
        body: 'Aim arms with ARROW KEYS & Grab/Throw with RIGHT SHIFT!',
        forRole: 'arms',
      },
      {
        x: 1650,
        y: 440,
        title: 'OPEN THE DOOR',
        body: 'Place the Crate on the glowing plate, then hop through!',
      },
    ],
  },

  // =========================================================================
  // LEVEL 2: THE WOBBLY BRIDGE
  // =========================================================================
  {
    id: 'level-2-bridge',
    index: 1,
    name: 'The Wobbly Bridge',
    subtitle: 'Swaying planks, swinging ropes, and questionable balance!',
    objectiveText: 'Cross the swaying bridge, swing across the canyon ropes, and pull the Gate Lever!',
    theme: 'canyon',
    width: 2650,
    height: 920,
    pitY: 940,
    spawn: { x: 150, y: 500 },
    exit: { x: 2470, y: 500, w: 80, h: 110, requiresDoorId: 'door_2' },
    parTimeSec: 75,
    platforms: [
      { id: 'wall_l2', x: 20, y: 450, w: 40, h: 920, kind: 'solid' },
      { id: 'wall_r2', x: 2630, y: 450, w: 40, h: 920, kind: 'solid' },
      // Cliff 1
      { id: 'cliff_1', x: 240, y: 640, w: 460, h: 140, kind: 'solid' },
      // Wobbly bridge planks across first canyon (x 470..980)
      { id: 'plank_1', x: 560, y: 585, w: 130, h: 24, kind: 'bridge_plank' },
      { id: 'plank_2', x: 720, y: 590, w: 130, h: 24, kind: 'bridge_plank' },
      { id: 'plank_3', x: 880, y: 585, w: 130, h: 24, kind: 'bridge_plank' },
      // Middle canyon island
      { id: 'cliff_mid', x: 1160, y: 640, w: 380, h: 140, kind: 'solid' },
      // Seesaw platform on middle island leading up
      { id: 'seesaw_2', x: 1220, y: 525, w: 220, h: 22, kind: 'seesaw' },
      // Safety lower canyon mushroom pad in case they slip during rope swing
      { id: 'safety_ledge', x: 1680, y: 765, w: 300, h: 42, kind: 'bouncy', bounceFactor: 1.58, label: 'BOUNCE SAVE' },
      // Far cliff
      { id: 'cliff_far', x: 2270, y: 630, w: 700, h: 140, kind: 'solid' },
      // Door
      {
        id: 'door_2',
        doorId: 'door_2',
        x: 2340,
        y: 495,
        w: 36,
        h: 135,
        kind: 'door',
        openOffsetY: -130,
      },
      { id: 'door_frame_2', x: 2340, y: 360, w: 56, h: 135, kind: 'solid' },
    ],
    props: [
      {
        id: 'crate_seesaw',
        kind: 'heavy_crate',
        x: 1110,
        y: 520,
        w: 58,
        h: 58,
        shape: 'rect',
        density: 0.0045,
        grabbable: true,
      },
      {
        id: 'ball_canyon',
        kind: 'ball',
        x: 2050,
        y: 510,
        w: 44,
        h: 44,
        shape: 'circle',
        density: 0.0018,
        restitution: 0.75,
        grabbable: true,
      },
    ],
    ropes: [
      { id: 'rope_canyon_1', anchorX: 1515, anchorY: 205, segments: 8, segmentLength: 36 },
      { id: 'rope_canyon_2', anchorX: 1785, anchorY: 205, segments: 8, segmentLength: 36 },
    ],
    switches: [
      {
        id: 'lever_canyon',
        kind: 'lever',
        x: 2150,
        y: 515,
        w: 44,
        h: 64,
        targetDoorId: 'door_2',
        label: 'PULL TO OPEN GATE',
      },
    ],
    collectibles: [
      { id: 'c2_1', x: 720, y: 500, kind: 'star' },
      { id: 'c2_2', x: 1655, y: 390, kind: 'star' },
      { id: 'c2_3', x: 2150, y: 420, kind: 'gear' },
    ],
    hazards: [],
    checkpoints: [
      { id: 'cp2_1', x: 1090, y: 530 },
      { id: 'cp2_2', x: 1990, y: 520 },
    ],
    tutorialHints: [
      {
        x: 1510,
        y: 350,
        title: 'ROPE SWING!',
        body: 'Milo jumps into the gap while Theo grabs the Rope (Right Shift)!',
      },
    ],
  },

  // =========================================================================
  // LEVEL 3: THE GIANT KITCHEN
  // =========================================================================
  {
    id: 'level-3-kitchen',
    index: 2,
    name: 'The Giant Kitchen',
    subtitle: 'Tiny creature, huge butter, bouncing Jell-O, and runaway meatballs!',
    objectiveText: 'Pull open the Cupboard, grab the Giant Spoon Key, and place it on the Stove Plate!',
    theme: 'kitchen',
    width: 2750,
    height: 950,
    pitY: 980,
    spawn: { x: 140, y: 680 },
    exit: { x: 2560, y: 460, w: 85, h: 115, requiresDoorId: 'door_3' },
    parTimeSec: 90,
    platforms: [
      { id: 'wall_l3', x: 20, y: 460, w: 40, h: 950, kind: 'solid' },
      { id: 'wall_r3', x: 2730, y: 460, w: 40, h: 950, kind: 'solid' },
      // Tiled kitchen floor
      { id: 'k_floor', x: 380, y: 800, w: 760, h: 120, kind: 'solid' },
      // Giant stepping stool
      { id: 'k_stool', x: 470, y: 660, w: 150, h: 32, kind: 'solid' },
      // Giant Marble Countertop
      { id: 'k_counter', x: 1080, y: 550, w: 940, h: 70, kind: 'solid' },
      // Slippery butter zone on counter
      { id: 'k_butter_zone', x: 960, y: 512, w: 210, h: 14, kind: 'slippery', friction: 0.02, label: 'BUTTER SLICK' },
      // Cupboard frame housing the Spoon Key
      { id: 'cupboard_top', x: 1265, y: 325, w: 180, h: 28, kind: 'solid' },
      { id: 'cupboard_back', x: 1345, y: 420, w: 24, h: 175, kind: 'solid' },
      // Gap with giant bouncy Jell-O pad
      { id: 'k_jelly_pad', x: 1650, y: 650, w: 140, h: 42, kind: 'bouncy', bounceFactor: 1.5, label: 'BERRY JELL-O' },
      // Giant Stove & Dining Counter
      { id: 'k_stove', x: 2280, y: 575, w: 860, h: 80, kind: 'solid' },
      // Pantry door
      {
        id: 'door_3',
        doorId: 'door_3',
        x: 2440,
        y: 470,
        w: 36,
        h: 135,
        kind: 'door',
        openOffsetY: -130,
      },
      { id: 'door_frame_3', x: 2440, y: 335, w: 56, h: 135, kind: 'solid' },
    ],
    props: [
      {
        id: 'jelly_cube',
        kind: 'jelly',
        x: 340,
        y: 710,
        w: 66,
        h: 54,
        shape: 'rect',
        density: 0.0016,
        restitution: 0.92,
        grabbable: true,
      },
      {
        id: 'cupboard_door_1',
        kind: 'cupboard_door',
        x: 1185,
        y: 435,
        w: 28,
        h: 155,
        shape: 'rect',
        density: 0.0025,
        grabbable: true,
      },
      {
        id: 'spoon_key_1',
        kind: 'spoon_key',
        x: 1265,
        y: 475,
        w: 64,
        h: 26,
        shape: 'rect',
        density: 0.0018,
        grabbable: true,
        isKeyItem: true,
      },
      {
        id: 'cheese_wheel',
        kind: 'cheese',
        x: 1460,
        y: 470,
        w: 58,
        h: 58,
        shape: 'circle',
        density: 0.0025,
        restitution: 0.4,
        grabbable: true,
      },
      // Rolling meatball spawner!
      {
        id: 'meatball_1',
        kind: 'meatball',
        x: 2380,
        y: 470,
        w: 56,
        h: 56,
        shape: 'circle',
        density: 0.003,
        restitution: 0.55,
        grabbable: true,
        spawnerLoop: true,
        spawnIntervalMs: 5500,
        initialVx: -5.2,
      },
    ],
    ropes: [],
    switches: [
      {
        id: 'stove_plate',
        kind: 'socket',
        x: 2150,
        y: 526,
        w: 110,
        h: 20,
        targetDoorId: 'door_3',
        requiresPropKind: 'spoon_key',
        label: 'PLACE SPOON KEY',
      },
    ],
    collectibles: [
      { id: 'c3_1', x: 640, y: 440, kind: 'star' },
      { id: 'c3_2', x: 1260, y: 280, kind: 'star' },
      { id: 'c3_3', x: 1960, y: 410, kind: 'gear' },
    ],
    hazards: [],
    checkpoints: [
      { id: 'cp3_1', x: 770, y: 475 },
      { id: 'cp3_2', x: 1940, y: 495 },
    ],
    tutorialHints: [
      {
        x: 1180,
        y: 260,
        title: 'OPEN THE CUPBOARD',
        body: 'Pull open the Cupboard Door to grab the Giant Spoon Key!',
        forRole: 'arms',
      },
    ],
  },

  // =========================================================================
  // LEVEL 4: THE CRAZY FACTORY
  // =========================================================================
  {
    id: 'level-4-factory',
    index: 3,
    name: 'The Crazy Factory',
    subtitle: 'Reverse conveyors, dodge moving gears, and catch the Power Core!',
    objectiveText: 'Flip the Lever to reverse the belt, ride the lifts, and slot a Power Core into the Exit Socket!',
    theme: 'factory',
    width: 2850,
    height: 950,
    pitY: 980,
    spawn: { x: 140, y: 600 },
    exit: { x: 2660, y: 470, w: 85, h: 115, requiresDoorId: 'door_4' },
    parTimeSec: 95,
    platforms: [
      { id: 'wall_l4', x: 20, y: 460, w: 40, h: 950, kind: 'solid' },
      { id: 'wall_r4', x: 2830, y: 460, w: 40, h: 950, kind: 'solid' },
      // Entry bay
      { id: 'f_start', x: 240, y: 720, w: 460, h: 90, kind: 'solid' },
      // Conveyor 1 (starts pushing backward -1, lever flips it!)
      { id: 'conv_1', x: 690, y: 700, w: 380, h: 36, kind: 'conveyor', conveyorSpeed: -2.9, label: 'CONVEYOR' },
      // Vertical moving lift
      { id: 'lift_1', x: 1020, y: 610, w: 160, h: 28, kind: 'moving', moveAxis: 'y', moveRange: 130, moveSpeed: 1.4 },
      // Horizontal moving bridge
      { id: 'slider_1', x: 1340, y: 480, w: 170, h: 28, kind: 'moving', moveAxis: 'x', moveRange: 120, moveSpeed: 1.5 },
      // Assembly platform + Conveyor 2 feeding power cores toward scrap chute
      { id: 'f_mid', x: 1740, y: 580, w: 380, h: 60, kind: 'solid' },
      { id: 'conv_2', x: 1760, y: 536, w: 320, h: 26, kind: 'conveyor', conveyorSpeed: 2.3, label: 'CORE BELT' },
      // Delivery bounce pad
      { id: 'f_bounce', x: 2045, y: 640, w: 150, h: 34, kind: 'bouncy', bounceFactor: 1.5, label: 'STEAM BOUNCE' },
      // Final factory deck
      { id: 'f_end', x: 2460, y: 585, w: 700, h: 85, kind: 'solid' },
      // Factory Door
      {
        id: 'door_4',
        doorId: 'door_4',
        x: 2530,
        y: 475,
        w: 36,
        h: 135,
        kind: 'door',
        openOffsetY: -130,
      },
      { id: 'door_frame_4', x: 2530, y: 340, w: 56, h: 135, kind: 'solid' },
    ],
    props: [
      {
        id: 'power_core_1',
        kind: 'power_core',
        x: 1610,
        y: 440,
        w: 44,
        h: 44,
        shape: 'circle',
        density: 0.0022,
        restitution: 0.35,
        grabbable: true,
        isKeyItem: true,
        spawnerLoop: true,
        spawnIntervalMs: 7000,
        initialVx: 0.6,
      },
      {
        id: 'crate_f_1',
        kind: 'crate',
        x: 340,
        y: 620,
        w: 54,
        h: 54,
        shape: 'rect',
        density: 0.002,
        grabbable: true,
      },
    ],
    ropes: [],
    switches: [
      {
        id: 'lever_conv_1',
        kind: 'lever',
        x: 390,
        y: 643,
        w: 44,
        h: 64,
        toggleConveyorIds: ['conv_1'],
        label: 'REVERSE BELT',
      },
      {
        id: 'socket_factory',
        kind: 'socket',
        x: 2320,
        y: 534,
        w: 100,
        h: 20,
        targetDoorId: 'door_4',
        requiresPropKind: 'power_core',
        label: 'INSERT POWER CORE',
      },
    ],
    collectibles: [
      { id: 'c4_1', x: 690, y: 580, kind: 'star' },
      { id: 'c4_2', x: 1340, y: 380, kind: 'star' },
      { id: 'c4_3', x: 2040, y: 470, kind: 'gear' },
    ],
    hazards: [
      { id: 'haz_chute', x: 1900, y: 845, w: 140, h: 50, kind: 'scrap_chute' },
    ],
    checkpoints: [
      { id: 'cp4_1', x: 890, y: 625 },
      { id: 'cp4_2', x: 1620, y: 505 },
    ],
    tutorialHints: [
      {
        x: 410,
        y: 500,
        title: 'FACTORY SWITCH',
        body: 'Flip the Lever to reverse the Conveyor Belt!',
        forRole: 'arms',
      },
      {
        x: 1750,
        y: 370,
        title: 'CATCH THE CORE!',
        body: 'Snatch a glowing Power Core off the belt and slot it at the end!',
      },
    ],
  },

  // =========================================================================
  // LEVEL 5: THE ESCAPE
  // =========================================================================
  {
    id: 'level-5-escape',
    index: 4,
    name: 'The Escape',
    subtitle: 'Everything at once! Survive the Arcane Tower & board the Airship!',
    objectiveText: 'Ride the Turbo Spring, swing the Arcane Rope, grab the Master Core, and lock the Airship Gate!',
    theme: 'tower',
    width: 3150,
    height: 1000,
    pitY: 1030,
    spawn: { x: 140, y: 660 },
    exit: { x: 2980, y: 455, w: 95, h: 125, requiresDoorId: 'door_5' },
    parTimeSec: 115,
    platforms: [
      { id: 'wall_l5', x: 20, y: 490, w: 40, h: 1000, kind: 'solid' },
      { id: 'wall_r5', x: 3130, y: 490, w: 40, h: 1000, kind: 'solid' },
      // Launchpad conveyor + bouncy pad
      { id: 'e_start', x: 250, y: 780, w: 440, h: 90, kind: 'solid' },
      { id: 'e_conv_1', x: 400, y: 722, w: 220, h: 24, kind: 'conveyor', conveyorSpeed: 2.8 },
      { id: 'e_bounce_1', x: 610, y: 745, w: 120, h: 34, kind: 'bouncy', bounceFactor: 1.65, label: 'TURBO SPRING' },
      // High tower catwalk
      { id: 'e_catwalk', x: 900, y: 540, w: 360, h: 48, kind: 'solid' },
      // Seesaw over chasm
      { id: 'e_seesaw', x: 1570, y: 580, w: 260, h: 24, kind: 'seesaw' },
      // Safety lower ledge under rope
      { id: 'e_safety', x: 1260, y: 790, w: 190, h: 36, kind: 'bouncy', bounceFactor: 1.55, label: 'ARCANE NET' },
      // Moving carriage
      { id: 'e_mover', x: 1910, y: 520, w: 170, h: 28, kind: 'moving', moveAxis: 'x', moveRange: 130, moveSpeed: 1.75 },
      // Core Pedestal deck
      { id: 'e_pedestal', x: 2300, y: 560, w: 420, h: 64, kind: 'solid' },
      // Wobbly escape bridge
      { id: 'e_plank_1', x: 2595, y: 545, w: 125, h: 24, kind: 'bridge_plank' },
      // Airship dock
      { id: 'e_airship', x: 2890, y: 575, w: 440, h: 90, kind: 'solid' },
      // Final Airship Gate
      {
        id: 'door_5',
        doorId: 'door_5',
        x: 2855,
        y: 465,
        w: 36,
        h: 135,
        kind: 'door',
        openOffsetY: -130,
      },
      { id: 'door_frame_5', x: 2855, y: 330, w: 56, h: 135, kind: 'solid' },
    ],
    props: [
      {
        id: 'master_core',
        kind: 'power_core',
        x: 2230,
        y: 470,
        w: 48,
        h: 48,
        shape: 'circle',
        density: 0.0024,
        restitution: 0.35,
        grabbable: true,
        isKeyItem: true,
      },
      {
        id: 'escape_cheese',
        kind: 'meatball',
        x: 2460,
        y: 450,
        w: 50,
        h: 50,
        shape: 'circle',
        density: 0.0028,
        restitution: 0.65,
        grabbable: true,
        spawnerLoop: true,
        spawnIntervalMs: 6500,
        initialVx: -4.2,
      },
    ],
    ropes: [
      { id: 'rope_escape', anchorX: 1250, anchorY: 205, segments: 7, segmentLength: 36 },
    ],
    switches: [
      {
        id: 'socket_escape',
        kind: 'socket',
        x: 2745,
        y: 522,
        w: 96,
        h: 20,
        targetDoorId: 'door_5',
        requiresPropKind: 'power_core',
        label: 'AIRSHIP LOCK',
      },
    ],
    collectibles: [
      { id: 'c5_1', x: 610, y: 540, kind: 'star' },
      { id: 'c5_2', x: 1250, y: 420, kind: 'star' },
      { id: 'c5_3', x: 2300, y: 420, kind: 'gear' },
    ],
    hazards: [
      { id: 'haz_lava_5', x: 1580, y: 950, w: 720, h: 60, kind: 'lava' },
    ],
    checkpoints: [
      { id: 'cp5_1', x: 860, y: 475 },
      { id: 'cp5_2', x: 2180, y: 490 },
    ],
  },
];

// ===========================================================================
// CHAOS CHALLENGE VARIANTS
// =========================================================================
export const CHAOS_LEVELS: LevelDef[] = [
  // Variant 0: Fragile Vase Express
  {
    id: 'chaos-vase',
    index: 0,
    name: 'Chaos: Fragile Vase Express',
    subtitle: 'Carry the Enchanted Vase across bouncy pads without shattering it!',
    theme: 'chaos',
    width: 2100,
    height: 820,
    pitY: 880,
    spawn: { x: 160, y: 580 },
    exit: { x: 1920, y: 520, w: 85, h: 115, requiresDoorId: 'door_chaos_0' },
    parTimeSec: 40,
    timeLimitSec: 65,
    platforms: [
      { id: 'c0_l', x: 20, y: 410, w: 40, h: 820, kind: 'solid' },
      { id: 'c0_r', x: 2080, y: 410, w: 40, h: 820, kind: 'solid' },
      { id: 'c0_start', x: 300, y: 690, w: 540, h: 90, kind: 'solid' },
      { id: 'c0_bounce', x: 750, y: 710, w: 140, h: 32, kind: 'bouncy', bounceFactor: 1.4, label: 'CAREFUL!' },
      { id: 'c0_mid', x: 1090, y: 610, w: 320, h: 48, kind: 'seesaw' },
      { id: 'c0_end', x: 1720, y: 640, w: 720, h: 90, kind: 'solid' },
      { id: 'door_chaos_0', doorId: 'door_chaos_0', x: 1790, y: 530, w: 36, h: 135, kind: 'door', openOffsetY: -130 },
      { id: 'door_frame_c0', x: 1790, y: 395, w: 56, h: 135, kind: 'solid' },
    ],
    props: [
      {
        id: 'enchanted_vase',
        kind: 'vase',
        x: 340,
        y: 595,
        w: 42,
        h: 54,
        shape: 'rect',
        density: 0.0015,
        restitution: 0.1,
        grabbable: true,
        fragile: true,
        isKeyItem: true,
      },
    ],
    ropes: [],
    switches: [
      {
        id: 'socket_vase',
        kind: 'socket',
        x: 1620,
        y: 586,
        w: 110,
        h: 20,
        targetDoorId: 'door_chaos_0',
        requiresPropKind: 'vase',
        label: 'SET VASE GENTLY',
      },
    ],
    collectibles: [
      { id: 'cc0_1', x: 750, y: 500, kind: 'star' },
      { id: 'cc0_2', x: 1090, y: 470, kind: 'star' },
    ],
    hazards: [],
  },

  // Variant 1: Heavy Anvil Haul
  {
    id: 'chaos-anvil',
    index: 1,
    name: 'Chaos: Heavy Anvil Haul',
    subtitle: 'Drag the absurdly heavy Brass Anvil onto the goal plate before time expires!',
    theme: 'chaos',
    width: 2100,
    height: 820,
    pitY: 880,
    spawn: { x: 160, y: 580 },
    exit: { x: 1920, y: 570, w: 85, h: 115, requiresDoorId: 'door_chaos_1' },
    parTimeSec: 40,
    timeLimitSec: 60,
    platforms: [
      { id: 'c1_l', x: 20, y: 410, w: 40, h: 820, kind: 'solid' },
      { id: 'c1_r', x: 2080, y: 410, w: 40, h: 820, kind: 'solid' },
      { id: 'c1_floor', x: 1050, y: 690, w: 2060, h: 90, kind: 'solid' },
      { id: 'c1_conv', x: 960, y: 636, w: 380, h: 24, kind: 'conveyor', conveyorSpeed: -2.0, label: 'OPPOSING BELT' },
      { id: 'door_chaos_1', doorId: 'door_chaos_1', x: 1790, y: 580, w: 36, h: 135, kind: 'door', openOffsetY: -130 },
      { id: 'door_frame_c1', x: 1790, y: 445, w: 56, h: 135, kind: 'solid' },
    ],
    props: [
      {
        id: 'giant_anvil',
        kind: 'anvil',
        x: 370,
        y: 590,
        w: 68,
        h: 52,
        shape: 'rect',
        density: 0.0065,
        friction: 0.75,
        grabbable: true,
        isKeyItem: true,
      },
    ],
    ropes: [],
    switches: [
      {
        id: 'plate_anvil',
        kind: 'pressure_plate',
        x: 1610,
        y: 638,
        w: 120,
        h: 20,
        targetDoorId: 'door_chaos_1',
        requiresPropKind: 'anvil',
        label: 'HEAVY ANVIL PAD',
      },
    ],
    collectibles: [
      { id: 'cc1_1', x: 960, y: 520, kind: 'star' },
      { id: 'cc1_2', x: 1400, y: 560, kind: 'gear' },
    ],
    hazards: [],
  },

  // Variant 2: Tightrope Dash
  {
    id: 'chaos-tightrope',
    index: 2,
    name: 'Chaos: Tightrope Dash',
    subtitle: 'Cross swinging ropes & wobbly planks in under 45 seconds!',
    theme: 'chaos',
    width: 2250,
    height: 860,
    pitY: 900,
    spawn: { x: 140, y: 500 },
    exit: { x: 2070, y: 495, w: 85, h: 115 },
    parTimeSec: 32,
    timeLimitSec: 48,
    platforms: [
      { id: 'c2_l', x: 20, y: 430, w: 40, h: 860, kind: 'solid' },
      { id: 'c2_r', x: 2230, y: 430, w: 40, h: 860, kind: 'solid' },
      { id: 'c2_start', x: 220, y: 620, w: 380, h: 100, kind: 'solid' },
      { id: 'c2_p1', x: 560, y: 590, w: 130, h: 24, kind: 'bridge_plank' },
      { id: 'c2_p2', x: 740, y: 580, w: 130, h: 24, kind: 'bridge_plank' },
      { id: 'c2_mid', x: 980, y: 610, w: 220, h: 55, kind: 'solid' },
      { id: 'c2_net', x: 1440, y: 745, w: 220, h: 36, kind: 'bouncy', bounceFactor: 1.55, label: 'SAVE PAD' },
      { id: 'c2_end', x: 1960, y: 615, w: 540, h: 100, kind: 'solid' },
    ],
    props: [],
    ropes: [
      { id: 'rope_chaos_1', anchorX: 1310, anchorY: 200, segments: 7, segmentLength: 36 },
      { id: 'rope_chaos_2', anchorX: 1550, anchorY: 200, segments: 7, segmentLength: 36 },
    ],
    switches: [],
    collectibles: [
      { id: 'cc2_1', x: 650, y: 490, kind: 'star' },
      { id: 'cc2_2', x: 1430, y: 400, kind: 'star' },
    ],
    hazards: [],
  },
];

// ===========================================================================
// ENDLESS DISASTER ARENA
// ===========================================================================
export const ENDLESS_LEVEL: LevelDef = {
  id: 'endless-disaster',
  index: 0,
  name: 'Endless Disaster Arena',
  subtitle: 'Survive rising chaos, falling food, reversing belts & grab stars!',
  theme: 'endless',
  width: 1700,
  height: 860,
  pitY: 900,
  spawn: { x: 850, y: 540 },
  // Exit isn't used in endless mode (placed out of reach)
  exit: { x: -500, y: -500, w: 40, h: 40 },
  parTimeSec: 120,
  platforms: [
    { id: 'end_l', x: 20, y: 430, w: 40, h: 860, kind: 'solid' },
    { id: 'end_r', x: 1680, y: 430, w: 40, h: 860, kind: 'solid' },
    // Left & right safe platforms + middle conveyor arena
    { id: 'end_plat_l', x: 290, y: 690, w: 340, h: 70, kind: 'solid' },
    { id: 'end_conv', x: 850, y: 700, w: 620, h: 36, kind: 'conveyor', conveyorSpeed: 2.0, label: 'CHAOS BELT' },
    { id: 'end_plat_r', x: 1410, y: 690, w: 340, h: 70, kind: 'solid' },
    // Elevated perches
    { id: 'end_high_l', x: 430, y: 510, w: 200, h: 26, kind: 'bridge_plank' },
    { id: 'end_high_r', x: 1270, y: 510, w: 200, h: 26, kind: 'bridge_plank' },
    { id: 'end_bounce_mid', x: 850, y: 540, w: 160, h: 28, kind: 'bouncy', bounceFactor: 1.4, label: 'BOING' },
  ],
  props: [
    {
      id: 'end_crate',
      kind: 'crate',
      x: 520,
      y: 590,
      w: 54,
      h: 54,
      shape: 'rect',
      density: 0.002,
      grabbable: true,
    },
    {
      id: 'end_jelly',
      kind: 'jelly',
      x: 1180,
      y: 590,
      w: 58,
      h: 48,
      shape: 'rect',
      density: 0.0015,
      restitution: 0.9,
      grabbable: true,
    },
  ],
  ropes: [
    { id: 'end_rope', anchorX: 850, anchorY: 160, segments: 6, segmentLength: 35 },
  ],
  switches: [
    {
      id: 'end_lever',
      kind: 'lever',
      x: 240,
      y: 625,
      w: 44,
      h: 64,
      toggleConveyorIds: ['end_conv'],
      label: 'FLIP BELT',
    },
  ],
  collectibles: [
    { id: 'ec_1', x: 430, y: 440, kind: 'star' },
    { id: 'ec_2', x: 1270, y: 440, kind: 'star' },
    { id: 'ec_3', x: 850, y: 380, kind: 'gear' },
  ],
  hazards: [],
};
