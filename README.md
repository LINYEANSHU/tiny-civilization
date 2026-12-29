<div align="center">

# Tiny Civilization · Voxel Planet & Interstellar God-Game Sandbox

**Guide Six Villagers From a Stone Well to 192 Star Systems — Procedural 3D Voxel Ground World, Orbital Ascension Campaign & Interstellar Sandbox**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Play_Tiny_Civilization-16a34a?style=for-the-badge&logo=googlechrome&logoColor=white)](https://linyeanshu.github.io/tiny-civilization/)
[![Windows v1.1.0](https://img.shields.io/badge/Windows_x64-v1.1.0_Portable-0078d4?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/LINYEANSHU/tiny-civilization/releases/tag/windows-v1.1.0)
[![CI](https://img.shields.io/github/actions/workflow/status/LINYEANSHU/tiny-civilization/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/LINYEANSHU/tiny-civilization/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge)](LICENSE)

**English** · [简体中文](README.zh-CN.md) · [Releases](https://github.com/LINYEANSHU/tiny-civilization/releases) · [Windows Desktop v1.1.0](https://github.com/LINYEANSHU/tiny-civilization/releases/download/windows-v1.1.0/tiny-civilization-windows-x64.zip)

<br />

<a href="https://linyeanshu.github.io/tiny-civilization/">
  <img src="assets/readme/first-orbit.svg" alt="Tiny Civilization — From a voxel village to an ocean exoplanet" width="100%" />
</a>

<br />

**[▶ Start in Karoven (`first-orbit`)](https://linyeanshu.github.io/tiny-civilization/?seed=first-orbit)** &nbsp;·&nbsp; **[▶ Rise to Orbit Campaign](https://linyeanshu.github.io/tiny-civilization/?mode=campaign)** &nbsp;·&nbsp; **[▶ Interstellar Sandbox (192 Stars)](https://linyeanshu.github.io/tiny-civilization/?mode=space&seed=first-orbit)**

</div>

---

> [!TIP]
> **What's New in `v1.1.0`:** Faster terrain generation & eliminated redundant crop remeshing, complete **Rise to Orbit** campaign & **Interstellar Sandbox** (192 star systems, 90 research projects, 6 planetary environments), click-to-cast god powers (weather, blessings, meteor & enlightenment), follow-cam & photo mode (`P`), Lite mode (`L`), multi-slot IndexedDB + JSON saves, and the first **Windows x64 `v1.1.0`** desktop release with full ground + interstellar play!

<p align="center">
  <img src="assets/readme/karoven-year-1.webp" width="49%" alt="Karoven in year 1 with two homes and a storehouse around the village well" />
  <img src="assets/readme/karoven-year-3.webp" width="49%" alt="Karoven in year 3 with expanded homes, granary beside the field, and stone walls" />
</p>

<p align="center"><em>Karoven in Year 1 vs. Year 3 — captured live in-game with <code>P</code> on seed <code>first-orbit</code>.</em></p>

---

## ✨ Highlights

| Capability | What You Get |
| --- | --- |
| **Autonomous Voxel Settlements** | Six villagers start around a well, two homes, and a field — they farm, trade, build walls, weather droughts, and write a live **World Chronicle** on their own. |
| **Civic Choices & God Powers** | Prioritize a **granary** (`-12%` food consumption) or open a **market** for trade; intervene with weather, food blessings, enlightenment, or meteors — or step back and watch history unfold at up to `256×` speed. |
| **Rise to Orbit Campaign** | Carry your live ground world into **Rise to Orbit**: once a settlement hits 12 citizens with a completed quarry, market, or granary, launch into space with your largest city naming the homeworld. |
| **192-System Interstellar Sandbox** | Explore 192 star systems across 6 planetary environments, unlock 90 research projects, and plan multi-decade light-speed communications and colony crossings (e.g., 3.85 yr signal + 19.24 yr transit to **Lacuna I**). |
| **Multi-Slot Saves & Portable Desktop** | Autosave + 3 manual slots per mode in IndexedDB, shareable seed URLs, portable JSON export, Lite mode (`L`) for smooth laptops, and the standalone **Windows x64 `v1.1.0`** desktop app. |

---

## 🚀 Two Quick Adventures

### 1. Two Years in Karoven (Ground Sandbox)
1. Open **[seed `first-orbit`](https://linyeanshu.github.io/tiny-civilization/?seed=first-orbit)**, press `Space` to pause, select **Karoven** under **Tools & settlements**, and save a manual slot.
2. Under **Civic projects**, build a **granary** (`30` wood, `10` stone) or a **market** (`35` wood, `10` stone).
3. Step forward with **+1y**, inspect the new skyline around the well and **World Chronicle**, then reload your slot to test the alternate timeline.

### 2. A 23-Year Crossing (Interstellar Sandbox)
1. Jump straight into **[Interstellar Sandbox](https://linyeanshu.github.io/tiny-civilization/?mode=space&seed=first-orbit)**.
2. Locate **Lacuna** in the star atlas, select ocean planet **Lacuna I**, open **Mission planning**, and choose **Settle** from **Hearth I**.
3. Advance **+5 yr** then **+20 yr** and read the **Chronicle** to see who claims the ocean world first.

---

## 📦 Quick Start

### Option 1 — Portable Windows x64 Desktop (`v1.1.0`)

1. Download **[tiny-civilization-windows-x64.zip (`windows-v1.1.0`)](https://github.com/LINYEANSHU/tiny-civilization/releases/download/windows-v1.1.0/tiny-civilization-windows-x64.zip)** (includes full ground + interstellar modes).
2. Extract the entire archive and launch **`Tiny Civilization.exe`**. *(Saves live under `%APPDATA%\Entertainment Desktop\tiny-civilization`.)*

### Option 2 — Run Locally From Source (Node.js 22+)

```bash
git clone https://github.com/LINYEANSHU/tiny-civilization.git
cd tiny-civilization
npm ci
npm run dev
```

Open **http://127.0.0.1:8138/?seed=first-orbit**, **?mode=campaign**, or **?mode=space&seed=first-orbit**. *(Use `npm.cmd` if PowerShell restricts npm scripts.)*

---

## ⌨️ Controls & Verification

| Action | Controls |
| --- | --- |
| Pan / orbit / zoom | Left-drag or `WASD` · middle-drag · scroll |
| Pause / speed / time jump | `Space` · `1`–`5` (`1×`–`256×`) · `+1` / `+10` / `+100` years |
| Map / hide UI / PNG postcard | `M` · `H` · `P` |
| Lite mode / FPS counter | `L` (caps resolution & disables dynamic shadows) · `F3` |

```bash
node --test test/*.test.js
npm run build
node desktop/build.cjs   # Windows x64 portable build (Node.js 24+)
```

Source layout: [src/world/](src/world/) (terrain & chunk mesher) · [src/sim/](src/sim/) (ground simulation) · [src/space/](src/space/) (interstellar simulation) · [src/save.js](src/save.js) · [DESIGN.md](DESIGN.md)

---

## Contributors

- [LINYEANSHU](https://github.com/LINYEANSHU)

## License & Credits

[MIT](LICENSE) © 2026 [LINYEANSHU](https://github.com/LINYEANSHU). Built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/). Chunk-based voxel world management inspired by [Minecraft](https://www.minecraft.net/).
