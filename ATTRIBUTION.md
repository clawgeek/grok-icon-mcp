# Attribution

This project is an **independent MCP (Model Context Protocol) server** that exposes
Grok-style animated icon geometry as tools. It is a **study / educational reimplementation**.

## Original authors and rights holders

| Item | Credit |
|---|---|
| Original character geometry, eye/body shapes, palettes | **xAI** and the respective rights holders, derived from **Grok Bot.app v0.18.0** |
| Original study / replica project | **blessonism** — <https://github.com/blessonism/grok-icon-study> |
| This MCP server wrapper (protocol layer, SVG renderer, tooling) | New work in this repository |

The bundled file [`data/geometry-data.js`](./data/geometry-data.js) contains geometry
extracted from the original application for study purposes. **All character designs,
trademarks, icons, and geometry data remain the property of xAI / respective rights holders.**

## License / disclaimer

- This repository is provided **for learning and research only**.
- **Not for commercial use. Do not redistribute the original assets as your own.**
- Do not present this project as an official xAI product or as your own original artwork.
- The MCP server code (protocol layer) is provided as-is; the embedded geometry data
  is subject to the original rights holders' terms.

If you are the rights holder and wish this material removed, please open an issue.

## What was changed in this derivative

- Rebuilt the browser-only study project as a **zero-dependency stdio MCP server**.
- Added MCP tools: `list_expressions`, `list_eyes`, `list_shapes`, `list_palettes`,
  `render_icon_svg`, `get_expression_pose`, `hash_expression`, `server_info`.
- Added a pure-math SVG renderer (no browser/canvas dependency).
- Retained the original geometry data verbatim for fidelity of study.
