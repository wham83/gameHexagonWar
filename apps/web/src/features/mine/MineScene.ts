import Phaser from "phaser";
import { emitGameEvent } from "../../game/events";
import type { MineState } from "./types";

const fallbackState: MineState = {
  workers: [
    { id: "worker-a", name: "Mina", level: 1, grade: "COMMON", miningPower: 2, assignedResource: "iron" },
    { id: "worker-b", name: "Brann", level: 1, grade: "COMMON", miningPower: 1, assignedResource: "stone" },
    { id: "worker-c", name: "Lyra", level: 1, grade: "COMMON", miningPower: 1, assignedResource: "crystal" },
  ],
  nodes: [
    { id: "node_iron", resource: "iron", x: 610, y: 210 },
    { id: "node_stone", resource: "stone", x: 720, y: 390 },
    { id: "node_crystal", resource: "crystal", x: 500, y: 440 },
  ],
};

const nodeColors: Record<string, number> = {
  iron: 0xd49b45,
  stone: 0x9aa7b0,
  crystal: 0x9d7cff,
  gold: 0xf2c94c,
  food: 0x75c56e,
};

export class MineScene extends Phaser.Scene {
  private state: MineState = fallbackState;

  constructor(state?: MineState) {
    super("MineScene");
    if (state) this.state = state;
  }

  init(data: { state?: MineState }) {
    if (data.state) this.state = data.state;
  }

  updateState(state: MineState) {
    this.state = state;
    // Restart only the scene display; keep the surrounding Phaser canvas and
    // application layout mounted so command feedback does not flash the page.
    if (this.sys.isActive()) this.scene.restart({ state });
  }

  preload() {
    if (!this.textures.exists("mine-background-v1")) this.load.image("mine-background-v1", "/game-assets/mine-background-v1.png");
    for (const pose of ["idle", "walk", "raise", "impact"]) {
      const key = `miner-${pose}-v1`;
      if (!this.textures.exists(key)) this.load.image(key, `/game-assets/sprites/${key}.png`);
    }
  }

  create() {
    this.drawBackground();
    this.drawNodes();
    this.drawWorkers();
  }

  private drawBackground() {
    const { width, height } = this.scale;
    const backdrop = this.add.image(width / 2, height / 2, "mine-background-v1");
    backdrop.setScale(Math.max(width / backdrop.width, height / backdrop.height)).setAlpha(0.86);
    const bg = this.add.graphics();
    bg.fillGradientStyle(0x071017, 0x0c1822, 0x122231, 0x09131b, 1);
    bg.fillRect(0, 0, width, height);
    bg.setAlpha(0.3);

    for (let i = 0; i < 18; i += 1) {
      const x = (i * 97) % width;
      const y = 80 + ((i * 53) % Math.max(120, height - 120));
      bg.lineStyle(1, 0x1f3a49, 0.45);
      bg.strokeLineShape(new Phaser.Geom.Line(x, y, x + 180, y - 70));
    }

    bg.lineStyle(6, 0x4f3b2a, 0.7);
    bg.strokeLineShape(new Phaser.Geom.Line(80, height - 120, width - 80, height - 210));
    bg.lineStyle(2, 0xc49345, 0.35);
    bg.strokeLineShape(new Phaser.Geom.Line(80, height - 104, width - 80, height - 194));
    for (let i = 0; i < 12; i += 1) {
      const x = 90 + i * ((width - 180) / 11);
      const y = height - 118 - i * 8;
      bg.lineStyle(2, 0x7f5c32, 0.62);
      bg.strokeLineShape(new Phaser.Geom.Line(x - 20, y + 18, x + 20, y - 18));
    }

    bg.fillStyle(0x0a1016, 0.62);
    bg.fillRoundedRect(20, 66, 230, 80, 8);
    bg.lineStyle(1, 0x35d0ba, 0.28);
    bg.strokeRoundedRect(20, 66, 230, 80, 8);
    this.add.text(36, 82, "Active crews: 3", { fontFamily: "Inter, Arial", fontSize: "14px", color: "#dcecf0" });
    this.add.text(36, 110, "Cycle yield: +210 / h", { fontFamily: "Inter, Arial", fontSize: "14px", color: "#f2c94c" });

    this.add.text(24, 22, "Mine Operations", {
      fontFamily: "Inter, Arial",
      fontSize: "22px",
      color: "#e8f1f5",
      fontStyle: "700",
    });
  }

  private drawNodes() {
    for (const node of this.state.nodes) {
      const color = nodeColors[node.resource] ?? 0xffffff;
      const rock = this.add.graphics({ x: node.x, y: node.y });
      rock.fillStyle(0x080d12, 0.65);
      rock.fillEllipse(0, 12, 108, 34);
      rock.fillStyle(color, 0.92);
      rock.fillCircle(0, 0, node.resource === "crystal" ? 34 : 42);
      rock.fillStyle(0xffffff, 0.18);
      rock.fillCircle(-12, -12, node.resource === "crystal" ? 10 : 12);
      rock.lineStyle(3, color, 0.42);
      rock.strokeCircle(0, 0, node.resource === "crystal" ? 44 : 52);
      rock.setInteractive(new Phaser.Geom.Circle(0, 0, 48), Phaser.Geom.Circle.Contains);
      rock.on("pointerdown", () => emitGameEvent("mine:node-clicked", node));
      this.add.text(node.x - 34, node.y + 52, node.resource.toUpperCase(), {
        fontFamily: "Inter, Arial",
        fontSize: "12px",
        color: "#b9c9d4",
      });
    }
  }

  private drawWorkers() {
    const starts = [
      { x: 140, y: 200 },
      { x: 170, y: 330 },
      { x: 250, y: 430 },
    ];

    this.state.workers.forEach((worker, index) => {
      const start = starts[index % starts.length];
      const target = this.state.nodes.find((node) => node.resource === worker.assignedResource) ?? this.state.nodes[index % this.state.nodes.length];
      const body = this.add.container(start.x, start.y);
      const shadow = this.add.ellipse(0, 5, 72, 22, 0x000000, 0.42);
      const miner = this.add.sprite(0, 7, "miner-idle-v1").setOrigin(0.5, 1).setScale(0.135);
      if (index === 1) miner.setTint(0xd7e7ef);
      if (index === 2) miner.setTint(0xe4d7ff);
      const label = this.add.text(0, 14, worker.name, { fontFamily: "Inter, Arial", fontSize: "12px", color: "#eff8fb", backgroundColor: "#071017cc", padding: { x: 5, y: 2 } }).setOrigin(0.5, 0);
      body.add([shadow, miner, label]);

      const animationKey = `miner-cycle-${index}`;
      this.anims.create({
        key: animationKey,
        frames: [
          { key: "miner-walk-v1", duration: 420 },
          { key: "miner-raise-v1", duration: 180 },
          { key: "miner-impact-v1", duration: 240 },
          { key: "miner-idle-v1", duration: 300 },
        ],
        repeat: -1,
        repeatDelay: 260 + index * 90,
      });
      miner.play(animationKey);

      this.tweens.add({
        targets: body,
        x: target.x - 58 - index * 10,
        y: target.y + 24 + index * 8,
        duration: 2200 + index * 280,
        yoyo: true,
        repeat: -1,
        ease: "Sine.inOut",
        onYoyo: () => this.floatText(target.x, target.y - 52, `+${target.resource}`),
        onRepeat: () => this.floatText(target.x, target.y - 52, `+${target.resource}`),
      });
    });
  }

  private floatText(x: number, y: number, text: string) {
    const label = this.add.text(x, y, text, {
      fontFamily: "Inter, Arial",
      fontSize: "15px",
      color: "#f7fbff",
      fontStyle: "700",
    });
    this.tweens.add({
      targets: label,
      y: y - 42,
      alpha: 0,
      duration: 900,
      onComplete: () => label.destroy(),
    });
  }
}
