# 轻量化开发与交付工作流规则（Anti-Bloat Rules）

为保持代码库干净、减少上下文冗余并加快迭代速度，所有后续开发轮次（M3、M4 及后续迭代）必须遵守以下极简工作流纪律：

1. **禁止录制验收视频、导出离线音频或编写多角度摆拍脚本**
   * 玩家会直接打开 GitHub Pages 线上网址（`https://siaqaq.github.io/magic-wand/`）在电脑与 Quest 3S 上亲自实玩验收；
   * **禁止**编写或运行 MP4 录屏脚本、M4A 离线渲染脚本、或大批量摆拍截图脚本，也不得往 `docs/` 下存放截图集、录像或冗长的验收报告目录（如 `docs/m3/`、`docs/M3_VALIDATION.md` 等）。
2. **禁止打包静态 ZIP 与新增里程碑启动脚本**
   * 线上一律通过 `.github/workflows/deploy.yml` 自动构建部署到 GitHub Pages（原生可信 HTTPS）；
   * **禁止**在 `releases/` 生成 `.zip` 交付包，也不要再往根目录新增 `启动 M*.command` 文件（本地调试统一用 `pnpm dev` / `pnpm quest:usb`）。
3. **轻量化自测即交付（把精力留在玩法与体验本身）**
   * 每次开发完成后，只需确保：
     1. `pnpm run test`（核心逻辑单测）全绿；
     2. `VITE_BASE=/magic-wand/ pnpm run build`（含 `tsc --noEmit` 与资源清单检查）零报错通过；
     3. （可选）跑一次极简 `pnpm run test:release` 确认零 404 与零运行时报错即可；
   * 交付汇报保持极简（5~10 行：改了什么、单测与构建结果、已知真机待测点即可）。
4. **文档保持单一真相源**
   * `docs/` 下只保留当前有效的核心文档：`GAME_DESIGN_AND_MVP_SPEC.md`、`ART_STYLE_GUIDE.md`、`WORKFLOW_RULES.md` 以及**当前里程碑的一份规格书**（进入下一阶段时直接替换旧里程碑文档）。
