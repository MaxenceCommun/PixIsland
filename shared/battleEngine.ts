import {
  CREATURE_SPECIES,
  FURNITURE_CATALOG,
  MOVES,
  RARE_HABITAT_SPECIES,
  getTypeMultiplier,
} from './gameData.js';
import type {
  BattleFighter,
  CreatureInstance,
  FurnitureTheme,
  HouseStats,
  MoveDef,
  PlacedFurniture,
} from './types.js';

export function computeMaxHp(speciesId: string, level: number, happiness = 50): number {
  const sp = CREATURE_SPECIES[speciesId];
  const bonus = happiness >= 80 ? 1.08 : 1;
  return Math.round(((sp.baseHp * 2.2 * level) / 30 + level * 2 + 38) * bonus);
}

export function computeStat(base: number, level: number, happiness = 50): number {
  const bonus = happiness >= 80 ? 1.08 : 1;
  return Math.round(((base * 1.6 * level) / 35 + 10) * bonus);
}

export function createCreatureInstance(
  speciesId: string,
  level = 5,
  uid = `pix_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
): CreatureInstance {
  const maxHp = computeMaxHp(speciesId, level, 60);
  return {
    uid,
    speciesId,
    level,
    xp: 0,
    hp: maxHp,
    maxHp,
    happiness: 60,
  };
}

export function xpNeededForNextLevel(level: number): number {
  return 40 + level * 20;
}

export function canEvolveCreature(creature: CreatureInstance): string | null {
  const sp = CREATURE_SPECIES[creature.speciesId];
  if (!sp?.evolvesTo) return null;
  const lvlReq = sp.evolveLevel ?? 10;
  const happyLvlReq = sp.evolveHappyLevel ?? 8;
  if (creature.level >= lvlReq || (creature.level >= happyLvlReq && creature.happiness >= 85)) {
    return sp.evolvesTo;
  }
  return null;
}

export function grantXp(creature: CreatureInstance, amount: number): { leveledUp: boolean } {
  creature.xp += amount;
  let leveledUp = false;
  while (creature.level < 30 && creature.xp >= xpNeededForNextLevel(creature.level)) {
    creature.xp -= xpNeededForNextLevel(creature.level);
    creature.level += 1;
    const newMax = computeMaxHp(creature.speciesId, creature.level, creature.happiness);
    creature.hp = Math.min(newMax, creature.hp + (newMax - creature.maxHp) + 4);
    creature.maxHp = newMax;
    leveledUp = true;
  }
  return { leveledUp };
}

export function toBattleFighter(c: CreatureInstance, fullHeal = false): BattleFighter {
  const sp = CREATURE_SPECIES[c.speciesId];
  const maxHp = computeMaxHp(c.speciesId, c.level, c.happiness);
  const moves: MoveDef[] = sp.moves.map((id) => MOVES[id]).filter(Boolean);
  return {
    uid: c.uid,
    speciesId: c.speciesId,
    name: sp.name,
    type: sp.type,
    level: c.level,
    hp: fullHeal ? maxHp : Math.max(0, Math.min(c.hp, maxHp)),
    maxHp,
    atk: computeStat(sp.baseAtk, c.level, c.happiness),
    def: computeStat(sp.baseDef, c.level, c.happiness),
    spd: computeStat(sp.baseSpd, c.level, c.happiness),
    atkStage: 0,
    defStage: 0,
    happiness: c.happiness,
    moves,
  };
}

function stageMultiplier(stage: number): number {
  const clamped = Math.max(-3, Math.min(3, stage));
  return clamped >= 0 ? 1 + clamped * 0.25 : 1 / (1 + Math.abs(clamped) * 0.25);
}

export function resolveMove(
  attacker: BattleFighter,
  defender: BattleFighter,
  move: MoveDef
): { log: string; damage: number; healed: number; effectiveness: number } {
  if (move.category === 'heal') {
    const heal = Math.round((attacker.maxHp * move.power) / 100);
    const prev = attacker.hp;
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
    const actual = attacker.hp - prev;
    return {
      log: `${attacker.name} utilise ${move.name} et récupère +${actual} PV !`,
      damage: 0,
      healed: actual,
      effectiveness: 1,
    };
  }

  if (move.category === 'buff_atk') {
    attacker.atkStage = Math.min(3, attacker.atkStage + 1);
    return {
      log: `${attacker.name} utilise ${move.name} ! Son Attaque augmente.`,
      damage: 0,
      healed: 0,
      effectiveness: 1,
    };
  }

  if (move.category === 'buff_def') {
    attacker.defStage = Math.min(3, attacker.defStage + 1);
    return {
      log: `${attacker.name} utilise ${move.name} ! Sa Défense augmente.`,
      damage: 0,
      healed: 0,
      effectiveness: 1,
    };
  }

  // Attack move
  if (Math.random() * 100 > move.accuracy) {
    return {
      log: `${attacker.name} tente ${move.name}, mais rate sa cible !`,
      damage: 0,
      healed: 0,
      effectiveness: 1,
    };
  }

  const atk = attacker.atk * stageMultiplier(attacker.atkStage);
  const def = Math.max(1, defender.def * stageMultiplier(defender.defStage));
  const stab = attacker.type === move.type ? 1.2 : 1;
  const eff = getTypeMultiplier(move.type, defender.type);
  const crit = Math.random() < 0.07 ? 1.35 : 1;
  const variance = 0.9 + Math.random() * 0.18;

  const raw = ((2 * attacker.level) / 5 + 3) * move.power * (atk / def) * 0.1;
  const damage = Math.max(4, Math.round(raw * stab * eff * crit * variance));
  defender.hp = Math.max(0, defender.hp - damage);

  let note = '';
  if (eff > 1) note = ' C’est super efficace !';
  else if (eff < 1) note = ' Ce n’est pas très efficace...';
  if (crit > 1) note += ' Coup critique !';

  return {
    log: `${attacker.name} lance ${move.name} (-${damage} PV).${note}`,
    damage,
    healed: 0,
    effectiveness: eff,
  };
}

export function computeCaptureChance(target: BattleFighter): number {
  const hpRatio = target.hp / Math.max(1, target.maxHp);
  const base = 0.32 + (1 - hpRatio) * 0.55;
  return Math.max(0.2, Math.min(0.92, base));
}

export function computeHouseStats(
  placedFurniture: PlacedFurniture[],
  creatures: CreatureInstance[],
  lastHarvestAt: number,
  now = Date.now()
): HouseStats {
  const themes: Record<FurnitureTheme, number> = {
    cozy: 0,
    jardin: 0,
    lumiere: 0,
    trophees: 0,
  };
  let comfort = 0;

  for (const item of placedFurniture) {
    const def = FURNITURE_CATALOG[item.furnitureId];
    if (!def) continue;
    comfort += def.comfort;
    themes[def.theme] += def.themeValue;
  }

  // Check if a rare species is attracted (and not already owned)
  const ownedSpecies = new Set(creatures.map((c) => c.speciesId));
  let availableRareSpeciesId: string | null = null;
  for (const rareId of RARE_HABITAT_SPECIES) {
    if (ownedSpecies.has(rareId)) continue;
    const req = CREATURE_SPECIES[rareId]?.habitatRequirement;
    if (!req) continue;
    const okCozy = !req.cozy || themes.cozy >= req.cozy;
    const okJardin = !req.jardin || themes.jardin >= req.jardin;
    const okLumiere = !req.lumiere || themes.lumiere >= req.lumiere;
    if (okCozy && okJardin && okLumiere) {
      availableRareSpeciesId = rareId;
      break;
    }
  }

  // Passive cozy generation (every 20 seconds -> coins + materials)
  const elapsedSec = Math.max(0, (now - lastHarvestAt) / 1000);
  const ticks = Math.min(30, Math.floor(elapsedSec / 20));
  const avgHappiness =
    creatures.length > 0
      ? creatures.reduce((acc, c) => acc + c.happiness, 0) / creatures.length
      : 50;
  const coinPerTick = Math.max(2, Math.round(2 + comfort * 0.08 + avgHappiness * 0.04));
  const pendingCoins = ticks * coinPerTick;
  const pendingMaterials = Math.floor((ticks * (1 + comfort / 60)) / 3);

  return {
    comfort,
    themes,
    availableRareSpeciesId,
    pendingCoins,
    pendingMaterials,
  };
}
