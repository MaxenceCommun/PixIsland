import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { createCreatureInstance } from '../shared/battleEngine.js';
import type {
  AvatarConfig,
  GardenPlot,
  LeaderboardEntry,
  PlayerProfile,
} from '../shared/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const DATA_FILE = path.join(DATA_DIR, 'players.json');

interface StoredRecord {
  profile: PlayerProfile;
  passHash?: string;
}

export function makeDefaultGardenPlots(): GardenPlot[] {
  return [0, 1, 2, 3].map((index) => ({
    index,
    crop: null,
    plantedAt: 0,
    growDurationMs: 45_000,
    wateredBy: [],
  }));
}

function hashPasscode(salt: string, passcode: string): string {
  return crypto.createHash('sha256').update(`${salt}::${passcode}`).digest('hex');
}

export class PlayerStore {
  private records = new Map<string, StoredRecord>();
  private nameToId = new Map<string, string>();
  private pool: pg.Pool | null = null;
  private saveTimer: NodeJS.Timeout | null = null;
  private dirtyIds = new Set<string>();

  public async init(): Promise<void> {
    const dbUrl = process.env.DATABASE_URL;
    if (dbUrl) {
      try {
        const isLocal = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1');
        this.pool = new pg.Pool({
          connectionString: dbUrl,
          ssl: isLocal ? undefined : { rejectUnauthorized: false },
        });
        await this.pool.query(`
          CREATE TABLE IF NOT EXISTS pixisland_players (
            id TEXT PRIMARY KEY,
            name_lower TEXT,
            pass_hash TEXT,
            data JSONB NOT NULL,
            updated_at TIMESTAMPTZ DEFAULT NOW()
          );
        `);
        const res = await this.pool.query('SELECT id, pass_hash, data FROM pixisland_players');
        for (const row of res.rows) {
          const profile = row.data as PlayerProfile;
          this.ensureDefaults(profile);
          this.records.set(profile.id, { profile, passHash: row.pass_hash ?? undefined });
          if (row.pass_hash) {
            this.nameToId.set(profile.name.toLowerCase(), profile.id);
          }
        }
        console.log(`[Store/Postgres] ${this.records.size} profil(s) chargé(s) depuis PostgreSQL.`);
        return;
      } catch (err) {
        console.error('[Store/Postgres] Échec connexion PostgreSQL, repli sur JSON local:', err);
        this.pool = null;
      }
    }
    this.loadJson();
  }

  private ensureDefaults(p: PlayerProfile): void {
    if (!p.gardenPlots || p.gardenPlots.length !== 4) {
      p.gardenPlots = makeDefaultGardenPlots();
    }
    if (p.berriesHeal === undefined) p.berriesHeal = 2;
    if (p.berriesXp === undefined) p.berriesXp = 1;
    if (!p.quests) {
      p.quests = { captures: 0, battlesWon: 0, fishCaught: 0, claimedIds: [] };
    }
    if (!p.ownedHats) p.ownedHats = ['none'];
    if (!p.guestbook) p.guestbook = [];
  }

  private loadJson(): void {
    try {
      if (!fs.existsSync(DATA_FILE)) return;
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, PlayerProfile | StoredRecord>;
      for (const [id, entry] of Object.entries(parsed)) {
        const rec: StoredRecord =
          'profile' in entry && entry.profile ? entry : { profile: entry as PlayerProfile };
        this.ensureDefaults(rec.profile);
        this.records.set(id, rec);
        if (rec.passHash) {
          this.nameToId.set(rec.profile.name.toLowerCase(), rec.profile.id);
        }
      }
      console.log(`[Store/JSON] ${this.records.size} profil(s) chargé(s).`);
    } catch (err) {
      console.error('[Store/JSON] Impossible de charger players.json:', err);
    }
  }

  public scheduleSave(playerId?: string): void {
    if (playerId) this.dirtyIds.add(playerId);
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flush();
    }, 300);
  }

  private async flush(): Promise<void> {
    if (this.pool) {
      const ids = this.dirtyIds.size > 0 ? Array.from(this.dirtyIds) : Array.from(this.records.keys());
      this.dirtyIds.clear();
      for (const id of ids) {
        const rec = this.records.get(id);
        if (!rec) continue;
        try {
          await this.pool.query(
            `INSERT INTO pixisland_players (id, name_lower, pass_hash, data, updated_at)
             VALUES ($1, $2, $3, $4::jsonb, NOW())
             ON CONFLICT (id) DO UPDATE
             SET name_lower = EXCLUDED.name_lower,
                 pass_hash = EXCLUDED.pass_hash,
                 data = EXCLUDED.data,
                 updated_at = NOW()`,
            [id, rec.profile.name.toLowerCase(), rec.passHash ?? null, JSON.stringify(rec.profile)]
          );
        } catch (err) {
          console.error('[Store/Postgres] Erreur sauvegarde joueur', id, err);
        }
      }
      return;
    }

    this.dirtyIds.clear();
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const obj: Record<string, StoredRecord> = {};
      for (const [id, r] of this.records.entries()) {
        obj[id] = r;
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(obj, null, 2), 'utf-8');
    } catch (err) {
      console.error('[Store/JSON] Erreur sauvegarde:', err);
    }
  }

  public get(id: string): PlayerProfile | undefined {
    return this.records.get(id)?.profile;
  }

  public getAll(): PlayerProfile[] {
    return Array.from(this.records.values()).map((r) => r.profile);
  }

  public authenticateOrCreate(payload: {
    playerId?: string;
    name: string;
    passcode?: string;
    avatar: AvatarConfig;
    starterSpeciesId: string;
  }): { ok: boolean; profile?: PlayerProfile; error?: string; isReturning?: boolean } {
    const cleanName = payload.name.trim().slice(0, 18) || 'Voyageur';
    const cleanPass = (payload.passcode ?? '').trim();

    // 1. Account login/register by Name + Passcode
    if (cleanPass.length > 0) {
      if (cleanPass.length < 4) {
        return { ok: false, error: 'Le code secret doit contenir au moins 4 caractères.' };
      }
      const existingId = this.nameToId.get(cleanName.toLowerCase());
      if (existingId) {
        const rec = this.records.get(existingId);
        if (rec && rec.passHash === hashPasscode(rec.profile.id, cleanPass)) {
          return { ok: true, profile: rec.profile, isReturning: true };
        }
        return {
          ok: false,
          error: 'Ce pseudo est déjà protégé par un autre code secret !',
        };
      }
      const newId = `plr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const profile = this.createPlayer(newId, cleanName, payload.avatar, payload.starterSpeciesId, cleanPass);
      return { ok: true, profile, isReturning: false };
    }

    // 2. Quick session restore or guest creation
    if (payload.playerId && this.records.has(payload.playerId)) {
      const rec = this.records.get(payload.playerId)!;
      if (!rec.passHash) {
        rec.profile.name = cleanName;
        if (payload.avatar) rec.profile.avatar = payload.avatar;
        this.scheduleSave(rec.profile.id);
      }
      return { ok: true, profile: rec.profile, isReturning: true };
    }

    const newId =
      payload.playerId && payload.playerId.length >= 6
        ? payload.playerId
        : `plr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const profile = this.createPlayer(newId, cleanName, payload.avatar, payload.starterSpeciesId);
    return { ok: true, profile, isReturning: false };
  }

  public createPlayer(
    id: string,
    name: string,
    avatar: AvatarConfig,
    starterSpeciesId: string,
    passcode?: string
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
      berriesHeal: 2,
      berriesXp: 1,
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
      gardenPlots: makeDefaultGardenPlots(),
      ownedHats: ['none'],
      guestbook: [],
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

    const passHash = passcode ? hashPasscode(id, passcode) : undefined;
    this.records.set(id, { profile, passHash });
    if (passHash) {
      this.nameToId.set(profile.name.toLowerCase(), id);
    }
    this.scheduleSave(id);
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
