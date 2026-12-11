import type { ZoneId } from './types.js';

export const TILE_SIZE = 32;

export enum TileType {
  WATER = 0,
  SAND = 1,
  GRASS = 2,
  PATH = 3,
  TALL_GRASS = 4,
  TREE = 5,
  FLOWER = 6,
  WOOD_FLOOR = 7,
  WALL = 8,
  ROOF = 9,
  PORTAL_WILDS = 10,
  PORTAL_HUB = 11,
  PORTAL_HOME = 12,
  FOUNTAIN = 13,
  BRIDGE = 14,
  PORTAL_LAGOON = 15,
  PALM = 16,
  CORAL = 17,
  FISHING_PIER = 18,
}

export interface NpcDef {
  id: string;
  name: string;
  role: 'shop' | 'arena' | 'houses' | 'healer';
  x: number;
  y: number;
  color: string;
  hairColor: string;
  prompt: string;
}

export interface PortalDef {
  x: number;
  y: number;
  w: number;
  h: number;
  targetZone: ZoneId;
  label: string;
}

export interface GameMap {
  id: ZoneId;
  name: string;
  width: number;
  height: number;
  spawn: { x: number; y: number };
  tiles: TileType[][];
  npcs: NpcDef[];
  portals: PortalDef[];
}

function makeGrid(w: number, h: number, fill: TileType): TileType[][] {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => fill));
}

function fillRect(
  grid: TileType[][],
  x: number,
  y: number,
  w: number,
  h: number,
  tile: TileType
): void {
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      if (row >= 0 && row < grid.length && col >= 0 && col < grid[0].length) {
        grid[row][col] = tile;
      }
    }
  }
}

function buildHubMap(): GameMap {
  const w = 28;
  const h = 20;
  const g = makeGrid(w, h, TileType.WATER);

  // Island beach + grass
  fillRect(g, 1, 1, w - 2, h - 2, TileType.SAND);
  fillRect(g, 2, 2, w - 4, h - 4, TileType.GRASS);

  // Main cobblestone plaza & cross paths
  fillRect(g, 10, 7, 8, 6, TileType.PATH);
  fillRect(g, 13, 3, 2, 14, TileType.PATH);
  fillRect(g, 3, 9, 22, 2, TileType.PATH);

  // Central fountain
  g[9][13] = TileType.FOUNTAIN;
  g[9][14] = TileType.FOUNTAIN;
  g[10][13] = TileType.FOUNTAIN;
  g[10][14] = TileType.FOUNTAIN;

  // Cozy village buildings (top-left: Shop, top-right: Arena)
  fillRect(g, 4, 3, 5, 2, TileType.ROOF);
  fillRect(g, 4, 5, 5, 2, TileType.WALL);
  g[6][6] = TileType.PATH; // doorway

  fillRect(g, 19, 3, 5, 2, TileType.ROOF);
  fillRect(g, 19, 5, 5, 2, TileType.WALL);
  g[6][21] = TileType.PATH; // doorway

  // Decorative trees & flowers
  const trees: [number, number][] = [
    [2, 2], [3, 2], [24, 2], [25, 2], [2, 17], [3, 17], [24, 17], [25, 17],
    [10, 3], [17, 3], [9, 15], [18, 15], [4, 14], [23, 14],
  ];
  for (const [tx, ty] of trees) g[ty][tx] = TileType.TREE;

  const flowers: [number, number][] = [
    [9, 6], [18, 6], [9, 13], [18, 13], [6, 12], [7, 13], [20, 12], [21, 13],
    [11, 5], [16, 5], [11, 14], [16, 14],
  ];
  for (const [fx, fy] of flowers) g[fy][fx] = TileType.FLOWER;

  // Portals
  // East bridge -> Wilds
  fillRect(g, 25, 9, 2, 2, TileType.PORTAL_WILDS);
  // West bridge -> My Home
  fillRect(g, 1, 9, 2, 2, TileType.PORTAL_HOME);
  // South dock -> Coral Lagoon
  fillRect(g, 13, 17, 2, 2, TileType.PORTAL_LAGOON);

  return {
    id: 'hub',
    name: 'Place de PixIsland',
    width: w,
    height: h,
    spawn: { x: 13.5, y: 12.2 },
    tiles: g,
    npcs: [
      {
        id: 'npc_shop',
        name: 'Léo (Boutique)',
        role: 'shop',
        x: 6.5,
        y: 7.4,
        color: '#e07a5f',
        hairColor: '#5c3d2e',
        prompt: 'Appuie sur E pour ouvrir la Boutique Déco & Graines',
      },
      {
        id: 'npc_arena',
        name: 'Élian (Arène PvP)',
        role: 'arena',
        x: 21.5,
        y: 7.4,
        color: '#7c3aed',
        hairColor: '#1f2937',
        prompt: 'Appuie sur E pour le Classement PvP ou un Duel d’entraînement',
      },
      {
        id: 'npc_houses',
        name: 'Mina (Visites)',
        role: 'houses',
        x: 7.5,
        y: 12.2,
        color: '#2a9d8f',
        hairColor: '#c97b36',
        prompt: 'Appuie sur E pour visiter les maisons des joueurs',
      },
      {
        id: 'npc_healer',
        name: 'Iris (Soin Pix)',
        role: 'healer',
        x: 16.5,
        y: 12.2,
        color: '#ec4899',
        hairColor: '#6d28d9',
        prompt: 'Appuie sur E pour soigner toute ton équipe gratuitement',
      },
    ],
    portals: [
      { x: 25, y: 9, w: 2, h: 2, targetZone: 'wilds', label: 'Clairière Sauvage →' },
      { x: 1, y: 9, w: 2, h: 2, targetZone: 'home', label: '← Ma Maison' },
      { x: 13, y: 17, w: 2, h: 2, targetZone: 'lagoon', label: '↓ Lagon aux Coraux' },
    ],
  };
}

function buildWildsMap(): GameMap {
  const w = 28;
  const h = 20;
  const g = makeGrid(w, h, TileType.WATER);

  fillRect(g, 1, 1, w - 2, h - 2, TileType.GRASS);

  // Border trees
  for (let x = 1; x < w - 1; x++) {
    g[1][x] = TileType.TREE;
    g[h - 2][x] = TileType.TREE;
  }
  for (let y = 1; y < h - 1; y++) {
    g[y][w - 2] = TileType.TREE;
    if (y < 9 || y > 10) g[y][1] = TileType.TREE;
  }

  // Winding dirt path
  fillRect(g, 2, 9, 10, 2, TileType.PATH);
  fillRect(g, 10, 5, 2, 10, TileType.PATH);
  fillRect(g, 12, 13, 10, 2, TileType.PATH);
  fillRect(g, 18, 5, 2, 10, TileType.PATH);

  // Fairy pond in center-top
  fillRect(g, 13, 3, 4, 4, TileType.WATER);
  g[5][13] = TileType.SAND;
  g[5][16] = TileType.SAND;

  // 4 rich tall grass patches for creature encounters
  fillRect(g, 3, 3, 6, 5, TileType.TALL_GRASS);
  fillRect(g, 3, 12, 6, 5, TileType.TALL_GRASS);
  fillRect(g, 13, 8, 4, 4, TileType.TALL_GRASS);
  fillRect(g, 21, 3, 5, 6, TileType.TALL_GRASS);
  fillRect(g, 21, 11, 5, 6, TileType.TALL_GRASS);

  // Flowers
  const flowers: [number, number][] = [
    [9, 4], [9, 7], [12, 7], [17, 12], [20, 9], [15, 15], [14, 16],
  ];
  for (const [fx, fy] of flowers) g[fy][fx] = TileType.FLOWER;

  // West portal back to Hub
  fillRect(g, 1, 9, 1, 2, TileType.PORTAL_HUB);

  return {
    id: 'wilds',
    name: 'Clairière Sauvage',
    width: w,
    height: h,
    spawn: { x: 3.2, y: 10 },
    tiles: g,
    npcs: [],
    portals: [{ x: 1, y: 9, w: 1, h: 2, targetZone: 'hub', label: '← Retour Village' }],
  };
}

function buildHomeMap(): GameMap {
  const w = 24;
  const h = 18;
  const g = makeGrid(w, h, TileType.WATER);

  // Cozy private island
  fillRect(g, 1, 1, w - 2, h - 2, TileType.SAND);
  fillRect(g, 2, 2, w - 4, h - 4, TileType.GRASS);

  // Wooden cottage (interior editable area: x=5..18, y=4..8)
  fillRect(g, 4, 2, 16, 2, TileType.ROOF);
  fillRect(g, 4, 4, 16, 6, TileType.WALL);
  fillRect(g, 5, 4, 14, 5, TileType.WOOD_FLOOR);
  // Open front doorway
  g[9][11] = TileType.WOOD_FLOOR;
  g[9][12] = TileType.WOOD_FLOOR;

  // Garden path to east portal
  fillRect(g, 11, 10, 2, 4, TileType.PATH);
  fillRect(g, 11, 13, 11, 2, TileType.PATH);

  // Decorative flowers & trees around edges
  g[3][2] = TileType.TREE;
  g[3][21] = TileType.TREE;
  g[15][2] = TileType.TREE;
  g[15][21] = TileType.TREE;
  g[10][4] = TileType.FLOWER;
  g[10][19] = TileType.FLOWER;
  g[15][6] = TileType.FLOWER;
  g[15][17] = TileType.FLOWER;

  // Portal east -> Hub
  fillRect(g, 21, 13, 2, 2, TileType.PORTAL_HUB);

  return {
    id: 'home',
    name: 'Maison & Jardin',
    width: w,
    height: h,
    spawn: { x: 11.5, y: 11.2 },
    tiles: g,
    npcs: [],
    portals: [{ x: 21, y: 13, w: 2, h: 2, targetZone: 'hub', label: 'Retour Village →' }],
  };
}

function buildLagoonMap(): GameMap {
  const w = 26;
  const h = 19;
  const g = makeGrid(w, h, TileType.WATER);

  // Tropical sandbar crescent island
  fillRect(g, 3, 2, 20, 6, TileType.SAND);
  fillRect(g, 5, 3, 16, 4, TileType.GRASS);
  fillRect(g, 2, 6, 7, 9, TileType.SAND);
  fillRect(g, 17, 6, 7, 9, TileType.SAND);

  // Central wooden fishing piers extending into the crystal lagoon!
  fillRect(g, 12, 7, 2, 6, TileType.FISHING_PIER);
  fillRect(g, 8, 10, 4, 2, TileType.FISHING_PIER);
  fillRect(g, 14, 10, 4, 2, TileType.FISHING_PIER);

  // Colorful coral reefs in the water
  const corals: [number, number][] = [
    [10, 14], [15, 14], [11, 16], [14, 16], [9, 13], [16, 13],
    [1, 15], [24, 15], [12, 17], [13, 17],
  ];
  for (const [cx, cy] of corals) g[cy][cx] = TileType.CORAL;

  // Tropical palm trees
  const palms: [number, number][] = [
    [4, 2], [7, 3], [18, 3], [21, 2], [3, 9], [3, 13], [22, 9], [22, 13],
  ];
  for (const [px, py] of palms) g[py][px] = TileType.PALM;

  // Flowers
  const flowers: [number, number][] = [
    [9, 4], [16, 4], [6, 5], [19, 5],
  ];
  for (const [fx, fy] of flowers) g[fy][fx] = TileType.FLOWER;

  // North bridge back to Hub
  fillRect(g, 12, 1, 2, 2, TileType.PORTAL_HUB);

  return {
    id: 'lagoon',
    name: 'Lagon aux Coraux',
    width: w,
    height: h,
    spawn: { x: 13, y: 4.5 },
    tiles: g,
    npcs: [],
    portals: [{ x: 12, y: 1, w: 2, h: 2, targetZone: 'hub', label: '↑ Retour Village' }],
  };
}

export const MAPS: Record<ZoneId, GameMap> = {
  hub: buildHubMap(),
  wilds: buildWildsMap(),
  lagoon: buildLagoonMap(),
  home: buildHomeMap(),
};

export function isSolidTile(tile: TileType): boolean {
  return (
    tile === TileType.WATER ||
    tile === TileType.TREE ||
    tile === TileType.PALM ||
    tile === TileType.CORAL ||
    tile === TileType.WALL ||
    tile === TileType.ROOF ||
    tile === TileType.FOUNTAIN
  );
}

export function isIndoorHomeTile(x: number, y: number): boolean {
  const map = MAPS.home;
  if (y < 0 || y >= map.height || x < 0 || x >= map.width) return false;
  return map.tiles[y][x] === TileType.WOOD_FLOOR && y <= 8;
}

export function isGardenHomeTile(x: number, y: number): boolean {
  const map = MAPS.home;
  if (y < 0 || y >= map.height || x < 0 || x >= map.width) return false;
  // Reserve x=5..8, y=10 for the 4 fertile Potager plots
  if (y === 10 && x >= 5 && x <= 8) return false;
  const tile = map.tiles[y][x];
  return (tile === TileType.GRASS || tile === TileType.FLOWER) && y >= 10 && y <= 15 && x >= 3 && x <= 20;
}
