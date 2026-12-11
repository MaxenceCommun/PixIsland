export type ElementType = 'flore' | 'onde' | 'braise' | 'brise' | 'terre' | 'fee';

export type FurnitureTheme = 'cozy' | 'jardin' | 'lumiere' | 'trophees';

export type ZoneId = 'hub' | 'wilds' | 'lagoon' | 'home';

export type Direction = 'down' | 'up' | 'left' | 'right';

export interface MoveDef {
  id: string;
  name: string;
  type: ElementType;
  category: 'attack' | 'heal' | 'buff_atk' | 'buff_def';
  power: number;
  accuracy: number;
  description: string;
}

export interface CreatureSpecies {
  id: string;
  name: string;
  type: ElementType;
  rarity: 'commun' | 'peu_commun' | 'rare_habitat' | 'evolution';
  isStarter?: boolean;
  evolvesTo?: string;
  evolvesFrom?: string;
  evolveLevel?: number;
  evolveHappyLevel?: number;
  baseHp: number;
  baseAtk: number;
  baseDef: number;
  baseSpd: number;
  moves: string[];
  description: string;
  habitatRequirement?: {
    label: string;
    cozy?: number;
    jardin?: number;
    lumiere?: number;
  };
  palette: {
    primary: string;
    secondary: string;
    accent: string;
    outline: string;
  };
}

export interface CreatureInstance {
  uid: string;
  speciesId: string;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  happiness: number; // 0..100
}

export interface FurnitureDef {
  id: string;
  name: string;
  theme: FurnitureTheme;
  placement: 'indoor' | 'garden' | 'any';
  priceCoins: number;
  priceMaterials: number;
  comfort: number;
  themeValue: number;
  description: string;
  color: string;
  accent: string;
}

export interface PlacedFurniture {
  uid: string;
  furnitureId: string;
  x: number;
  y: number;
}

export type HatId =
  | 'none'
  | 'chapeau_paille'
  | 'couronne_fleurs'
  | 'bonnet_renard'
  | 'bandeau_arene'
  | 'couronne_etoile';

export interface AvatarConfig {
  hairColor: string;
  outfitColor: string;
  skinColor: string;
  hat?: HatId;
}

export interface GuestbookEntry {
  id: string;
  authorId: string;
  authorName: string;
  message: string;
  createdAt: number;
}

export type CropType = 'baie_seve' | 'baie_etoile' | 'fleur_dor';

export interface GardenPlot {
  index: number; // 0..3
  crop: CropType | null;
  plantedAt: number;
  growDurationMs: number;
  wateredBy: string[];
}

export interface QuestProgress {
  captures: number;
  battlesWon: number;
  fishCaught: number;
  claimedIds: string[];
}

export interface PlayerProfile {
  id: string;
  name: string;
  avatar: AvatarConfig;
  coins: number;
  materials: number;
  seeds: number; // Graines-Lien pour capturer
  berriesHeal?: number; // Baies Sève (+40% PV ou +15 Bonheur)
  berriesXp?: number; // Baies Étoile (+50 XP)
  pvpWins: number;
  pvpLosses: number;
  pvpRating: number;
  creatures: CreatureInstance[];
  teamIds: string[]; // up to 3 creature uids
  furnitureInventory: Record<string, number>;
  placedFurniture: PlacedFurniture[];
  gardenPlots?: GardenPlot[];
  ownedHats?: HatId[];
  guestbook?: GuestbookEntry[];
  houseLikes: number;
  likedHouseIds: string[];
  lastHarvestAt: number;
  quests?: QuestProgress;
}

export interface OnlinePlayerState {
  id: string;
  name: string;
  avatar: AvatarConfig;
  zone: ZoneId;
  homeOwnerId?: string;
  x: number;
  y: number;
  dir: Direction;
  pvpRating: number;
  pvpWins: number;
  inBattle: boolean;
  leadSpeciesId?: string;
  chatText?: string;
  chatTimestamp?: number;
}

export interface HouseStats {
  comfort: number;
  themes: Record<FurnitureTheme, number>;
  availableRareSpeciesId: string | null;
  pendingCoins: number;
  pendingMaterials: number;
}

export interface HouseVisitData {
  ownerId: string;
  ownerName: string;
  ownerAvatar: AvatarConfig;
  placedFurniture: PlacedFurniture[];
  gardenPlots: GardenPlot[];
  guestbook: GuestbookEntry[];
  creatures: CreatureInstance[];
  likes: number;
  hasLiked: boolean;
  stats: HouseStats;
}

export interface BattleFighter {
  uid: string;
  speciesId: string;
  name: string;
  type: ElementType;
  level: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  spd: number;
  atkStage: number;
  defStage: number;
  happiness: number;
  moves: MoveDef[];
}

export interface BattleSide {
  playerId: string;
  playerName: string;
  isBot?: boolean;
  team: BattleFighter[];
  activeIndex: number;
  readyAction: boolean;
}

export interface BattleState {
  battleId: string;
  mode: 'pvp' | 'bot' | 'wild';
  turn: number;
  status: 'active' | 'finished';
  winnerId?: string;
  sides: [BattleSide, BattleSide];
  logs: string[];
  rewardSummary?: {
    coins: number;
    materials: number;
    xpGained: number;
    ratingDelta?: number;
    capturedSpeciesId?: string;
  };
}

export type BattleActionPayload =
  | { type: 'move'; moveId: string }
  | { type: 'switch'; targetIndex: number }
  | { type: 'capture' }
  | { type: 'berry_heal' }
  | { type: 'flee' };

export interface DuelInvite {
  inviteId: string;
  fromId: string;
  fromName: string;
  fromRating: number;
}

export interface TradeInvite {
  inviteId: string;
  fromId: string;
  fromName: string;
}

export interface TradeSideState {
  playerId: string;
  playerName: string;
  offeredCreature: CreatureInstance | null;
  confirmed: boolean;
}

export interface TradeSessionState {
  tradeId: string;
  status: 'active' | 'completed' | 'cancelled';
  sides: [TradeSideState, TradeSideState];
  message?: string;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  pvpRating: number;
  pvpWins: number;
  creaturesCount: number;
  houseLikes: number;
}
