import { useEffect, useRef } from "react";
import Phaser from "phaser";

type PhaserGameProps = {
  scene: Phaser.Types.Scenes.SceneType;
  sceneKey: string;
};

export function PhaserGame({ scene, sceneKey }: PhaserGameProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Phaser.Game | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    hostRef.current.replaceChildren();

    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: hostRef.current,
      backgroundColor: "#0a1118",
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: hostRef.current.clientWidth,
        height: hostRef.current.clientHeight,
      },
      scene: [],
    });
    game.scene.add(sceneKey, scene, true);

    gameRef.current = game;
    const resize = () => game.scale.resize(hostRef.current?.clientWidth ?? 800, hostRef.current?.clientHeight ?? 520);
    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("resize", resize);
      game.destroy(true);
      gameRef.current = null;
    };
  }, [scene, sceneKey]);

  return <div className="game-canvas" ref={hostRef} />;
}
