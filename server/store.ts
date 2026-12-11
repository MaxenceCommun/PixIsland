import fs from 'node:fs';
import path from 'node:path';
import { createCreatureInstance } from '../shared/battleEngine.js';
import type { AvatarConfig, LeaderboardEntry, PlayerProfile } from '../shared/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const DATA_FILE = path.join(DATA_DIR, 'players.json');

export class PlayerStore {
  private players = new Map<string, PlayerProfile>();
  private saveTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(DATA_FILE)) return;
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, PlayerProfile>;
      for (const [id, profile] of Object.entries(parsed)) {
        this.players.set(id, profile);
      }
      console.log(`[Store] ${this.players.size} profil(s) chargé(s).`);
    } catch (err) {
      console.error('[Store] Impossible de charger players.json:', err);
    }
  }

  public scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveSync();
    }, 300);
  }

  public saveSync(): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const obj: Record<string, PlayerProfile> = {};
      for (const [id, p] of this.players.entries()) {
        obj[id] = p;
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(obj, null, 2), 'utf-8');
    } catch (err) {
      console.error('[Store] Erreur sauvegarde:', err);
    }
  }

  public get(id: string): PlayerProfile | undefined {
    return this.players.get(id);
  }

  public getAll(): PlayerProfile[] {
    return Array.from(this.players.values());
  }

  public createPlayer(
    id: string,
    name: string,
    avatar: AvatarConfig,
    starterSpeciesId: string
  ): PlayerProfile {
    const validStarter = ['moussilin', 'gouttely', 'flammiche'].includes(starterSpeciesId)
      ? starterSpeciesId
      : 'moussilin';
    const starter = createCreatureInstance(validStarter, 5);

    const profile: PlayerProfile = {
      id,
      name: name.trim().slice(0, 18) || 'Voyageur',
      avatar,
      coins: 120,
      materials: 4,
      seeds: 5,
      pvpWins: 0,
      pvpLosses: 0,
      pvpRating: 1000,
      creatures: [starter],
      teamIds: [starter.uid],
      furnitureInventory: {
        coussin_pix: 1,
        lanterne_luciole: 1,
      },
      placedFurniture: [
        { uid: `f_init_1`, furnitureId: 'tapis_mousse', x: 9, y: 6 },
        { uid: `f_init_2`, furnitureId: 'parterre_tulipes', x: 8, y: 11 },
      ],
      houseLikes: 0,
      likedHouseIds: [],
      lastHarvestAt: Date.now() - 25_000,
      quests: {
        captures: 0,
        battlesWon: 0,
        fishCaught: 0,
        claimedIds: [],
      },
    };

    this.players.set(id, profile);
    this.scheduleSave();
    return profile;
  }

  public getLeaderboard(): LeaderboardEntry[] {
    return this.getAll()
      .map((p) => ({
        id: p.id,
        name: p.name,
        pvpRating: p.pvpRating,
        pvpWins: p.pvpWins,
        creaturesCount: new Set(p.creatures.map((c) => c.speciesId)).size,
        houseLikes: p.houseLikes,
      }))
      .sort((a, b) => b.pvpRating - a.pvpRating || b.pvpWins - a.pvpWins)
      .slice(0, 20);
  }
}
