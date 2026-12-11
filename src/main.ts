import './style.css';
import { computeHouseStats } from '../shared/battleEngine.js';
import { MAPS, TileType, isSolidTile } from '../shared/maps.js';
import type {
  BattleState,
  Direction,
  DuelInvite,
  HouseStats,
  HouseVisitData,
  OnlinePlayerState,
  PlayerProfile,
  TradeInvite,
  TradeSessionState,
  ZoneId,
} from '../shared/types.js';
import { audio } from './audio.js';
import { NetworkClient } from './network.js';
import {
  appendChatLine,
  countClaimableQuests,
  installDialogLightDismissFallback,
  refreshHomeHarvestDisplay,
  renderArenaModal,
  renderBattleModal,
  renderHomeBar,
  renderHousesModal,
  renderHud,
  renderPlayerActionModal,
  renderQuestsModal,
  renderShopModal,
  renderTeamModal,
  renderTradeModal,
  renderGardenModal,
  renderGuestbookModal,
  setupLoginDialog,
  showToast,
} from './ui.js';
import {
  WorldRenderer,
  syncWanderingPix,
  updateWanderingPix,
  type TimeOfDay,
  type WanderingPix,
  type WeatherMode,
} from './worldRenderer.js';

installDialogLightDismissFallback();

const net = new NetworkClient();
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const renderer = new WorldRenderer(canvas);

// Core client state
let profile: PlayerProfile | null = null;
let houseStats: HouseStats | null = null;
let zone: ZoneId = 'hub';
let homeOwnerId: string | undefined;
let homeData: HouseVisitData | null = null;
let wanderingPix: WanderingPix[] = [];
const onlinePlayers = new Map<string, OnlinePlayerState>();

let selfX = MAPS.hub.spawn.x;
let selfY = MAPS.hub.spawn.y;
let selfDir: Direction = 'down';
let selfWalkPhase = 0;
let lastSentMoveAt = 0;
let grassSteps = 0;
let portalCooldown = 0;

let decorateMode = false;
let selectedFurnitureId: string | null = null;
let hoverTile: { x: number; y: number } | null = null;
let activeBattle: BattleState | null = null;
let activeTrade: TradeSessionState | null = null;
let activeInvite:
  | ({ kind: 'pvp' } & DuelInvite)
  | ({ kind: 'trade' } & TradeInvite)
  | null = null;
let timeOfDay: TimeOfDay = 'day';
let weather: WeatherMode = 'clear';

// Input tracking
const keys = new Set<string>();
window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === 'e') {
    handleInteractKey();
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

function getNearbyNpc() {
  const map = MAPS[zone];
  for (const npc of map.npcs) {
    if (Math.hypot(npc.x - selfX, npc.y - selfY) < 1.9) {
      return npc;
    }
  }
  return null;
}

function getNearbyOtherPlayer(): OnlinePlayerState | null {
  if (!profile) return null;
  for (const op of onlinePlayers.values()) {
    if (op.id === profile.id) continue;
    if (Math.hypot(op.x - selfX, op.y - selfY) < 2.0) {
      return op;
    }
  }
  return null;
}

function openPlayerActions(target: OnlinePlayerState): void {
  audio.click();
  renderPlayerActionModal(target, {
    onPvp: () => net.invitePvp(target.id),
    onTrade: () => net.inviteTrade(target.id),
    onVisit: () => {
      decorateMode = false;
      selectedFurnitureId = null;
      net.changeZone('home', target.id);
    },
  });
}

function isOnFishingPier(): boolean {
  if (zone !== 'lagoon') return false;
  const map = MAPS.lagoon;
  const gx = Math.floor(selfX);
  const gy = Math.floor(selfY);
  return map.tiles[gy]?.[gx] === TileType.FISHING_PIER;
}

function handleInteractKey(): void {
  if (!profile || activeBattle) return;
  if (isOnFishingPier()) {
    audio.click();
    net.fishLagoon();
    return;
  }
  const npc = getNearbyNpc();
  if (npc) {
    audio.click();
    if (npc.role === 'shop') openShop();
    else if (npc.role === 'arena') openArena();
    else if (npc.role === 'houses') openHouses();
    else if (npc.role === 'healer') {
      audio.heal();
      net.healTeam();
    }
    return;
  }
  const other = getNearbyOtherPlayer();
  if (other) {
    openPlayerActions(other);
  }
}

// Modals helpers
const dialogTeam = document.getElementById('dialog-team') as HTMLDialogElement;
const dialogShop = document.getElementById('dialog-shop') as HTMLDialogElement;
const dialogArena = document.getElementById('dialog-arena') as HTMLDialogElement;
const dialogHouses = document.getElementById('dialog-houses') as HTMLDialogElement;
const dialogQuests = document.getElementById('dialog-quests') as HTMLDialogElement;
const dialogGarden = document.getElementById('dialog-garden') as HTMLDialogElement;
const dialogGuestbook = document.getElementById('dialog-guestbook') as HTMLDialogElement;

function openGuestbook(): void {
  if (!profile || !homeData) return;
  audio.click();
  renderGuestbookModal(homeData, (msg) => {
    audio.pet();
    net.signGuestbook(homeData!.ownerId, msg);
  });
  if (!dialogGuestbook.open) dialogGuestbook.showModal();
}

function openGarden(): void {
  if (!profile || !homeData) return;
  audio.click();
  renderGardenModal(homeData, profile, {
    onPlant: (idx, crop) => {
      audio.place();
      net.plantCrop(idx, crop);
    },
    onHarvest: (idx) => {
      audio.coin();
      net.harvestCrop(idx);
    },
    onWater: (ownerId, idx) => {
      audio.heal();
      net.waterCrop(ownerId, idx);
    },
  });
  if (!dialogGarden.open) dialogGarden.showModal();
}

function openQuests(): void {
  if (!profile) return;
  audio.click();
  renderQuestsModal(profile, houseStats, (qid) => {
    audio.coin();
    net.claimQuest(qid);
  });
  if (!dialogQuests.open) dialogQuests.showModal();
}

function openTeam(): void {
  if (!profile) return;
  audio.click();
  renderTeamModal(
    profile,
    (teamIds) => net.setTeam(teamIds),
    (uid) => net.evolveCreature(uid),
    (uid, berry) => {
      audio.heal();
      net.useBerry(uid, berry);
    }
  );
  if (!dialogTeam.open) dialogTeam.showModal();
}

function openShop(): void {
  if (!profile) return;
  audio.click();
  renderShopModal(profile, (t, id) => {
    audio.coin();
    net.buyItem(t, id);
  });
  if (!dialogShop.open) dialogShop.showModal();
}

async function openArena(): Promise<void> {
  if (!profile) return;
  audio.click();
  const lb = await net.getLeaderboard();
  renderArenaModal(
    profile.id,
    Array.from(onlinePlayers.values()),
    lb,
    (targetId) => {
      net.invitePvp(targetId);
      dialogArena.close();
    },
    (targetId) => {
      net.inviteTrade(targetId);
      dialogArena.close();
    }
  );
  if (!dialogArena.open) dialogArena.showModal();
}

async function openHouses(): Promise<void> {
  if (!profile) return;
  const houses = await net.getHouseList();
  renderHousesModal(profile.id, houses, (ownerId) => {
    dialogHouses.close();
    decorateMode = false;
    selectedFurnitureId = null;
    net.changeZone('home', ownerId);
  });
  if (!dialogHouses.open) dialogHouses.showModal();
}

function refreshHomeUi(): void {
  if (!profile) return;
  renderHomeBar(
    zone === 'home' ? homeData : null,
    profile,
    decorateMode,
    selectedFurnitureId,
    (id) => {
      selectedFurnitureId = id;
      refreshHomeUi();
    }
  );
}

// HUD navigation buttons
document.getElementById('btn-go-hub')!.addEventListener('click', () => {
  decorateMode = false;
  net.changeZone('hub');
});
document.getElementById('btn-go-wilds')!.addEventListener('click', () => {
  decorateMode = false;
  net.changeZone('wilds');
});
document.getElementById('btn-go-lagoon')!.addEventListener('click', () => {
  decorateMode = false;
  net.changeZone('lagoon');
});
document.getElementById('btn-go-home')!.addEventListener('click', () => {
  if (!profile) return;
  decorateMode = false;
  net.changeZone('home', profile.id);
});
document.getElementById('btn-open-team')!.addEventListener('click', openTeam);
document.getElementById('btn-open-shop')!.addEventListener('click', openShop);
document.getElementById('btn-open-quests')!.addEventListener('click', openQuests);
document.getElementById('btn-open-arena')!.addEventListener('click', openArena);
document.getElementById('btn-open-houses')!.addEventListener('click', openHouses);

document.getElementById('btn-fish-now')!.addEventListener('click', () => {
  if (!profile || activeBattle) return;
  audio.click();
  net.fishLagoon();
});

for (const btn of document.querySelectorAll<HTMLButtonElement>('.emote-btn')) {
  btn.addEventListener('click', () => {
    const emote = btn.dataset.emote;
    if (!emote || !profile) return;
    audio.click();
    net.sendChat(emote);
  });
}

// Time of day + Audio toggles
const timeBtn = document.getElementById('btn-cycle-time')!;
timeBtn.addEventListener('click', () => {
  audio.click();
  if (timeOfDay === 'day') {
    timeOfDay = 'sunset';
    timeBtn.textContent = '🌇 Soir';
  } else if (timeOfDay === 'sunset') {
    timeOfDay = 'night';
    timeBtn.textContent = '🌙 Nuit';
  } else {
    timeOfDay = 'day';
    timeBtn.textContent = '☀️ Jour';
  }
});

const weatherBtn = document.getElementById('btn-cycle-weather')!;
weatherBtn.addEventListener('click', () => {
  audio.click();
  if (weather === 'clear') {
    weather = 'rain';
    weatherBtn.textContent = '🌧️ Pluie';
  } else if (weather === 'rain') {
    weather = 'sakura';
    weatherBtn.textContent = '🌸 Sakura';
  } else if (weather === 'sakura') {
    weather = 'stars';
    weatherBtn.textContent = '🌠 Étoiles';
  } else {
    weather = 'clear';
    weatherBtn.textContent = '🌤️ Clair';
  }
});

const sfxBtn = document.getElementById('btn-toggle-sfx')!;
sfxBtn.addEventListener('click', () => {
  const on = audio.toggleSfx();
  sfxBtn.textContent = on ? '🔊' : '🔇';
});

const musicBtn = document.getElementById('btn-toggle-music')!;
musicBtn.addEventListener('click', () => {
  const on = audio.toggleMusic();
  musicBtn.textContent = on ? '🎶' : '🎵';
  showToast(on ? '🎶 Musique cozy activée !' : '🎵 Musique mise en pause.');
});

// Touch D-Pad wiring
const touchPad = document.getElementById('touch-pad')!;
document.getElementById('btn-toggle-pad')!.addEventListener('click', () => {
  audio.click();
  touchPad.classList.toggle('visible');
});
for (const btn of touchPad.querySelectorAll<HTMLButtonElement>('[data-key]')) {
  const key = btn.dataset.key!;
  const press = (e: Event) => {
    e.preventDefault();
    keys.add(key);
  };
  const release = (e: Event) => {
    e.preventDefault();
    keys.delete(key);
  };
  btn.addEventListener('pointerdown', press);
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointerleave', release);
  btn.addEventListener('pointercancel', release);
}
document.getElementById('pad-interact')!.addEventListener('click', () => handleInteractKey());

// Home Bar buttons
document.getElementById('btn-home-garden')!.addEventListener('click', openGarden);
document.getElementById('btn-home-guestbook')!.addEventListener('click', openGuestbook);
document.getElementById('btn-home-decorate')!.addEventListener('click', () => {
  audio.click();
  decorateMode = !decorateMode;
  if (!decorateMode) selectedFurnitureId = null;
  else if (profile) {
    const firstAvail = Object.entries(profile.furnitureInventory).find(([, q]) => q > 0)?.[0] ?? null;
    selectedFurnitureId = firstAvail;
  }
  refreshHomeUi();
});
document.getElementById('btn-home-harvest')!.addEventListener('click', () => {
  audio.coin();
  net.harvestHome();
});
document.getElementById('btn-home-adopt')!.addEventListener('click', () => {
  audio.capture();
  net.adoptRare();
});
document.getElementById('btn-home-like')!.addEventListener('click', () => {
  if (homeData) {
    audio.pet();
    net.likeHouse(homeData.ownerId);
  }
});

// Arena Solo Bot button
document.getElementById('btn-start-bot')!.addEventListener('click', () => {
  audio.click();
  dialogArena.close();
  net.startBotDuel();
});

// Invite banner buttons (supports both PvP and Trade invites)
const inviteBanner = document.getElementById('invite-banner')!;
document.getElementById('btn-accept-invite')!.addEventListener('click', () => {
  if (!activeInvite) return;
  audio.click();
  if (activeInvite.kind === 'pvp') {
    net.respondPvp(activeInvite.inviteId, true);
  } else {
    net.respondTrade(activeInvite.inviteId, true);
  }
  activeInvite = null;
  inviteBanner.hidden = true;
});
document.getElementById('btn-decline-invite')!.addEventListener('click', () => {
  if (!activeInvite) return;
  audio.click();
  if (activeInvite.kind === 'pvp') {
    net.respondPvp(activeInvite.inviteId, false);
  } else {
    net.respondTrade(activeInvite.inviteId, false);
  }
  activeInvite = null;
  inviteBanner.hidden = true;
});

// Chat form
const chatForm = document.getElementById('chat-form') as HTMLFormElement;
const chatInput = document.getElementById('chat-input') as HTMLInputElement;
chatForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const txt = chatInput.value.trim();
  if (!txt) return;
  net.sendChat(txt);
  chatInput.value = '';
  chatInput.blur();
});

// Canvas pointer interactions (Decorate, Pet Pix, Adopt Rare, Click NPC/Player)
canvas.addEventListener('mousemove', (e) => {
  if (zone === 'home' && decorateMode) {
    hoverTile = renderer.screenToTile(e.clientX, e.clientY);
  } else {
    hoverTile = null;
  }
});

canvas.addEventListener('click', (e) => {
  if (!profile || activeBattle) return;
  const tile = renderer.screenToTile(e.clientX, e.clientY);
  const worldPos = renderer.screenToWorldTileFloat(e.clientX, e.clientY);

  // 1. Decorate mode in own house
  if (zone === 'home' && decorateMode && homeData && homeData.ownerId === profile.id) {
    const existing = homeData.placedFurniture.find((f) => f.x === tile.x && f.y === tile.y);
    if (existing) {
      audio.place();
      net.removeFurniture(existing.uid);
      return;
    }
    if (selectedFurnitureId) {
      audio.place();
      net.placeFurniture(selectedFurnitureId, tile.x, tile.y);
    } else {
      showToast('Sélectionne un meuble dans la barre ci-dessus pour le poser.');
    }
    return;
  }

  // 1b. Click directly on one of the 4 Potager garden plots (x=5..8, y=10)
  if (zone === 'home' && homeData && tile.y === 10 && tile.x >= 5 && tile.x <= 8) {
    const plotIdx = tile.x - 5;
    const plot = homeData.gardenPlots?.[plotIdx];
    const isOwner = homeData.ownerId === profile.id;
    if (plot?.crop && Date.now() - plot.plantedAt >= plot.growDurationMs && isOwner) {
      audio.coin();
      net.harvestCrop(plotIdx);
      return;
    }
    openGarden();
    return;
  }

  // 2. Click rare creature in garden
  if (
    zone === 'home' &&
    homeData &&
    homeData.ownerId === profile.id &&
    homeData.stats.availableRareSpeciesId
  ) {
    if (Math.hypot(worldPos.x - 16.5, worldPos.y - 12) < 1.3) {
      audio.capture();
      net.adoptRare();
      return;
    }
  }

  // 3. Click a wandering Pix in own house to pet it!
  if (zone === 'home' && homeData && homeData.ownerId === profile.id) {
    for (const pix of wanderingPix) {
      if (Math.hypot(worldPos.x - pix.x, worldPos.y - pix.y) < 1.0) {
        pix.heartTimer = 2.0;
        audio.pet();
        net.petCreature(pix.uid);
        return;
      }
    }
  }

  // 4. Click NPC in Hub
  for (const npc of MAPS[zone].npcs) {
    if (Math.hypot(worldPos.x - npc.x, worldPos.y - npc.y) < 1.2) {
      if (npc.role === 'shop') openShop();
      else if (npc.role === 'arena') openArena();
      else if (npc.role === 'houses') openHouses();
      else if (npc.role === 'healer') {
        audio.heal();
        net.healTeam();
      }
      return;
    }
  }

  // 5. Click another online player to open Player Actions (PvP / Trade / Visit)!
  for (const op of onlinePlayers.values()) {
    if (op.id === profile.id) continue;
    if (Math.hypot(worldPos.x - op.x, worldPos.y - op.y) < 1.2) {
      openPlayerActions(op);
      return;
    }
  }
});

// Network listeners
net.onProfile(({ profile: p, houseStats: hs }) => {
  profile = p;
  houseStats = hs;
  sessionStorage.setItem('pixisland_player_id', p.id);
  const label =
    zone === 'home' && homeData
      ? homeData.ownerId === p.id
        ? 'Ma Maison & Jardin'
        : `Maison de ${homeData.ownerName}`
      : MAPS[zone].name;
  renderHud(p, label, Math.max(1, onlinePlayers.size));

  if (dialogTeam.open) {
    renderTeamModal(
      p,
      (ids) => net.setTeam(ids),
      (uid) => net.evolveCreature(uid),
      (uid, berry) => {
        audio.heal();
        net.useBerry(uid, berry);
      }
    );
  }
  if (dialogShop.open) {
    renderShopModal(p, (t, id) => {
      audio.coin();
      net.buyItem(t, id);
    });
  }
  if (dialogQuests.open) {
    renderQuestsModal(p, hs, (qid) => {
      audio.coin();
      net.claimQuest(qid);
    });
  }
  const qBadge = document.getElementById('quests-badge')!;
  const claimable = countClaimableQuests(p, hs);
  qBadge.textContent = String(claimable);
  qBadge.hidden = claimable === 0;
  if (zone === 'home') refreshHomeUi();
});

net.onWorldSnapshot((snap) => {
  zone = snap.zone;
  homeOwnerId = snap.homeOwnerId;
  onlinePlayers.clear();
  for (const p of snap.players) onlinePlayers.set(p.id, p);

  const spawn = MAPS[zone].spawn;
  selfX = spawn.x;
  selfY = spawn.y;
  selfDir = 'down';
  portalCooldown = 1.0;
  grassSteps = 0;

  if (zone !== 'home') {
    homeData = null;
    wanderingPix = [];
    decorateMode = false;
    selectedFurnitureId = null;
  }

  if (profile) {
    renderHud(profile, MAPS[zone].name, Math.max(1, onlinePlayers.size));
    refreshHomeUi();
  }
});

net.onPlayerJoined((p) => {
  onlinePlayers.set(p.id, p);
  if (profile) {
    renderHud(profile, MAPS[zone].name, Math.max(1, onlinePlayers.size));
  }
});

net.onPlayerMoved((p) => {
  if (profile && p.id === profile.id) return;
  onlinePlayers.set(p.id, p);
});

net.onPlayerLeft(({ id }) => {
  onlinePlayers.delete(id);
  if (profile) {
    renderHud(profile, MAPS[zone].name, Math.max(1, onlinePlayers.size));
  }
});

net.onChat((msg) => {
  appendChatLine(msg.playerName, msg.text);
  const op = onlinePlayers.get(msg.playerId);
  if (op) {
    op.chatText = msg.text;
    op.chatTimestamp = msg.timestamp;
  }
});

net.onHomeData((data) => {
  homeData = data;
  wanderingPix = syncWanderingPix(wanderingPix, data.creatures);
  if (profile) {
    const label =
      data.ownerId === profile.id ? 'Ma Maison & Jardin' : `Maison de ${data.ownerName}`;
    renderHud(profile, label, Math.max(1, onlinePlayers.size));
    refreshHomeUi();
    if (dialogGarden.open) {
      renderGardenModal(data, profile, {
        onPlant: (idx, crop) => {
          audio.place();
          net.plantCrop(idx, crop);
        },
        onHarvest: (idx) => {
          audio.coin();
          net.harvestCrop(idx);
        },
        onWater: (ownerId, idx) => {
          audio.heal();
          net.waterCrop(ownerId, idx);
        },
      });
    }
    if (dialogGuestbook.open) {
      renderGuestbookModal(data, (msg) => {
        audio.pet();
        net.signGuestbook(data.ownerId, msg);
      });
    }
  }
});

net.onBattleUpdate((state) => {
  activeBattle = state.status === 'finished' ? null : state;
  if (!profile) return;
  if (state.status === 'finished') {
    if (state.rewardSummary?.capturedSpeciesId) audio.capture();
    else if (state.winnerId === profile.id) audio.victory();
  } else if (state.turn > 1) {
    audio.attack();
  }
  renderBattleModal(
    state,
    profile.id,
    profile,
    (action) => {
      if (action.type === 'capture') audio.click();
      else if (action.type === 'move') audio.attack();
      net.sendBattleAction(action);
    },
    () => {
      activeBattle = null;
    }
  );
});

net.onDuelInvite((invite) => {
  audio.invite();
  activeInvite = { kind: 'pvp', ...invite };
  document.getElementById(
    'invite-text'
  )!.textContent = `⚔️ ${invite.fromName} (🏆 ${invite.fromRating}) te défie en combat PvP !`;
  inviteBanner.hidden = false;
});

net.onTradeInvite((invite) => {
  audio.invite();
  activeInvite = { kind: 'trade', ...invite };
  document.getElementById(
    'invite-text'
  )!.textContent = `🤝 ${invite.fromName} te propose un échange de Pix !`;
  inviteBanner.hidden = false;
});

net.onTradeUpdate((session) => {
  activeTrade = session.status === 'active' ? session : null;
  if (!profile) return;
  if (session.status === 'completed') audio.trade();
  renderTradeModal(session, profile.id, profile, {
    onOffer: (uid) => {
      audio.click();
      net.offerTradeCreature(session.tradeId, uid);
    },
    onConfirm: () => {
      audio.click();
      net.confirmTrade(session.tradeId);
    },
    onCancel: () => {
      audio.click();
      net.cancelTrade(session.tradeId);
    },
    onClose: () => {
      activeTrade = null;
    },
  });
});

net.onEvolved(() => {
  audio.evolve();
});

net.onToast((msg) => showToast(msg));

// Login dialog setup
const loginDialog = setupLoginDialog(async ({ name, passcode, avatar, starterSpeciesId }) => {
  const existingId = passcode ? undefined : sessionStorage.getItem('pixisland_player_id') ?? undefined;
  const res = await net.login({
    playerId: existingId,
    name,
    passcode,
    avatar,
    starterSpeciesId,
  });
  if (res.ok) {
    loginDialog.close();
    showToast(
      res.isReturning
        ? `🏝️ Bon retour sur PixIsland, ${res.profile?.name} !`
        : `🏝️ Bienvenue sur PixIsland, ${res.profile?.name} !`
    );
  } else {
    showToast(res.error ?? 'Connexion impossible.');
  }
});
loginDialog.showModal();

// Periodic refresh of pending harvest & live garden countdowns
setInterval(() => {
  if (profile && zone === 'home' && homeData) {
    if (homeData.ownerId === profile.id) {
      const liveStats = computeHouseStats(
        profile.placedFurniture,
        profile.creatures,
        profile.lastHarvestAt
      );
      houseStats = liveStats;
      homeData.stats = liveStats;
      refreshHomeHarvestDisplay(liveStats);
    }
    if (dialogGarden.open) {
      renderGardenModal(homeData, profile, {
        onPlant: (idx, crop) => {
          audio.place();
          net.plantCrop(idx, crop);
        },
        onHarvest: (idx) => {
          audio.coin();
          net.harvestCrop(idx);
        },
        onWater: (ownerId, idx) => {
          audio.heal();
          net.waterCrop(ownerId, idx);
        },
      });
    }
  }
}, 2000);

// Game loop
let lastFrame = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (portalCooldown > 0) portalCooldown = Math.max(0, portalCooldown - dt);

  if (profile && !activeBattle && !document.querySelector('dialog[open]')) {
    let dx = 0;
    let dy = 0;
    if (keys.has('w') || keys.has('z') || keys.has('arrowup')) dy -= 1;
    if (keys.has('s') || keys.has('arrowdown')) dy += 1;
    if (keys.has('a') || keys.has('q') || keys.has('arrowleft')) dx -= 1;
    if (keys.has('d') || keys.has('arrowright')) dx += 1;

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;

      if (Math.abs(dx) > Math.abs(dy)) selfDir = dx > 0 ? 'right' : 'left';
      else selfDir = dy > 0 ? 'down' : 'up';

      const speed = 5.4;
      const nextX = selfX + dx * speed * dt;
      const nextY = selfY + dy * speed * dt;
      const map = MAPS[zone];

      const canWalk = (tx: number, ty: number): boolean => {
        const gx = Math.floor(tx);
        const gy = Math.floor(ty);
        if (gx < 0 || gy < 0 || gx >= map.width || gy >= map.height) return false;
        return !isSolidTile(map.tiles[gy][gx]);
      };

      let movedDist = 0;
      if (canWalk(nextX, selfY)) {
        movedDist += Math.abs(nextX - selfX);
        selfX = nextX;
      }
      if (canWalk(selfX, nextY)) {
        movedDist += Math.abs(nextY - selfY);
        selfY = nextY;
      }

      selfWalkPhase += dt * 12;

      // Update local self entry in onlinePlayers map
      const selfEntry = onlinePlayers.get(profile.id);
      if (selfEntry) {
        selfEntry.x = selfX;
        selfEntry.y = selfY;
        selfEntry.dir = selfDir;
      }

      if (now - lastSentMoveAt > 65) {
        lastSentMoveAt = now;
        net.move(Number(selfX.toFixed(2)), Number(selfY.toFixed(2)), selfDir);
      }

      // Check portals
      if (portalCooldown <= 0) {
        for (const p of map.portals) {
          if (selfX >= p.x && selfX <= p.x + p.w && selfY >= p.y && selfY <= p.y + p.h) {
            portalCooldown = 1.2;
            net.changeZone(p.targetZone, p.targetZone === 'home' ? profile.id : undefined);
            break;
          }
        }
      }

      // Check tall grass encounters in Wilds
      if (zone === 'wilds' && movedDist > 0) {
        const gx = Math.floor(selfX);
        const gy = Math.floor(selfY);
        if (map.tiles[gy]?.[gx] === TileType.TALL_GRASS) {
          grassSteps += movedDist;
          if (grassSteps > 2.6) {
            grassSteps = 0;
            if (Math.random() < 0.55) {
              keys.clear();
              net.startWildEncounter();
            }
          }
        }
      }
    }
  }

  // Contextual interaction prompt banner & Lagoon fishing button
  const banner = document.getElementById('interact-banner')!;
  const fishBar = document.getElementById('fish-action-bar')!;
  const onPier = isOnFishingPier();
  fishBar.hidden = !(profile && !activeBattle && onPier);

  if (profile && !activeBattle && !decorateMode) {
    const npc = getNearbyNpc();
    const other = getNearbyOtherPlayer();
    if (onPier) {
      banner.textContent = `🎣 Ponton de pêche — Appuie sur E ou clique sur « Lancer la ligne » !`;
      banner.hidden = false;
    } else if (npc) {
      banner.textContent = `💬 ${npc.name} — ${npc.prompt}`;
      banner.hidden = false;
    } else if (other) {
      banner.textContent = `👋 ${other.name} (🏆 ${other.pvpRating}) — Appuie sur E ou clique (PvP, Échange, Maison) !`;
      banner.hidden = false;
    } else if (zone === 'wilds') {
      banner.textContent = `🌿 Marche dans les herbes hautes pour rencontrer et capturer des Pix sauvages !`;
      banner.hidden = false;
    } else if (zone === 'lagoon') {
      banner.textContent = `🐚 Avance sur les pontons en bois au centre du Lagon pour pêcher des Pix tropicaux & trésors !`;
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }
  } else {
    banner.hidden = true;
  }

  if (zone === 'home') {
    updateWanderingPix(wanderingPix, dt);
  }

  renderer.render(
    {
      zone,
      timeOfDay,
      weather,
      selfId: profile?.id ?? '',
      selfX,
      selfY,
      selfDir,
      selfWalkPhase,
      players: onlinePlayers,
      homeData,
      wanderingPix,
      decorateMode,
      selectedFurnitureId,
      hoverTile,
    },
    now / 1000
  );

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);

// Keep references available for debugging
void houseStats;
void homeOwnerId;
void activeTrade;
