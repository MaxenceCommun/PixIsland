import { CREATURE_SPECIES, CROP_CATALOG, FURNITURE_CATALOG } from '../shared/gameData.js';
import {
  MAPS,
  TILE_SIZE,
  TileType,
  isGardenHomeTile,
  isIndoorHomeTile,
  type GameMap,
} from '../shared/maps.js';
import type {
  CreatureInstance,
  Direction,
  HouseVisitData,
  OnlinePlayerState,
  ZoneId,
} from '../shared/types.js';
import {
  drawCharacterSprite,
  getCreatureSpriteCanvas,
  getFurnitureSpriteCanvas,
} from './pixelArt.js';

export interface WanderingPix {
  uid: string;
  speciesId: string;
  happiness: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  pauseTimer: number;
  heartTimer: number;
}

export type TimeOfDay = 'day' | 'sunset' | 'night';

export interface RenderContextState {
  zone: ZoneId;
  timeOfDay: TimeOfDay;
  selfId: string;
  selfX: number;
  selfY: number;
  selfDir: Direction;
  selfWalkPhase: number;
  players: Map<string, OnlinePlayerState>;
  homeData: HouseVisitData | null;
  wanderingPix: WanderingPix[];
  decorateMode: boolean;
  selectedFurnitureId: string | null;
  hoverTile: { x: number; y: number } | null;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  kind: 'petal' | 'firefly' | 'sparkle';
}

function hash2d(x: number, y: number): number {
  let n = x * 374761393 + y * 668265263;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

export class WorldRenderer {
  private ctx: CanvasRenderingContext2D;
  public cameraX = 0;
  public cameraY = 0;
  public scale = 1.5;
  private particles: AmbientParticle[] = [];
  private lastZone: ZoneId | null = null;
  private lastTimeSec = 0;
  private buddyPositions = new Map<string, { x: number; y: number }>();

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
  }

  private initParticles(zone: ZoneId, map: GameMap): void {
    this.lastZone = zone;
    this.particles = [];
    const count = zone === 'wilds' ? 38 : 26;
    for (let i = 0; i < count; i++) {
      const kind: AmbientParticle['kind'] =
        zone === 'wilds'
          ? i % 3 === 0
            ? 'petal'
            : 'firefly'
          : i % 2 === 0
          ? 'petal'
          : 'sparkle';
      this.particles.push({
        x: Math.random() * map.width * TILE_SIZE,
        y: Math.random() * map.height * TILE_SIZE,
        vx: kind === 'petal' ? 10 + Math.random() * 12 : (Math.random() - 0.5) * 14,
        vy: kind === 'petal' ? 7 + Math.random() * 9 : (Math.random() - 0.5) * 10,
        size: kind === 'petal' ? 3 : 2.5,
        phase: Math.random() * Math.PI * 2,
        kind,
      });
    }
  }

  public screenToTile(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const sy = ((clientY - rect.top) / rect.height) * this.canvas.height;
    const wx = sx / this.scale + this.cameraX;
    const wy = sy / this.scale + this.cameraY;
    return {
      x: Math.floor(wx / TILE_SIZE),
      y: Math.floor(wy / TILE_SIZE),
    };
  }

  public screenToWorldTileFloat(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const sy = ((clientY - rect.top) / rect.height) * this.canvas.height;
    const wx = sx / this.scale + this.cameraX;
    const wy = sy / this.scale + this.cameraY;
    return { x: wx / TILE_SIZE, y: wy / TILE_SIZE };
  }

  public render(state: RenderContextState, timeSec: number): void {
    const map = MAPS[state.zone];
    if (this.lastZone !== state.zone) {
      this.initParticles(state.zone, map);
    }
    const dt = Math.min(0.05, Math.max(0.001, timeSec - this.lastTimeSec));
    this.lastTimeSec = timeSec;

    const ctx = this.ctx;
    const viewW = this.canvas.width / this.scale;
    const viewH = this.canvas.height / this.scale;

    const mapPxW = map.width * TILE_SIZE;
    const mapPxH = map.height * TILE_SIZE;

    let targetCamX = state.selfX * TILE_SIZE - viewW / 2;
    let targetCamY = state.selfY * TILE_SIZE - viewH / 2;

    if (mapPxW <= viewW) {
      targetCamX = (mapPxW - viewW) / 2;
    } else {
      targetCamX = Math.max(0, Math.min(mapPxW - viewW, targetCamX));
    }
    if (mapPxH <= viewH) {
      targetCamY = (mapPxH - viewH) / 2;
    } else {
      targetCamY = Math.max(0, Math.min(mapPxH - viewH, targetCamY));
    }

    this.cameraX += (targetCamX - this.cameraX) * 0.2;
    this.cameraY += (targetCamY - this.cameraY) * 0.2;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#257bb8';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.scale(this.scale, this.scale);
    ctx.translate(-Math.round(this.cameraX), -Math.round(this.cameraY));

    // 1. Detailed terrain tiles
    this.drawTiles(map, timeSec, state.timeOfDay);

    // 2. Landmark architectural props (shop awning, arena banners, central fountain jets, chimneys)
    this.drawLandmarks(map, timeSec);

    // 3. Decorate mode grid overlay
    if (state.zone === 'home' && state.decorateMode) {
      this.drawDecorateOverlay(state);
    }

    // 4. Placed furniture & fertile Potager garden plots in Home
    if (state.zone === 'home' && state.homeData) {
      this.drawGardenPlots(state.homeData, timeSec);
      for (const item of state.homeData.placedFurniture) {
        const px = item.x * TILE_SIZE;
        const py = item.y * TILE_SIZE;
        // Soft ground shadow
        ctx.fillStyle = 'rgba(22, 30, 24, 0.2)';
        ctx.beginPath();
        ctx.ellipse(px + 16, py + 26, 13, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        const sprite = getFurnitureSpriteCanvas(item.furnitureId);
        ctx.drawImage(sprite, px - 2, py - 5, 36, 36);

        // Micro-animations for living cozy furniture
        if (item.furnitureId === 'table_the') {
          const steamY = ((timeSec * 14) % 10);
          ctx.fillStyle = `rgba(255, 255, 255, ${0.65 - steamY * 0.055})`;
          ctx.fillRect(px + 12, py - 2 - steamY, 2, 3);
          ctx.fillRect(px + 18, py - 5 - steamY * 0.8, 2, 3);
        } else if (item.furnitureId === 'cerisier_mini') {
          const pOff = (timeSec * 16 + item.x * 7) % 18;
          ctx.fillStyle = '#ffc2d9';
          ctx.fillRect(px + 6 + Math.sin(timeSec * 2 + item.x) * 6, py + 8 + pOff, 3, 2);
          ctx.fillRect(px + 20 + Math.cos(timeSec * 2.4 + item.y) * 5, py + 4 + ((pOff + 9) % 18), 3, 2);
        }
      }

      // Rare attracted creature shimmering in the garden
      const rareId = state.homeData.stats.availableRareSpeciesId;
      if (rareId) {
        const rx = 16 * TILE_SIZE;
        const ry = 11.5 * TILE_SIZE;
        const pulse = 0.65 + Math.sin(timeSec * 4) * 0.25;
        const grad = ctx.createRadialGradient(rx + 16, ry + 16, 4, rx + 16, ry + 16, 28);
        grad.addColorStop(0, `rgba(255, 244, 155, ${pulse * 0.65})`);
        grad.addColorStop(1, 'rgba(255, 244, 155, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(rx + 16, ry + 16, 28, 0, Math.PI * 2);
        ctx.fill();

        const frame: 0 | 1 = Math.floor(timeSec * 2.5) % 2 === 0 ? 0 : 1;
        const sprite = getCreatureSpriteCanvas(rareId, frame);
        const bob = Math.sin(timeSec * 3.5) * 3;
        ctx.drawImage(sprite, rx - 4, ry - 8 + bob, 42, 42);
        this.drawTag(rx + 16, ry - 14, `🌟 ${CREATURE_SPECIES[rareId].name} (Clic!)`, '#7c3aed');
      }
    }

    // 5. Portal floating signs
    for (const p of map.portals) {
      const cx = (p.x + p.w / 2) * TILE_SIZE;
      const cy = p.y * TILE_SIZE - 8 + Math.sin(timeSec * 3) * 2;
      this.drawTag(cx, cy, p.label, '#1c5d40');
    }

    // 6. Depth-sorted entities (NPCs, Wandering Pix, Online Players)
    const drawables: Array<{ y: number; draw: () => void }> = [];

    for (const npc of map.npcs) {
      drawables.push({
        y: npc.y,
        draw: () => {
          drawCharacterSprite(
            ctx,
            npc.x * TILE_SIZE,
            npc.y * TILE_SIZE,
            34,
            { hairColor: npc.hairColor, outfitColor: npc.color, skinColor: '#f6d2b5' },
            'down',
            timeSec * 1.6,
            npc.role
          );
          this.drawTag(npc.x * TILE_SIZE, npc.y * TILE_SIZE - 36, npc.name, '#3b2e26');
        },
      });
    }

    const animFrame: 0 | 1 = Math.floor(timeSec * 2.6) % 2 === 0 ? 0 : 1;

    if (state.zone === 'home') {
      for (const pix of state.wanderingPix) {
        drawables.push({
          y: pix.y,
          draw: () => {
            const px = pix.x * TILE_SIZE;
            const py = pix.y * TILE_SIZE;
            const sprite = getCreatureSpriteCanvas(pix.speciesId, animFrame);
            const hop =
              pix.pauseTimer <= 0
                ? Math.abs(Math.sin(timeSec * 8)) * 4.5
                : Math.sin(timeSec * 2.2) * 1.4;
            ctx.fillStyle = 'rgba(18, 28, 22, 0.25)';
            ctx.beginPath();
            ctx.ellipse(px, py + 7, 11, 4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.drawImage(sprite, px - 20, py - 26 - hop, 40, 40);
            if (pix.heartTimer > 0 || pix.happiness >= 85) {
              ctx.font = '12px sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(
                pix.heartTimer > 0 ? '💛' : '✨',
                px,
                py - 28 - (pix.heartTimer > 0 ? 5 : 0)
              );
            }
          },
        });
      }
    }

    for (const op of state.players.values()) {
      const isSelf = op.id === state.selfId;
      const tileX = isSelf ? state.selfX : op.x;
      const tileY = isSelf ? state.selfY : op.y;
      const px = tileX * TILE_SIZE;
      const py = tileY * TILE_SIZE;
      const dir = isSelf ? state.selfDir : op.dir;
      const walk = isSelf ? state.selfWalkPhase : 0;

      // Following Buddy Pix (in Hub, Wilds, and Lagoon!)
      if (state.zone !== 'home' && op.leadSpeciesId) {
        const offX = dir === 'left' ? 0.95 : dir === 'right' ? -0.95 : -0.4;
        const offY = dir === 'up' ? 0.9 : dir === 'down' ? -0.85 : 0.25;
        const targetBx = tileX + offX;
        const targetBy = tileY + offY;
        let bp = this.buddyPositions.get(op.id);
        if (!bp || Math.hypot(bp.x - targetBx, bp.y - targetBy) > 5) {
          bp = { x: targetBx, y: targetBy };
          this.buddyPositions.set(op.id, bp);
        } else {
          bp.x += (targetBx - bp.x) * Math.min(1, dt * 6);
          bp.y += (targetBy - bp.y) * Math.min(1, dt * 6);
        }
        const buddyX = bp.x * TILE_SIZE;
        const buddyY = bp.y * TILE_SIZE;
        const movingDist = Math.hypot(targetBx - bp.x, targetBy - bp.y);
        const hop =
          movingDist > 0.12 ? Math.abs(Math.sin(timeSec * 9)) * 4 : Math.sin(timeSec * 2.5) * 1.2;
        const species = op.leadSpeciesId;
        drawables.push({
          y: bp.y,
          draw: () => {
            ctx.fillStyle = 'rgba(18, 28, 22, 0.22)';
            ctx.beginPath();
            ctx.ellipse(buddyX, buddyY + 6, 9, 3.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.drawImage(
              getCreatureSpriteCanvas(species, animFrame),
              buddyX - 16,
              buddyY - 22 - hop,
              32,
              32
            );
          },
        });
      }

      drawables.push({
        y: tileY,
        draw: () => {
          drawCharacterSprite(ctx, px, py, 34, op.avatar, dir, walk);
          const label = op.inBattle ? `⚔️ ${op.name}` : op.name;
          this.drawTag(px, py - 36, label, isSelf ? '#226949' : '#2a4a6e');

          if (op.chatText && op.chatTimestamp && Date.now() - op.chatTimestamp < 6500) {
            this.drawSpeechBubble(px, py - 55, op.chatText);
          }
        },
      });
    }

    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    // 7. Dynamic lighting halos (lanterns & moon fountains in Home + windows at night)
    if (state.zone === 'home' && state.homeData) {
      this.drawLightingHalos(state.homeData, timeSec, state.timeOfDay);
    }

    // 8. Ambient zone particles (petals, fireflies, sparkles)
    this.updateAndDrawParticles(map, dt, timeSec, state.timeOfDay);

    ctx.restore();

    // 9. Time-of-day cozy lighting glaze & vignette
    this.drawCozyVignette(state.zone, state.timeOfDay);
  }

  private drawTiles(map: GameMap, timeSec: number, timeOfDay: TimeOfDay): void {
    const ctx = this.ctx;
    const waveTick = Math.sin(timeSec * 2.4);

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const tile = map.tiles[y][x];
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        const h = hash2d(x, y);

        switch (tile) {
          case TileType.WATER: {
            // Rich ocean gradient + animated glints
            ctx.fillStyle = (x + y) % 2 === 0 ? '#2f93d1' : '#2a8bc9';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);

            // Auto-tiled shallow water & white sea foam along coastlines
            const upLand = y > 0 && map.tiles[y - 1][x] !== TileType.WATER;
            const downLand = y < map.height - 1 && map.tiles[y + 1][x] !== TileType.WATER;
            const leftLand = x > 0 && map.tiles[y][x - 1] !== TileType.WATER;
            const rightLand = x < map.width - 1 && map.tiles[y][x + 1] !== TileType.WATER;
            const foamShift = Math.round(Math.sin(timeSec * 2.5 + x * 0.7 + y * 0.5) * 1.5);

            if (upLand || downLand || leftLand || rightLand) {
              ctx.fillStyle = '#4fb3e6';
              if (upLand) ctx.fillRect(px, py, TILE_SIZE, 9);
              if (downLand) ctx.fillRect(px, py + TILE_SIZE - 9, TILE_SIZE, 9);
              if (leftLand) ctx.fillRect(px, py, 9, TILE_SIZE);
              if (rightLand) ctx.fillRect(px + TILE_SIZE - 9, py, 9, TILE_SIZE);

              ctx.fillStyle = 'rgba(232, 249, 255, 0.85)';
              if (upLand) ctx.fillRect(px + 2, py + 2 + Math.max(0, foamShift), TILE_SIZE - 4, 3);
              if (downLand) ctx.fillRect(px + 2, py + TILE_SIZE - 5 - Math.max(0, foamShift), TILE_SIZE - 4, 3);
              if (leftLand) ctx.fillRect(px + 2 + Math.max(0, foamShift), py + 2, 3, TILE_SIZE - 4);
              if (rightLand) ctx.fillRect(px + TILE_SIZE - 5 - Math.max(0, foamShift), py + 2, 3, TILE_SIZE - 4);
            } else {
              // Deep ocean shimmer ripples
              ctx.fillStyle = '#5ebae8';
              const rx = Math.round(waveTick * 2);
              if (h > 0.45) {
                ctx.fillRect(px + 6 + rx, py + 10, 10, 2);
                ctx.fillRect(px + 14 - rx, py + 22, 8, 2);
              }
              if (h > 0.82) {
                ctx.fillStyle = 'rgba(255,255,255,0.65)';
                ctx.fillRect(px + 12 + rx, py + 15, 3, 2);
              }
            }
            break;
          }

          case TileType.SAND: {
            ctx.fillStyle = h > 0.5 ? '#f5dca0' : '#efd28f';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            // Tiny pebbles & seashells
            ctx.fillStyle = '#d9b56c';
            ctx.fillRect(px + Math.floor(h * 18) + 4, py + Math.floor(((h * 37) % 1) * 18) + 5, 3, 2);
            if (h > 0.84) {
              // Cute pink/cream seashell
              ctx.fillStyle = '#fff3e6';
              ctx.fillRect(px + 14, py + 14, 5, 4);
              ctx.fillStyle = '#f4a5ae';
              ctx.fillRect(px + 15, py + 15, 3, 2);
            }
            break;
          }

          case TileType.GRASS: {
            ctx.fillStyle = (x + y) % 2 === 0 ? '#74c96b' : '#6cc163';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            // Subtle sunlit blades & clover
            if (h > 0.35) {
              ctx.fillStyle = '#57ab4e';
              const bx = 4 + Math.floor(h * 18);
              const by = 6 + Math.floor(((h * 19) % 1) * 16);
              ctx.fillRect(px + bx, py + by, 2, 5);
              ctx.fillRect(px + bx + 4, py + by + 1, 2, 4);
            }
            if (h > 0.78) {
              ctx.fillStyle = '#97e388';
              ctx.fillRect(px + 18, py + 10, 3, 2);
              ctx.fillRect(px + 20, py + 12, 2, 2);
            }
            // Soft grass-to-sand grassy overhang
            if (y < map.height - 1 && map.tiles[y + 1][x] === TileType.SAND) {
              ctx.fillStyle = '#53a34a';
              ctx.fillRect(px, py + TILE_SIZE - 3, TILE_SIZE, 3);
            }
            break;
          }

          case TileType.PATH: {
            ctx.fillStyle = '#d8be98';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            // Multi-stone rounded cobblestones
            const stones = [
              { sx: 2, sy: 2, sw: 13, sh: 11, col: '#ead7b7' },
              { sx: 17, sy: 3, sw: 12, sh: 10, col: '#e3cca7' },
              { sx: 3, sy: 16, sw: 11, sh: 12, col: '#e2cba5' },
              { sx: 16, sy: 15, sw: 13, sh: 13, col: '#eddcc0' },
            ];
            for (const s of stones) {
              ctx.fillStyle = '#b99c74';
              ctx.fillRect(px + s.sx, py + s.sy + 1, s.sw, s.sh);
              ctx.fillStyle = s.col;
              ctx.fillRect(px + s.sx, py + s.sy, s.sw, s.sh - 1);
              ctx.fillStyle = '#f6ebd7';
              ctx.fillRect(px + s.sx + 1, py + s.sy + 1, s.sw - 4, 2);
            }
            // Little mossy speckles between stones
            if (h > 0.7) {
              ctx.fillStyle = '#68b35e';
              ctx.fillRect(px + 14, py + 13, 3, 3);
            }
            break;
          }

          case TileType.TALL_GRASS: {
            ctx.fillStyle = '#479e50';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            const sway = Math.sin(timeSec * 3.1 + x * 0.9 + y * 0.6) * 2;
            // 3 layered grass tufts
            for (let row = 0; row < 3; row++) {
              const ry = py + 5 + row * 9;
              for (let col = 0; col < 4; col++) {
                const rx = px + 3 + col * 7 + (row % 2) * 2;
                ctx.fillStyle = '#256e32';
                ctx.fillRect(rx + sway * 0.6, ry + 2, 4, 7);
                ctx.fillStyle = '#389143';
                ctx.fillRect(rx + sway, ry, 3, 6);
                ctx.fillStyle = '#8be884';
                ctx.fillRect(rx + sway, ry, 2, 2);
              }
            }
            if (h > 0.75) {
              ctx.fillStyle = h > 0.88 ? '#ffe066' : '#a5d8ff';
              ctx.fillRect(px + 12 + sway, py + 11, 3, 3);
            }
            break;
          }

          case TileType.TREE: {
            // Grass underneath
            ctx.fillStyle = '#6cc163';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            // Soft ground shadow
            ctx.fillStyle = 'rgba(20, 42, 24, 0.28)';
            ctx.beginPath();
            ctx.ellipse(px + 16, py + 27, 13, 5, 0, 0, Math.PI * 2);
            ctx.fill();
            // Textured trunk
            ctx.fillStyle = '#5c3a24';
            ctx.fillRect(px + 11, py + 18, 10, 11);
            ctx.fillStyle = '#805336';
            ctx.fillRect(px + 13, py + 18, 4, 10);
            ctx.fillStyle = '#422818';
            ctx.fillRect(px + 18, py + 20, 2, 8);
            // Layered leafy canopy
            ctx.fillStyle = '#1f5e32';
            ctx.fillRect(px + 3, py + 8, 26, 14);
            ctx.fillRect(px + 6, py + 4, 20, 18);
            ctx.fillStyle = '#358c49';
            ctx.fillRect(px + 4, py + 5, 24, 13);
            ctx.fillRect(px + 8, py + 1, 16, 15);
            ctx.fillStyle = '#59b862';
            ctx.fillRect(px + 7, py + 3, 15, 9);
            ctx.fillStyle = '#8be07e';
            ctx.fillRect(px + 9, py + 4, 7, 4);
            ctx.fillRect(px + 18, py + 6, 4, 3);
            // Little blossoms or berries on some trees
            if (h > 0.55) {
              ctx.fillStyle = h > 0.78 ? '#ff8fb1' : '#ffe066';
              ctx.fillRect(px + 8, py + 11, 3, 3);
              ctx.fillRect(px + 20, py + 9, 3, 3);
            }
            break;
          }

          case TileType.FLOWER: {
            ctx.fillStyle = '#74c96b';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            const sway = Math.sin(timeSec * 2.5 + x) * 1;
            const clusters = [
              { fx: 6, fy: 7, col: '#ff7eb3', mid: '#fff3a1' },
              { fx: 19, fy: 10, col: '#c084fc', mid: '#ffffff' },
              { fx: 11, fy: 20, col: '#fde047', mid: '#f97316' },
            ];
            for (const f of clusters) {
              ctx.fillStyle = '#3a8c42';
              ctx.fillRect(px + f.fx + 2, py + f.fy + 5, 2, 4);
              ctx.fillStyle = f.col;
              ctx.fillRect(px + f.fx + sway, py + f.fy, 6, 6);
              ctx.fillStyle = f.mid;
              ctx.fillRect(px + f.fx + 2 + sway, py + f.fy + 2, 2, 2);
            }
            break;
          }

          case TileType.WOOD_FLOOR: {
            ctx.fillStyle = '#e7c391';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = '#f0d2a5';
            ctx.fillRect(px, py + 1, TILE_SIZE, 13);
            ctx.fillStyle = '#d1a46b';
            ctx.fillRect(px, py + 15, TILE_SIZE, 2);
            ctx.fillRect(px, py + 30, TILE_SIZE, 2);
            ctx.fillRect(px + 15, py, 2, 15);
            ctx.fillRect(px + 7, py + 16, 2, 15);
            // Warm interior welcome rug at cottage doorway
            if (map.id === 'home' && y === 9 && (x === 11 || x === 12)) {
              ctx.fillStyle = '#d96b52';
              ctx.fillRect(px + 2, py + 4, TILE_SIZE - 4, TILE_SIZE - 8);
              ctx.fillStyle = '#f7d694';
              ctx.fillRect(px + 5, py + 7, TILE_SIZE - 10, TILE_SIZE - 14);
            }
            break;
          }

          case TileType.WALL: {
            // Cozy half-timbered plaster wall
            ctx.fillStyle = '#fff5e1';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            // Roof overhang shadow on upper wall row
            if (y > 0 && map.tiles[y - 1][x] === TileType.ROOF) {
              ctx.fillStyle = 'rgba(72, 42, 24, 0.22)';
              ctx.fillRect(px, py, TILE_SIZE, 6);
            }
            // Timber beams & stone base plinth
            ctx.fillStyle = '#8b5a3c';
            ctx.fillRect(px, py, TILE_SIZE, 3);
            ctx.fillRect(px, py, 3, TILE_SIZE);
            ctx.fillRect(px + TILE_SIZE - 3, py, 3, TILE_SIZE);
            ctx.fillStyle = '#a89f91';
            ctx.fillRect(px, py + 26, TILE_SIZE, 6);
            ctx.fillStyle = '#857d72';
            ctx.fillRect(px, py + 26, TILE_SIZE, 2);

            // Shuttered window with flower box (glows warm gold in evening/night!)
            if (x % 3 === 1 && y !== 9) {
              ctx.fillStyle = '#6b4226';
              ctx.fillRect(px + 6, py + 7, 20, 14);
              ctx.fillStyle = timeOfDay === 'day' ? '#8be0ff' : '#ffd86b';
              ctx.fillRect(px + 8, py + 9, 16, 10);
              ctx.fillStyle = timeOfDay === 'day' ? '#d9f6ff' : '#fff8c9';
              ctx.fillRect(px + 9, py + 10, 5, 4);
              ctx.fillStyle = '#6b4226';
              ctx.fillRect(px + 15, py + 9, 2, 10);
              ctx.fillRect(px + 8, py + 13, 16, 2);
              // Blooming flower box
              ctx.fillStyle = '#9c6644';
              ctx.fillRect(px + 6, py + 20, 20, 4);
              ctx.fillStyle = '#4ea854';
              ctx.fillRect(px + 8, py + 18, 16, 3);
              ctx.fillStyle = '#ff7597';
              ctx.fillRect(px + 10, py + 17, 3, 3);
              ctx.fillRect(px + 18, py + 17, 3, 3);
            }
            break;
          }

          case TileType.ROOF: {
            // Terracotta tiled shingles (blue-violet roof for Arena on Hub!)
            const isArenaRoof = map.id === 'hub' && x >= 19;
            const base = isArenaRoof ? '#6d4db8' : '#d9664c';
            const dark = isArenaRoof ? '#4d328f' : '#ab4430';
            const light = isArenaRoof ? '#8e6fd6' : '#ed866b';

            ctx.fillStyle = base;
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            for (let row = 0; row < 4; row++) {
              const ry = py + row * 8;
              ctx.fillStyle = dark;
              ctx.fillRect(px, ry + 6, TILE_SIZE, 2);
              for (let col = 0; col < 4; col++) {
                const sx = px + col * 8 + (row % 2) * 4;
                ctx.fillStyle = light;
                ctx.fillRect(sx, ry + 1, 5, 2);
                ctx.fillStyle = dark;
                ctx.fillRect(sx + 6, ry + 1, 2, 5);
              }
            }
            break;
          }

          case TileType.PORTAL_WILDS:
          case TileType.PORTAL_HUB:
          case TileType.PORTAL_HOME:
          case TileType.PORTAL_LAGOON: {
            // Wooden pier bridge with planks, posts & soft fairy glow
            ctx.fillStyle = '#2f93d1';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = '#9c6b43';
            ctx.fillRect(px, py + 2, TILE_SIZE, TILE_SIZE - 4);
            for (let i = 0; i < 4; i++) {
              ctx.fillStyle = i % 2 === 0 ? '#c49160' : '#b88250';
              ctx.fillRect(px + i * 8 + 1, py + 4, 6, TILE_SIZE - 8);
            }
            // Bridge posts
            ctx.fillStyle = '#6b4226';
            ctx.fillRect(px + 2, py + 1, 5, 5);
            ctx.fillRect(px + TILE_SIZE - 7, py + 1, 5, 5);
            ctx.fillRect(px + 2, py + TILE_SIZE - 6, 5, 5);
            ctx.fillRect(px + TILE_SIZE - 7, py + TILE_SIZE - 6, 5, 5);
            // Soft welcoming sparkle
            const glow = 0.25 + Math.sin(timeSec * 3.5) * 0.15;
            ctx.fillStyle = `rgba(255, 245, 165, ${glow})`;
            ctx.fillRect(px + 4, py + 6, TILE_SIZE - 8, TILE_SIZE - 12);
            break;
          }

          case TileType.FISHING_PIER: {
            ctx.fillStyle = '#2ec4d6';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = '#8b5a34';
            ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            for (let i = 0; i < 4; i++) {
              ctx.fillStyle = i % 2 === 0 ? '#d2a26d' : '#c28f59';
              ctx.fillRect(px + 2, py + i * 8 + 2, TILE_SIZE - 4, 6);
            }
            // Little shimmering water ripple marker at pier tips
            if (y === 12 || x === 8 || x === 17) {
              const pulse = 0.5 + Math.sin(timeSec * 4 + x) * 0.4;
              ctx.fillStyle = `rgba(255, 250, 175, ${pulse})`;
              ctx.fillRect(px + 13, py + 13, 6, 6);
            }
            break;
          }

          case TileType.PALM: {
            ctx.fillStyle = '#f5dca0';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = 'rgba(20, 42, 24, 0.22)';
            ctx.beginPath();
            ctx.ellipse(px + 16, py + 27, 12, 4.5, 0, 0, Math.PI * 2);
            ctx.fill();
            // Curved trunk
            ctx.fillStyle = '#8d5b34';
            ctx.fillRect(px + 13, py + 13, 6, 15);
            ctx.fillStyle = '#b57b4a';
            ctx.fillRect(px + 14, py + 13, 3, 14);
            // Swaying tropical palm fronds
            const sway = Math.sin(timeSec * 2.2 + x) * 1.5;
            ctx.fillStyle = '#2d8a4e';
            ctx.fillRect(px + 2 + sway, py + 6, 28, 7);
            ctx.fillRect(px + 6 + sway, py + 2, 20, 12);
            ctx.fillStyle = '#58c468';
            ctx.fillRect(px + 5 + sway, py + 4, 22, 6);
            // Coconuts
            ctx.fillStyle = '#5c341d';
            ctx.fillRect(px + 12, py + 12, 4, 4);
            ctx.fillRect(px + 17, py + 12, 4, 4);
            break;
          }

          case TileType.CORAL: {
            ctx.fillStyle = '#2ec4d6';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = '#5ee2eb';
            ctx.fillRect(px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8);
            const col1 = (x + y) % 2 === 0 ? '#ff6b9d' : '#ff9f43';
            const col2 = (x + y) % 2 === 0 ? '#ffd166' : '#c084fc';
            ctx.fillStyle = col1;
            ctx.fillRect(px + 6, py + 10, 6, 14);
            ctx.fillRect(px + 4, py + 12, 10, 6);
            ctx.fillStyle = col2;
            ctx.fillRect(px + 18, py + 12, 6, 12);
            ctx.fillRect(px + 16, py + 10, 10, 5);
            // Animated bubble
            const bubY = (timeSec * 12 + x * 5) % 12;
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            ctx.fillRect(px + 14, py + 16 - bubY, 3, 3);
            break;
          }

          case TileType.FOUNTAIN: {
            ctx.fillStyle = '#d8be98';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = '#b9b4ad';
            ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            ctx.fillStyle = '#e5e0d8';
            ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            ctx.fillStyle = '#36b5eb';
            ctx.fillRect(px + 5, py + 5, TILE_SIZE - 10, TILE_SIZE - 10);
            ctx.fillStyle = '#9be4ff';
            const splash = Math.round(Math.sin(timeSec * 5 + x + y) * 2);
            ctx.fillRect(px + 10 + splash, py + 10, 8, 4);
            break;
          }

          default: {
            ctx.fillStyle = '#74c96b';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          }
        }
      }
    }
  }

  private drawGardenPlots(homeData: HouseVisitData, timeSec: number): void {
    const ctx = this.ctx;
    const now = Date.now();
    const plots = homeData.gardenPlots ?? [];

    for (let i = 0; i < 4; i++) {
      const gx = 5 + i;
      const gy = 10;
      const px = gx * TILE_SIZE;
      const py = gy * TILE_SIZE;
      const plot = plots[i];

      // Wooden raised garden bed + rich soil
      ctx.fillStyle = '#7a4b2c';
      ctx.fillRect(px + 1, py + 2, TILE_SIZE - 2, TILE_SIZE - 4);
      ctx.fillStyle = '#a36b43';
      ctx.fillRect(px + 2, py + 3, TILE_SIZE - 4, TILE_SIZE - 6);
      const isWatered = Boolean(plot?.crop && plot.wateredBy.length > 0);
      ctx.fillStyle = isWatered ? '#523420' : '#6e472b';
      ctx.fillRect(px + 4, py + 5, TILE_SIZE - 8, TILE_SIZE - 10);
      // Tilled soil furrows
      ctx.fillStyle = isWatered ? '#3f2616' : '#57361f';
      ctx.fillRect(px + 6, py + 9, TILE_SIZE - 12, 2);
      ctx.fillRect(px + 6, py + 15, TILE_SIZE - 12, 2);
      ctx.fillRect(px + 6, py + 21, TILE_SIZE - 12, 2);

      if (!plot || !plot.crop) continue;
      const def = CROP_CATALOG[plot.crop];
      const progress = Math.min(1, Math.max(0, (now - plot.plantedAt) / Math.max(1, plot.growDurationMs)));

      if (progress < 0.45) {
        // Tiny green seedling
        ctx.fillStyle = '#52c45d';
        ctx.fillRect(px + 14, py + 14, 4, 6);
        ctx.fillStyle = '#8ef08d';
        ctx.fillRect(px + 11, py + 12, 4, 3);
        ctx.fillRect(px + 17, py + 12, 4, 3);
      } else if (progress < 1) {
        // Growing leafy bush
        ctx.fillStyle = '#2d8a45';
        ctx.fillRect(px + 9, py + 10, 14, 12);
        ctx.fillStyle = '#58c768';
        ctx.fillRect(px + 11, py + 8, 10, 10);
        ctx.fillStyle = def.color;
        ctx.fillRect(px + 14, py + 11, 4, 4);
      } else {
        // Ripe sparkling harvest!
        const bob = Math.sin(timeSec * 4 + i) * 1.5;
        ctx.fillStyle = 'rgba(255, 245, 150, 0.35)';
        ctx.beginPath();
        ctx.arc(px + 16, py + 14, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2d8a45';
        ctx.fillRect(px + 8, py + 11, 16, 11);
        ctx.fillStyle = '#58c768';
        ctx.fillRect(px + 10, py + 9, 12, 10);
        ctx.fillStyle = def.color;
        ctx.fillRect(px + 10, py + 8 + bob, 5, 5);
        ctx.fillRect(px + 17, py + 9 + bob, 5, 5);
        ctx.fillRect(px + 13, py + 13 + bob, 5, 5);
        ctx.fillStyle = def.accent;
        ctx.fillRect(px + 11, py + 9 + bob, 2, 2);
        ctx.fillRect(px + 18, py + 10 + bob, 2, 2);
      }
    }

    // Small sign label above the potager
    this.drawTag(7 * TILE_SIZE, 10 * TILE_SIZE - 6, '🌱 Potager (Clic!)', '#2d7a47');
  }

  private drawLandmarks(map: GameMap, timeSec: number): void {
    const ctx = this.ctx;

    if (map.id === 'hub') {
      // 1. Shop striped awning (Léo's Boutique at x=4..8, y=5..6)
      const shopX = 4 * TILE_SIZE;
      const shopY = 5 * TILE_SIZE;
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#e05a47' : '#fff8eb';
        ctx.fillRect(shopX + i * 16, shopY - 2, 16, 12);
        ctx.fillStyle = i % 2 === 0 ? '#b83e2e' : '#e6d8be';
        ctx.fillRect(shopX + i * 16, shopY + 10, 16, 3);
      }

      // 2. Arena tournament banners (Élian's Arena at x=19..23, y=5..6)
      const arenaX = 19 * TILE_SIZE;
      const arenaY = 5 * TILE_SIZE;
      const drawBanner = (bx: number) => {
        ctx.fillStyle = '#6d28d9';
        ctx.fillRect(bx, arenaY + 2, 14, 24);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(bx + 3, arenaY + 6, 8, 8);
        ctx.fillStyle = '#6d28d9';
        ctx.fillRect(bx + 5, arenaY + 8, 4, 4);
      };
      drawBanner(arenaX + 10);
      drawBanner(arenaX + 136);

      // 3. Central fountain animated water spire & droplets (center of tiles 13..14, 9..10)
      const fx = 14 * TILE_SIZE;
      const fy = 10 * TILE_SIZE;
      ctx.fillStyle = '#d6d1c9';
      ctx.beginPath();
      ctx.arc(fx, fy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#67d4ff';
      ctx.beginPath();
      ctx.arc(fx, fy, 7, 0, Math.PI * 2);
      ctx.fill();
      // Rising shimmering water droplets
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + timeSec * 1.5;
        const r = 6 + ((timeSec * 18 + i * 4) % 14);
        const dx = Math.cos(a) * r;
        const dy = Math.sin(a) * r - Math.sin(((r - 6) / 14) * Math.PI) * 10;
        ctx.fillStyle = 'rgba(224, 247, 255, 0.9)';
        ctx.fillRect(fx + dx - 1.5, fy + dy - 1.5, 3, 3);
      }

      // 4. Cozy chimney smoke puffs rising from Shop roof
      for (let i = 0; i < 3; i++) {
        const life = (timeSec * 0.55 + i * 0.33) % 1;
        const sx = 5.2 * TILE_SIZE + Math.sin(timeSec * 2 + i) * 5 + life * 10;
        const sy = 3.1 * TILE_SIZE - life * 26;
        ctx.fillStyle = `rgba(255, 250, 244, ${(1 - life) * 0.55})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 4 + life * 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (map.id === 'home') {
      // Cozy chimney on cottage roof with soft smoke
      const cx = 17.5 * TILE_SIZE;
      const cy = 2.4 * TILE_SIZE;
      ctx.fillStyle = '#9c523b';
      ctx.fillRect(cx - 7, cy - 4, 14, 14);
      ctx.fillStyle = '#733827';
      ctx.fillRect(cx - 9, cy - 6, 18, 4);
      for (let i = 0; i < 3; i++) {
        const life = (timeSec * 0.5 + i * 0.33) % 1;
        const sx = cx + Math.sin(timeSec * 2 + i) * 4 + life * 8;
        const sy = cy - 8 - life * 24;
        ctx.fillStyle = `rgba(255, 252, 245, ${(1 - life) * 0.55})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.5 + life * 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawLightingHalos(homeData: HouseVisitData, timeSec: number, timeOfDay: TimeOfDay): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const boost = timeOfDay === 'night' ? 1.8 : timeOfDay === 'sunset' ? 1.35 : 1;

    for (const item of homeData.placedFurniture) {
      const cx = item.x * TILE_SIZE + 16;
      const cy = item.y * TILE_SIZE + 14;
      const pulse = 0.85 + Math.sin(timeSec * 3 + item.x) * 0.15;

      if (item.furnitureId === 'lanterne_luciole') {
        const radius = 58 * pulse * (timeOfDay === 'night' ? 1.25 : 1);
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
        grad.addColorStop(0, `rgba(255, 224, 110, ${Math.min(0.7, 0.34 * boost)})`);
        grad.addColorStop(0.55, `rgba(255, 190, 75, ${Math.min(0.35, 0.14 * boost)})`);
        grad.addColorStop(1, 'rgba(255, 190, 75, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.furnitureId === 'fontaine_lune' || item.furnitureId === 'aquarium_corail') {
        const radius = 66 * pulse * (timeOfDay === 'night' ? 1.25 : 1);
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
        const isAq = item.furnitureId === 'aquarium_corail';
        grad.addColorStop(
          0,
          isAq
            ? `rgba(80, 225, 255, ${Math.min(0.65, 0.32 * boost)})`
            : `rgba(196, 165, 255, ${Math.min(0.68, 0.32 * boost)})`
        );
        grad.addColorStop(0.6, `rgba(155, 190, 255, ${Math.min(0.32, 0.12 * boost)})`);
        grad.addColorStop(1, 'rgba(155, 190, 255, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private updateAndDrawParticles(
    map: GameMap,
    dt: number,
    timeSec: number,
    timeOfDay: TimeOfDay
  ): void {
    const ctx = this.ctx;
    const maxW = map.width * TILE_SIZE;
    const maxH = map.height * TILE_SIZE;

    for (const p of this.particles) {
      if (p.kind === 'petal') {
        p.x += (p.vx + Math.sin(timeSec * 1.8 + p.phase) * 8) * dt;
        p.y += p.vy * dt;
      } else {
        p.x += (p.vx + Math.cos(timeSec * 1.4 + p.phase) * 10) * dt;
        p.y += (p.vy + Math.sin(timeSec * 1.9 + p.phase) * 10) * dt;
      }

      if (p.x > maxW) p.x -= maxW;
      if (p.x < 0) p.x += maxW;
      if (p.y > maxH) p.y -= maxH;
      if (p.y < 0) p.y += maxH;

      const alpha = 0.45 + 0.45 * Math.sin(timeSec * 3.2 + p.phase);
      if (p.kind === 'petal' && timeOfDay !== 'night') {
        ctx.fillStyle = `rgba(255, 205, 224, ${alpha})`;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 2);
      } else if (p.kind === 'firefly' || timeOfDay === 'night') {
        ctx.fillStyle = `rgba(255, 246, 138, ${Math.min(1, alpha * 1.15)})`;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 3, 3);
        ctx.fillStyle = `rgba(255, 246, 138, ${alpha * 0.35})`;
        ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 7, 7);
      } else {
        ctx.fillStyle = `rgba(255, 255, 240, ${alpha * 0.7})`;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
      }
    }
  }

  private drawCozyVignette(zone: ZoneId, timeOfDay: TimeOfDay): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    if (timeOfDay === 'sunset') {
      ctx.fillStyle = 'rgba(255, 146, 72, 0.16)';
      ctx.fillRect(0, 0, w, h);
    } else if (timeOfDay === 'night') {
      ctx.fillStyle = 'rgba(20, 32, 74, 0.36)';
      ctx.fillRect(0, 0, w, h);
    }

    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, h * 0.32, w * 0.5, h * 0.5, w * 0.68);
    grad.addColorStop(0, 'rgba(255, 246, 215, 0.04)');
    grad.addColorStop(
      1,
      timeOfDay === 'night'
        ? 'rgba(10, 16, 38, 0.38)'
        : zone === 'wilds'
        ? 'rgba(12, 34, 24, 0.28)'
        : 'rgba(18, 28, 38, 0.22)'
    );
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  private drawDecorateOverlay(state: RenderContextState): void {
    const ctx = this.ctx;
    const def = state.selectedFurnitureId ? FURNITURE_CATALOG[state.selectedFurnitureId] : null;
    const map = MAPS.home;

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const indoor = isIndoorHomeTile(x, y);
        const garden = isGardenHomeTile(x, y);
        if (!indoor && !garden) continue;
        const valid =
          !def ||
          def.placement === 'any' ||
          (def.placement === 'indoor' && indoor) ||
          (def.placement === 'garden' && garden);
        ctx.strokeStyle = valid ? 'rgba(46, 175, 92, 0.5)' : 'rgba(220, 60, 60, 0.25)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * TILE_SIZE + 0.5, y * TILE_SIZE + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }
    }

    if (state.hoverTile && def) {
      const { x, y } = state.hoverTile;
      const indoor = isIndoorHomeTile(x, y);
      const garden = isGardenHomeTile(x, y);
      const valid =
        (def.placement === 'any' && (indoor || garden)) ||
        (def.placement === 'indoor' && indoor) ||
        (def.placement === 'garden' && garden);
      ctx.fillStyle = valid ? 'rgba(60, 210, 110, 0.35)' : 'rgba(235, 65, 65, 0.35)';
      ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      ctx.globalAlpha = 0.8;
      ctx.drawImage(getFurnitureSpriteCanvas(def.id), x * TILE_SIZE - 2, y * TILE_SIZE - 5, 36, 36);
      ctx.globalAlpha = 1;
    }
  }

  private drawTag(cx: number, y: number, text: string, bg: string): void {
    const ctx = this.ctx;
    ctx.font = 'bold 10px sans-serif';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y - 9, w, 15, 5);
    ctx.fill();
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y - 10, w, 15, 5);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, y + 1);
  }

  private drawSpeechBubble(cx: number, y: number, text: string): void {
    const ctx = this.ctx;
    ctx.font = '10px sans-serif';
    const clipped = text.length > 36 ? text.slice(0, 35) + '…' : text;
    const w = ctx.measureText(clipped).width + 12;
    ctx.fillStyle = 'rgba(255, 252, 245, 0.96)';
    ctx.strokeStyle = '#6e5841';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y - 12, w, 17, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2b241d';
    ctx.textAlign = 'center';
    ctx.fillText(clipped, cx, y);
  }
}

export function syncWanderingPix(
  existing: WanderingPix[],
  creatures: CreatureInstance[]
): WanderingPix[] {
  const byUid = new Map(existing.map((w) => [w.uid, w]));
  const result: WanderingPix[] = [];

  for (let i = 0; i < creatures.length; i++) {
    const c = creatures[i];
    const prev = byUid.get(c.uid);
    if (prev) {
      prev.happiness = c.happiness;
      result.push(prev);
    } else {
      const isIndoor = i % 2 === 0;
      const sx = isIndoor ? 7 + ((i * 2) % 10) : 5 + ((i * 3) % 12);
      const sy = isIndoor ? 5.5 + (i % 3) : 11.2 + (i % 3);
      result.push({
        uid: c.uid,
        speciesId: c.speciesId,
        happiness: c.happiness,
        x: sx,
        y: sy,
        targetX: sx,
        targetY: sy,
        pauseTimer: 1 + Math.random() * 2,
        heartTimer: 0,
      });
    }
  }
  return result;
}

export function updateWanderingPix(list: WanderingPix[], dt: number): void {
  for (const pix of list) {
    if (pix.heartTimer > 0) pix.heartTimer = Math.max(0, pix.heartTimer - dt);
    if (pix.pauseTimer > 0) {
      pix.pauseTimer -= dt;
      if (pix.pauseTimer <= 0) {
        const goIndoor = Math.random() < 0.45;
        pix.targetX = goIndoor ? 6 + Math.random() * 11 : 4 + Math.random() * 14;
        pix.targetY = goIndoor ? 5 + Math.random() * 3.2 : 10.6 + Math.random() * 4.2;
      }
      continue;
    }

    const dx = pix.targetX - pix.x;
    const dy = pix.targetY - pix.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.15) {
      pix.pauseTimer = 1.8 + Math.random() * 2.5;
    } else {
      const speed = 1.4;
      pix.x += (dx / dist) * speed * dt;
      pix.y += (dy / dist) * speed * dt;
    }
  }
}
