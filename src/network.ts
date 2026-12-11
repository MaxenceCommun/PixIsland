import { io, type Socket } from 'socket.io-client';
import type {
  AvatarConfig,
  BattleActionPayload,
  BattleState,
  CropType,
  Direction,
  DuelInvite,
  HouseStats,
  HouseVisitData,
  LeaderboardEntry,
  OnlinePlayerState,
  PlayerProfile,
  TradeInvite,
  TradeSessionState,
  ZoneId,
} from '../shared/types.js';

export interface HouseListRow {
  ownerId: string;
  ownerName: string;
  comfort: number;
  likes: number;
  creaturesCount: number;
  isOnline: boolean;
}

export class NetworkClient {
  public socket: Socket;

  constructor() {
    this.socket = io({
      transports: ['websocket', 'polling'],
    });
  }

  login(payload: {
    playerId?: string;
    name: string;
    passcode?: string;
    avatar: AvatarConfig;
    starterSpeciesId: string;
  }): Promise<{ ok: boolean; profile?: PlayerProfile; error?: string; isReturning?: boolean }> {
    return new Promise((resolve) => {
      this.socket.emit(
        'player:login',
        payload,
        (res: { ok: boolean; profile?: PlayerProfile; error?: string; isReturning?: boolean }) => {
          resolve(res);
        }
      );
    });
  }

  move(x: number, y: number, dir: Direction): void {
    this.socket.emit('player:move', { x, y, dir });
  }

  changeZone(zone: ZoneId, homeOwnerId?: string): void {
    this.socket.emit('player:zone', { zone, homeOwnerId });
  }

  sendChat(text: string): void {
    this.socket.emit('player:chat', text);
  }

  healTeam(): void {
    this.socket.emit('player:heal');
  }

  setTeam(teamIds: string[]): void {
    this.socket.emit('player:setTeam', teamIds);
  }

  evolveCreature(creatureUid: string): void {
    this.socket.emit('player:evolve', { creatureUid });
  }

  claimQuest(questId: string): void {
    this.socket.emit('quests:claim', { questId });
  }

  fishLagoon(): void {
    this.socket.emit('lagoon:fish');
  }

  useBerry(creatureUid: string, berryType: 'heal' | 'xp'): void {
    this.socket.emit('player:useBerry', { creatureUid, berryType });
  }

  plantCrop(plotIndex: number, crop: CropType): void {
    this.socket.emit('garden:plant', { plotIndex, crop });
  }

  harvestCrop(plotIndex: number): void {
    this.socket.emit('garden:harvest', { plotIndex });
  }

  waterCrop(ownerId: string, plotIndex: number): void {
    this.socket.emit('garden:water', { ownerId, plotIndex });
  }

  inviteTrade(targetPlayerId: string): void {
    this.socket.emit('trade:invite', { targetPlayerId });
  }

  respondTrade(inviteId: string, accept: boolean): void {
    this.socket.emit('trade:respond', { inviteId, accept });
  }

  offerTradeCreature(tradeId: string, creatureUid: string): void {
    this.socket.emit('trade:offer', { tradeId, creatureUid });
  }

  confirmTrade(tradeId: string): void {
    this.socket.emit('trade:confirm', { tradeId });
  }

  cancelTrade(tradeId: string): void {
    this.socket.emit('trade:cancel', { tradeId });
  }

  buyItem(itemType: 'furniture' | 'seeds' | 'hat', itemId: string): void {
    this.socket.emit('shop:buy', { itemType, itemId });
  }

  signGuestbook(ownerId: string, message: string): void {
    this.socket.emit('home:signGuestbook', { ownerId, message });
  }

  placeFurniture(furnitureId: string, x: number, y: number): void {
    this.socket.emit('home:placeFurniture', { furnitureId, x, y });
  }

  removeFurniture(uid: string): void {
    this.socket.emit('home:removeFurniture', { uid });
  }

  harvestHome(): void {
    this.socket.emit('home:harvest');
  }

  petCreature(creatureUid: string): void {
    this.socket.emit('home:petCreature', { creatureUid });
  }

  adoptRare(): void {
    this.socket.emit('home:adoptRare');
  }

  likeHouse(ownerId: string): void {
    this.socket.emit('home:like', { ownerId });
  }

  getHouseList(): Promise<HouseListRow[]> {
    return new Promise((resolve) => {
      this.socket.emit('home:list', (rows: HouseListRow[]) => resolve(rows ?? []));
    });
  }

  getLeaderboard(): Promise<LeaderboardEntry[]> {
    return new Promise((resolve) => {
      this.socket.emit('leaderboard:get', (rows: LeaderboardEntry[]) => resolve(rows ?? []));
    });
  }

  startWildEncounter(): void {
    this.socket.emit('wild:startEncounter');
  }

  startBotDuel(): void {
    this.socket.emit('pvp:startBot');
  }

  invitePvp(targetPlayerId: string): void {
    this.socket.emit('pvp:invite', { targetPlayerId });
  }

  respondPvp(inviteId: string, accept: boolean): void {
    this.socket.emit('pvp:respond', { inviteId, accept });
  }

  sendBattleAction(action: BattleActionPayload): void {
    this.socket.emit('battle:action', action);
  }

  onProfile(cb: (data: { profile: PlayerProfile; houseStats: HouseStats }) => void): void {
    this.socket.on('player:profile', cb);
  }

  onWorldSnapshot(
    cb: (data: { zone: ZoneId; homeOwnerId?: string; players: OnlinePlayerState[] }) => void
  ): void {
    this.socket.on('world:snapshot', cb);
  }

  onPlayerJoined(cb: (p: OnlinePlayerState) => void): void {
    this.socket.on('world:playerJoined', cb);
  }

  onPlayerMoved(cb: (p: OnlinePlayerState) => void): void {
    this.socket.on('world:playerMoved', cb);
  }

  onPlayerLeft(cb: (data: { id: string }) => void): void {
    this.socket.on('world:playerLeft', cb);
  }

  onChat(
    cb: (msg: { playerId: string; playerName: string; text: string; timestamp: number }) => void
  ): void {
    this.socket.on('world:chat', cb);
  }

  onHomeData(cb: (data: HouseVisitData) => void): void {
    this.socket.on('home:data', cb);
  }

  onBattleUpdate(cb: (state: BattleState) => void): void {
    this.socket.on('battle:update', cb);
  }

  onDuelInvite(cb: (invite: DuelInvite) => void): void {
    this.socket.on('pvp:inviteReceived', cb);
  }

  onTradeInvite(cb: (invite: TradeInvite) => void): void {
    this.socket.on('trade:inviteReceived', cb);
  }

  onTradeUpdate(cb: (session: TradeSessionState) => void): void {
    this.socket.on('trade:update', cb);
  }

  onEvolved(cb: (data: { oldName: string; newName: string; speciesId: string }) => void): void {
    this.socket.on('player:evolved', cb);
  }

  onToast(cb: (msg: string) => void): void {
    this.socket.on('toast', cb);
  }
}
