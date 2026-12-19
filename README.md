<h1 align="center"><img src="assets/readme/first-orbit.svg" width="100%" alt="Tiny Civilization · From a village to an ocean planet"></h1>

<p align="center">
  <strong><a href="https://linyeanshu.github.io/tiny-civilization/">Play in your browser</a></strong> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="https://github.com/LINYEANSHU/tiny-civilization/releases/tag/windows-v1.0.0">Windows v1.0.0</a>
</p>

Six villagers share a well, two houses and a field. **Would you build a granary or a market first?** In this voxel sandbox, villagers grow food and build on their own. You can watch, intervene, or take their civilization into orbit.

<p align="center">
  <img src="assets/readme/karoven-year-1.webp" width="49%" alt="Karoven in year 1 with two homes and a storehouse around the village well">
  <img src="assets/readme/karoven-year-3.webp" width="49%" alt="The same view in year 3 with more houses, a granary beside the field and a stone wall">
</p>

*Karoven in years 1 and 3, photographed in-game with `P`. The seed sets the starting point. Your town may grow differently.*

## Two years in Karoven

1. [Open the `first-orbit` seed](https://linyeanshu.github.io/tiny-civilization/?seed=first-orbit). Press `Space` to pause, then select **Karoven** under **Tools & settlements**. Save to a manual slot if you want to try both choices.
2. Under **Civic projects**, spend 30 wood and 10 stone on a **granary** to cut food consumption by 12% once built. A **market** costs 35 wood and 10 stone and opens trade.
3. Advance one year at a time with **+1y**. After two years, look for new buildings around the well and check the **World Chronicle** for trade, disasters and wars. Reload your slot to try the other choice.

**Ready to launch?** Under **Game modes**, choose **Use this ground world for the campaign** to copy it into **Rise to orbit**. Open **Orbital program** after two full years. Once a settlement has reached 12 people and the world has a completed quarry, market or granary, choose **Launch into orbit**. The largest settlement lends its name to your homeworld. You can export the prelaunch snapshot from **Saves**.

## A 23-year crossing

[Start in the interstellar sandbox](https://linyeanshu.github.io/tiny-civilization/?mode=space&seed=first-orbit) to skip the ground years. Find **Lacuna** in the star atlas, select **Lacuna I** and open **Mission planning**. Leave **Hearth I** as the launch world and choose **Settle**.

In a fresh game, the signal takes about 3.85 years and the ship spends another 19.24 years in flight. Advance **+5 yr**, then **+20 yr**. Check the **Chronicle** to see who settled the ocean world first. There are 192 star systems to explore and 90 research projects, including adaptations for six planetary environments.

## Ground controls and saves

| Action | Controls |
| --- | --- |
| Pan, orbit, zoom | Left-drag or `WASD`, middle-drag, scroll |
| Pause, change speed, jump ahead | `Space`, `1`–`5` (1×–256×), +1 / +10 / +100 years |
| Map, hide interface, save a PNG | `M`, `H`, `P` |
| Change weather or grant food | **Tools & settlements** → **Weather** or **Blessings** |

In development builds with **Lite**, press `L` to cap 3D resolution and disable dynamic shadows while keeping simulation speed unchanged. `F3` shows frame rate. Select a settlement marked **Low food** to grant 200 food directly.

Each mode has an autosave and three manual slots in your browser's IndexedDB. The game autosaves every three minutes and when the tab is hidden. A seed link recreates the starting world or resumes a matching save. **Export JSON** to move your history to another browser or computer.

## Run locally

Use Node.js 22+, npm and a desktop browser. Ground play needs WebGL 2. The interstellar sandbox uses Canvas 2D.

```bash
git clone https://github.com/LINYEANSHU/tiny-civilization.git
cd tiny-civilization
npm ci
npm run dev
```

Open [Karoven](http://127.0.0.1:8138/?seed=first-orbit), [Rise to orbit](http://127.0.0.1:8138/?mode=campaign) or the [star atlas](http://127.0.0.1:8138/?mode=space&seed=first-orbit). If PowerShell blocks npm scripts, use `npm.cmd`.

**[Download Windows x64 v1.0.0 (ZIP)](https://github.com/LINYEANSHU/tiny-civilization/releases/download/windows-v1.0.0/tiny-civilization-windows-x64.zip)** for the older ground-only edition. Extract the entire folder and run `Tiny Civilization.exe`. Keep the files together. Saves default to `%APPDATA%\Entertainment Desktop\tiny-civilization`. Use the current source for interstellar play.

<details>
<summary>Tests, builds and source guide</summary>

```bash
node --test test/*.test.js
npm run build
npm run preview
```

Vite writes to `dist/`. On Windows x64 with Node.js 24, `node desktop/build.cjs` builds the portable app in `desktop/dist/`.

[Terrain](src/world/) · [Ground simulation](src/sim/) · [Interstellar simulation](src/space/) · [Saves](src/save.js) · [Design notes in Chinese](DESIGN.md) · [CI](https://github.com/LINYEANSHU/tiny-civilization/actions/workflows/ci.yml)

</details>

## License and credits

[MIT](LICENSE) © 2026 [LINYEANSHU](https://github.com/LINYEANSHU). Built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/). The terrain, meshing and textures build on the author's WorldForge work. [Minecraft](https://www.minecraft.net/) inspired the chunk-based world management.
