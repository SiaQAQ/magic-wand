# magic-wand（陋居交响曲 · The Living Atelier）

WebXR 混合现实（MR）厚涂油画风魔法指挥家体验。

* **在线试玩（电脑浏览器 & Meta Quest 3S 原生浏览器直开）**：https://siaqaq.github.io/magic-wand/
* **当前里程碑**：**M2《魔屋苏醒》** — 96 BPM 整数拍 24 小节（45 秒）互动室内管弦圆舞曲，含深铸铁厚涂坩埚、钴蓝歪脖子茶壶、麦秆扫帚、巴洛克金框豹猫巫师 6 表情活画，以及 43 个真实管弦单音采样实时排谱。

## 操作一览

先点击画面空白处解锁音频，再跟着金色光蝶画圈即可无缝奏响第一幕第 1 拍（Quest 3S 点击顶部头显图标即可直接进入 MR 透视）。

| 动作 | 桌面浏览器 | Quest 3S 手柄 / 裸手 |
| :--- | :--- | :--- |
| **挥杖 / 搅拌 / 上挑 / 顿拍 / 横扫** | 直接移动鼠标（无需按住） | 右手柄直接持杖 / 裸手自然握持挥动 |
| **左手渐强 / 压制 / 定身** | `W` / `S` / `Space` | 左手上托 / 下压 / 握拳捏合或扳机 |
| **校准 / 重新定位 / 声音** | `C` / `R` / `M` 或点击右侧图腾 | 魔杖指向右侧图腾顿拍 |
| **开发者调试面板 / 轨迹录放** | `F2`（`F6` 录 / `F7` 放 / `F8` 停） | 仅开发模式可用 |

## 本地开发与校验

```bash
pnpm install --frozen-lockfile
pnpm dev          # 本地桌面预览（http://127.0.0.1:5173/）
pnpm run test     # 核心逻辑单测（55 项）
pnpm run build    # TypeScript 检查 + 生产构建
```

## 文档索引

* [核心玩法与 MVP 规格](docs/GAME_DESIGN_AND_MVP_SPEC.md)
* [美术总规范（80% 活体油画 + 20% 喜剧造型 · 猫猫巫师）](docs/ART_STYLE_GUIDE.md)
* [当前阶段规格（M2）](docs/M2_TECH_AND_SPEC.md)
* [轻量化开发与交付工作流规则](docs/WORKFLOW_RULES.md)
* [核心 2D 油画资产清单](public/textures/ASSET_MANIFEST.md)
