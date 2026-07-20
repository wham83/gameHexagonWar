# Game Asset Provenance

All files listed here were generated for this repository with the built-in OpenAI image generation tool and then integrated by Codex. They contain no third-party logos or supplied copyrighted characters.

## Background plates

- `mine-background-v1.png`: dark fantasy sci-fi underground mine command chamber; wide game background; no text, UI, logo, watermark, or characters.
- `world-background-v1.png`: orthographic fantasy sci-fi frontier continent behind a 10x10 hex grid; no baked grid, labels, UI, logo, watermark, or armies.

## Miner sprites

- Source: repository file `assets/source-art/miner-sheet-v1-chroma.png`
- Transparent master sheet: repository file `assets/source-art/miner-sheet-v1.png`
- Runtime poses: `sprites/miner-idle-v1.png`, `sprites/miner-walk-v1.png`, `sprites/miner-raise-v1.png`, `sprites/miner-impact-v1.png`
- Prompt summary: the same compact armored miner in four poses—idle, walk, pickaxe raised, pickaxe impact—matching the mine plate, rendered over a flat `#ff00ff` chroma key.
- Post-processing: chroma key removed locally with soft matte and despill; sheet split into equal pose cells; stray neighboring pixels removed from cell boundaries.

## World tile atlas v2

- Source: repository file `assets/source-art/world-tile-atlas-v1-chroma.png`
- Transparent master atlas: repository file `assets/source-art/world-tile-atlas-v1.png`
- Runtime tiles: `world-tiles-v2/tile-*-v2.png`
- Prompt summary: ten cohesive orthographic terrain hexes—forest, water, mountain, rock cavern, teal/gold/violet crystals, mine, tower, and ruins—in a five-by-two atlas matching the world background.
- Post-processing: chroma key removed locally with soft matte and despill; equal grid cells alpha-trimmed and normalized to consistent 320×320 canvases.
- Legacy cropped concept tiles are retained outside the deployed public directory at `assets/source-art/world-tiles-legacy/`.
