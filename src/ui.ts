import { canEvolveCreature } from '../shared/battleEngine.js';
import {
  AVATAR_PRESETS,
  CREATURE_SPECIES,
  CROP_CATALOG,
  FURNITURE_CATALOG,
  HAT_CATALOG,
  QUEST_CATALOG,
  THEME_META,
  TYPE_META,
} from '../shared/gameData.js';
import type {
  AvatarConfig,
  BattleActionPayload,
  BattleState,
  CropType,
  FurnitureTheme,
  HouseStats,
  HouseVisitData,
  LeaderboardEntry,
  OnlinePlayerState,
  PlayerProfile,
  TradeSessionState,
} from '../shared/types.js';
import type { HouseListRow } from './network.js';
import { getCreatureDataUrl, getFurnitureDataUrl } from './pixelArt.js';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function installDialogLightDismissFallback(): void {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e: PointerEvent, dialog: HTMLDialogElement): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

export function showToast(message: string): void {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3800);
}

export function appendChatLine(playerName: string, text: string): void {
  const log = document.getElementById('chat-log');
  if (!log) return;
  const line = document.createElement('div');
  line.className = 'chat-line';
  line.innerHTML = `<strong>${escapeHtml(playerName)} :</strong> ${escapeHtml(text)}`;
  log.appendChild(line);
  while (log.children.length > 30) log.removeChild(log.firstChild!);
  log.scrollTop = log.scrollHeight;
}

export function renderHud(profile: PlayerProfile, zoneLabel: string, onlineCount: number): void {
  const setText = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText('zone-label', zoneLabel);
  setText('online-count', `● ${onlineCount} en ligne`);
  setText('hud-coins', String(profile.coins));
  setText('hud-materials', String(profile.materials));
  setText('hud-seeds', String(profile.seeds));
  setText('hud-rating', String(profile.pvpRating));
}

export function setupLoginDialog(
  onSubmit: (data: {
    name: string;
    passcode?: string;
    avatar: AvatarConfig;
    starterSpeciesId: string;
  }) => void
): HTMLDialogElement {
  const dialog = document.getElementById('dialog-login') as HTMLDialogElement;
  const form = document.getElementById('login-form') as HTMLFormElement;
  const nameInput = document.getElementById('input-name') as HTMLInputElement;
  const passInput = document.getElementById('input-passcode') as HTMLInputElement;

  const savedName = localStorage.getItem('pixisland_last_name');
  if (savedName) nameInput.value = savedName;

  const avatar: AvatarConfig = {
    hairColor: AVATAR_PRESETS.hairColors[0],
    outfitColor: AVATAR_PRESETS.outfitColors[0],
    skinColor: AVATAR_PRESETS.skinColors[0],
  };
  let selectedStarter = 'moussilin';

  const renderSwatches = (
    containerId: string,
    colors: string[],
    getCurrent: () => string,
    onPick: (c: string) => void
  ) => {
    const el = document.getElementById(containerId)!;
    const draw = () => {
      el.innerHTML = '';
      for (const c of colors) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `swatch ${getCurrent() === c ? 'active' : ''}`;
        b.style.background = c;
        b.setAttribute('aria-label', `Couleur ${c}`);
        b.addEventListener('click', () => {
          onPick(c);
          draw();
        });
        el.appendChild(b);
      }
    };
    draw();
  };

  renderSwatches('pick-hair', AVATAR_PRESETS.hairColors, () => avatar.hairColor, (c) => {
    avatar.hairColor = c;
  });
  renderSwatches('pick-outfit', AVATAR_PRESETS.outfitColors, () => avatar.outfitColor, (c) => {
    avatar.outfitColor = c;
  });
  renderSwatches('pick-skin', AVATAR_PRESETS.skinColors, () => avatar.skinColor, (c) => {
    avatar.skinColor = c;
  });

  const starterGrid = document.getElementById('starter-grid')!;
  const starters = ['moussilin', 'gouttely', 'flammiche'];
  const drawStarters = () => {
    starterGrid.innerHTML = '';
    for (const id of starters) {
      const sp = CREATURE_SPECIES[id];
      const meta = TYPE_META[sp.type];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `starter-card ${selectedStarter === id ? 'active' : ''}`;
      btn.innerHTML = `
        <img src="${getCreatureDataUrl(id)}" alt="${sp.name}" />
        <strong>${sp.name}</strong>
        <span class="type-badge" style="background:${meta.bg};color:${meta.color}">${meta.emoji} ${meta.label}</span>
      `;
      btn.addEventListener('click', () => {
        selectedStarter = id;
        drawStarters();
      });
      starterGrid.appendChild(btn);
    }
  };
  drawStarters();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = nameInput.value.trim();
    if (!name) return;
    localStorage.setItem('pixisland_last_name', name);
    const passcode = passInput.value.trim() || undefined;
    onSubmit({ name, passcode, avatar: { ...avatar }, starterSpeciesId: selectedStarter });
  });

  return dialog;
}

export function renderTeamModal(
  profile: PlayerProfile,
  onSaveTeam: (teamIds: string[]) => void,
  onEvolve: (creatureUid: string) => void,
  onUseBerry: (creatureUid: string, berryType: 'heal' | 'xp') => void
): void {
  const list = document.getElementById('team-list')!;
  const dexList = document.getElementById('pixdex-list')!;
  const dexCount = document.getElementById('pixdex-count')!;

  let currentTeam = [...profile.teamIds];
  const healBerries = profile.berriesHeal ?? 0;
  const xpBerries = profile.berriesXp ?? 0;

  const drawCards = () => {
    list.innerHTML = '';
    for (const c of profile.creatures) {
      const sp = CREATURE_SPECIES[c.speciesId];
      const meta = TYPE_META[sp.type];
      const inTeam = currentTeam.includes(c.uid);
      const hpPct = Math.round((c.hp / Math.max(1, c.maxHp)) * 100);
      const hpClass = hpPct < 25 ? 'low' : hpPct < 55 ? 'mid' : '';
      const evolveTargetId = canEvolveCreature(c);
      const evolveHint = sp.evolvesTo
        ? `Évolue en ${CREATURE_SPECIES[sp.evolvesTo].name} (Niv. ${sp.evolveLevel ?? 10} ou Niv. ${
            sp.evolveHappyLevel ?? 8
          } + 💛85)`
        : 'Forme finale ✨';

      const card = document.createElement('div');
      card.className = `pix-card ${inTeam ? 'in-team' : ''}`;
      card.innerHTML = `
        <div class="card-top">
          <img class="sprite-img" src="${getCreatureDataUrl(c.speciesId)}" alt="${sp.name}" />
          <div>
            <strong>${sp.name}</strong> <span class="muted">Niv. ${c.level}</span><br/>
            <span class="type-badge" style="background:${meta.bg};color:${meta.color}">${meta.emoji} ${meta.label}</span>
          </div>
        </div>
        <div class="muted">PV : ${c.hp}/${c.maxHp} • 💛 Bonheur : ${c.happiness}/100${c.happiness >= 80 ? ' (+8%!)' : ''}</div>
        <div class="hp-bar"><div class="hp-fill ${hpClass}" style="width:${hpPct}%"></div></div>
        <div class="muted" style="font-size:0.76rem">${evolveHint}</div>
        <div class="berry-row">
          <button type="button" class="btn btn-soft btn-b-heal" ${healBerries <= 0 ? 'disabled' : ''}>🫐 Soin/+15💛 (${healBerries})</button>
          <button type="button" class="btn btn-soft btn-b-xp" ${xpBerries <= 0 ? 'disabled' : ''}>🍓 +55 XP (${xpBerries})</button>
        </div>
        ${
          evolveTargetId
            ? `<button type="button" class="btn btn-gold btn-evolve">🌟 Faire évoluer en ${CREATURE_SPECIES[evolveTargetId].name} !</button>`
            : ''
        }
        <button type="button" class="btn btn-team-toggle ${inTeam ? 'btn-soft' : 'btn-green'}">
          ${inTeam ? '✓ Dans l’équipe (Retirer)' : '+ Mettre dans l’équipe'}
        </button>
      `;

      card.querySelector('.btn-b-heal')!.addEventListener('click', () => onUseBerry(c.uid, 'heal'));
      card.querySelector('.btn-b-xp')!.addEventListener('click', () => onUseBerry(c.uid, 'xp'));
      const evoBtn = card.querySelector('.btn-evolve');
      if (evoBtn) {
        evoBtn.addEventListener('click', () => onEvolve(c.uid));
      }

      card.querySelector('.btn-team-toggle')!.addEventListener('click', () => {
        if (inTeam) {
          if (currentTeam.length <= 1) {
            showToast('Tu dois garder au moins 1 Pix dans ton équipe !');
            return;
          }
          currentTeam = currentTeam.filter((id) => id !== c.uid);
        } else {
          if (currentTeam.length >= 3) {
            showToast('Ton équipe est complète (3 max). Retire d’abord un Pix.');
            return;
          }
          currentTeam.push(c.uid);
        }
        onSaveTeam(currentTeam);
        drawCards();
      });

      list.appendChild(card);
    }
  };
  drawCards();

  const owned = new Set(profile.creatures.map((c) => c.speciesId));
  const allSpecies = Object.values(CREATURE_SPECIES);
  dexCount.textContent = `${owned.size}/${allSpecies.length}`;
  dexList.innerHTML = '';

  for (const sp of allSpecies) {
    const unlocked = owned.has(sp.id);
    const meta = TYPE_META[sp.type];
    const hint = sp.habitatRequirement
      ? `🏡 Rare : ${sp.habitatRequirement.label}`
      : sp.evolvesFrom
      ? `🌟 Évolution de ${CREATURE_SPECIES[sp.evolvesFrom].name}`
      : sp.id === 'corallin' || sp.id === 'solaia'
      ? '🐚 Pêche dans le Lagon aux Coraux'
      : unlocked
      ? sp.description
      : 'Clairière Sauvage';
    const el = document.createElement('div');
    el.className = `pixdex-item ${unlocked ? '' : 'locked'}`;
    el.innerHTML = `
      <img class="sprite-img" src="${getCreatureDataUrl(sp.id)}" alt="${unlocked ? sp.name : 'Espèce inconnue'}" />
      <strong>${unlocked ? sp.name : '???'}</strong>
      <span class="type-badge" style="background:${meta.bg};color:${meta.color}">${meta.emoji} ${meta.label}</span>
      <span class="muted">${hint}</span>
    `;
    dexList.appendChild(el);
  }
}

export function renderShopModal(
  profile: PlayerProfile,
  onBuy: (itemType: 'furniture' | 'seeds' | 'hat', itemId: string) => void
): void {
  const list = document.getElementById('shop-list')!;
  const hatsList = document.getElementById('hats-list')!;
  const seedBtn = document.getElementById('btn-buy-seeds') as HTMLButtonElement;
  seedBtn.disabled = profile.coins < 25;
  seedBtn.onclick = () => onBuy('seeds', 'seed_pack');

  // Render Wardrobe / Hats
  const ownedHats = new Set(profile.ownedHats ?? ['none']);
  const currentHat = profile.avatar.hat ?? 'none';
  hatsList.innerHTML = '';
  for (const hat of Object.values(HAT_CATALOG)) {
    const owned = ownedHats.has(hat.id);
    const equipped = currentHat === hat.id;
    const canAfford = profile.coins >= hat.priceCoins;
    const card = document.createElement('div');
    card.className = `shop-card ${equipped ? 'in-team' : ''}`;
    card.innerHTML = `
      <div><strong>${hat.emoji} ${hat.name}</strong></div>
      <div class="muted">${hat.description}</div>
      <button type="button" class="btn ${equipped ? 'btn-soft' : owned ? 'btn-green' : 'btn-purple'}" ${
      equipped || (!owned && !canAfford) ? 'disabled' : ''
    }>
        ${equipped ? '✓ Équipé' : owned ? 'Porter' : `Acheter (${hat.priceCoins} 🪙)`}
      </button>
    `;
    card.querySelector('button')!.addEventListener('click', () => onBuy('hat', hat.id));
    hatsList.appendChild(card);
  }

  list.innerHTML = '';
  for (const def of Object.values(FURNITURE_CATALOG)) {
    const theme = THEME_META[def.theme];
    const ownedCount = profile.furnitureInventory[def.id] ?? 0;
    const canAfford = profile.coins >= def.priceCoins && profile.materials >= def.priceMaterials;
    const zoneHint =
      def.placement === 'indoor' ? 'Intérieur' : def.placement === 'garden' ? 'Jardin' : 'Partout';

    const card = document.createElement('div');
    card.className = 'shop-card';
    card.innerHTML = `
      <div class="card-top">
        <img class="sprite-img" src="${getFurnitureDataUrl(def.id)}" alt="${def.name}" />
        <div>
          <strong>${def.name}</strong><br/>
          <span class="pill-small">${theme.emoji} ${theme.label} +${def.themeValue}</span>
        </div>
      </div>
      <div class="muted">${def.description}</div>
      <div class="muted">Confort +${def.comfort} • ${zoneHint} • En stock : ${ownedCount}</div>
      <button type="button" class="btn btn-warm" ${canAfford ? '' : 'disabled'}>
        Acheter (${def.priceCoins} 🪙${def.priceMaterials > 0 ? ` + ${def.priceMaterials} 🪵` : ''})
      </button>
    `;
    card.querySelector('button')!.addEventListener('click', () => onBuy('furniture', def.id));
    list.appendChild(card);
  }
}

export function renderHomeBar(
  homeData: HouseVisitData | null,
  profile: PlayerProfile,
  decorateMode: boolean,
  selectedFurnitureId: string | null,
  onSelectFurniture: (id: string | null) => void
): void {
  const bar = document.getElementById('home-bar')!;
  if (!homeData) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;

  const isOwner = homeData.ownerId === profile.id;
  document.getElementById('home-title')!.textContent = isOwner
    ? '🏡 Ma Maison & Jardin'
    : `🏡 Maison de ${homeData.ownerName}`;
  document.getElementById('home-comfort')!.textContent = `Confort : ${homeData.stats.comfort}`;
  document.getElementById('home-likes')!.textContent = `❤️ ${homeData.likes}`;

  const decoBtn = document.getElementById('btn-home-decorate') as HTMLButtonElement;
  const harvestBtn = document.getElementById('btn-home-harvest') as HTMLButtonElement;
  const adoptBtn = document.getElementById('btn-home-adopt') as HTMLButtonElement;
  const likeBtn = document.getElementById('btn-home-like') as HTMLButtonElement;

  decoBtn.hidden = !isOwner;
  decoBtn.textContent = decorateMode ? '✓ Terminer Déco' : '🪑 Décorer';
  harvestBtn.hidden = !isOwner;
  document.getElementById('home-pending')!.textContent = `${homeData.stats.pendingCoins}🪙${
    homeData.stats.pendingMaterials > 0 ? ` +${homeData.stats.pendingMaterials}🪵` : ''
  }`;

  const rareId = homeData.stats.availableRareSpeciesId;
  adoptBtn.hidden = !(isOwner && rareId);
  if (rareId) {
    adoptBtn.textContent = `🌟 Adopter ${CREATURE_SPECIES[rareId].name} !`;
  }

  likeBtn.hidden = isOwner;
  likeBtn.disabled = homeData.hasLiked;
  likeBtn.textContent = homeData.hasLiked ? '❤️ Cœur envoyé' : '❤️ Laisser un cœur';

  // Theme pills + rare unlock progress hints
  const themesEl = document.getElementById('home-themes')!;
  const themeOrder: FurnitureTheme[] = ['cozy', 'jardin', 'lumiere', 'trophees'];
  themesEl.innerHTML =
    themeOrder
      .map((t) => {
        const m = THEME_META[t];
        return `<span class="pill-small">${m.emoji} ${m.label} : ${homeData.stats.themes[t]}</span>`;
      })
      .join('') +
    `<span class="muted">💡 Théaline : Cozy ≥ 35 • Étoileon : Lumière ≥ 30 &amp; Jardin ≥ 25</span>`;

  // Decorate tray
  const tray = document.getElementById('decorate-tray')!;
  const itemsWrap = document.getElementById('decorate-items')!;
  tray.hidden = !(isOwner && decorateMode);
  if (isOwner && decorateMode) {
    itemsWrap.innerHTML = '';
    const entries = Object.entries(profile.furnitureInventory).filter(([, qty]) => qty > 0);
    if (entries.length === 0) {
      itemsWrap.innerHTML =
        '<span class="muted">Aucun meuble en stock ! Achète des meubles à la Boutique de Léo ou clique sur un meuble posé pour le ranger.</span>';
    } else {
      for (const [id, qty] of entries) {
        const def = FURNITURE_CATALOG[id];
        if (!def) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `deco-btn ${selectedFurnitureId === id ? 'active' : ''}`;
        btn.innerHTML = `<img src="${getFurnitureDataUrl(id)}" alt="${def.name}" /><span>${def.name} (×${qty})</span>`;
        btn.addEventListener('click', () => {
          onSelectFurniture(selectedFurnitureId === id ? null : id);
        });
        itemsWrap.appendChild(btn);
      }
    }
  }
}

export function renderArenaModal(
  selfId: string,
  onlinePlayers: OnlinePlayerState[],
  leaderboard: LeaderboardEntry[],
  onInvitePvp: (targetId: string) => void,
  onInviteTrade: (targetId: string) => void
): void {
  const onlineList = document.getElementById('arena-online-list')!;
  const others = onlinePlayers.filter((p) => p.id !== selfId);
  onlineList.innerHTML = '';
  if (others.length === 0) {
    onlineList.innerHTML =
      '<div class="muted">Aucun autre joueur connecté dans cette zone. Ouvre un 2e onglet pour tester un duel PvP ou un échange !</div>';
  } else {
    for (const op of others) {
      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `
        <span><strong>${escapeHtml(op.name)}</strong> (🏆 ${op.pvpRating})</span>
        <div style="display:flex;gap:5px">
          <button type="button" class="btn btn-green btn-tr" ${op.inBattle ? 'disabled' : ''}>🤝</button>
          <button type="button" class="btn btn-purple btn-pvp" ${op.inBattle ? 'disabled' : ''}>
            ${op.inBattle ? 'En combat' : 'Défier ⚔️'}
          </button>
        </div>
      `;
      row.querySelector('.btn-pvp')!.addEventListener('click', () => onInvitePvp(op.id));
      row.querySelector('.btn-tr')!.addEventListener('click', () => onInviteTrade(op.id));
      onlineList.appendChild(row);
    }
  }

  const lb = document.getElementById('leaderboard-list')!;
  lb.innerHTML = '';
  leaderboard.forEach((entry, idx) => {
    const row = document.createElement('div');
    row.className = 'list-row';
    row.innerHTML = `
      <span><strong>#${idx + 1} ${escapeHtml(entry.name)}</strong> — ${entry.pvpWins} victoire(s) • 🐾 ${entry.creaturesCount}/20 • ❤️ ${entry.houseLikes}</span>
      <span class="pill-small">🏆 ${entry.pvpRating}</span>
    `;
    lb.appendChild(row);
  });
}

export function renderPlayerActionModal(
  target: OnlinePlayerState,
  handlers: {
    onPvp: () => void;
    onTrade: () => void;
    onVisit: () => void;
  }
): void {
  const dialog = document.getElementById('dialog-player-actions') as HTMLDialogElement;
  document.getElementById('player-actions-title')!.textContent = `👋 ${target.name}`;
  document.getElementById(
    'player-actions-sub'
  )!.textContent = `Rang PvP : 🏆 ${target.pvpRating} • ${target.pvpWins} victoire(s)`;

  const pvpBtn = document.getElementById('btn-act-pvp') as HTMLButtonElement;
  const tradeBtn = document.getElementById('btn-act-trade') as HTMLButtonElement;
  const visitBtn = document.getElementById('btn-act-visit') as HTMLButtonElement;

  pvpBtn.disabled = target.inBattle;
  tradeBtn.disabled = target.inBattle;

  pvpBtn.onclick = () => {
    dialog.close();
    handlers.onPvp();
  };
  tradeBtn.onclick = () => {
    dialog.close();
    handlers.onTrade();
  };
  visitBtn.onclick = () => {
    dialog.close();
    handlers.onVisit();
  };

  if (!dialog.open) dialog.showModal();
}

export function renderTradeModal(
  session: TradeSessionState,
  selfId: string,
  profile: PlayerProfile,
  handlers: {
    onOffer: (creatureUid: string) => void;
    onConfirm: () => void;
    onCancel: () => void;
    onClose: () => void;
  }
): void {
  const dialog = document.getElementById('dialog-trade') as HTMLDialogElement;
  if (!dialog.open) dialog.showModal();

  const mySide = session.sides.find((s) => s.playerId === selfId) ?? session.sides[0];
  const oppSide = session.sides.find((s) => s.playerId !== selfId) ?? session.sides[1];

  const badge = document.getElementById('trade-status-badge')!;
  badge.textContent =
    session.status === 'completed'
      ? '✨ Terminé'
      : session.status === 'cancelled'
      ? 'Annulé'
      : 'En cours';

  const renderBox = (side: TradeSessionState['sides'][number], isSelf: boolean) => {
    const c = side.offeredCreature;
    if (!c) {
      return `
        <div class="trade-box">
          <strong>${isSelf ? 'Ton offre' : escapeHtml(side.playerName)}</strong>
          <div class="muted" style="padding:22px 0">Aucun Pix sélectionné</div>
        </div>
      `;
    }
    const sp = CREATURE_SPECIES[c.speciesId];
    const meta = TYPE_META[sp.type];
    return `
      <div class="trade-box ${side.confirmed ? 'confirmed' : ''}">
        <strong>${isSelf ? 'Ton offre' : escapeHtml(side.playerName)}</strong>
        <img class="sprite-img" src="${getCreatureDataUrl(c.speciesId)}" alt="${sp.name}" />
        <div><strong>${sp.name}</strong> <span class="muted">Niv. ${c.level}</span></div>
        <span class="type-badge" style="background:${meta.bg};color:${meta.color}">${meta.emoji} ${meta.label}</span>
        <span class="pill-small">${side.confirmed ? '✓ Confirmé' : 'En attente'}</span>
      </div>
    `;
  };

  document.getElementById('trade-sides')!.innerHTML =
    renderBox(mySide, true) + renderBox(oppSide, false);

  const pickerWrap = document.getElementById('trade-picker-wrap')!;
  const picker = document.getElementById('trade-picker')!;
  pickerWrap.hidden = session.status !== 'active';
  if (session.status === 'active') {
    picker.innerHTML = '';
    for (const c of profile.creatures) {
      const sp = CREATURE_SPECIES[c.speciesId];
      const active = mySide.offeredCreature?.uid === c.uid;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `deco-btn ${active ? 'active' : ''}`;
      btn.innerHTML = `<img src="${getCreatureDataUrl(c.speciesId)}" alt="${sp.name}" /><span>${sp.name} (Niv.${c.level})</span>`;
      btn.addEventListener('click', () => handlers.onOffer(c.uid));
      picker.appendChild(btn);
    }
  }

  const footer = document.getElementById('trade-footer')!;
  footer.innerHTML = '';
  if (session.status !== 'active') {
    const msg = document.createElement('span');
    msg.className = 'muted';
    msg.style.marginRight = 'auto';
    msg.textContent = session.message ?? 'Échange terminé.';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn btn-primary';
    closeBtn.textContent = 'Fermer';
    closeBtn.addEventListener('click', () => {
      dialog.close();
      handlers.onClose();
    });
    footer.append(msg, closeBtn);
  } else {
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-soft';
    cancelBtn.textContent = 'Annuler';
    cancelBtn.addEventListener('click', handlers.onCancel);

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'btn btn-green';
    confirmBtn.disabled = !mySide.offeredCreature || !oppSide.offeredCreature || mySide.confirmed;
    confirmBtn.textContent = mySide.confirmed ? '✓ En attente de confirmation...' : '✓ Confirmer l’échange';
    confirmBtn.addEventListener('click', handlers.onConfirm);

    footer.append(cancelBtn, confirmBtn);
  }
}

export function renderHousesModal(
  selfId: string,
  houses: HouseListRow[],
  onVisit: (ownerId: string) => void
): void {
  const list = document.getElementById('houses-list')!;
  list.innerHTML = '';
  for (const h of houses) {
    const row = document.createElement('div');
    row.className = 'list-row';
    row.innerHTML = `
      <span>
        ${h.isOnline ? '🟢' : '⚪'} <strong>${escapeHtml(h.ownerName)}</strong>${
      h.ownerId === selfId ? ' (Toi)' : ''
    } — Confort ${h.comfort} • 🐾 ${h.creaturesCount} Pix • ❤️ ${h.likes}
      </span>
      <button type="button" class="btn btn-warm">Visiter</button>
    `;
    row.querySelector('button')!.addEventListener('click', () => onVisit(h.ownerId));
    list.appendChild(row);
  }
}

export function renderBattleModal(
  state: BattleState,
  selfId: string,
  profile: PlayerProfile,
  onAction: (action: BattleActionPayload) => void,
  onClose: () => void
): void {
  const dialog = document.getElementById('dialog-battle') as HTMLDialogElement;
  if (!dialog.open) dialog.showModal();

  const myIdx = state.sides[0].playerId === selfId ? 0 : 1;
  const oppIdx = myIdx === 0 ? 1 : 0;
  const mySide = state.sides[myIdx];
  const oppSide = state.sides[oppIdx];
  const myActive = mySide.team[mySide.activeIndex];
  const oppActive = oppSide.team[oppSide.activeIndex];

  const modeTitle =
    state.mode === 'pvp'
      ? `⚔️ Duel PvP : ${mySide.playerName} vs ${oppSide.playerName}`
      : state.mode === 'bot'
      ? `⚔️ Arène : ${mySide.playerName} vs ${oppSide.playerName}`
      : `🌿 Rencontre Sauvage`;

  document.getElementById('battle-title')!.textContent = modeTitle;
  document.getElementById('battle-turn-badge')!.textContent = `Tour ${state.turn}`;

  const renderFighterBox = (side: BattleState['sides'][number], isSelf: boolean) => {
    const f = side.team[side.activeIndex];
    const meta = TYPE_META[f.type];
    const pct = Math.round((f.hp / Math.max(1, f.maxHp)) * 100);
    const hpClass = pct < 25 ? 'low' : pct < 55 ? 'mid' : '';
    const dots = side.team
      .map(
        (m, i) =>
          `<span class="team-dot ${m.hp <= 0 ? 'ko' : ''} ${i === side.activeIndex ? 'active' : ''}">${m.name}</span>`
      )
      .join('');
    return `
      <div class="fighter-box">
        <div class="modal-header">
          <strong>${isSelf ? 'Toi' : escapeHtml(side.playerName)}</strong>
          <span class="type-badge" style="background:${meta.bg};color:${meta.color}">${meta.emoji} ${meta.label}</span>
        </div>
        <div class="team-dots">${dots}</div>
        <div class="fighter-stage">
          <img src="${getCreatureDataUrl(f.speciesId)}" alt="${f.name}" />
        </div>
        <div>
          <strong>${f.name}</strong> <span class="muted">Niv. ${f.level}</span>
          ${f.atkStage > 0 ? `<span class="pill-small">ATK +${f.atkStage}</span>` : ''}
          ${f.defStage > 0 ? `<span class="pill-small">DEF +${f.defStage}</span>` : ''}
        </div>
        <div class="hp-bar"><div class="hp-fill ${hpClass}" style="width:${pct}%"></div></div>
        <div class="muted">PV : ${f.hp} / ${f.maxHp}</div>
      </div>
    `;
  };

  document.getElementById('battle-arena')!.innerHTML =
    renderFighterBox(mySide, true) + renderFighterBox(oppSide, false);

  const logsEl = document.getElementById('battle-logs')!;
  logsEl.innerHTML = state.logs.map((l) => `<div>${escapeHtml(l)}</div>`).join('');
  logsEl.scrollTop = logsEl.scrollHeight;

  const controls = document.getElementById('battle-controls')!;
  controls.innerHTML = '';

  if (state.status === 'finished') {
    const won = state.winnerId === selfId;
    const summary = state.rewardSummary;
    const box = document.createElement('div');
    box.className = 'seed-banner';
    const headline = summary?.capturedSpeciesId
      ? `✨ ${CREATURE_SPECIES[summary.capturedSpeciesId].name} capturé !`
      : state.winnerId
      ? won
        ? '🏆 Victoire !'
        : '💫 Défaite...'
      : 'Combat terminé';
    const rewards = summary
      ? `+${summary.coins} 🪙 • +${summary.materials} 🪵 • +${summary.xpGained} XP${
          summary.ratingDelta !== undefined
            ? ` • Rang ${summary.ratingDelta >= 0 ? '+' : ''}${summary.ratingDelta}`
            : ''
        }`
      : '';
    box.innerHTML = `
      <div>
        <strong>${headline}</strong>
        <div class="muted">${rewards}</div>
      </div>
      <button type="button" class="btn btn-primary" autofocus>Retourner sur PixIsland</button>
    `;
    box.querySelector('button')!.addEventListener('click', () => {
      dialog.close();
      onClose();
    });
    controls.appendChild(box);
    return;
  }

  if (mySide.readyAction) {
    controls.innerHTML = `<div class="muted">⏳ Action verrouillée ! En attente du choix de ${escapeHtml(
      oppSide.playerName
    )}...</div>`;
    return;
  }

  // Move buttons
  const movesGrid = document.createElement('div');
  movesGrid.className = 'moves-grid';
  for (const m of myActive.moves) {
    const meta = TYPE_META[m.type];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'move-btn';
    btn.innerHTML = `
      <div><strong>${m.name}</strong> <span class="type-badge" style="background:${meta.bg};color:${meta.color}">${meta.emoji} ${meta.label}</span></div>
      <div class="muted">${
        m.category === 'attack'
          ? `Puissance ${m.power}`
          : m.category === 'heal'
          ? 'Soin'
          : m.category === 'buff_atk'
          ? 'Boost Attaque'
          : 'Boost Défense'
      } — ${m.description}</div>
    `;
    btn.addEventListener('click', () => onAction({ type: 'move', moveId: m.id }));
    movesGrid.appendChild(btn);
  }
  controls.appendChild(movesGrid);

  // Switch & Special actions
  const sub = document.createElement('div');
  sub.className = 'battle-sub-actions';

  mySide.team.forEach((member, idx) => {
    if (idx === mySide.activeIndex || member.hp <= 0) return;
    const sw = document.createElement('button');
    sw.type = 'button';
    sw.className = 'btn btn-soft';
    sw.textContent = `🔄 Envoyer ${member.name} (${member.hp}/${member.maxHp} PV)`;
    sw.addEventListener('click', () => onAction({ type: 'switch', targetIndex: idx }));
    sub.appendChild(sw);
  });

  const healBerries = profile.berriesHeal ?? 0;
  const berryBtn = document.createElement('button');
  berryBtn.type = 'button';
  berryBtn.className = 'btn btn-sky';
  berryBtn.disabled = healBerries <= 0 || myActive.hp >= myActive.maxHp;
  berryBtn.textContent = `🫐 Baie Sève (+45% PV — ${healBerries})`;
  berryBtn.addEventListener('click', () => onAction({ type: 'berry_heal' }));
  sub.appendChild(berryBtn);

  if (state.mode === 'wild') {
    const cap = document.createElement('button');
    cap.type = 'button';
    cap.className = 'btn btn-green';
    cap.disabled = profile.seeds <= 0;
    cap.textContent = `🌱 Lancer Graine-Lien (${profile.seeds} restantes)`;
    cap.addEventListener('click', () => onAction({ type: 'capture' }));
    sub.appendChild(cap);
  }

  if (state.mode !== 'pvp') {
    const flee = document.createElement('button');
    flee.type = 'button';
    flee.className = 'btn btn-soft';
    flee.textContent = '🏃 Fuir';
    flee.addEventListener('click', () => onAction({ type: 'flee' }));
    sub.appendChild(flee);
  }

  controls.appendChild(sub);
}

export function refreshHomeHarvestDisplay(stats: HouseStats): void {
  const el = document.getElementById('home-pending');
  if (!el) return;
  el.textContent = `${stats.pendingCoins}🪙${
    stats.pendingMaterials > 0 ? ` +${stats.pendingMaterials}🪵` : ''
  }`;
}

export function getQuestValue(
  profile: PlayerProfile,
  houseStats: HouseStats | null,
  metric: 'captures' | 'comfort' | 'battlesWon' | 'fishCaught'
): number {
  const q = profile.quests ?? { captures: 0, battlesWon: 0, fishCaught: 0, claimedIds: [] };
  if (metric === 'comfort') return houseStats?.comfort ?? 0;
  return q[metric];
}

export function countClaimableQuests(
  profile: PlayerProfile,
  houseStats: HouseStats | null
): number {
  const claimed = new Set(profile.quests?.claimedIds ?? []);
  let count = 0;
  for (const quest of QUEST_CATALOG) {
    if (claimed.has(quest.id)) continue;
    if (getQuestValue(profile, houseStats, quest.metric) >= quest.target) count += 1;
  }
  return count;
}

export function renderQuestsModal(
  profile: PlayerProfile,
  houseStats: HouseStats | null,
  onClaim: (questId: string) => void
): void {
  const list = document.getElementById('quests-list')!;
  const claimed = new Set(profile.quests?.claimedIds ?? []);
  list.innerHTML = '';

  for (const quest of QUEST_CATALOG) {
    const val = getQuestValue(profile, houseStats, quest.metric);
    const done = val >= quest.target;
    const isClaimed = claimed.has(quest.id);
    const pct = Math.min(100, Math.round((val / quest.target) * 100));

    const row = document.createElement('div');
    row.className = 'list-row';
    row.style.alignItems = 'center';
    row.innerHTML = `
      <div style="flex:1">
        <strong>${quest.title}</strong>
        <div class="muted">${quest.description} (${Math.min(val, quest.target)}/${quest.target})</div>
        <div class="hp-bar" style="margin-top:4px;max-width:260px">
          <div class="hp-fill" style="width:${pct}%"></div>
        </div>
        <div class="muted" style="font-size:0.76rem;margin-top:3px">
          Récompense : +${quest.rewardCoins} 🪙 • +${quest.rewardMaterials} 🪵 • +${quest.rewardSeeds} 🌱
        </div>
      </div>
      <button type="button" class="btn ${isClaimed ? 'btn-soft' : done ? 'btn-gold' : 'btn-soft'}" ${
      !done || isClaimed ? 'disabled' : ''
    }>
        ${isClaimed ? '✓ Réclamée' : done ? '🎁 Réclamer' : `${pct}%`}
      </button>
    `;
    const btn = row.querySelector('button')!;
    if (done && !isClaimed) {
      btn.addEventListener('click', () => onClaim(quest.id));
    }
    list.appendChild(row);
  }
}

export function renderGardenModal(
  homeData: HouseVisitData,
  profile: PlayerProfile,
  handlers: {
    onPlant: (plotIndex: number, crop: CropType) => void;
    onHarvest: (plotIndex: number) => void;
    onWater: (ownerId: string, plotIndex: number) => void;
  }
): void {
  const isOwner = homeData.ownerId === profile.id;
  document.getElementById('garden-title')!.textContent = isOwner
    ? '🌱 Mon Potager Féerique'
    : `🌱 Potager de ${homeData.ownerName}`;
  document.getElementById('garden-sub')!.textContent = isOwner
    ? `Stock : 🫐 ${profile.berriesHeal ?? 0} Baies Sève • 🍓 ${profile.berriesXp ?? 0} Baies Étoile. Plante, arrose et récolte !`
    : `Aide ${homeData.ownerName} en arrosant ses plantes en cours de pousse (+6 🪙 pour toi) !`;

  const list = document.getElementById('garden-plots-list')!;
  list.innerHTML = '';
  const now = Date.now();
  const plots = homeData.gardenPlots ?? [];

  for (let i = 0; i < 4; i++) {
    const plot = plots[i] ?? { index: i, crop: null, plantedAt: 0, growDurationMs: 45_000, wateredBy: [] };
    const card = document.createElement('div');
    card.className = 'pix-card';

    if (!plot.crop) {
      card.innerHTML = `
        <strong>Parcelle #${i + 1} — Vide</strong>
        <div class="muted">${isOwner ? 'Choisis une graine à planter :' : 'Aucune plante ici pour le moment.'}</div>
      `;
      if (isOwner) {
        const btns = document.createElement('div');
        btns.style.display = 'flex';
        btns.style.flexDirection = 'column';
        btns.style.gap = '5px';
        for (const crop of Object.values(CROP_CATALOG)) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn btn-green';
          b.disabled = profile.coins < crop.priceCoins;
          b.textContent = `${crop.emoji} ${crop.name} (${crop.priceCoins} 🪙 • ${crop.growSeconds}s)`;
          b.title = crop.description;
          b.addEventListener('click', () => handlers.onPlant(i, crop.id));
          btns.appendChild(b);
        }
        card.appendChild(btns);
      }
    } else {
      const def = CROP_CATALOG[plot.crop];
      const elapsed = now - plot.plantedAt;
      const pct = Math.min(100, Math.round((elapsed / Math.max(1, plot.growDurationMs)) * 100));
      const ripe = elapsed >= plot.growDurationMs;
      const remSec = Math.max(0, Math.ceil((plot.growDurationMs - elapsed) / 1000));
      const alreadyWatered = plot.wateredBy.includes(profile.id);

      card.innerHTML = `
        <strong>${def.emoji} ${def.name} (Parcelle #${i + 1})</strong>
        <div class="muted">${ripe ? '✨ Prête à récolter !' : `⏳ Pousse en cours (${remSec}s) • 💧 ×${plot.wateredBy.length}`}</div>
        <div class="hp-bar"><div class="hp-fill" style="width:${pct}%"></div></div>
      `;

      if (ripe && isOwner) {
        const hBtn = document.createElement('button');
        hBtn.type = 'button';
        hBtn.className = 'btn btn-gold';
        hBtn.textContent = '🎁 Récolter !';
        hBtn.addEventListener('click', () => handlers.onHarvest(i));
        card.appendChild(hBtn);
      } else if (!ripe) {
        const wBtn = document.createElement('button');
        wBtn.type = 'button';
        wBtn.className = 'btn btn-sky';
        wBtn.disabled = alreadyWatered;
        wBtn.textContent = alreadyWatered
          ? '💧 Déjà arrosée'
          : isOwner
          ? '💧 Arroser (-45% temps)'
          : '💧 Arroser (+6 🪙)';
        wBtn.addEventListener('click', () => handlers.onWater(homeData.ownerId, i));
        card.appendChild(wBtn);
      }
    }
    list.appendChild(card);
  }
}

export function renderGuestbookModal(
  homeData: HouseVisitData,
  onSign: (message: string) => void
): void {
  document.getElementById('guestbook-title')!.textContent = `📖 Livre d'or de ${homeData.ownerName}`;
  const form = document.getElementById('guestbook-form') as HTMLFormElement;
  const input = document.getElementById('guestbook-input') as HTMLInputElement;
  form.onsubmit = (e) => {
    e.preventDefault();
    const txt = input.value.trim();
    if (!txt) return;
    onSign(txt);
    input.value = '';
  };

  const list = document.getElementById('guestbook-list')!;
  list.innerHTML = '';
  const entries = homeData.guestbook ?? [];
  if (entries.length === 0) {
    list.innerHTML =
      '<div class="muted">Aucun message dans le Livre d’or pour le moment. Sois le premier à signer !</div>';
    return;
  }
  for (const entry of entries) {
    const row = document.createElement('div');
    row.className = 'list-row';
    const dateStr = new Date(entry.createdAt).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    row.innerHTML = `
      <span><strong>${escapeHtml(entry.authorName)} :</strong> ${escapeHtml(entry.message)}</span>
      <span class="muted">${dateStr}</span>
    `;
    list.appendChild(row);
  }
}
