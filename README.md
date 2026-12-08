<div align="center">

# T3 Code 增强仪表盘 & 实时汉化

**本地优先、零侵入的 T3 Code 桌面端上下文监控仪表盘与无侵入汉化增强**

[![npm version](https://img.shields.io/npm/v/t3code-zh-cn?style=flat-square&color=2563eb)](https://www.npmjs.com/package/t3code-zh-cn)
[![license](https://img.shields.io/github/license/Codepql/t3code-zh-cn?style=flat-square&color=15803d)](./LICENSE)
[![node](https://img.shields.io/badge/node-%3E%3D22-0f766e?style=flat-square)](https://nodejs.org/)
[![T3 Code](https://img.shields.io/badge/T3%20Code-0.1.14%20~%200.1.15-7c3aed?style=flat-square)](./docs/translation-coverage.md)

零文件修改 / 5 视图 Bento 监控面板 / 极简输入胶囊 / 一键开关汉化 / 跨版本动态适配

</div>

---

## 核心特性

| 模块 | 能力说明 |
| --- | --- |
| **极简输入胶囊** | 常驻聊天输入框工具栏，带 **上下文进度圆环**、累计 Token、缓存命中率与最紧额度提示；支持绿 / 黄 / 红三段式语义预警，点击展开快捷弹层 |
| **5 视图 Bento 仪表盘** | 宽屏下自动停靠右侧（聊天区自适应让出空间），包含 **当前**、**历史**、**洞察**、**Agent**、**任务** 五大视图 |
| **近 7 天 / 30 天全局洞察** | 直接读取 T3 Code 本地只读 `usageSummary`，聚合展示费用、缓存已省金额、全局缓存命中率、日趋势三色堆叠图及 Top 8 按模型分布 |
| **逐轮 Token 构成与趋势** | 三色堆叠条 / 堆叠柱状图拆解「未缓存输入 / 缓存读取 / 输出」；每条助手回复下方附带轻量 Token 微胶囊及本轮缓存命中率 |
| **无侵入实时汉化开关** | 仪表盘顶栏与设置窗口均提供「汉化」胶囊开关，复用官方中文目录并补充设置说明；**不修改 `server.asar`**，关闭即时还原 |
| **动态跨版本适配** | 按内容特征自动发现 `ThreadRouteView`、任务订阅与全局用量模块，官方升级后无需等待版本硬编码 |

> [!NOTE]
> **零侵入与本地安全**：工具**不修改任何 T3 Code 安装文件**，仅通过本机 `127.0.0.1` 调试端口读取已加载的只读状态与统计数据，不上传任何对话正文、代码或凭据，也不额外消耗任何 LLM Token。

---

## AI 一句话安装（推荐）

直接复制下面这句话发给你的 AI 助手（T3 Code / Antigravity / Claude Code / Codex / Cursor 等），让它自动完成环境检查与安装：

```text
请帮我安装并配置 https://github.com/Codepql/t3code-zh-cn ：检查本机 Node.js 版本（需要 22+）和已安装的 T3 Code 目录，全局安装最新版 t3code-zh-cn（如 npm 尚未发布最新版则从仓库克隆并执行 npm install -g .），最后告诉我如何用 t3code-zh-cn enhance 一键启动增强仪表盘。
```

<details>
<summary>给 AI Agent 的标准执行步骤（供 Agent 自动读取）</summary>

1. 检查环境：运行 `node -v` 确认 Node.js `>= 22`。
2. 全局安装：运行 `npm install -g t3code-zh-cn@latest`（若需安装仓库最新未发布提交，则 `git clone https://github.com/Codepql/t3code-zh-cn.git && cd t3code-zh-cn && npm install -g .`）。
3. 验证命令：运行 `t3code-zh-cn --help` 确认命令可用。
4. 提示用户：完全退出 T3 Code（包括托盘与 `t3` CLI 进程）后，执行 `t3code-zh-cn enhance` 启动桌面增强仪表盘。

</details>

---

## 手动安装与启动

需要 **Node.js 22+**。完全退出 T3 Code（包括托盘与 `t3` CLI 进程）后执行：

```sh
# 方式 A：npx 免安装直接启动（0.0.7 发布后可用）
npx t3code-zh-cn@latest enhance

# 方式 B：全局安装后在任意目录启动
npm install -g t3code-zh-cn@latest
t3code-zh-cn enhance
```

> 如果下载了源码仓库，也可以在仓库目录直接双击 `增强启动.cmd`（Windows）或运行 `sh ./run.sh enhance`（macOS）。

### 启动后你会看到

- **输入框旁极简胶囊**：实时显示上下文水位圆环、Token 总量、缓存命中率及剩余额度，点击查看快捷弹层或一键展开完整仪表盘。
- **侧栏「增强仪表盘」**：实时显示「待处理」与「在途（带呼吸绿点）」计数徽章，点击在右侧停靠展开完整 5 视图：
  1. **当前**：模型徽章、上下文/累计/缓存 KPI 卡片、「最近一轮构成」三色堆叠条，以及分档额度与重置倒计时。
  2. **历史**：当前会话最近 20 轮三色堆叠柱状图（悬停查看单轮明细与命中率）+ 逐轮数据表。
  3. **洞察**：支持 **近 7 天 / 近 30 天** 切换，展示总费用、缓存已省金额、累计 Token、全局缓存命中率、日趋势图与 Top 8 按模型分布。
  4. **Agent**：4 格运行状态 KPI（等待审批 / 等待输入 / 运行中 / 排队中）与按项目环境分组的直达会话列表。
  5. **任务**：定时任务与工作流只读看板，带语义状态徽章及官方管理页快捷按钮。
- **实时汉化开关**：仪表盘顶栏与设置弹窗右下角均提供「汉化」胶囊按钮，自动记住上次开关状态；按 `Ctrl+C` 退出终端即移除状态条并撤销运行时替换。

> [!TIP]
> T3 Code `0.1.14` / `0.1.15` 已内置官方中文（`设置 → 常规 → 显示 → 语言 → 中文（简体）`）。日常推荐开启官方中文，同时配合 `t3code-zh-cn enhance` 获得 5 视图监控仪表盘与设置页补充汉化。

---

## 常用选项

```sh
# 指定自定义 T3 Code 安装目录
t3code-zh-cn enhance --install-dir "C:\Path\To\t3code"

# 查看完整帮助
t3code-zh-cn --help
```

---

## 常见问题

| 提示 | 处理方法 |
| --- | --- |
| 桌面增强需要 Node.js 22 或更新版本 | `enhance` 依赖 Node.js 22 内置的 `WebSocket`，请升级 Node.js 至 22+ |
| 未找到 T3 Code | 确认已安装 T3 Code 桌面端，或使用 `--install-dir` 指定安装目录 |
| 未找到可挂载的主窗口 | 请先完全退出已运行的 T3 Code（含托盘与 `t3` 进程），再重新运行 `t3code-zh-cn enhance` |
| 部分设置项仍是英文 | 新版本新增文案尚未收录属正常现象，可反馈版本与原文等待更新 |

---

## 开发与验证

```sh
npm run check
npm test
node ./bin/t3code-zh-CN.mjs --help
```

详细版本适配与扫描记录见 [docs/translation-coverage.md](docs/translation-coverage.md)。

> 旧版静态汉化补丁用户如需恢复原始英文资源，仍可运行 `t3code-zh-cn restore`。
