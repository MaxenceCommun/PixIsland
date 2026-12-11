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
  getCreatureSpriteImage,
  getFurnitureSpriteImage,
  getPropImage,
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
export type WeatherMode = 'clear' | 'rain' | 'sakura' | 'stars';

export interface RenderContextState {
  zone: ZoneId;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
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
  public scale = 1.75;
  private particles: AmbientParticle[] = [];
  private lastZone: ZoneId | null = null;
  private lastTimeSec = 0;
  private buddyPositions = new Map<string, { x: number; y: number }>();

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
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
        vx: kind === 'petal' ? 9 + Math.random() * 10 : (Math.random() - 0.5) * 12,
        vy: kind === 'petal' ? 6 + Math.random() * 8 : (Math.random() - 0.5) * 9,
        size: kind === 'petal' ? 3.5 : 2.5,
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

    this.cameraX += (targetCamX - this.cameraX) * 0.18;
    this.cameraY += (targetCamY - this.cameraY) * 0.18;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Smooth sunlit ocean backdrop
    const oceanGrad = ctx.createLinearGradient(0, 0, 0, this.canvas.height);
    oceanGrad.addColorStop(0, '#309fd8');
    oceanGrad.addColorStop(0.5, '#298ec7');
    oceanGrad.addColorStop(1, '#1d72a8');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    ctx.scale(this.scale, this.scale);
    ctx.translate(-this.cameraX, -this.cameraY);

    // 1. Hand-painted smooth terrain (ocean waves, rounded sand coastlines, sunlit meadow, cobblestones, home interior)
    this.drawPaintedTerrain(map, timeSec, state.timeOfDay);

    // 2. Decorate mode grid overlay in Home
    if (state.zone === 'home' && state.decorateMode) {
      this.drawDecorateOverlay(state);
    }

    // 3. Garden plots in Home (ground layer)
    if (state.zone === 'home' && state.homeData) {
      this.drawGardenPlots(state.homeData, timeSec);
    }

    // 4. Flat rugs drawn beneath entities
    if (state.zone === 'home' && state.homeData) {
      for (const item of state.homeData.placedFurniture) {
        if (item.furnitureId !== 'tapis_mousse' && item.furnitureId !== 'bassin_nenuphar') continue;
        const px = item.x * TILE_SIZE;
        const py = item.y * TILE_SIZE;
        const img = getFurnitureSpriteImage(item.furnitureId);
        if (img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, px - 8, py - 6, 48, 48);
        }
      }
    }

    // 5. Depth-sorted 3/4 illustrated props, buildings, trees, furniture, creatures & characters!
    const drawables: Array<{ y: number; draw: () => void }> = [];

    // Hub illustrated architectural landmarks (Shop, Arena, Fountain)
    if (map.id === 'hub') {
      drawables.push({
        y: 6.7,
        draw: () => {
          const shopImg = getPropImage('shop_building');
          const cx = 6.5 * TILE_SIZE;
          const by = 6.9 * TILE_SIZE;
          ctx.fillStyle = 'rgba(20, 38, 26, 0.22)';
          ctx.beginPath();
          ctx.ellipse(cx, by - 4, 80, 22, 0, 0, Math.PI * 2);
          ctx.fill();
          if (shopImg.complete && shopImg.naturalWidth > 0) {
            ctx.drawImage(shopImg, cx - 88, by - 148, 176, 158);
          }
          // Soft chimney smoke
          this.drawChimneySmoke(cx - 32, by - 134, timeSec);
        },
      });
      drawables.push({
        y: 6.7,
        draw: () => {
          const arenaImg = getPropImage('arena_building');
          const cx = 21.5 * TILE_SIZE;
          const by = 6.9 * TILE_SIZE;
          ctx.fillStyle = 'rgba(20, 38, 26, 0.22)';
          ctx.beginPath();
          ctx.ellipse(cx, by - 4, 82, 22, 0, 0, Math.PI * 2);
          ctx.fill();
          if (arenaImg.complete && arenaImg.naturalWidth > 0) {
            ctx.drawImage(arenaImg, cx - 90, by - 150, 180, 160);
          }
        },
      });
      drawables.push({
        y: 10.6,
        draw: () => {
          const fImg = getPropImage('fountain');
          const cx = 14 * TILE_SIZE;
          const cy = 10 * TILE_SIZE;
          ctx.fillStyle = 'rgba(20, 38, 26, 0.18)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + 20, 42, 16, 0, 0, Math.PI * 2);
          ctx.fill();
          if (fImg.complete && fImg.naturalWidth > 0) {
            ctx.drawImage(fImg, cx - 44, cy - 44, 88, 88);
          }
          // Animated sparkling water drops
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + timeSec * 1.8;
            const r = 8 + ((timeSec * 20 + i * 5) % 18);
            const dx = Math.cos(a) * r;
            const dy = Math.sin(a) * r * 0.6 - Math.sin(((r - 8) / 18) * Math.PI) * 14;
            ctx.fillStyle = 'rgba(230, 250, 255, 0.85)';
            ctx.beginPath();
            ctx.arc(cx + dx, cy - 10 + dy, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        },
      });
    }

    // Environment props from map tiles (Trees, Palms, Corals, Flowers)
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const tile = map.tiles[y][x];
        if (tile === TileType.TREE) {
          drawables.push({
            y: y + 0.85,
            draw: () => {
              const img = getPropImage('tree_oak');
              const cx = (x + 0.5) * TILE_SIZE;
              const by = (y + 0.92) * TILE_SIZE;
              ctx.fillStyle = 'rgba(22, 46, 26, 0.22)';
              ctx.beginPath();
              ctx.ellipse(cx, by, 20, 8, 0, 0, Math.PI * 2);
              ctx.fill();
              if (img.complete && img.naturalWidth > 0) {
                const sway = Math.sin(timeSec * 1.4 + x * 0.7) * 1.2;
                ctx.drawImage(img, cx - 30 + sway, by - 58, 60, 62);
              }
            },
          });
        } else if (tile === TileType.PALM) {
          drawables.push({
            y: y + 0.85,
            draw: () => {
              const img = getPropImage('palm_tree');
              const cx = (x + 0.5) * TILE_SIZE;
              const by = (y + 0.92) * TILE_SIZE;
              ctx.fillStyle = 'rgba(22, 46, 26, 0.2)';
              ctx.beginPath();
              ctx.ellipse(cx, by, 18, 7, 0, 0, Math.PI * 2);
              ctx.fill();
              if (img.complete && img.naturalWidth > 0) {
                const sway = Math.sin(timeSec * 1.8 + x) * 1.8;
                ctx.drawImage(img, cx - 32 + sway, by - 62, 64, 66);
              }
            },
          });
        } else if (tile === TileType.CORAL) {
          drawables.push({
            y: y + 0.6,
            draw: () => {
              const img = getPropImage('coral_reef');
              const cx = (x + 0.5) * TILE_SIZE;
              const cy = (y + 0.55) * TILE_SIZE;
              if (img.complete && img.naturalWidth > 0) {
                ctx.drawImage(img, cx - 20, cy - 22, 40, 40);
              }
              const bubY = (timeSec * 14 + x * 5) % 14;
              ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
              ctx.beginPath();
              ctx.arc(cx + 4, cy - 8 - bubY, 2, 0, Math.PI * 2);
              ctx.fill();
            },
          });
        } else if (tile === TileType.FLOWER) {
          drawables.push({
            y: y + 0.4,
            draw: () => {
              const img = getPropImage('flower_bush');
              const cx = (x + 0.5) * TILE_SIZE;
              const cy = (y + 0.55) * TILE_SIZE;
              if (img.complete && img.naturalWidth > 0) {
                const sway = Math.sin(timeSec * 2 + x) * 1;
                ctx.drawImage(img, cx - 18 + sway, cy - 20, 36, 36);
              }
            },
          });
        }
      }
    }

    // Placed standing furniture in Home
    if (state.zone === 'home' && state.homeData) {
      for (const item of state.homeData.placedFurniture) {
        if (item.furnitureId === 'tapis_mousse' || item.furnitureId === 'bassin_nenuphar') continue;
        drawables.push({
          y: item.y + 0.85,
          draw: () => {
            const cx = (item.x + 0.5) * TILE_SIZE;
            const by = (item.y + 0.9) * TILE_SIZE;
            ctx.fillStyle = 'rgba(24, 34, 24, 0.2)';
            ctx.beginPath();
            ctx.ellipse(cx, by - 2, 16, 6, 0, 0, Math.PI * 2);
            ctx.fill();
            const img = getFurnitureSpriteImage(item.furnitureId);
            if (img.complete && img.naturalWidth > 0) {
              ctx.drawImage(img, cx - 24, by - 46, 48, 48);
            }
            if (item.furnitureId === 'table_the') {
              const steamY = (timeSec * 14) % 12;
              ctx.fillStyle = `rgba(255, 255, 255, ${0.65 - steamY * 0.045})`;
              ctx.beginPath();
              ctx.arc(cx - 3, by - 36 - steamY, 2.5, 0, Math.PI * 2);
              ctx.arc(cx + 4, by - 40 - steamY * 0.8, 2, 0, Math.PI * 2);
              ctx.fill();
            }
          },
        });
      }

      // Rare attracted creature shimmering in the garden
      const rareId = state.homeData.stats.availableRareSpeciesId;
      if (rareId) {
        drawables.push({
          y: 12.2,
          draw: () => {
            const rx = 16.5 * TILE_SIZE;
            const ry = 12 * TILE_SIZE;
            const pulse = 0.65 + Math.sin(timeSec * 4) * 0.25;
            const grad = ctx.createRadialGradient(rx, ry - 12, 4, rx, ry - 12, 34);
            grad.addColorStop(0, `rgba(255, 244, 155, ${pulse * 0.7})`);
            grad.addColorStop(1, 'rgba(255, 244, 155, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(rx, ry - 12, 34, 0, Math.PI * 2);
            ctx.fill();
            this.drawIllustratedCreature(rareId, rx, ry, 54, timeSec, false);
            this.drawTag(rx, ry - 52, `🌟 ${CREATURE_SPECIES[rareId].name} (Clic!)`, '#7c3aed');
          },
        });
      }
    }

    // NPCs
    for (const npc of map.npcs) {
      drawables.push({
        y: npc.y,
        draw: () => {
          drawCharacterSprite(
            ctx,
            npc.x * TILE_SIZE,
            npc.y * TILE_SIZE,
            36,
            { hairColor: npc.hairColor, outfitColor: npc.color, skinColor: '#f8d5b8' },
            'down',
            timeSec * 1.5,
            npc.role
          );
          this.drawTag(npc.x * TILE_SIZE, npc.y * TILE_SIZE - 50, npc.name, '#3b2e26');
        },
      });
    }

    // Living Wandering Pix in Home
    if (state.zone === 'home') {
      for (const pix of state.wanderingPix) {
        drawables.push({
          y: pix.y,
          draw: () => {
            const px = pix.x * TILE_SIZE;
            const py = pix.y * TILE_SIZE;
            this.drawIllustratedCreature(pix.speciesId, px, py, 46, timeSec, pix.pauseTimer <= 0);
            if (pix.heartTimer > 0 || pix.happiness >= 85) {
              ctx.font = '13px sans-serif';
              ctx.textAlign = 'center';
              ctx.fillText(
                pix.heartTimer > 0 ? '💛' : '✨',
                px,
                py - 40 - (pix.heartTimer > 0 ? 5 : 0)
              );
            }
          },
        });
      }
    }

    // Online Players + Following Buddy Pix
    for (const op of state.players.values()) {
      const isSelf = op.id === state.selfId;
      const tileX = isSelf ? state.selfX : op.x;
      const tileY = isSelf ? state.selfY : op.y;
      const px = tileX * TILE_SIZE;
      const py = tileY * TILE_SIZE;
      const dir = isSelf ? state.selfDir : op.dir;
      const walk = isSelf ? state.selfWalkPhase : 0;

      if (state.zone !== 'home' && op.leadSpeciesId) {
        const offX = dir === 'left' ? 1.05 : dir === 'right' ? -1.05 : -0.48;
        const offY = dir === 'up' ? 0.95 : dir === 'down' ? -0.9 : 0.25;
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
        const moving = Math.hypot(targetBx - bp.x, targetBy - bp.y) > 0.12;
        const species = op.leadSpeciesId;
        drawables.push({
          y: bp.y,
          draw: () => {
            this.drawIllustratedCreature(species, buddyX, buddyY, 38, timeSec, moving);
          },
        });
      }

      drawables.push({
        y: tileY,
        draw: () => {
          drawCharacterSprite(ctx, px, py, 36, op.avatar, dir, walk);
          const label = op.inBattle ? `⚔️ ${op.name}` : op.name;
          this.drawTag(px, py - 50, label, isSelf ? '#226949' : '#2a4a6e');
          if (op.chatText && op.chatTimestamp && Date.now() - op.chatTimestamp < 6500) {
            this.drawSpeechBubble(px, py - 70, op.chatText);
          }
        },
      });
    }

    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw();

    // 6. Portal floating signs
    for (const p of map.portals) {
      const cx = (p.x + p.w / 2) * TILE_SIZE;
      const cy = p.y * TILE_SIZE - 8 + Math.sin(timeSec * 3) * 2;
      this.drawTag(cx, cy, p.label, '#1c5d40');
    }

    // 7. Dynamic lighting halos (lanterns, moon fountains, aquariums)
    if (state.zone === 'home' && state.homeData) {
      this.drawLightingHalos(state.homeData, timeSec, state.timeOfDay);
    }

    // 8. Ambient zone particles
    this.updateAndDrawParticles(map, dt, timeSec, state.timeOfDay);

    ctx.restore();

    // 9. Time-of-day cozy lighting glaze & vignette
    this.drawCozyVignette(state.zone, state.timeOfDay);

    // 10. Animated weather layer
    if (state.weather !== 'clear') {
      this.drawWeatherOverlay(state.weather, timeSec);
    }
  }

  private drawIllustratedCreature(
    speciesId: string,
    cx: number,
    baseY: number,
    size: number,
    timeSec: number,
    isHopping: boolean
  ): void {
    const ctx = this.ctx;
    const img = getCreatureSpriteImage(speciesId);
    const hop = isHopping ? Math.abs(Math.sin(timeSec * 8.5)) * 5 : 0;
    const breath = Math.sin(timeSec * 3.4 + cx * 0.05) * 0.035;
    const scaleX = 1 + breath;
    const scaleY = 1 - breath;

    // Soft oval ground shadow
    ctx.fillStyle = 'rgba(20, 36, 24, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 4, size * 0.34, size * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();

    if (img.complete && img.naturalWidth > 0) {
      ctx.save();
      ctx.translate(cx, baseY + 4 - hop);
      ctx.scale(scaleX, scaleY);
      ctx.drawImage(img, -size / 2, -size, size, size);
      ctx.restore();
    }
  }

  private drawPaintedTerrain(map: GameMap, timeSec: number, timeOfDay: TimeOfDay): void {
    const ctx = this.ctx;

    // Subtle animated ocean waves across the whole map
    ctx.strokeStyle = 'rgba(210, 244, 255, 0.25)';
    ctx.lineWidth = 2;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (map.tiles[y][x] !== TileType.WATER) continue;
        if ((x + y * 3) % 4 === 0) {
          const wx = x * TILE_SIZE + 8 + Math.sin(timeSec * 1.8 + x + y) * 3;
          const wy = y * TILE_SIZE + 16;
          ctx.beginPath();
          ctx.arc(wx, wy, 7, Math.PI * 0.15, Math.PI * 0.85);
          ctx.stroke();
        }
      }
    }

    // 1. Shallow turquoise water halo around land tiles
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const t = map.tiles[y][x];
        if (t === TileType.WATER || t === TileType.CORAL) continue;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        ctx.fillStyle = 'rgba(96, 218, 242, 0.55)';
        ctx.beginPath();
        ctx.roundRect(px - 10, py - 10, TILE_SIZE + 20, TILE_SIZE + 20, 16);
        ctx.fill();
      }
    }

    // Animated white coastal foam ring
    const foamPulse = 3 + Math.sin(timeSec * 2.5) * 1.5;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const t = map.tiles[y][x];
        if (t === TileType.WATER || t === TileType.CORAL || t === TileType.FISHING_PIER) continue;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        ctx.fillStyle = 'rgba(240, 252, 255, 0.72)';
        ctx.beginPath();
        ctx.roundRect(
          px - foamPulse,
          py - foamPulse,
          TILE_SIZE + foamPulse * 2,
          TILE_SIZE + foamPulse * 2,
          12
        );
        ctx.fill();
      }
    }

    // 2. Smooth golden sand beach base for all non-water tiles
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const t = map.tiles[y][x];
        if (
          t === TileType.WATER ||
          t === TileType.CORAL ||
          t === TileType.FISHING_PIER ||
          t === TileType.PORTAL_HUB ||
          t === TileType.PORTAL_WILDS ||
          t === TileType.PORTAL_HOME ||
          t === TileType.PORTAL_LAGOON
        )
          continue;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        ctx.fillStyle = '#f5dea6';
        ctx.beginPath();
        ctx.roundRect(px - 1, py - 1, TILE_SIZE + 2, TILE_SIZE + 2, 10);
        ctx.fill();
      }
    }

    // Soft sand pebbles
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (map.tiles[y][x] !== TileType.SAND) continue;
        const h = hash2d(x, y);
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        ctx.fillStyle = 'rgba(204, 165, 96, 0.45)';
        ctx.beginPath();
        ctx.ellipse(px + 8 + h * 14, py + 10 + ((h * 19) % 1) * 12, 3, 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Lush painted sunlit meadow grass layer
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const t = map.tiles[y][x];
        if (
          t !== TileType.GRASS &&
          t !== TileType.TALL_GRASS &&
          t !== TileType.TREE &&
          t !== TileType.FLOWER &&
          t !== TileType.PATH &&
          t !== TileType.FOUNTAIN &&
          t !== TileType.WALL &&
          t !== TileType.ROOF
        )
          continue;
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        // Soft sunlit meadow variation
        const patch = Math.sin(x * 0.45) * Math.cos(y * 0.45);
        ctx.fillStyle = patch > 0.25 ? '#84d46e' : patch < -0.25 ? '#6ec262' : '#79cc68';
        ctx.beginPath();
        ctx.roundRect(px - 2, py - 2, TILE_SIZE + 4, TILE_SIZE + 4, 10);
        ctx.fill();
      }
    }

    // Subtle organic grass blades on meadow
    ctx.strokeStyle = 'rgba(68, 148, 62, 0.42)';
    ctx.lineWidth = 1.4;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (map.tiles[y][x] !== TileType.GRASS) continue;
        const h = hash2d(x, y);
        if (h < 0.4) continue;
        const bx = x * TILE_SIZE + 6 + h * 18;
        const by = y * TILE_SIZE + 14 + ((h * 23) % 1) * 12;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx - 2, by - 5, bx - 4, by - 6);
        ctx.moveTo(bx + 2, by);
        ctx.quadraticCurveTo(bx + 4, by - 5, bx + 5, by - 7);
        ctx.stroke();
      }
    }

    // 4. Paths, Tall Grass, Bridges, Fishing Piers & Home Cottage Interior
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const tile = map.tiles[y][x];
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        const h = hash2d(x, y);

        if (tile === TileType.PATH || tile === TileType.FOUNTAIN) {
          // Soft organic painted sandy village road (zero repetitive grid!)
          ctx.fillStyle = '#d7be93';
          ctx.beginPath();
          ctx.roundRect(px - 4, py - 4, TILE_SIZE + 8, TILE_SIZE + 8, 12);
          ctx.fill();
          ctx.fillStyle = '#ead7b4';
          ctx.beginPath();
          ctx.roundRect(px - 2, py - 2, TILE_SIZE + 4, TILE_SIZE + 4, 10);
          ctx.fill();

          // Organic varied flat stepping stones (seeded per tile so no grid repetition)
          const count = h > 0.45 ? 2 : 1;
          for (let s = 0; s < count; s++) {
            const h1 = hash2d(x * 3 + s, y * 5 + s);
            const h2 = hash2d(x * 7 + s, y * 11 + s);
            const rx = px + 6 + h1 * 18;
            const ry = py + 6 + h2 * 18;
            const rw = 5 + (h1 * 5);
            const rh = 3.5 + (h2 * 3.5);
            ctx.fillStyle = s % 2 === 0 ? '#f4e8d0' : '#dfcaa4';
            ctx.strokeStyle = 'rgba(156, 124, 82, 0.32)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(rx, ry, rw, rh, (h1 - 0.5) * 0.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        } else if (tile === TileType.TALL_GRASS) {
          // Lush painted emerald tall-grass patch with curved swaying blades
          ctx.fillStyle = '#4ba856';
          ctx.beginPath();
          ctx.roundRect(px - 2, py - 2, TILE_SIZE + 4, TILE_SIZE + 4, 10);
          ctx.fill();
          const sway = Math.sin(timeSec * 2.8 + x * 0.8 + y * 0.6) * 2.6;
          for (let i = 0; i < 6; i++) {
            const bx = px + 5 + (i % 3) * 10 + (i >= 3 ? 3 : 0);
            const by = py + (i < 3 ? 14 : 26);
            ctx.strokeStyle = i % 2 === 0 ? '#2b7d39' : '#89e87e';
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.quadraticCurveTo(bx + sway * 0.5, by - 7, bx + sway, by - 11);
            ctx.stroke();
          }
          if (h > 0.72) {
            ctx.fillStyle = h > 0.86 ? '#fff08a' : '#b8e4ff';
            ctx.beginPath();
            ctx.arc(px + 15 + sway * 0.5, py + 12, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (
          tile === TileType.PORTAL_WILDS ||
          tile === TileType.PORTAL_HUB ||
          tile === TileType.PORTAL_HOME ||
          tile === TileType.PORTAL_LAGOON ||
          tile === TileType.FISHING_PIER
        ) {
          // Seamless continuous wooden boardwalk bridge/pier planks (no box seams!)
          const isHorizBridge =
            tile === TileType.PORTAL_HOME ||
            tile === TileType.PORTAL_WILDS ||
            (tile === TileType.PORTAL_HUB && map.id !== 'lagoon');
          ctx.fillStyle = '#9c6a40';
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          if (isHorizBridge) {
            for (let i = 0; i < 4; i++) {
              ctx.fillStyle = i % 2 === 0 ? '#d8a673' : '#cb9660';
              ctx.fillRect(px + i * 8 + 0.5, py + 2, 6.5, TILE_SIZE - 4);
            }
            // Top & bottom timber bridge rails only on outer bridge edges
            const upSame = y > 0 && map.tiles[y - 1][x] === tile;
            const downSame = y < map.height - 1 && map.tiles[y + 1][x] === tile;
            ctx.fillStyle = '#704626';
            if (!upSame) ctx.fillRect(px, py, TILE_SIZE, 4);
            if (!downSame) ctx.fillRect(px, py + TILE_SIZE - 4, TILE_SIZE, 4);
          } else {
            for (let i = 0; i < 4; i++) {
              ctx.fillStyle = i % 2 === 0 ? '#d8a673' : '#cb9660';
              ctx.fillRect(px + 2, py + i * 8 + 0.5, TILE_SIZE - 4, 6.5);
            }
            const leftSame = x > 0 && map.tiles[y][x - 1] === tile;
            const rightSame = x < map.width - 1 && map.tiles[y][x + 1] === tile;
            ctx.fillStyle = '#704626';
            if (!leftSame) ctx.fillRect(px, py, 4, TILE_SIZE);
            if (!rightSame) ctx.fillRect(px + TILE_SIZE - 4, py, 4, TILE_SIZE);
          }
          if (tile === TileType.FISHING_PIER && (y === 12 || x === 8 || x === 17)) {
            const pulse = 0.45 + Math.sin(timeSec * 3.8 + x) * 0.35;
            ctx.strokeStyle = `rgba(255, 252, 190, ${pulse})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(px + 16, py + 16, 6 + pulse * 4, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if (tile === TileType.WOOD_FLOOR) {
          // Warm polished honey-oak floor planks inside player's cottage
          ctx.fillStyle = '#e8c593';
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          ctx.fillStyle = '#f0d3a5';
          ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, 13);
          ctx.fillStyle = '#d4ab73';
          ctx.fillRect(px, py + 15, TILE_SIZE, 1.5);
          ctx.fillRect(px, py + 30.5, TILE_SIZE, 1.5);
          if (map.id === 'home' && y === 9 && (x === 11 || x === 12)) {
            // Cozy braided doorway rug
            ctx.fillStyle = '#d96b52';
            ctx.beginPath();
            ctx.roundRect(px + 2, py + 4, TILE_SIZE - 4, TILE_SIZE - 8, 6);
            ctx.fill();
            ctx.fillStyle = '#f7d89c';
            ctx.beginPath();
            ctx.roundRect(px + 6, py + 8, TILE_SIZE - 12, TILE_SIZE - 16, 4);
            ctx.fill();
          }
        } else if (map.id === 'home' && (tile === TileType.WALL || tile === TileType.ROOF)) {
          // Cozy painted cottage interior/exterior wall & shingle roof
          if (tile === TileType.WALL) {
            ctx.fillStyle = '#fff5e2';
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.fillStyle = '#8f5f3d';
            ctx.fillRect(px, py, TILE_SIZE, 3);
            ctx.fillRect(px, py + 27, TILE_SIZE, 5);
            if (x % 3 === 1 && y !== 9) {
              // Arched cozy window
              ctx.fillStyle = '#6e4528';
              ctx.beginPath();
              ctx.roundRect(px + 6, py + 6, 20, 16, [8, 8, 2, 2]);
              ctx.fill();
              ctx.fillStyle = timeOfDay === 'day' ? '#9be5ff' : '#ffd86b';
              ctx.beginPath();
              ctx.roundRect(px + 8, py + 8, 16, 12, [6, 6, 1, 1]);
              ctx.fill();
              ctx.fillStyle = '#6e4528';
              ctx.fillRect(px + 15, py + 8, 2, 12);
              ctx.fillRect(px + 8, py + 13, 16, 2);
            }
          } else {
            // Warm scalloped terracotta roof
            const rGrad = ctx.createLinearGradient(px, py, px, py + TILE_SIZE);
            rGrad.addColorStop(0, '#e3775b');
            rGrad.addColorStop(1, '#c4533b');
            ctx.fillStyle = rGrad;
            ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
            ctx.strokeStyle = 'rgba(110, 38, 24, 0.45)';
            ctx.lineWidth = 1.2;
            for (let row = 0; row < 3; row++) {
              const ry = py + 10 + row * 10;
              for (let col = 0; col < 3; col++) {
                ctx.beginPath();
                ctx.arc(px + 6 + col * 10 + (row % 2) * 3, ry, 5, 0, Math.PI);
                ctx.stroke();
              }
            }
          }
        }
      }
    }

    // Soft chimney smoke on Home cottage roof
    if (map.id === 'home') {
      const cx = 17.5 * TILE_SIZE;
      const cy = 2.4 * TILE_SIZE;
      ctx.fillStyle = '#a3563e';
      ctx.strokeStyle = '#4a261a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - 7, cy - 4, 14, 14, 3);
      ctx.fill();
      ctx.stroke();
      this.drawChimneySmoke(cx, cy - 8, timeSec);
    }
  }

  private drawChimneySmoke(cx: number, cy: number, timeSec: number): void {
    const ctx = this.ctx;
    for (let i = 0; i < 3; i++) {
      const life = (timeSec * 0.45 + i * 0.33) % 1;
      const sx = cx + Math.sin(timeSec * 2 + i) * 5 + life * 10;
      const sy = cy - life * 26;
      ctx.fillStyle = `rgba(255, 252, 246, ${(1 - life) * 0.55})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 4 + life * 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawGardenPlots(homeData: HouseVisitData, timeSec: number): void {
    const ctx = this.ctx;
    const now = Date.now();
    const plots = homeData.gardenPlots ?? [];
    const ripeImg = getPropImage('garden_ripe');

    for (let i = 0; i < 4; i++) {
      const gx = 5 + i;
      const gy = 10;
      const px = gx * TILE_SIZE;
      const py = gy * TILE_SIZE;
      const plot = plots[i];

      // Smooth rounded wooden raised bed
      ctx.fillStyle = '#a87046';
      ctx.strokeStyle = '#4a2e1b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(px + 1, py + 2, TILE_SIZE - 2, TILE_SIZE - 4, 6);
      ctx.fill();
      ctx.stroke();

      const isWatered = Boolean(plot?.crop && plot.wateredBy.length > 0);
      ctx.fillStyle = isWatered ? '#523420' : '#734a2d';
      ctx.beginPath();
      ctx.roundRect(px + 4, py + 5, TILE_SIZE - 8, TILE_SIZE - 10, 4);
      ctx.fill();

      if (!plot || !plot.crop) continue;
      const def = CROP_CATALOG[plot.crop];
      const progress = Math.min(1, Math.max(0, (now - plot.plantedAt) / Math.max(1, plot.growDurationMs)));

      if (progress < 0.45) {
        ctx.fillStyle = '#62d16b';
        ctx.strokeStyle = '#266b30';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.ellipse(px + 13, py + 15, 4, 2.5, -0.5, 0, Math.PI * 2);
        ctx.ellipse(px + 19, py + 15, 4, 2.5, 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (progress < 1) {
        ctx.fillStyle = '#48b859';
        ctx.strokeStyle = '#23612c';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px + 16, py + 15, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = def.color;
        ctx.beginPath();
        ctx.arc(px + 16, py + 14, 3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const bob = Math.sin(timeSec * 4 + i) * 1.5;
        ctx.fillStyle = 'rgba(255, 245, 150, 0.4)';
        ctx.beginPath();
        ctx.arc(px + 16, py + 14, 15, 0, Math.PI * 2);
        ctx.fill();
        if (ripeImg.complete && ripeImg.naturalWidth > 0) {
          ctx.drawImage(ripeImg, px - 3, py - 6 + bob, 38, 38);
        }
      }
    }

    this.drawTag(7 * TILE_SIZE, 10 * TILE_SIZE - 6, '🌱 Potager (Clic!)', '#2d7a47');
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
        const radius = 62 * pulse * (timeOfDay === 'night' ? 1.25 : 1);
        const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
        grad.addColorStop(0, `rgba(255, 224, 110, ${Math.min(0.7, 0.34 * boost)})`);
        grad.addColorStop(0.55, `rgba(255, 190, 75, ${Math.min(0.35, 0.14 * boost)})`);
        grad.addColorStop(1, 'rgba(255, 190, 75, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (item.furnitureId === 'fontaine_lune' || item.furnitureId === 'aquarium_corail') {
        const radius = 68 * pulse * (timeOfDay === 'night' ? 1.25 : 1);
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
        ctx.fillStyle = `rgba(255, 196, 220, ${alpha})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 3, 1.8, p.phase + timeSec, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'firefly' || timeOfDay === 'night') {
        ctx.fillStyle = `rgba(255, 246, 138, ${Math.min(1, alpha * 1.15)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255, 246, 138, ${alpha * 0.3})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(255, 255, 240, ${alpha * 0.65})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
        ctx.fill();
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

    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, h * 0.34, w * 0.5, h * 0.5, w * 0.68);
    grad.addColorStop(0, 'rgba(255, 248, 220, 0.04)');
    grad.addColorStop(
      1,
      timeOfDay === 'night'
        ? 'rgba(10, 16, 38, 0.36)'
        : zone === 'wilds'
        ? 'rgba(12, 34, 24, 0.24)'
        : 'rgba(18, 28, 38, 0.16)'
    );
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  private drawWeatherOverlay(weather: WeatherMode, timeSec: number): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    if (weather === 'rain') {
      ctx.fillStyle = 'rgba(42, 76, 118, 0.14)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(195, 232, 255, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 65; i++) {
        const seed = i * 97.3;
        const rx = ((seed * 13 + timeSec * -110) % (w + 120) + w + 120) % (w + 120) - 60;
        const ry = (seed * 29 + timeSec * 460) % (h + 60);
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 5, ry + 14);
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(210, 240, 255, 0.45)';
      for (let i = 0; i < 12; i++) {
        const life = (timeSec * 2.2 + i * 0.27) % 1;
        const sx = ((i * 173 + 50) % (w - 80)) + 40;
        const sy = ((i * 131 + 80) % (h - 80)) + 40;
        ctx.beginPath();
        ctx.ellipse(sx, sy, 3 + life * 10, 1.5 + life * 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (weather === 'sakura') {
      for (let i = 0; i < 42; i++) {
        const px = ((i * 89 + timeSec * (35 + (i % 4) * 10)) % (w + 40)) - 20;
        const py =
          ((i * 61 + timeSec * (28 + (i % 3) * 8) + Math.sin(timeSec * 2 + i) * 14) % (h + 40)) -
          20;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 178, 208, 0.85)' : 'rgba(255, 220, 235, 0.9)';
        ctx.beginPath();
        ctx.ellipse(px, py, 4, 2.2, timeSec + i, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (weather === 'stars') {
      for (let i = 0; i < 28; i++) {
        const alpha = 0.35 + 0.55 * Math.sin(timeSec * 3.5 + i);
        const sx = (i * 137) % w;
        const sy = (i * 73) % (h * 0.55);
        ctx.fillStyle = `rgba(255, 250, 190, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let s = 0; s < 2; s++) {
        const cycle = (timeSec * 0.45 + s * 0.5) % 1;
        if (cycle < 0.32) {
          const p = cycle / 0.32;
          const x0 = w * (0.25 + s * 0.45) + p * 220;
          const y0 = 24 + s * 40 + p * 110;
          const grad = ctx.createLinearGradient(x0, y0, x0 - 60, y0 - 30);
          grad.addColorStop(0, 'rgba(255, 252, 210, 0.95)');
          grad.addColorStop(1, 'rgba(255, 252, 210, 0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x0 - 60, y0 - 30);
          ctx.stroke();
        }
      }
    }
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
        ctx.strokeStyle = valid ? 'rgba(46, 175, 92, 0.45)' : 'rgba(220, 60, 60, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x * TILE_SIZE + 1, y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2, 4);
        ctx.stroke();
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
      ctx.fillStyle = valid ? 'rgba(60, 210, 110, 0.3)' : 'rgba(235, 65, 65, 0.3)';
      ctx.beginPath();
      ctx.roundRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE, 6);
      ctx.fill();
      const img = getFurnitureSpriteImage(def.id);
      if (img.complete && img.naturalWidth > 0) {
        ctx.globalAlpha = 0.8;
        ctx.drawImage(img, x * TILE_SIZE - 8, y * TILE_SIZE - 14, 48, 48);
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawTag(cx: number, y: number, text: string, bg: string): void {
    const ctx = this.ctx;
    ctx.font = 'bold 9.5px "Segoe UI", sans-serif';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y - 9, w, 15, 7);
    ctx.fill();
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y - 10, w, 15, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, y + 1);
  }

  private drawSpeechBubble(cx: number, y: number, text: string): void {
    const ctx = this.ctx;
    ctx.font = '10px "Segoe UI", sans-serif';
    const clipped = text.length > 36 ? text.slice(0, 35) + '…' : text;
    const w = ctx.measureText(clipped).width + 14;
    ctx.fillStyle = 'rgba(255, 252, 245, 0.96)';
    ctx.strokeStyle = '#6e5841';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, y - 12, w, 18, 8);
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
