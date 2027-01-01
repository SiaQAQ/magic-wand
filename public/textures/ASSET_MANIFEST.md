# 核心 2D 油画美术资产包清单（v2 精简去冗余版）

本目录 `public/textures/` 共保留 **12 张零冗余、可直接接入 WebGL 的标准化 PNG**（已清理掉所有重复切片与未使用的高度图，并按 M1 试玩反馈将坩埚与茶壶重做为**色相统一克制的写实油画质感**）。

> **通用规范**：所有 `impasto/` 贴图均为 `1024×1024` 无缝可平铺（`RepeatWrapping`）；法线贴图均为 **OpenGL `+Y` 切线空间**且与对应 Albedo 逐像素对齐（Albedo 用 `SRGBColorSpace`，Normal 用 `NoColorSpace`；建议保留贴图真实固有色，勿再叠加高饱和迷彩调色）。

---

## 1. 无缝厚涂油画材质组（`impasto/`｜8 张）

| 资产组 | 文件名 | 视觉特征与推荐用途 |
| :--- | :--- | :--- |
| **深铸铁厚涂组（已重做）** | `impasto_cauldron_albedo.png`<br>`impasto_cauldron_normal.png` | **统一深炭黑/暗铁蓝铸铁油画笔触**，无杂色花斑；专用于冒泡坩埚锅身，法线也可复用于锅沿/提耳/锅脚统一画风 |
| **浓郁钴蓝陶瓷组（已重做）** | `impasto_teapot_cobalt_albedo.png`<br>`impasto_teapot_cobalt_normal.png` | **统一皇家钴蓝陶瓷釉面厚涂笔触**，无乱洒黄斑；专用于 M2 歪脖子茶壶主体（鎏金留给壶盖/壶嘴/把手 3D 结构） |
| **暖麦秆草黄组（新增）** | `impasto_broom_straw_albedo.png`<br>`impasto_broom_straw_normal.png` | **竖向顺丝暖麦秆/生赭厚涂笔触**；专用于 M2 扫帚刷毛束 |
| **胡桃木古金组** | `impasto_walnut_gold_albedo.png`<br>`impasto_walnut_gold_normal.png` | 暖胡桃木纹与微弱古金油彩；用于魔杖、扫帚木柄、巴洛克金框底材、飞书书脊 |

---

## 2. 宽面笔刷拖尾与粒子图集（`vfx/`｜1 张）

* `brush_ribbon_atlas.png`（`1024×1024` RGBA 透明 PNG）：带微浮雕明暗的纯白 RGB + 干净透明 Alpha，供 `THREE.NormalBlending` 实色厚涂核心动态四色着色（暖金 `#F5C249` / 翠青 `#3FE3C2` / 紫罗兰 `#B56BFF` / 炽橙 `#FF5A26`）。
  * 行 0–2（各占高 25%）：主厚涂丝带、干刷分叉丝带、律动波浪丝带；
  * 行 3（底部 25%，4 等分各 `256×256`）：块状刮刀油彩点、飞溅爆点、手绘四角星芒、弧形甩笔水滴。

---

## 3. 墙上豹猫/虎斑猫巫师 6 表情活体油画图集（`portrait/`｜1 张，全作无人类）

* `cat_wizard_expressions_atlas_3x2.png`（`1536×1024`，精确 3 列 × 2 行无黑边切片，每格 `512×512`，UV 步进精确为 `1/3 × 1/2`，单纹理即可做 Shader 平滑交叉淡入；全作所有画框肖像均为猫猫巫师，不出现人类）：
  * 上排左→右：`0` 安静观察（idle）｜`1` 微笑举爪打拍（conduct）｜`2` 惊讶瞪眼（shock）
  * 下排左→右：`3` 静电炸毛（frazzled）｜`4` 飞机耳抱头躲避（duck）｜`5` 开心拍爪鼓掌（applaud）

---

## 4. 独立道具原画（`props/`｜2 张，M3 备用）

* `spellbook_monster_cover_albedo.png` + `spellbook_monster_cover_normal.png`（`768×1024`，3:4 书本比例）：M3 咬人怪兽飞书厚涂油画正封及逐像素匹配法线贴图。
