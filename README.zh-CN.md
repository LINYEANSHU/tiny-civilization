<h1 align="center"><img src="assets/readme/first-orbit.svg" width="100%" alt="Tiny Civilization · 微缩文明，从一座村庄到一颗海洋行星"></h1>

<p align="center">
  <strong><a href="https://linyeanshu.github.io/tiny-civilization/">在线游玩</a></strong> ·
  <a href="README.md">English</a> ·
  <a href="https://github.com/LINYEANSHU/tiny-civilization/releases/tag/windows-v1.0.0">Windows v1.0.0</a>
</p>

六个村民，两间住宅，一口井，一片田。**先修谷仓，还是先开市场？** 在《微缩文明》里，村民会自己耕种、盖房。你可以看着这座小村庄长大，偶尔搭把手，也可以带着他们的文明飞向太空。

<p align="center">
  <img src="assets/readme/karoven-year-1.webp" width="49%" alt="第一年的 Karoven，两间住宅和一座仓库围着村里的水井">
  <img src="assets/readme/karoven-year-3.webp" width="49%" alt="第三年从同一位置看 Karoven，井边多了几户人家，田边建起了谷仓，外围有了石墙">
</p>

*用游戏里的 `P` 键从同一机位拍下的 Karoven，左边是第一年，右边是第三年。同一种子能复现开局，你的村庄可能走出不同的历史。*

## 在 Karoven 过两年

1. [打开种子 `first-orbit`](https://linyeanshu.github.io/tiny-civilization/?seed=first-orbit)，按空格暂停，在「工具与聚落」里点选 **Karoven**。想把两条路都试一遍，先存进一个手动槽位。
2. 打开「民生工程」。花 30 木材、10 石料优先修**谷仓**，建成后食物消耗减少 12%。也可以花 35 木材、10 石料先建**市场**，让村子开始做生意。
3. 用「+1年」逐年推进。两年后，看看井边多了哪些建筑，再翻开「世界编年史」查找商路、灾害和战争的记录。读回刚才的存档，换个选择再过两年。

**想带这片大陆升轨？** 在「游戏模式」中选择「将当前地面世界带入战役」，把进度复制到「文明升轨」。过完两年后打开「升轨计划」。只要有一个聚落曾达到 12 人，且世界里已建成采石场、市场或谷仓之一，就可以「发射并进入轨道」。母星会沿用发射时人口最多的聚落名。升轨前的地面快照可从「存档」导出。

## 23 年后，谁会先到 Lacuna I？

[直接进入自由星际](https://linyeanshu.github.io/tiny-civilization/?mode=space&seed=first-orbit)，在星图中找到 **Lacuna** 星系，选中 **Lacuna I**，打开「任务规划」。保留 **Hearth I** 作为出发地，选择「殖民」。

新开局里，通信约需 3.85 年，飞船还要航行约 19.24 年。先点「+5 年」，再点「+20 年」，翻开「编年」，看看谁先在这颗海洋行星上定居。星图中有 192 个恒星系可供探索，90 项科研课题中包括适应六种行星环境的技术。

## 地面操作与存档

| 操作 | 方式 |
| --- | --- |
| 平移、旋转、缩放 | 左键拖动或 `WASD`、中键拖动、滚轮 |
| 暂停、变速、跳年 | 空格、`1`–`5`（1×–256×）、+1 / +10 / +100 年 |
| 全景地图、隐藏界面、保存 PNG | `M`、`H`、`P` |
| 改天气、送粮食 | 「工具与聚落」→「天气」或「恩赐」 |

在带有「流畅」按钮的开发版中，按 `L` 可限制 3D 分辨率、关闭动态阴影，文明演化速度不变。按 `F3` 查看帧率。点选标有「缺粮」的聚落，可以直接赐予 200 食物。

每种模式各有一个自动存档和三个手动槽位，保存在浏览器的 IndexedDB 中。游戏每三分钟或切到后台时自动保存。种子链接可以重现开局，也能接续本地同种子的自动存档。换浏览器或电脑前，请先**导出 JSON 存档**，把已经发生的历史一起带走。

## 本地运行

准备 Node.js 22+、npm 和桌面浏览器。地面模式需要 WebGL 2，自由星际使用 Canvas 2D。

```bash
git clone https://github.com/LINYEANSHU/tiny-civilization.git
cd tiny-civilization
npm ci
npm run dev
```

启动后打开 [Karoven](http://127.0.0.1:8138/?seed=first-orbit)、[文明升轨](http://127.0.0.1:8138/?mode=campaign) 或 [自由星际](http://127.0.0.1:8138/?mode=space&seed=first-orbit)。如果 PowerShell 拦截 npm 脚本，改用 `npm.cmd`。

**[下载 Windows x64 v1.0.0 便携版（ZIP）](https://github.com/LINYEANSHU/tiny-civilization/releases/download/windows-v1.0.0/tiny-civilization-windows-x64.zip)**。这个旧版只包含地面玩法。完整解压后运行 `Tiny Civilization.exe`，移动时保留整个文件夹。存档默认位于 `%APPDATA%\Entertainment Desktop\tiny-civilization`。星际玩法请使用当前源码。

<details>
<summary>测试、构建与源码导航</summary>

```bash
node --test test/*.test.js
npm run build
npm run preview
```

Vite 将网页构建到 `dist/`。在 Windows x64 上使用 Node.js 24，运行 `node desktop/build.cjs` 可在 `desktop/dist/` 生成便携版。

[地形](src/world/) · [地面模拟](src/sim/) · [星际模拟](src/space/) · [存档](src/save.js) · [设计说明](DESIGN.md) · [CI](https://github.com/LINYEANSHU/tiny-civilization/actions/workflows/ci.yml)

</details>

## 许可与致谢

[MIT](LICENSE) © 2026 [LINYEANSHU](https://github.com/LINYEANSHU)。采用 [Three.js](https://threejs.org/) 和 [Vite](https://vite.dev/)。地形、网格与贴图延续了作者的 WorldForge 项目，体素世界的分块管理受到 [Minecraft](https://www.minecraft.net/) 启发。
