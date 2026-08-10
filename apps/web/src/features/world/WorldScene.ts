import Phaser from "phaser";
import { emitGameEvent } from "../../game/events";
import type { Region } from "./types";

const resourceColors: Record<string, number> = {
  gold: 0xe0b84c,
  iron: 0xb87345,
  stone: 0x91a1ad,
  food: 0x6bbf72,
  crystal: 0x8f75ff,
};

const terrainTints: Record<string, number> = {
  plain: 0x273a24,
  ridge: 0x3b3f45,
  forest: 0x183421,
  cavern: 0x252333,
  ruins: 0x44351f,
};

const tileAssets: Record<string, string> = {
  forest: "/world-tiles-v2/tile-forest-v2.png",
  water: "/world-tiles-v2/tile-water-v2.png",
  mountain: "/world-tiles-v2/tile-mountain-v2.png",
  rock: "/world-tiles-v2/tile-rock-v2.png",
  tealCrystal: "/world-tiles-v2/tile-teal-crystal-v2.png",
  goldCrystal: "/world-tiles-v2/tile-gold-crystal-v2.png",
  purpleCrystal: "/world-tiles-v2/tile-purple-crystal-v2.png",
  mine: "/world-tiles-v2/tile-mine-v2.png",
  tower: "/world-tiles-v2/tile-tower-v2.png",
  ruins: "/world-tiles-v2/tile-ruins-v2.png",
};

export class WorldScene extends Phaser.Scene {
  private regions: Region[] = [];
  private selectedId?: string;

  constructor(regions?: Region[], selectedId?: string) {
    super("WorldScene");
    this.regions = regions ?? [];
    this.selectedId = selectedId;
  }

  init(data: { regions?: Region[]; selectedId?: string }) {
    if (data.regions) this.regions = data.regions;
    if (data.selectedId) this.selectedId = data.selectedId;
  }

  preload() {
    if (!this.textures.exists("world-background-v1")) this.load.image("world-background-v1", "/game-assets/world-background-v1.png");
    Object.entries(tileAssets).forEach(([key, path]) => {
      if (!this.textures.exists(key)) {
        this.load.image(key, path);
      }
    });
  }

  create() {
    this.drawMap();
  }

  private drawMap() {
    const { width, height } = this.scale;
    this.add.rectangle(width / 2, height / 2, width, height, 0x081019);
    const backdrop = this.add.image(width / 2, height / 2, "world-background-v1");
    backdrop.setScale(Math.max(width / backdrop.width, height / backdrop.height)).setAlpha(0.38);
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x071017, 0x0d1822, 0x111d25, 0x05080d, 1);
    bg.fillRect(0, 0, width, height);
    bg.setAlpha(0.42);
    for (let i = 0; i < 26; i += 1) {
      bg.lineStyle(1, 0x2b3e4a, 0.24);
      bg.strokeLineShape(new Phaser.Geom.Line((i * 83) % width, 86, ((i * 83) % width) - 260, height - 42));
    }

    this.add.text(24, 22, "World Territories", {
      fontFamily: "Inter, Arial",
      fontSize: "22px",
      color: "#e8f1f5",
      fontStyle: "700",
    });

    const columns = Math.max(1, ...this.regions.map((region) => region.x + 1));
    const rows = Math.max(1, ...this.regions.map((region) => region.y + 1));
    const mapAreaWidth = width - 96;
    const mapAreaHeight = height - 132;
    const radius = Math.min(
      mapAreaWidth / (Math.sqrt(3) * (columns + 0.5)),
      mapAreaHeight / (2 + 1.5 * (rows - 1)),
      46,
    );
    const hexWidth = Math.sqrt(3) * radius;
    const hexHeight = radius * 2;
    const mapWidth = hexWidth * (columns + 0.5);
    const mapHeight = hexHeight + (rows - 1) * radius * 1.5;
    const originX = width / 2 - mapWidth / 2 + hexWidth / 2;
    const originY = height / 2 - mapHeight / 2 + radius + 8;

    for (const region of this.regions) {
      const x = originX + region.x * hexWidth + (region.y % 2) * hexWidth * 0.5;
      const y = originY + region.y * radius * 1.5;
      const color = resourceColors[region.mainResource] ?? 0x607080;
      const terrainColor = terrainTints[region.terrain] ?? 0x1e2b34;
      const owned = Boolean(region.ownership);
      const supplied = region.isMine && region.isSupplied;
      const selected = this.selectedId === region.id;
      const tilePoints = this.hexPoints(radius * 0.98);
      const tileKey = this.chooseTileTexture(region);

      this.addAlignedTileImage(x, y, tileKey, radius * 0.98);

      const shade = this.add.polygon(x, y, tilePoints, terrainColor, 0.08);
      shade.setBlendMode(Phaser.BlendModes.MULTIPLY);

      const hex = this.add.polygon(x, y, tilePoints, color, selected ? 0.12 : owned ? 0.04 : 0.001);
      hex.setStrokeStyle(selected ? 4 : owned ? 2 : 1, selected ? 0xffd744 : supplied ? 0xf0a832 : owned ? 0x6a7a82 : 0x35505d, selected ? 1 : supplied ? 0.62 : owned ? 0.45 : 0.18);
      hex.setInteractive(new Phaser.Geom.Polygon(tilePoints), Phaser.Geom.Polygon.Contains);
      hex.on("pointerdown", () => emitGameEvent("region:selected", region));

      if (selected || owned) {
        const glow = this.add.polygon(x, y, this.scalePoints(tilePoints, selected ? 0.82 : 0.7), color, selected ? 0.2 : owned ? 0.09 : 0.05);
        glow.setStrokeStyle(1, color, selected ? 0.75 : owned ? 0.52 : 0.34);
      }

      if (owned && !supplied) this.add.text(x - radius * 0.48, y - radius * 0.55, "!", { fontFamily: "Inter, Arial", fontSize: `${Math.max(13, radius * 0.42)}px`, color: "#ffb36b", fontStyle: "700" });

      const showBadge =
        selected ||
        owned ||
        (region.mainResource !== "food" && region.mainResource !== "stone" && (region.x + region.y) % 5 === 0);
      if (!showBadge) continue;

      const badge = this.add.container(x + radius * 0.42, y + radius * 0.48);
      badge.add(this.add.circle(0, 0, radius * 0.22, 0x080d12, 0.88).setStrokeStyle(1, selected ? 0xffffff : color, 0.85));
      badge.add(this.add.text(0, 0, String(Math.min(99, region.defensePower)), {
        fontFamily: "Inter, Arial",
        fontSize: `${Math.max(9, radius * 0.28)}px`,
        color: "#f8fbff",
      }).setOrigin(0.5));
    }

    this.add.rectangle(92, height - 42, 128, 36, 0x071017, 0.75).setStrokeStyle(1, 0x314653, 0.8);
    this.add.text(46, height - 52, "HEX 24, 18", {
      fontFamily: "Inter, Arial",
      fontSize: "16px",
      color: "#dbe8ed",
    });
    this.drawMapControls(width - 56, height - 206);
  }

  private hexPoints(radius: number) {
    return Array.from({ length: 6 }, (_, index) => {
      const angle = Phaser.Math.DegToRad(-90 + 60 * index);
      return new Phaser.Geom.Point(Math.cos(angle) * radius, Math.sin(angle) * radius);
    });
  }

  private addAlignedTileImage(x: number, y: number, tileKey: string, radius: number) {
    this.add.image(x, y, tileKey).setDisplaySize(radius * 2.02, radius * 2.18).setAlpha(0.99);
  }

  private scalePoints(points: Phaser.Geom.Point[], scale: number) {
    return points.map((point) => new Phaser.Geom.Point(point.x * scale, point.y * scale));
  }

  private chooseTileTexture(region: Region) {
    if (region.ownership) {
      if (region.mainResource === "iron") return "mine";
      return (region.x + region.y) % 3 === 0 ? "tower" : "ruins";
    }

    if ((region.x * 7 + region.y * 3) % 17 === 0) return "water";

    if (region.mainResource === "crystal") {
      return (region.x + region.y) % 2 === 0 ? "tealCrystal" : "purpleCrystal";
    }

    if (region.mainResource === "gold") return "goldCrystal";
    if (region.terrain === "ridge") return "mountain";
    if (region.terrain === "cavern") return "rock";
    if (region.terrain === "ruins") return "ruins";
    if (region.terrain === "forest" || region.mainResource === "food") return "forest";
    return (region.x + region.y) % 4 === 0 ? "rock" : "forest";
  }

  private drawMapControls(x: number, y: number) {
    ["X", "+", "-", "L"].forEach((label, index) => {
      const cy = y + index * 48;
      this.add.rectangle(x, cy, 40, 40, 0x0b1218, 0.86).setStrokeStyle(1, 0xa77a32, 0.65);
      this.add.text(x, cy, label, {
        fontFamily: "Inter, Arial",
        fontSize: "22px",
        color: "#e6d2a8",
      }).setOrigin(0.5);
    });
  }
}
