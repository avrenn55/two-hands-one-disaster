import { CosmeticItem } from './types';

export const COSMETIC_CATALOG: CosmeticItem[] = [
  {
    id: 'starlight_hatpin',
    name: 'Starlight Hatpin',
    description: 'A glowing teal star pin on Milo’s signature top hat.',
    requiredStars: 2,
    forCharacter: 'milo',
  },
  {
    id: 'brass_goggles',
    name: 'Brass Inventor Goggles',
    description: 'Protective workshop goggles perched in Theo’s fluffy hair.',
    requiredStars: 4,
    forCharacter: 'theo',
  },
  {
    id: 'velvet_cape',
    name: 'Showtime Velvet Cape',
    description: 'A dramatic crimson-gold cape for chaotic stage stunts.',
    requiredStars: 6,
    forCharacter: 'both',
  },
  {
    id: 'golden_monocle',
    name: 'Golden Monocle',
    description: 'Look extra distinguished while tumbling off a bridge.',
    requiredStars: 9,
    forCharacter: 'both',
  },
  {
    id: 'clockwork_badge',
    name: 'Clockwork Gear Badge',
    description: 'Awarded to certified factory disaster survivors.',
    requiredStars: 12,
    forCharacter: 'theo',
  },
  {
    id: 'rainbow_gloves',
    name: 'Turbo Invention Gloves',
    description: 'Sparkling prismatic gauntlets for peak arm chaos.',
    requiredStars: 14,
    forCharacter: 'theo',
  },
];

export const CHAOS_VARIANTS = [
  {
    id: 0,
    name: 'Fragile Vase Express',
    description: 'Carry the delicate Enchanted Vase across bouncy pads to the pedestal without smashing it!',
    timeLimitSec: 60,
  },
  {
    id: 1,
    name: 'Heavy Anvil Haul',
    description: 'Push and pull the absurdly heavy Brass Anvil onto the pressure plate before time runs out!',
    timeLimitSec: 55,
  },
  {
    id: 2,
    name: 'Wobbly Tightrope Dash',
    description: 'Swing across ropes and unstable seesaws to reach the finish portal in 45 seconds!',
    timeLimitSec: 45,
  },
];
