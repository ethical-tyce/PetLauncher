export type PetState =
  | "idle"
  | "running-right"
  | "running-left"
  | "waving"
  | "jumping"
  | "failed"
  | "waiting"
  | "running"
  | "review";

export type ActivityPreset = "calm" | "balanced" | "playful" | "focus";
export type FocusFrequency = "frequent" | "balanced" | "rare";

export type PetConfig = {
  petId: string;
  scale: number;
  activityPreset: ActivityPreset;
  alwaysOnTop: boolean;
  launchAtStartup: boolean;
  doNotDistract: boolean;
  focusSessionUntil: number | null;
};

export type PetDefinition = {
  id: string;
  name: string;
  description: string;
  sprite: string;
};

export type PresetBehavior = {
  label: string;
  description: string;
  chaseChance: number;
  idleSpeed: number;
  workDelays: [number, number];
  microReactionDelays: [number, number];
  studyChance: number;
  studyDuration: [number, number];
};

export const PETS: PetDefinition[] = [
  {
    id: "codex-original",
    name: "Codex Original",
    description: "The original Codex desk companion.",
    sprite: "/pets/codex-original/spritesheet.webp",
  },
];

export const STATES: Record<PetState, { row: number; frames: number; speed: number }> = {
  idle: { row: 0, frames: 6, speed: 450 },
  "running-right": { row: 1, frames: 8, speed: 90 },
  "running-left": { row: 2, frames: 8, speed: 90 },
  waving: { row: 3, frames: 4, speed: 170 },
  jumping: { row: 4, frames: 5, speed: 125 },
  failed: { row: 5, frames: 8, speed: 150 },
  waiting: { row: 6, frames: 6, speed: 180 },
  running: { row: 7, frames: 6, speed: 145 },
  review: { row: 8, frames: 6, speed: 190 },
};

export const ACTIVITY_PRESETS: Record<ActivityPreset, PresetBehavior> = {
  calm: {
    label: "Calm",
    description: "Mostly quiet. Rare chases, slower idle, and fewer jump-only breaks.",
    chaseChance: 0.2,
    idleSpeed: 650,
    workDelays: [70_000, 130_000],
    microReactionDelays: [32_000, 60_000],
    studyChance: 0.7,
    studyDuration: [5 * 60_000, 6 * 60_000],
  },
  balanced: {
    label: "Balanced",
    description: "The normal Codex pet rhythm.",
    chaseChance: 0.35,
    idleSpeed: 540,
    workDelays: [28_000, 55_000],
    microReactionDelays: [18_000, 32_000],
    studyChance: 0.5,
    studyDuration: [5 * 60_000, 6 * 60_000],
  },
  playful: {
    label: "Playful",
    description: "More reactions, more jumps, and a higher chance to follow you.",
    chaseChance: 0.5,
    idleSpeed: 460,
    workDelays: [19_000, 24_000],
    microReactionDelays: [12_000, 18_000],
    studyChance: 0.2,
    studyDuration: [30_000, 30_000],
  },
  focus: {
    label: "Focus",
    description: "Low distraction. Slower idle, rare chases, and more studying.",
    chaseChance: 0.12,
    idleSpeed: 720,
    workDelays: [90_000, 150_000],
    microReactionDelays: [45_000, 90_000],
    studyChance: 0.85,
    studyDuration: [5 * 60_000, 6 * 60_000],
  },
};

const LEGACY_WORK_PRESETS: Record<FocusFrequency, ActivityPreset> = {
  frequent: "playful",
  balanced: "balanced",
  rare: "calm",
};

export const DEFAULT_CONFIG: PetConfig = {
  petId: "codex-original",
  scale: 1,
  activityPreset: "balanced",
  alwaysOnTop: true,
  launchAtStartup: false,
  doNotDistract: false,
  focusSessionUntil: null,
};

export const FOCUS_SESSION_MS = 25 * 60_000;

const STORAGE_KEY = "pet-launcher:config";
const ACTIVITY_PRESET_IDS = new Set<ActivityPreset>(["calm", "balanced", "playful", "focus"]);

export function normalizeConfig(value: Partial<PetConfig> & { focusFrequency?: FocusFrequency } = {}): PetConfig {
  const config = { ...DEFAULT_CONFIG, ...value };
  const petId = PETS.some(({ id }) => id === config.petId) ? config.petId : DEFAULT_CONFIG.petId;
  const legacyPreset = value.focusFrequency ? LEGACY_WORK_PRESETS[value.focusFrequency] : undefined;
  const activityPreset = ACTIVITY_PRESET_IDS.has(config.activityPreset)
    ? config.activityPreset
    : legacyPreset ?? DEFAULT_CONFIG.activityPreset;
  const focusSessionUntil = typeof config.focusSessionUntil === "number" && config.focusSessionUntil > Date.now()
    ? config.focusSessionUntil
    : null;

  return {
    ...config,
    petId,
    activityPreset,
    scale: Math.min(1.6, Math.max(0.3, Number(config.scale) || DEFAULT_CONFIG.scale)),
    alwaysOnTop: Boolean(config.alwaysOnTop),
    launchAtStartup: Boolean(config.launchAtStartup),
    doNotDistract: Boolean(config.doNotDistract),
    focusSessionUntil,
  };
}

export function readConfig(): PetConfig {
  try {
    return normalizeConfig(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"));
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function writeConfig(config: PetConfig) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeConfig(config)));
}

export function getPet(id: string) {
  return PETS.find((pet) => pet.id === id) ?? PETS[0];
}