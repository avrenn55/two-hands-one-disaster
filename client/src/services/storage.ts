import { CosmeticId } from '@two-hands/shared';

export interface PlayerPrefs {
  playerName: string;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  equippedCosmetics: CosmeticId[];
  bestScores: Record<string, number>;
  bestStars: Record<string, number>;
  bestEndlessScore: number;
}

const STORAGE_KEY = 'two_hands_one_disaster_prefs_v1';

const DEFAULT_PREFS: PlayerPrefs = {
  playerName: '',
  musicVolume: 0.45,
  sfxVolume: 0.75,
  muted: false,
  equippedCosmetics: [],
  bestScores: {},
  bestStars: {},
  bestEndlessScore: 0,
};

export function loadPrefs(): PlayerPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<PlayerPrefs>;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      bestScores: parsed.bestScores ?? {},
      bestStars: parsed.bestStars ?? {},
      equippedCosmetics: Array.isArray(parsed.equippedCosmetics) ? parsed.equippedCosmetics : [],
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs: PlayerPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage restrictions
  }
}
