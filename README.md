<p align="center">
  <img src="assets/banner.png" alt="grok-icon-mcp banner" width="100%" />
</p>

# grok-icon-mcp

> 一个零依赖的 MCP（Model Context Protocol）服务，把 Grok 风格动画图标的几何数据暴露成工具，供 AI 助手直接调用。
>
> **原作者署名**：角色几何与造型归 **xAI** 所有；原始学习复刻项目由 **blessonism** 完成（[github.com/blessonism/grok-icon-study](https://github.com/blessonism/grok-icon-study)）。详见 [ATTRIBUTION.md](./ATTRIBUTION.md)。

## 演示视频

男声旁白 + 中英双语字幕，展示服务的 8 个工具与渲染能力：

[▶ 下载 / 观看演示视频（MP4, 1280×720, 82s）](https://github.com/clawgeek/grok-icon-mcp/releases/download/v1.0.0/grok-icon-mcp-demo.mp4)

## 这是什么

本项目**仅作为一个 MCP 服务**：通过 stdio 传输的 JSON-RPC 2.0（MCP 协议版本 `2024-11-05`），对外提供 8 个工具。它不包含网页界面，也不依赖浏览器、Canvas 或任何 npm 包。

设计目标：

- **零依赖**：只需 Node.js ≥ 18，`npm install` 不需要下载任何东西。
- **纯数学渲染**：SVG 直接由几何数据生成，可复现呼吸 / 视线 / 眨眼动画相位。
- **单一职责**：只做 MCP 服务，方便被 Claude Desktop、Cursor、WorkBuddy 等 MCP 客户端挂载。

## 快速开始

```bash
git clone https://github.com/clawgeek/grok-icon-mcp.git
cd grok-icon-mcp
npm test          # 运行自测（无需安装依赖）
node index.js     # 以 stdio 方式启动 MCP 服务
```

### MCP 客户端配置

在客户端的 MCP 配置中加入（以 WorkBuddy / Claude Desktop 为例）：

```json
{
  "mcpServers": {
    "grok-icon": {
      "command": "node",
      "args": ["/绝对路径/grok-icon-mcp/index.js"]
    }
  }
}
```

## 工具列表

| 工具 | 说明 |
|---|---|
| `list_expressions` | 列出所有表情资源：25 种眼睛、18 种身形、11 套配色 |
| `list_eyes` | 列出眼睛变体（可指定 `index` 只看某一个） |
| `list_shapes` | 列出身形（可指定 `id`，如 `blob`） |
| `list_palettes` | 列出配色（浅色 / 深色墨色值） |
| `render_icon_svg` | **渲染 SVG**：可选 `shape` / `eye` / `palette` / `scheme` / `size` / `t`（动画相位） |
| `get_expression_pose` | 返回脸部变换参数（face transform、眼睛质心） |
| `hash_expression` | 计算表情配置的 SHA-256 指纹（用于缓存去重） |
| `server_info` | 服务版本、协议版本、几何数据统计 |

### 示例：渲染一只蓝色 blob

```json
{
  "name": "render_icon_svg",
  "arguments": { "shape": "blob", "eye": 3, "palette": "blue", "size": 240 }
}
```

返回一段可直接使用的 `<svg>...</svg>` 字符串。

## 资源（Resources）

- `grok-icon://catalog` — 完整表情目录（JSON）

## 免责声明

本项目仅用于学习与研究。所有角色造型、商标、图标、几何数据均归 **xAI / 相应权利人**所有；原始复刻归 **blessonism**。请勿用于商业用途，请勿将本项目内容当作自己的商标或原创素材发布。详见 [ATTRIBUTION.md](./ATTRIBUTION.md)。
