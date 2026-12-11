import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { Server, type Socket } from 'socket.io';
import {
  canEvolveCreature,
  computeCaptureChance,
  computeHouseStats,
  computeMaxHp,
  createCreatureInstance,
  grantXp,
  resolveMove,
  toBattleFighter,
} from '../shared/battleEngine.js';
import {
  CREATURE_SPECIES,
  CROP_CATALOG,
  FURNITURE_CATALOG,
  HAT_CATALOG,
  LAGOON_FISHING_SPECIES,
  QUEST_CATALOG,
  WILD_ENCOUNTER_TABLE,
} from '../shared/gameData.js';
import { MAPS, isGardenHomeTile, isIndoorHomeTile } from '../shared/maps.js';
import type {
  AvatarConfig,
  BattleActionPayload,
  BattleFighter,
  BattleState,
  CropType,
  Direction,
  DuelInvite,
  HatId,
  HouseVisitData,
  OnlinePlayerState,
  PlayerProfile,
  TradeInvite,
  TradeSessionState,
  ZoneId,
} from '../shared/types.js';
import { PlayerStore, makeDefaultGardenPlots } from './store.js';

const PORT = Number(process.env.PORT ?? 3001);
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

const store = new PlayerStore();

// Active sessions
const socketToPlayerId = new Map<string, string>();
const playerIdToSocket = new Map<string, Socket>();
const onlinePlayers = new Map<string, OnlinePlayerState>(); // key: playerId

interface ActiveBattle {
  state: BattleState;
  pendingActions: Map<string, BattleActionPayload>;
}
const battles = new Map<string, ActiveBattle>();
const playerBattleMap = new Map<string, string>(); // playerId -> battleId
const pendingInvites = new Map<string, DuelInvite & { toId: string }>();
const pendingTradeInvites = new Map<string, TradeInvite & { toId: string }>();
const activeTrades = new Map<string, TradeSessionState>();
const playerTradeMap = new Map<string, string>(); // playerId -> tradeId

function getRoomKey(zone: ZoneId, homeOwnerId?: string): string {
  return zone === 'home' ? `home:${homeOwnerId}` : zone;
}

function getPlayersInRoom(zone: ZoneId, homeOwnerId?: string): OnlinePlayerState[] {
  const result: OnlinePlayerState[] = [];
  for (const p of onlinePlayers.values()) {
    if (p.zone === zone && (zone !== 'home' || p.homeOwnerId === homeOwnerId)) {
      result.push(p);
    }
  }
  return result;
}

function emitProfile(playerId: string): void {
  const sock = playerIdToSocket.get(playerId);
  const profile = store.get(playerId);
  if (!sock || !profile) return;
  const houseStats = computeHouseStats(
    profile.placedFurniture,
    profile.creatures,
    profile.lastHarvestAt
  );
  sock.emit('player:profile', { profile, houseStats });
}

function buildHouseVisit(owner: PlayerProfile, viewer: PlayerProfile): HouseVisitData {
  if (!owner.gardenPlots || owner.gardenPlots.length !== 4) {
    owner.gardenPlots = makeDefaultGardenPlots();
  }
  return {
    ownerId: owner.id,
    ownerName: owner.name,
    ownerAvatar: owner.avatar,
    placedFurniture: owner.placedFurniture,
    gardenPlots: owner.gardenPlots,
    guestbook: owner.guestbook ?? [],
    creatures: owner.creatures,
    likes: owner.houseLikes,
    hasLiked: viewer.likedHouseIds.includes(owner.id),
    stats: computeHouseStats(owner.placedFurniture, owner.creatures, owner.lastHarvestAt),
  };
}

function broadcastHouseUpdate(ownerId: string): void {
  const owner = store.get(ownerId);
  if (!owner) return;
  for (const p of onlinePlayers.values()) {
    if (p.zone === 'home' && p.homeOwnerId === ownerId) {
      const sock = playerIdToSocket.get(p.id);
      const viewer = store.get(p.id);
      if (sock && viewer) {
        sock.emit('home:data', buildHouseVisit(owner, viewer));
      }
    }
  }
}

function ensureQuests(profile: PlayerProfile) {
  if (!profile.quests) {
    profile.quests = { captures: 0, battlesWon: 0, fishCaught: 0, claimedIds: [] };
  }
  return profile.quests;
}

function getLeadSpeciesId(profile: PlayerProfile): string {
  const lead =
    profile.creatures.find((c) => c.uid === profile.teamIds[0]) ?? profile.creatures[0];
  return lead?.speciesId ?? 'moussilin';
}

function syncOnlineLead(playerId: string): void {
  const profile = store.get(playerId);
  const op = onlinePlayers.get(playerId);
  if (!profile || !op) return;
  op.leadSpeciesId = getLeadSpeciesId(profile);
  io.to(getRoomKey(op.zone, op.homeOwnerId)).emit('world:playerMoved', op);
}

function rollWeighted(table: { speciesId: string; weight: number }[]): string {
  const total = table.reduce((sum, e) => sum + e.weight, 0);
  let r = Math.random() * total;
  for (const entry of table) {
    r -= entry.weight;
    if (r <= 0) return entry.speciesId;
  }
  return table[0].speciesId;
}

function rollWildSpecies(): string {
  return rollWeighted(WILD_ENCOUNTER_TABLE);
}

function getTeamFighters(profile: PlayerProfile, fullHeal: boolean): BattleFighter[] {
  const selected = profile.teamIds
    .map((uid) => profile.creatures.find((c) => c.uid === uid))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
  const fallback = selected.length > 0 ? selected : profile.creatures.slice(0, 3);
  return fallback.map((c) => toBattleFighter(c, fullHeal));
}

function findNextAliveIndex(team: BattleFighter[], excludeIdx = -1): number {
  return team.findIndex((f, i) => i !== excludeIdx && f.hp > 0);
}

function emitBattleState(battle: ActiveBattle): void {
  for (const side of battle.state.sides) {
    if (side.isBot) continue;
    const sock = playerIdToSocket.get(side.playerId);
    if (sock) {
      sock.emit('battle:update', battle.state);
    }
  }
}

function finishBattle(
  battle: ActiveBattle,
  winnerId: string | undefined,
  extra?: { capturedSpeciesId?: string; fled?: boolean }
): void {
  const { state } = battle;
  state.status = 'finished';
  state.winnerId = winnerId;

  if (state.mode === 'pvp') {
    const [s0, s1] = state.sides;
    const p0 = store.get(s0.playerId);
    const p1 = store.get(s1.playerId);

    for (const side of [s0, s1]) {
      const profile = store.get(side.playerId);
      if (!profile) continue;
      const won = side.playerId === winnerId;
      const coins = won ? 55 : 20;
      const materials = won ? 3 : 1;
      const xpGained = won ? 45 : 20;
      const ratingDelta = won ? 25 : -15;

      profile.coins += coins;
      profile.materials += materials;
      profile.pvpRating = Math.max(800, profile.pvpRating + ratingDelta);
      if (won) {
        profile.pvpWins += 1;
        ensureQuests(profile).battlesWon += 1;
      } else {
        profile.pvpLosses += 1;
      }

      for (const fighter of side.team) {
        const inst = profile.creatures.find((c) => c.uid === fighter.uid);
        if (inst) {
          grantXp(inst, xpGained);
          inst.happiness = Math.min(100, inst.happiness + (won ? 5 : 2));
        }
      }
      store.scheduleSave();

      const sock = playerIdToSocket.get(side.playerId);
      if (sock) {
        sock.emit('battle:update', {
          ...state,
          rewardSummary: { coins, materials, xpGained, ratingDelta },
        } satisfies BattleState);
      }
      emitProfile(side.playerId);
    }
    if (p0 && p1) {
      store.scheduleSave();
    }
  } else {
    // Wild or Bot battle (side 0 is always the human player)
    const playerSide = state.sides[0];
    const profile = store.get(playerSide.playerId);
    if (profile) {
      // Sync HP back from wild battle (bot duels keep full health afterwards)
      if (state.mode === 'wild') {
        for (const fighter of playerSide.team) {
          const inst = profile.creatures.find((c) => c.uid === fighter.uid);
          if (inst) {
            inst.hp = Math.max(1, fighter.hp);
          }
        }
      }

      const won = winnerId === profile.id;
      let coins = 0;
      let materials = 0;
      let xpGained = 0;

      if (!extra?.fled) {
        if (won) {
          coins = state.mode === 'bot' ? 40 : 28;
          materials = state.mode === 'bot' ? 2 : 1;
          xpGained = state.mode === 'bot' ? 35 : 30;
          ensureQuests(profile).battlesWon += 1;
        } else {
          coins = 8;
          xpGained = 10;
        }
        if (extra?.capturedSpeciesId) {
          ensureQuests(profile).captures += 1;
        }
        profile.coins += coins;
        profile.materials += materials;
        for (const fighter of playerSide.team) {
          const inst = profile.creatures.find((c) => c.uid === fighter.uid);
          if (inst) grantXp(inst, xpGained);
        }
      }

      store.scheduleSave();
      state.rewardSummary = {
        coins,
        materials,
        xpGained,
        capturedSpeciesId: extra?.capturedSpeciesId,
      };
      emitBattleState(battle);
      emitProfile(profile.id);
    }
  }

  // Cleanup active battle bindings
  for (const side of state.sides) {
    if (!side.isBot) {
      playerBattleMap.delete(side.playerId);
      const op = onlinePlayers.get(side.playerId);
      if (op) {
        op.inBattle = false;
        io.to(getRoomKey(op.zone, op.homeOwnerId)).emit('world:playerMoved', op);
      }
    }
  }
  battles.delete(state.battleId);
}

function chooseBotAction(botSide: BattleState['sides'][number]): BattleActionPayload {
  const active = botSide.team[botSide.activeIndex];
  if (!active || active.hp <= 0) {
    const next = findNextAliveIndex(botSide.team);
    return { type: 'switch', targetIndex: Math.max(0, next) };
  }
  // If low HP and has heal move, 45% chance to heal
  const healMove = active.moves.find((m) => m.category === 'heal');
  if (healMove && active.hp < active.maxHp * 0.45 && Math.random() < 0.45) {
    return { type: 'move', moveId: healMove.id };
  }
  const atkMoves = active.moves.filter((m) => m.category === 'attack');
  const pool = atkMoves.length > 0 && Math.random() < 0.8 ? atkMoves : active.moves;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  return { type: 'move', moveId: chosen.id };
}

function resolveBattleTurn(battle: ActiveBattle): void {
  const { state, pendingActions } = battle;
  const [s0, s1] = state.sides;
  const a0 = pendingActions.get(s0.playerId);
  const a1 = pendingActions.get(s1.playerId);
  if (!a0 || !a1) return;

  pendingActions.clear();
  s0.readyAction = false;
  s1.readyAction = false;
  state.turn += 1;
  const turnLogs: string[] = [];

  // Handle flee (only allowed in wild/bot)
  if (a0.type === 'flee' && state.mode !== 'pvp') {
    turnLogs.push(`${s0.playerName} quitte le combat en sécurité.`);
    state.logs = [...state.logs.slice(-6), ...turnLogs];
    finishBattle(battle, undefined, { fled: true });
    return;
  }

  // Handle capture attempt (only in wild mode)
  if (a0.type === 'capture' && state.mode === 'wild') {
    const profile = store.get(s0.playerId);
    const wildFighter = s1.team[s1.activeIndex];
    if (profile && wildFighter) {
      if (profile.seeds <= 0) {
        turnLogs.push('Tu n’as plus de Graines-Lien ! Achètes-en à la Boutique de Léo.');
      } else {
        profile.seeds -= 1;
        const chance = computeCaptureChance(wildFighter);
        if (Math.random() <= chance) {
          const captured = createCreatureInstance(wildFighter.speciesId, wildFighter.level);
          profile.creatures.push(captured);
          if (profile.teamIds.length < 3) {
            profile.teamIds.push(captured.uid);
          }
          turnLogs.push(
            `✨ Bravo ! ${wildFighter.name} (Niv. ${wildFighter.level}) a été capturé et rejoint ton île !`
          );
          state.logs = [...state.logs.slice(-6), ...turnLogs];
          finishBattle(battle, profile.id, { capturedSpeciesId: wildFighter.speciesId });
          return;
        } else {
          turnLogs.push(
            `${s0.playerName} lance une Graine-Lien... ${wildFighter.name} s’est échappé !`
          );
        }
      }
    }
  }

  // Handle berry heal action (both sides)
  for (const [sideIdx, act] of [
    [0, a0],
    [1, a1],
  ] as const) {
    if (act.type === 'berry_heal') {
      const side = state.sides[sideIdx];
      const profile = store.get(side.playerId);
      const fighter = side.team[side.activeIndex];
      if (profile && fighter && fighter.hp > 0) {
        if ((profile.berriesHeal ?? 0) > 0) {
          profile.berriesHeal = (profile.berriesHeal ?? 0) - 1;
          const healAmt = Math.max(12, Math.round(fighter.maxHp * 0.45));
          const prev = fighter.hp;
          fighter.hp = Math.min(fighter.maxHp, fighter.hp + healAmt);
          turnLogs.push(
            `🫐 ${side.playerName} donne une Baie Sève à ${fighter.name} (+${fighter.hp - prev} PV) !`
          );
          store.scheduleSave(profile.id);
          emitProfile(profile.id);
        } else {
          turnLogs.push(`${side.playerName} n’a plus de Baie Sève !`);
        }
      }
    }
  }

  // Handle switches first
  const pairs: Array<{ sideIdx: 0 | 1; action: BattleActionPayload }> = [
    { sideIdx: 0, action: a0 },
    { sideIdx: 1, action: a1 },
  ];

  for (const p of pairs) {
    if (p.action.type === 'switch') {
      const side = state.sides[p.sideIdx];
      const target = side.team[p.action.targetIndex];
      if (target && target.hp > 0 && p.action.targetIndex !== side.activeIndex) {
        side.activeIndex = p.action.targetIndex;
        turnLogs.push(`${side.playerName} envoie ${target.name} !`);
      }
    }
  }

  // Order attacks by speed
  const moveOrder = pairs
    .filter((p): p is { sideIdx: 0 | 1; action: { type: 'move'; moveId: string } } => p.action.type === 'move')
    .sort((x, y) => {
      const fx = state.sides[x.sideIdx].team[state.sides[x.sideIdx].activeIndex];
      const fy = state.sides[y.sideIdx].team[state.sides[y.sideIdx].activeIndex];
      if (fx.spd === fy.spd) return Math.random() - 0.5;
      return fy.spd - fx.spd;
    });

  for (const item of moveOrder) {
    const atkSide = state.sides[item.sideIdx];
    const defSide = state.sides[item.sideIdx === 0 ? 1 : 0];
    const attacker = atkSide.team[atkSide.activeIndex];
    const defender = defSide.team[defSide.activeIndex];

    if (!attacker || attacker.hp <= 0 || !defender || defender.hp <= 0) continue;
    const move = attacker.moves.find((m) => m.id === item.action.moveId) ?? attacker.moves[0];
    const res = resolveMove(attacker, defender, move);
    turnLogs.push(res.log);

    if (defender.hp <= 0) {
      turnLogs.push(`💫 ${defender.name} est K.O. !`);
      const nextIdx = findNextAliveIndex(defSide.team, defSide.activeIndex);
      if (nextIdx === -1) {
        turnLogs.push(`🏆 ${atkSide.playerName} remporte le combat !`);
        state.logs = [...state.logs.slice(-6), ...turnLogs];
        finishBattle(battle, atkSide.playerId);
        return;
      } else {
        defSide.activeIndex = nextIdx;
        turnLogs.push(`${defSide.playerName} appelle ${defSide.team[nextIdx].name}.`);
      }
    }
  }

  state.logs = [...state.logs.slice(-6), ...turnLogs];
  emitBattleState(battle);
}

// Serve built frontend if dist/ exists
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, online: onlinePlayers.size });
});

io.on('connection', (socket) => {
  const getCurrentPlayer = (): { profile: PlayerProfile; online: OnlinePlayerState } | null => {
    const pid = socketToPlayerId.get(socket.id);
    if (!pid) return null;
    const profile = store.get(pid);
    const online = onlinePlayers.get(pid);
    if (!profile || !online) return null;
    return { profile, online };
  };

  socket.on(
    'player:login',
    (
      payload: {
        playerId?: string;
        name: string;
        passcode?: string;
        avatar: AvatarConfig;
        starterSpeciesId: string;
      },
      cb?: (res: { ok: boolean; profile?: PlayerProfile; error?: string; isReturning?: boolean }) => void
    ) => {
      const auth = store.authenticateOrCreate(payload);
      if (!auth.ok || !auth.profile) {
        cb?.({ ok: false, error: auth.error ?? 'Connexion impossible.' });
        return;
      }
      const profile = auth.profile;
      const id = profile.id;

      // Disconnect old socket if reconnecting with same playerId
      const existingSock = playerIdToSocket.get(id);
      if (existingSock && existingSock.id !== socket.id) {
        socketToPlayerId.delete(existingSock.id);
        existingSock.disconnect(true);
      }

      socketToPlayerId.set(socket.id, id);
      playerIdToSocket.set(id, socket);

      const spawn = MAPS.hub.spawn;
      ensureQuests(profile);
      const online: OnlinePlayerState = {
        id: profile.id,
        name: profile.name,
        avatar: profile.avatar,
        zone: 'hub',
        x: spawn.x,
        y: spawn.y,
        dir: 'down',
        pvpRating: profile.pvpRating,
        pvpWins: profile.pvpWins,
        inBattle: false,
        leadSpeciesId: getLeadSpeciesId(profile),
      };
      onlinePlayers.set(id, online);

      socket.join(getRoomKey('hub'));
      socket.to(getRoomKey('hub')).emit('world:playerJoined', online);
      socket.emit('world:snapshot', {
        zone: 'hub',
        players: getPlayersInRoom('hub'),
      });
      emitProfile(id);
      cb?.({ ok: true, profile, isReturning: auth.isReturning });
    }
  );

  socket.on('player:move', (payload: { x: number; y: number; dir: Direction }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    ctx.online.x = payload.x;
    ctx.online.y = payload.y;
    ctx.online.dir = payload.dir;
    const room = getRoomKey(ctx.online.zone, ctx.online.homeOwnerId);
    socket.to(room).emit('world:playerMoved', ctx.online);
  });

  socket.on('player:zone', (payload: { zone: ZoneId; homeOwnerId?: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    if (playerBattleMap.has(ctx.profile.id)) return;

    const oldRoom = getRoomKey(ctx.online.zone, ctx.online.homeOwnerId);
    socket.leave(oldRoom);
    socket.to(oldRoom).emit('world:playerLeft', { id: ctx.profile.id });

    const targetOwnerId =
      payload.zone === 'home' ? payload.homeOwnerId || ctx.profile.id : undefined;
    const ownerProfile = targetOwnerId ? store.get(targetOwnerId) : undefined;
    const finalZone: ZoneId = payload.zone === 'home' && !ownerProfile ? 'hub' : payload.zone;

    ctx.online.zone = finalZone;
    ctx.online.homeOwnerId = finalZone === 'home' ? ownerProfile!.id : undefined;
    const spawn = MAPS[finalZone].spawn;
    ctx.online.x = spawn.x;
    ctx.online.y = spawn.y;
    ctx.online.dir = 'down';

    const newRoom = getRoomKey(finalZone, ctx.online.homeOwnerId);
    socket.join(newRoom);
    socket.to(newRoom).emit('world:playerJoined', ctx.online);
    socket.emit('world:snapshot', {
      zone: finalZone,
      homeOwnerId: ctx.online.homeOwnerId,
      players: getPlayersInRoom(finalZone, ctx.online.homeOwnerId),
    });

    if (finalZone === 'home' && ownerProfile) {
      socket.emit('home:data', buildHouseVisit(ownerProfile, ctx.profile));
    }
  });

  socket.on('player:chat', (text: string) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const clean = String(text ?? '').trim().slice(0, 80);
    if (!clean) return;
    ctx.online.chatText = clean;
    ctx.online.chatTimestamp = Date.now();
    const room = getRoomKey(ctx.online.zone, ctx.online.homeOwnerId);
    io.to(room).emit('world:chat', {
      playerId: ctx.profile.id,
      playerName: ctx.profile.name,
      text: clean,
      timestamp: ctx.online.chatTimestamp,
    });
  });

  socket.on('player:heal', () => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    for (const c of ctx.profile.creatures) {
      c.maxHp = computeMaxHp(c.speciesId, c.level, c.happiness);
      c.hp = c.maxHp;
    }
    store.scheduleSave();
    emitProfile(ctx.profile.id);
    socket.emit('toast', '💖 Iris a soigné toutes tes créatures !');
  });

  socket.on('player:setTeam', (teamIds: string[]) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const valid = Array.from(new Set(teamIds))
      .filter((uid) => ctx.profile.creatures.some((c) => c.uid === uid))
      .slice(0, 3);
    if (valid.length === 0) return;
    ctx.profile.teamIds = valid;
    store.scheduleSave();
    emitProfile(ctx.profile.id);
    syncOnlineLead(ctx.profile.id);
    socket.emit('toast', '✨ Équipe de combat mise à jour !');
  });

  socket.on('player:evolve', (payload: { creatureUid: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const c = ctx.profile.creatures.find((x) => x.uid === payload.creatureUid);
    if (!c) return;
    const targetSpeciesId = canEvolveCreature(c);
    if (!targetSpeciesId) {
      socket.emit('toast', 'Ce Pix n’est pas encore prêt à évoluer (Niv. 10 ou Niv. 8 + Bonheur ≥ 85).');
      return;
    }
    const oldName = CREATURE_SPECIES[c.speciesId].name;
    const newSp = CREATURE_SPECIES[targetSpeciesId];
    c.speciesId = targetSpeciesId;
    c.happiness = Math.min(100, c.happiness + 10);
    c.maxHp = computeMaxHp(c.speciesId, c.level, c.happiness);
    c.hp = c.maxHp;
    store.scheduleSave();
    emitProfile(ctx.profile.id);
    syncOnlineLead(ctx.profile.id);
    broadcastHouseUpdate(ctx.profile.id);
    socket.emit('player:evolved', { oldName, newName: newSp.name, speciesId: targetSpeciesId });
    socket.emit('toast', `🌟 Incroyable ! ${oldName} évolue en ${newSp.name} !`);
  });

  socket.on('player:useBerry', (payload: { creatureUid: string; berryType: 'heal' | 'xp' }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile } = ctx;
    const c = profile.creatures.find((x) => x.uid === payload.creatureUid);
    if (!c) return;
    const sp = CREATURE_SPECIES[c.speciesId];

    if (payload.berryType === 'heal') {
      if ((profile.berriesHeal ?? 0) <= 0) {
        socket.emit('toast', 'Tu n’as plus de Baie Sève ! Plante-en dans ton potager.');
        return;
      }
      profile.berriesHeal = (profile.berriesHeal ?? 0) - 1;
      c.happiness = Math.min(100, c.happiness + 15);
      c.maxHp = computeMaxHp(c.speciesId, c.level, c.happiness);
      c.hp = c.maxHp;
      store.scheduleSave(profile.id);
      emitProfile(profile.id);
      broadcastHouseUpdate(profile.id);
      socket.emit('toast', `🫐 ${sp.name} déguste une Baie Sève ! PV max & Bonheur ${c.happiness}/100.`);
      return;
    }

    if ((profile.berriesXp ?? 0) <= 0) {
      socket.emit('toast', 'Tu n’as plus de Baie Étoile ! Plante-en dans ton potager.');
      return;
    }
    profile.berriesXp = (profile.berriesXp ?? 0) - 1;
    const { leveledUp } = grantXp(c, 55);
    store.scheduleSave(profile.id);
    emitProfile(profile.id);
    broadcastHouseUpdate(profile.id);
    socket.emit(
      'toast',
      leveledUp
        ? `🍓 ${sp.name} passe au Niveau ${c.level} grâce à la Baie Étoile !`
        : `🍓 ${sp.name} gagne +55 XP grâce à la Baie Étoile !`
    );
  });

  // Cozy Garden Planting, Watering & Harvesting
  socket.on('garden:plant', (payload: { plotIndex: number; crop: CropType }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile } = ctx;
    if (!profile.gardenPlots || profile.gardenPlots.length !== 4) {
      profile.gardenPlots = makeDefaultGardenPlots();
    }
    const plot = profile.gardenPlots[payload.plotIndex];
    const def = CROP_CATALOG[payload.crop];
    if (!plot || !def) return;
    if (plot.crop) {
      socket.emit('toast', 'Cette parcelle contient déjà une plante.');
      return;
    }
    if (profile.coins < def.priceCoins) {
      socket.emit('toast', `Il faut ${def.priceCoins} 🪙 pour planter ${def.name}.`);
      return;
    }
    profile.coins -= def.priceCoins;
    plot.crop = def.id;
    plot.plantedAt = Date.now();
    plot.growDurationMs = def.growSeconds * 1000;
    plot.wateredBy = [];
    store.scheduleSave(profile.id);
    emitProfile(profile.id);
    broadcastHouseUpdate(profile.id);
    socket.emit('toast', `🌱 ${def.name} plantée ! Prête dans ${def.growSeconds}s.`);
  });

  socket.on('garden:harvest', (payload: { plotIndex: number }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile } = ctx;
    const plot = profile.gardenPlots?.[payload.plotIndex];
    if (!plot || !plot.crop) return;
    if (Date.now() - plot.plantedAt < plot.growDurationMs) {
      const rem = Math.ceil((plot.growDurationMs - (Date.now() - plot.plantedAt)) / 1000);
      socket.emit('toast', `⏳ Encore ${rem}s avant la récolte !`);
      return;
    }
    const crop = plot.crop;
    plot.crop = null;
    plot.plantedAt = 0;
    plot.wateredBy = [];

    if (crop === 'baie_seve') {
      profile.berriesHeal = (profile.berriesHeal ?? 0) + 2;
      socket.emit('toast', '🫐 Récolté +2 Baies Sève !');
    } else if (crop === 'baie_etoile') {
      profile.berriesXp = (profile.berriesXp ?? 0) + 1;
      socket.emit('toast', '🍓 Récolté +1 Baie Étoile (+55 XP) !');
    } else {
      profile.coins += 35;
      profile.materials += 2;
      socket.emit('toast', '🌻 Récolté une Fleur d’Or (+35 🪙, +2 🪵) !');
    }
    store.scheduleSave(profile.id);
    emitProfile(profile.id);
    broadcastHouseUpdate(profile.id);
  });

  socket.on('garden:water', (payload: { ownerId: string; plotIndex: number }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const owner = store.get(payload.ownerId);
    const plot = owner?.gardenPlots?.[payload.plotIndex];
    if (!owner || !plot || !plot.crop) return;
    if (plot.wateredBy.includes(ctx.profile.id)) {
      socket.emit('toast', 'Tu as déjà arrosé cette parcelle !');
      return;
    }
    const elapsed = Date.now() - plot.plantedAt;
    if (elapsed >= plot.growDurationMs) {
      socket.emit('toast', 'Cette plante est déjà prête à être récoltée !');
      return;
    }
    plot.wateredBy.push(ctx.profile.id);
    // Speed up remaining growth by 45%
    const remaining = plot.growDurationMs - elapsed;
    plot.growDurationMs = Math.max(elapsed + 2000, Math.round(elapsed + remaining * 0.55));
    if (owner.id !== ctx.profile.id) {
      ctx.profile.coins += 6;
      emitProfile(ctx.profile.id);
      store.scheduleSave(ctx.profile.id);
    }
    store.scheduleSave(owner.id);
    broadcastHouseUpdate(owner.id);
    socket.emit(
      'toast',
      owner.id === ctx.profile.id
        ? '💧 Parcelle arrosée ! Elle pousse beaucoup plus vite.'
        : `💧 Tu as arrosé le potager de ${owner.name} ! (+6 🪙)`
    );
  });

  socket.on('quests:claim', (payload: { questId: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile } = ctx;
    const quest = QUEST_CATALOG.find((q) => q.id === payload.questId);
    if (!quest) return;
    const q = ensureQuests(profile);
    if (q.claimedIds.includes(quest.id)) return;

    const houseStats = computeHouseStats(
      profile.placedFurniture,
      profile.creatures,
      profile.lastHarvestAt
    );
    const val =
      quest.metric === 'comfort'
        ? houseStats.comfort
        : quest.metric === 'captures'
        ? q.captures
        : quest.metric === 'battlesWon'
        ? q.battlesWon
        : q.fishCaught;

    if (val < quest.target) {
      socket.emit('toast', 'Objectif pas encore atteint !');
      return;
    }

    q.claimedIds.push(quest.id);
    profile.coins += quest.rewardCoins;
    profile.materials += quest.rewardMaterials;
    profile.seeds += quest.rewardSeeds;
    store.scheduleSave();
    emitProfile(profile.id);
    socket.emit(
      'toast',
      `🎁 Quête « ${quest.title} » réclamée ! +${quest.rewardCoins}🪙 +${quest.rewardMaterials}🪵 +${quest.rewardSeeds}🌱`
    );
  });

  socket.on('lagoon:fish', () => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    if (ctx.online.zone !== 'lagoon' || playerBattleMap.has(ctx.profile.id)) return;
    const { profile } = ctx;
    ensureQuests(profile).fishCaught += 1;

    const roll = Math.random();
    if (roll < 0.58) {
      const playerTeam = getTeamFighters(profile, false);
      const firstAlive = findNextAliveIndex(playerTeam);
      if (firstAlive === -1) {
        store.scheduleSave();
        emitProfile(profile.id);
        socket.emit('toast', 'Un Pix a mordu, mais ton équipe a besoin de soins chez Iris !');
        return;
      }
      const avgLevel = Math.round(
        playerTeam.reduce((s, c) => s + c.level, 0) / Math.max(1, playerTeam.length)
      );
      const speciesId = rollWeighted(LAGOON_FISHING_SPECIES);
      const lvl = Math.max(4, Math.min(20, avgLevel + Math.floor(Math.random() * 3) - 1));
      const wildFighter = toBattleFighter(createCreatureInstance(speciesId, lvl), true);

      const battleId = `fish_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const state: BattleState = {
        battleId,
        mode: 'wild',
        turn: 1,
        status: 'active',
        sides: [
          {
            playerId: profile.id,
            playerName: profile.name,
            team: playerTeam,
            activeIndex: firstAlive,
            readyAction: false,
          },
          {
            playerId: 'lagoon_ai',
            playerName: 'Lagon aux Coraux',
            isBot: true,
            team: [wildFighter],
            activeIndex: 0,
            readyAction: false,
          },
        ],
        logs: [`🎣 Ça mord ! Un ${wildFighter.name} (Niv. ${wildFighter.level}) jaillit du Lagon !`],
      };

      const battle: ActiveBattle = { state, pendingActions: new Map() };
      battles.set(battleId, battle);
      playerBattleMap.set(profile.id, battleId);
      ctx.online.inBattle = true;
      store.scheduleSave();
      emitProfile(profile.id);
      emitBattleState(battle);
      return;
    }

    if (roll < 0.82) {
      profile.coins += 18;
      profile.materials += 2;
      store.scheduleSave();
      emitProfile(profile.id);
      socket.emit('toast', '🐚 Tu as pêché une Perle du Lagon ! (+18 🪙, +2 🪵)');
    } else {
      profile.coins += 10;
      profile.seeds += 2;
      store.scheduleSave();
      emitProfile(profile.id);
      socket.emit('toast', '🎁 Tu as repêché un Coffre marin ! (+10 🪙, +2 🌱 Graines-Lien)');
    }
  });

  // Live Player-to-Player Trading
  const emitTradeUpdate = (session: TradeSessionState) => {
    for (const side of session.sides) {
      playerIdToSocket.get(side.playerId)?.emit('trade:update', session);
    }
  };

  socket.on('trade:invite', (payload: { targetPlayerId: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx || payload.targetPlayerId === ctx.profile.id) return;
    if (playerBattleMap.has(ctx.profile.id) || playerTradeMap.has(ctx.profile.id)) {
      socket.emit('toast', 'Termine ton combat ou échange actuel d’abord.');
      return;
    }
    const targetOnline = onlinePlayers.get(payload.targetPlayerId);
    const targetSocket = playerIdToSocket.get(payload.targetPlayerId);
    if (!targetOnline || !targetSocket) {
      socket.emit('toast', 'Ce joueur n’est plus connecté.');
      return;
    }
    if (targetOnline.inBattle || playerTradeMap.has(targetOnline.id)) {
      socket.emit('toast', `${targetOnline.name} est occupé pour le moment.`);
      return;
    }
    const inviteId = `trinv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const inv: TradeInvite = {
      inviteId,
      fromId: ctx.profile.id,
      fromName: ctx.profile.name,
    };
    pendingTradeInvites.set(inviteId, { ...inv, toId: targetOnline.id });
    targetSocket.emit('trade:inviteReceived', inv);
    socket.emit('toast', `🤝 Demande d’échange envoyée à ${targetOnline.name} !`);
  });

  socket.on('trade:respond', (payload: { inviteId: string; accept: boolean }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const inv = pendingTradeInvites.get(payload.inviteId);
    if (!inv || inv.toId !== ctx.profile.id) return;
    pendingTradeInvites.delete(payload.inviteId);

    const fromSocket = playerIdToSocket.get(inv.fromId);
    const fromProfile = store.get(inv.fromId);
    if (!payload.accept) {
      fromSocket?.emit('toast', `${ctx.profile.name} a décliné ton échange.`);
      return;
    }
    if (
      !fromProfile ||
      !fromSocket ||
      playerBattleMap.has(inv.fromId) ||
      playerBattleMap.has(ctx.profile.id) ||
      playerTradeMap.has(inv.fromId) ||
      playerTradeMap.has(ctx.profile.id)
    ) {
      socket.emit('toast', 'Impossible d’ouvrir l’échange.');
      return;
    }

    const tradeId = `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const session: TradeSessionState = {
      tradeId,
      status: 'active',
      sides: [
        { playerId: fromProfile.id, playerName: fromProfile.name, offeredCreature: null, confirmed: false },
        { playerId: ctx.profile.id, playerName: ctx.profile.name, offeredCreature: null, confirmed: false },
      ],
    };
    activeTrades.set(tradeId, session);
    playerTradeMap.set(fromProfile.id, tradeId);
    playerTradeMap.set(ctx.profile.id, tradeId);
    emitTradeUpdate(session);
  });

  socket.on('trade:offer', (payload: { tradeId: string; creatureUid: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const session = activeTrades.get(payload.tradeId);
    if (!session || session.status !== 'active') return;
    const side = session.sides.find((s) => s.playerId === ctx.profile.id);
    if (!side) return;
    const c = ctx.profile.creatures.find((x) => x.uid === payload.creatureUid);
    if (!c) return;
    side.offeredCreature = { ...c };
    // Reset confirmations whenever an offer changes
    session.sides[0].confirmed = false;
    session.sides[1].confirmed = false;
    emitTradeUpdate(session);
  });

  socket.on('trade:confirm', (payload: { tradeId: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const session = activeTrades.get(payload.tradeId);
    if (!session || session.status !== 'active') return;
    const side = session.sides.find((s) => s.playerId === ctx.profile.id);
    if (!side || !side.offeredCreature) return;
    side.confirmed = true;

    const [s0, s1] = session.sides;
    if (s0.confirmed && s1.confirmed && s0.offeredCreature && s1.offeredCreature) {
      const p0 = store.get(s0.playerId);
      const p1 = store.get(s1.playerId);
      if (p0 && p1) {
        const idx0 = p0.creatures.findIndex((c) => c.uid === s0.offeredCreature!.uid);
        const idx1 = p1.creatures.findIndex((c) => c.uid === s1.offeredCreature!.uid);
        if (idx0 !== -1 && idx1 !== -1) {
          const [c0] = p0.creatures.splice(idx0, 1);
          const [c1] = p1.creatures.splice(idx1, 1);
          // Boost happiness slightly on friendly trade
          c0.happiness = Math.min(100, c0.happiness + 6);
          c1.happiness = Math.min(100, c1.happiness + 6);
          p0.creatures.push(c1);
          p1.creatures.push(c0);

          // Update teamIds if traded creature was in team
          p0.teamIds = p0.teamIds.map((id) => (id === c0.uid ? c1.uid : id));
          if (p0.teamIds.length === 0) p0.teamIds = [c1.uid];
          p1.teamIds = p1.teamIds.map((id) => (id === c1.uid ? c0.uid : id));
          if (p1.teamIds.length === 0) p1.teamIds = [c0.uid];

          store.scheduleSave();
          session.status = 'completed';
          session.message = `✨ Échange réussi ! ${CREATURE_SPECIES[c0.speciesId].name} ⇄ ${CREATURE_SPECIES[c1.speciesId].name}`;
          activeTrades.delete(session.tradeId);
          playerTradeMap.delete(p0.id);
          playerTradeMap.delete(p1.id);
          emitTradeUpdate(session);
          emitProfile(p0.id);
          emitProfile(p1.id);
          syncOnlineLead(p0.id);
          syncOnlineLead(p1.id);
          broadcastHouseUpdate(p0.id);
          broadcastHouseUpdate(p1.id);
          return;
        }
      }
    }
    emitTradeUpdate(session);
  });

  socket.on('trade:cancel', (payload: { tradeId: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const session = activeTrades.get(payload.tradeId);
    if (!session || session.status !== 'active') return;
    if (!session.sides.some((s) => s.playerId === ctx.profile.id)) return;
    session.status = 'cancelled';
    session.message = `${ctx.profile.name} a annulé l’échange.`;
    activeTrades.delete(session.tradeId);
    playerTradeMap.delete(session.sides[0].playerId);
    playerTradeMap.delete(session.sides[1].playerId);
    emitTradeUpdate(session);
  });

  socket.on('shop:buy', (payload: { itemType: 'furniture' | 'seeds' | 'hat'; itemId: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile, online } = ctx;

    if (payload.itemType === 'hat') {
      const hatId = payload.itemId as HatId;
      const def = HAT_CATALOG[hatId];
      if (!def) return;
      if (!profile.ownedHats) profile.ownedHats = ['none'];
      if (profile.ownedHats.includes(hatId)) {
        profile.avatar.hat = hatId;
        online.avatar = { ...profile.avatar };
        store.scheduleSave(profile.id);
        emitProfile(profile.id);
        io.to(getRoomKey(online.zone, online.homeOwnerId)).emit('world:playerMoved', online);
        socket.emit('toast', `${def.emoji} ${def.name} équipé !`);
        return;
      }
      if (profile.coins < def.priceCoins) {
        socket.emit('toast', `Il faut ${def.priceCoins} 🪙 pour acheter ${def.name}.`);
        return;
      }
      profile.coins -= def.priceCoins;
      profile.ownedHats.push(hatId);
      profile.avatar.hat = hatId;
      online.avatar = { ...profile.avatar };
      store.scheduleSave(profile.id);
      emitProfile(profile.id);
      io.to(getRoomKey(online.zone, online.homeOwnerId)).emit('world:playerMoved', online);
      socket.emit('toast', `${def.emoji} ${def.name} acheté et équipé !`);
      return;
    }

    if (payload.itemType === 'seeds') {
      const price = 25;
      if (profile.coins < price) {
        socket.emit('toast', 'Pas assez de pièces (25 pièces pour 3 Graines-Lien).');
        return;
      }
      profile.coins -= price;
      profile.seeds += 3;
      store.scheduleSave();
      emitProfile(profile.id);
      socket.emit('toast', '🌱 +3 Graines-Lien achetées !');
      return;
    }

    const def = FURNITURE_CATALOG[payload.itemId];
    if (!def) return;
    if (profile.coins < def.priceCoins || profile.materials < def.priceMaterials) {
      socket.emit('toast', 'Ressources insuffisantes pour cet objet !');
      return;
    }
    profile.coins -= def.priceCoins;
    profile.materials -= def.priceMaterials;
    profile.furnitureInventory[def.id] = (profile.furnitureInventory[def.id] ?? 0) + 1;
    store.scheduleSave();
    emitProfile(profile.id);
    socket.emit('toast', `🛋️ ${def.name} ajouté à ton inventaire déco !`);
  });

  socket.on('home:placeFurniture', (payload: { furnitureId: string; x: number; y: number }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile } = ctx;
    const def = FURNITURE_CATALOG[payload.furnitureId];
    if (!def) return;
    const count = profile.furnitureInventory[def.id] ?? 0;
    if (count <= 0) {
      socket.emit('toast', 'Tu ne possèdes plus cet objet en stock.');
      return;
    }

    const gx = Math.floor(payload.x);
    const gy = Math.floor(payload.y);
    const indoor = isIndoorHomeTile(gx, gy);
    const garden = isGardenHomeTile(gx, gy);

    if (def.placement === 'indoor' && !indoor) {
      socket.emit('toast', 'Cet objet se place à l’intérieur de la maison.');
      return;
    }
    if (def.placement === 'garden' && !garden) {
      socket.emit('toast', 'Cet objet se place dans le jardin.');
      return;
    }
    if (def.placement === 'any' && !indoor && !garden) {
      socket.emit('toast', 'Place cet objet dans ta maison ou ton jardin.');
      return;
    }
    if (profile.placedFurniture.some((f) => f.x === gx && f.y === gy)) {
      socket.emit('toast', 'Cette case contient déjà un meuble.');
      return;
    }

    profile.furnitureInventory[def.id] = count - 1;
    if (profile.furnitureInventory[def.id] <= 0) delete profile.furnitureInventory[def.id];

    profile.placedFurniture.push({
      uid: `pf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      furnitureId: def.id,
      x: gx,
      y: gy,
    });
    // Bonus happiness when decorating
    for (const c of profile.creatures) {
      c.happiness = Math.min(100, c.happiness + 3);
      c.maxHp = computeMaxHp(c.speciesId, c.level, c.happiness);
    }
    store.scheduleSave();
    emitProfile(profile.id);
    broadcastHouseUpdate(profile.id);
  });

  socket.on('home:removeFurniture', (payload: { uid: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile } = ctx;
    const idx = profile.placedFurniture.findIndex((f) => f.uid === payload.uid);
    if (idx === -1) return;
    const [removed] = profile.placedFurniture.splice(idx, 1);
    profile.furnitureInventory[removed.furnitureId] =
      (profile.furnitureInventory[removed.furnitureId] ?? 0) + 1;
    store.scheduleSave();
    emitProfile(profile.id);
    broadcastHouseUpdate(profile.id);
  });

  socket.on('home:harvest', () => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile } = ctx;
    const stats = computeHouseStats(
      profile.placedFurniture,
      profile.creatures,
      profile.lastHarvestAt
    );
    if (stats.pendingCoins <= 0 && stats.pendingMaterials <= 0) {
      socket.emit('toast', 'Tes créatures préparent encore leurs cadeaux, reviens dans un instant !');
      return;
    }
    profile.coins += stats.pendingCoins;
    profile.materials += stats.pendingMaterials;
    profile.lastHarvestAt = Date.now();
    store.scheduleSave();
    emitProfile(profile.id);
    broadcastHouseUpdate(profile.id);
    socket.emit(
      'toast',
      `🎁 Récolté +${stats.pendingCoins} pièces${stats.pendingMaterials > 0 ? ` et +${stats.pendingMaterials} matériaux` : ''} !`
    );
  });

  socket.on('home:petCreature', (payload: { creatureUid: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const c = ctx.profile.creatures.find((x) => x.uid === payload.creatureUid);
    if (!c) return;
    const sp = CREATURE_SPECIES[c.speciesId];
    c.happiness = Math.min(100, c.happiness + 8);
    c.maxHp = computeMaxHp(c.speciesId, c.level, c.happiness);
    store.scheduleSave();
    emitProfile(ctx.profile.id);
    broadcastHouseUpdate(ctx.profile.id);
    socket.emit('toast', `💛 ${sp.name} adore tes câlins ! (Bonheur : ${c.happiness}/100)`);
  });

  socket.on('home:adoptRare', () => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const { profile } = ctx;
    const stats = computeHouseStats(
      profile.placedFurniture,
      profile.creatures,
      profile.lastHarvestAt
    );
    if (!stats.availableRareSpeciesId) {
      socket.emit('toast', 'Aucune créature rare n’est encore attirée par ta maison.');
      return;
    }
    const rareId = stats.availableRareSpeciesId;
    const sp = CREATURE_SPECIES[rareId];
    const newPix = createCreatureInstance(rareId, 6);
    newPix.happiness = 85;
    newPix.maxHp = computeMaxHp(rareId, 6, 85);
    newPix.hp = newPix.maxHp;
    profile.creatures.push(newPix);
    if (profile.teamIds.length < 3) profile.teamIds.push(newPix.uid);
    ensureQuests(profile).captures += 1;
    store.scheduleSave();
    emitProfile(profile.id);
    broadcastHouseUpdate(profile.id);
    socket.emit('toast', `🌟 Incroyable ! ${sp.name} (Rare) a choisi de vivre chez toi !`);
  });

  socket.on('home:signGuestbook', (payload: { ownerId: string; message: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const owner = store.get(payload.ownerId);
    if (!owner) return;
    const clean = String(payload.message ?? '').trim().slice(0, 90);
    if (!clean) return;
    if (!owner.guestbook) owner.guestbook = [];
    const alreadySigned = owner.guestbook.some((g) => g.authorId === ctx.profile.id);
    owner.guestbook.unshift({
      id: `gb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      authorId: ctx.profile.id,
      authorName: ctx.profile.name,
      message: clean,
      createdAt: Date.now(),
    });
    owner.guestbook = owner.guestbook.slice(0, 20);
    if (owner.id !== ctx.profile.id && !alreadySigned) {
      ctx.profile.coins += 8;
      emitProfile(ctx.profile.id);
      store.scheduleSave(ctx.profile.id);
      playerIdToSocket
        .get(owner.id)
        ?.emit('toast', `📖 ${ctx.profile.name} a signé ton Livre d’or !`);
    }
    store.scheduleSave(owner.id);
    broadcastHouseUpdate(owner.id);
    socket.emit('toast', '📖 Message ajouté au Livre d’or !');
  });

  socket.on('home:like', (payload: { ownerId: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    if (payload.ownerId === ctx.profile.id) return;
    const owner = store.get(payload.ownerId);
    if (!owner) return;
    if (ctx.profile.likedHouseIds.includes(owner.id)) {
      socket.emit('toast', 'Tu as déjà laissé un cœur à cette maison !');
      return;
    }
    ctx.profile.likedHouseIds.push(owner.id);
    owner.houseLikes += 1;
    owner.coins += 10;
    store.scheduleSave();
    emitProfile(ctx.profile.id);
    emitProfile(owner.id);
    broadcastHouseUpdate(owner.id);
    socket.emit('toast', `❤️ Tu as envoyé un cœur à la maison de ${owner.name} !`);
  });

  socket.on('home:list', (cb?: (houses: Array<{
    ownerId: string;
    ownerName: string;
    comfort: number;
    likes: number;
    creaturesCount: number;
    isOnline: boolean;
  }>) => void) => {
    const list = store
      .getAll()
      .map((p) => {
        const stats = computeHouseStats(p.placedFurniture, p.creatures, p.lastHarvestAt);
        return {
          ownerId: p.id,
          ownerName: p.name,
          comfort: stats.comfort,
          likes: p.houseLikes,
          creaturesCount: p.creatures.length,
          isOnline: onlinePlayers.has(p.id),
        };
      })
      .sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || b.comfort - a.comfort);
    cb?.(list);
  });

  socket.on('leaderboard:get', (cb?: (rows: ReturnType<PlayerStore['getLeaderboard']>) => void) => {
    cb?.(store.getLeaderboard());
  });

  // Wild encounter
  socket.on('wild:startEncounter', () => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    if (ctx.online.zone !== 'wilds' || playerBattleMap.has(ctx.profile.id)) return;

    const playerTeam = getTeamFighters(ctx.profile, false);
    const firstAlive = findNextAliveIndex(playerTeam);
    if (firstAlive === -1) {
      socket.emit('toast', 'Toutes tes créatures sont fatiguées ! Passe voir Iris au village.');
      return;
    }

    const avgLevel = Math.round(
      playerTeam.reduce((s, c) => s + c.level, 0) / Math.max(1, playerTeam.length)
    );
    const wildSpecies = rollWildSpecies();
    const wildLevel = Math.max(3, Math.min(20, avgLevel + Math.floor(Math.random() * 3) - 1));
    const wildInst = createCreatureInstance(wildSpecies, wildLevel);
    const wildFighter = toBattleFighter(wildInst, true);

    const battleId = `wild_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const state: BattleState = {
      battleId,
      mode: 'wild',
      turn: 1,
      status: 'active',
      sides: [
        {
          playerId: ctx.profile.id,
          playerName: ctx.profile.name,
          team: playerTeam,
          activeIndex: firstAlive,
          readyAction: false,
        },
        {
          playerId: 'wild_ai',
          playerName: 'Clairière Sauvage',
          isBot: true,
          team: [wildFighter],
          activeIndex: 0,
          readyAction: false,
        },
      ],
      logs: [`🌿 Un ${wildFighter.name} sauvage (Niv. ${wildFighter.level}) bondit des hautes herbes !`],
    };

    const battle: ActiveBattle = { state, pendingActions: new Map() };
    battles.set(battleId, battle);
    playerBattleMap.set(ctx.profile.id, battleId);
    ctx.online.inBattle = true;
    emitBattleState(battle);
  });

  // Training duel vs NPC Master Élian
  socket.on('pvp:startBot', () => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    if (playerBattleMap.has(ctx.profile.id)) return;

    const playerTeam = getTeamFighters(ctx.profile, true);
    const avgLevel = Math.max(
      4,
      Math.round(playerTeam.reduce((s, c) => s + c.level, 0) / Math.max(1, playerTeam.length))
    );
    const botPool = ['moussilin', 'gouttely', 'flammiche', 'zephirion', 'galetou', 'lunelie'];
    const shuffled = botPool.sort(() => Math.random() - 0.5).slice(0, 3);
    const botTeam = shuffled.map((sp) =>
      toBattleFighter(createCreatureInstance(sp, avgLevel), true)
    );

    const battleId = `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const state: BattleState = {
      battleId,
      mode: 'bot',
      turn: 1,
      status: 'active',
      sides: [
        {
          playerId: ctx.profile.id,
          playerName: ctx.profile.name,
          team: playerTeam,
          activeIndex: 0,
          readyAction: false,
        },
        {
          playerId: 'bot_elian',
          playerName: 'Maître Élian',
          isBot: true,
          team: botTeam,
          activeIndex: 0,
          readyAction: false,
        },
      ],
      logs: [`⚔️ Maître Élian accepte ton duel d’entraînement ! (Équipes soignées pour l’arène)`],
    };

    const battle: ActiveBattle = { state, pendingActions: new Map() };
    battles.set(battleId, battle);
    playerBattleMap.set(ctx.profile.id, battleId);
    ctx.online.inBattle = true;
    emitBattleState(battle);
  });

  // PvP invite
  socket.on('pvp:invite', (payload: { targetPlayerId: string }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    if (payload.targetPlayerId === ctx.profile.id) return;
    if (playerBattleMap.has(ctx.profile.id)) {
      socket.emit('toast', 'Tu es déjà en combat.');
      return;
    }
    const targetOnline = onlinePlayers.get(payload.targetPlayerId);
    const targetSocket = playerIdToSocket.get(payload.targetPlayerId);
    if (!targetOnline || !targetSocket) {
      socket.emit('toast', 'Ce joueur n’est plus connecté.');
      return;
    }
    if (targetOnline.inBattle) {
      socket.emit('toast', `${targetOnline.name} est déjà en combat.`);
      return;
    }

    const inviteId = `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const invite: DuelInvite = {
      inviteId,
      fromId: ctx.profile.id,
      fromName: ctx.profile.name,
      fromRating: ctx.profile.pvpRating,
    };
    pendingInvites.set(inviteId, { ...invite, toId: targetOnline.id });
    targetSocket.emit('pvp:inviteReceived', invite);
    socket.emit('toast', `⚔️ Défi PvP envoyé à ${targetOnline.name} !`);
  });

  socket.on('pvp:respond', (payload: { inviteId: string; accept: boolean }) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const inv = pendingInvites.get(payload.inviteId);
    if (!inv || inv.toId !== ctx.profile.id) return;
    pendingInvites.delete(payload.inviteId);

    const fromSocket = playerIdToSocket.get(inv.fromId);
    const fromProfile = store.get(inv.fromId);
    const fromOnline = onlinePlayers.get(inv.fromId);

    if (!payload.accept) {
      fromSocket?.emit('toast', `${ctx.profile.name} a décliné ton défi PvP.`);
      return;
    }
    if (
      !fromProfile ||
      !fromOnline ||
      playerBattleMap.has(inv.fromId) ||
      playerBattleMap.has(ctx.profile.id)
    ) {
      socket.emit('toast', 'Le duel ne peut plus être lancé.');
      return;
    }

    const team0 = getTeamFighters(fromProfile, true);
    const team1 = getTeamFighters(ctx.profile, true);
    const battleId = `pvp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    const state: BattleState = {
      battleId,
      mode: 'pvp',
      turn: 1,
      status: 'active',
      sides: [
        {
          playerId: fromProfile.id,
          playerName: fromProfile.name,
          team: team0,
          activeIndex: 0,
          readyAction: false,
        },
        {
          playerId: ctx.profile.id,
          playerName: ctx.profile.name,
          team: team1,
          activeIndex: 0,
          readyAction: false,
        },
      ],
      logs: [`⚔️ Duel PvP officiel : ${fromProfile.name} vs ${ctx.profile.name} !`],
    };

    const battle: ActiveBattle = { state, pendingActions: new Map() };
    battles.set(battleId, battle);
    playerBattleMap.set(fromProfile.id, battleId);
    playerBattleMap.set(ctx.profile.id, battleId);
    fromOnline.inBattle = true;
    ctx.online.inBattle = true;

    emitBattleState(battle);
  });

  socket.on('battle:action', (action: BattleActionPayload) => {
    const ctx = getCurrentPlayer();
    if (!ctx) return;
    const battleId = playerBattleMap.get(ctx.profile.id);
    if (!battleId) return;
    const battle = battles.get(battleId);
    if (!battle || battle.state.status !== 'active') return;

    const sideIdx = battle.state.sides.findIndex((s) => s.playerId === ctx.profile.id);
    if (sideIdx === -1) return;

    battle.pendingActions.set(ctx.profile.id, action);
    battle.state.sides[sideIdx].readyAction = true;

    if (battle.state.mode === 'pvp') {
      const otherSide = battle.state.sides[sideIdx === 0 ? 1 : 0];
      if (battle.pendingActions.has(otherSide.playerId)) {
        resolveBattleTurn(battle);
      } else {
        emitBattleState(battle);
      }
    } else {
      // AI picks its action immediately
      const botSide = battle.state.sides[1];
      battle.pendingActions.set(botSide.playerId, chooseBotAction(botSide));
      resolveBattleTurn(battle);
    }
  });

  socket.on('disconnect', () => {
    const pid = socketToPlayerId.get(socket.id);
    if (!pid) return;
    socketToPlayerId.delete(socket.id);
    if (playerIdToSocket.get(pid)?.id === socket.id) {
      playerIdToSocket.delete(pid);
    }

    const op = onlinePlayers.get(pid);
    if (op) {
      const room = getRoomKey(op.zone, op.homeOwnerId);
      onlinePlayers.delete(pid);
      io.to(room).emit('world:playerLeft', { id: pid });
    }

    // If player was in an active trade, cancel it cleanly
    const tid = playerTradeMap.get(pid);
    if (tid) {
      const session = activeTrades.get(tid);
      if (session) {
        session.status = 'cancelled';
        session.message = 'Un joueur s’est déconnecté.';
        activeTrades.delete(tid);
        playerTradeMap.delete(session.sides[0].playerId);
        playerTradeMap.delete(session.sides[1].playerId);
        for (const side of session.sides) {
          playerIdToSocket.get(side.playerId)?.emit('trade:update', session);
        }
      }
    }

    // If player was in PvP, forfeit to opponent
    const bid = playerBattleMap.get(pid);
    if (bid) {
      const battle = battles.get(bid);
      if (battle && battle.state.status === 'active') {
        const opp = battle.state.sides.find((s) => s.playerId !== pid);
        battle.state.logs.push('Un joueur s’est déconnecté.');
        finishBattle(battle, opp && !opp.isBot ? opp.playerId : undefined, { fled: true });
      }
    }
  });
});

store.init().then(() => {
  server.listen(PORT, () => {
    console.log(`🏝️ Serveur PixIsland lancé sur http://localhost:${PORT}`);
  });
});
