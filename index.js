#!/usr/bin/env node
/**
 * grok-icon-mcp — MCP server for Grok-style animated icon geometry.
 *
 * Zero dependency. Implements MCP stdio transport (JSON-RPC 2.0) with
 * tools/list, tools/call, resources/list, resources/read, ping.
 *
 * Attribution: see ATTRIBUTION.md. Original character geometry derived from
 * Grok Bot.app v0.18.0 by xAI; study/replica by blessonism.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const VERSION = '1.0.0';
const SERVER_NAME = 'grok-icon-mcp';

/* ---------- Load geometry data (browser global -> node context) ---------- */
const DATA_FILE = path.join(__dirname, 'data', 'geometry-data.js');
let GEO = null;
try {
  const sandbox = { window: {} };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(DATA_FILE, 'utf8'), sandbox, { filename: 'geometry-data.js' });
  GEO = sandbox.window.GROK_GEO;
} catch (e) {
  process.stderr.write(`[grok-icon-mcp] failed to load geometry data: ${e.message}\n`);
}
if (!GEO || !GEO.eyes || !GEO.shapes) {
  process.stderr.write('[grok-icon-mcp] geometry data missing or invalid\n');
}

const EYE_COUNT = GEO && GEO.eyes ? GEO.eyes.length : 0;
const SHAPE_IDS = GEO && GEO.shapes ? Object.keys(GEO.shapes) : [];
const PALETTE_IDS = GEO && GEO.palette ? Object.keys(GEO.palette) : [];
const RE = GEO && GEO.Re ? GEO.Re : 114.2705;

/* ---------- MCP tool definitions ---------- */
const TOOLS = [
  {
    name: 'list_expressions',
    description: 'List all available Grok icon expression resources: eyes, shapes (body forms), and color palettes. Returns counts and IDs.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'list_eyes',
    description: 'List the 25 eye polygon variants with their index and vertex count.',
    inputSchema: {
      type: 'object',
      properties: {
        index: { type: 'integer', description: 'Optional: return only this eye index (0-24)' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'list_shapes',
    description: 'List the 18 body shapes with label, face transform and path statistics.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Optional: return only this shape id (e.g. "blob")' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'list_palettes',
    description: 'List the 11 color palettes with light/dark ink colors.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'render_icon_svg',
    description: 'Render a Grok-style icon as an SVG string. Draws a body shape filled with ink color and two eye polygons cut out in background color. Supports animation phase for breathing, gaze and blink.',
    inputSchema: {
      type: 'object',
      properties: {
        shape: { type: 'string', description: 'Body shape id, e.g. "blob", "pebble", "bean" (default "blob")' },
        eye: { type: 'integer', description: 'Eye variant index 0-24 (default 0)' },
        palette: { type: 'string', description: 'Palette id, e.g. "black", "blue" (default "black")' },
        scheme: { type: 'string', enum: ['light', 'dark'], description: 'Color scheme (default "light")' },
        background: { type: 'string', description: 'Background color override (CSS color)' },
        ink: { type: 'string', description: 'Ink color override (CSS color)' },
        size: { type: 'integer', description: 'SVG canvas size in px (default 240)' },
        t: { type: 'number', description: 'Optional animation time in ms; enables breathing/gaze/blink' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'get_expression_pose',
    description: 'Compute the mouth/eye placement transform for a given shape and eye, useful for reproducing the icon in other renderers.',
    inputSchema: {
      type: 'object',
      properties: {
        shape: { type: 'string', description: 'Body shape id (default "blob")' },
        eye: { type: 'integer', description: 'Eye index 0-24 (default 0)' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'hash_expression',
    description: 'Compute a stable SHA-256 fingerprint of an expression configuration. Useful for caching / dedup.',
    inputSchema: {
      type: 'object',
      properties: {
        shape: { type: 'string' },
        eye: { type: 'integer' },
        palette: { type: 'string' },
        scheme: { type: 'string', enum: ['light', 'dark'] }
      },
      additionalProperties: false
    }
  },
  {
    name: 'server_info',
    description: 'Get server name, version, protocol version and embedded geometry stats.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  }
];

/* ---------- Rendering helpers (pure math, no browser deps) ---------- */
function paletteInk(id, scheme) {
  const p = (GEO && GEO.palette && GEO.palette[id]) || { light: '#000000', dark: '#FFFFFF' };
  return scheme === 'dark' ? p.dark : p.light;
}

function centroid(poly) {
  let x = 0, y = 0;
  for (let i = 0; i < poly.length; i++) { x += poly[i][0]; y += poly[i][1]; }
  return [x / poly.length, y / poly.length];
}

/** Build the SVG for an expression. Mirrors frame.js paint() math. */
function buildSvg(opt) {
  opt = opt || {};
  const shapeId = (opt.shape && GEO.shapes[opt.shape]) ? opt.shape : 'blob';
  const shape = GEO.shapes[shapeId];
  const eyeIdx = Number.isInteger(opt.eye) ? Math.max(0, Math.min(eyeIdxMax(), opt.eye)) : 0;
  const eyes = GEO.eyes[eyeIdx] || [];
  const scheme = opt.scheme === 'dark' ? 'dark' : 'light';
  const bg = opt.background || '#f3efe6';
  const ink = opt.ink || paletteInk(opt.palette || 'black', scheme);
  const size = Number.isInteger(opt.size) && opt.size > 0 ? opt.size : 240;
  const t = typeof opt.t === 'number' ? opt.t : null;

  /* animation parameters (same constants as firmware/web renderer) */
  let breathe = 1, lookDX = 0, lookDY = 0, blinkSY = 1;
  if (t !== null) {
    breathe = 1 + 0.013 * Math.sin(t * 0.0017);
    lookDX = 6 * Math.sin(t * 0.00085);
    lookDY = 2.2 * Math.sin(t * 0.0014);
    const bp = t % 4200;
    if (bp < 190) blinkSY = 1 - 0.94 * Math.abs((2 * (bp / 190)) - 1);
  }

  const vb = GEO.viewBox || { minX: -15, minY: -15, width: 259, height: 259 };
  const k = ((size / 2 - 0.5) / RE) * breathe;
  const cx = size / 2, cy = size / 2;

  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`);
  parts.push(`<!-- grok-icon-mcp · shape=${shapeId} eye=${eyeIdx} t=${t === null ? 'static' : t} -->`);
  parts.push(`<rect width="${size}" height="${size}" fill="${bg}"/>`);
  parts.push(`<g transform="translate(${cx} ${cy}) scale(${k.toFixed(6)}) translate(${-RE} ${-RE})">`);
  parts.push(`<path d="${shape.path}" fill="${ink}"/>`);

  const f = shape.face || { x: 0, y: 0, sx: 1, sy: 1, eye: 1 };
  const sX = f.leftDX || 0;
  for (let i = 0; i < eyes.length; i++) {
    const poly = eyes[i];
    if (!poly || poly.length < 3) continue;
    const c = centroid(poly);
    const tx = RE + (f.x || 0) + (c[0] + (i === 0 ? sX : 0) - RE) * (f.sx || 1) + lookDX;
    const ty = RE + (f.y || 0) + (c[1] - RE) * (f.sy || 1) + lookDY;
    const sc = f.eye || 1;
    const pts = poly.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ');
    parts.push(`<polygon points="${pts}" fill="${bg}" transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${sc.toFixed(4)} ${(sc * blinkSY).toFixed(4)}) translate(${(-c[0]).toFixed(3)} ${(-c[1]).toFixed(3)})"/>`);
  }
  parts.push('</g></svg>');
  return parts.join('\n');
}

function eyeIdxMax() { return Math.max(0, EYE_COUNT - 1); }

/* ---------- MCP tool handlers ---------- */
function textResult(obj) {
  return { content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }] };
}

function callTool(name, args) {
  args = args || {};
  switch (name) {
    case 'list_expressions':
      return textResult({
        eyes: EYE_COUNT,
        shapes: SHAPE_IDS.length,
        palettes: PALETTE_IDS.length,
        shapeIds: SHAPE_IDS,
        paletteIds: PALETTE_IDS,
        geometry: { Re: RE, viewBox: GEO.viewBox }
      });

    case 'list_eyes': {
      if (args.index !== undefined) {
        const i = Number(args.index);
        if (!Number.isInteger(i) || i < 0 || i >= EYE_COUNT) throw new Error(`eye index out of range 0-${EYE_COUNT - 1}`);
        return textResult({ index: i, polygons: GEO.eyes[i].length, vertices: GEO.eyes[i].map(p => p.length) });
      }
      const list = GEO.eyes.map((polys, i) => ({ index: i, polygons: polys.length, vertices: polys.reduce((s, p) => s + p.length, 0) }));
      return textResult({ count: EYE_COUNT, eyes: list });
    }

    case 'list_shapes': {
      if (args.id !== undefined) {
        const s = GEO.shapes[args.id];
        if (!s) throw new Error(`unknown shape id: ${args.id}`);
        return textResult({ id: args.id, label: s.label, face: s.face, pathLength: s.path.length });
      }
      const list = SHAPE_IDS.map(id => ({ id, label: GEO.shapes[id].label, face: GEO.shapes[id].face }));
      return textResult({ count: SHAPE_IDS.length, shapes: list });
    }

    case 'list_palettes':
      return textResult({
        count: PALETTE_IDS.length,
        palettes: PALETTE_IDS.map(id => ({ id, light: GEO.palette[id].light, dark: GEO.palette[id].dark }))
      });

    case 'render_icon_svg':
      return textResult(buildSvg(args));

    case 'get_expression_pose': {
      const id = (args.shape && GEO.shapes[args.shape]) ? args.shape : 'blob';
      const s = GEO.shapes[id];
      const idx = Number.isInteger(args.eye) ? Math.max(0, Math.min(eyeIdxMax(), args.eye)) : 0;
      const polys = GEO.eyes[idx] || [];
      const centers = polys.map(p => centroid(p));
      return textResult({
        shape: id, eye: idx, face: s.face,
        eyeCentroids: centers,
        note: 'Apply face.sx/sy scaling around RE and face.x/y offset, then add gaze offset.'
      });
    }

    case 'hash_expression': {
      const cfg = {
        shape: args.shape || 'blob',
        eye: Number.isInteger(args.eye) ? args.eye : 0,
        palette: args.palette || 'black',
        scheme: args.scheme === 'dark' ? 'dark' : 'light'
      };
      const hash = crypto.createHash('sha256').update(JSON.stringify(cfg)).digest('hex');
      return textResult({ config: cfg, sha256: hash });
    }

    case 'server_info':
      return textResult({
        name: SERVER_NAME,
        version: VERSION,
        protocolVersion: '2024-11-05',
        eyes: EYE_COUNT, shapes: SHAPE_IDS.length, palettes: PALETTE_IDS.length,
        attribution: 'Geometry derived from Grok Bot.app by xAI; study replica by blessonism. See ATTRIBUTION.md.'
      });

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

/* ---------- MCP resources ---------- */
const RESOURCES = [
  { uri: 'grok-icon://catalog', name: 'Expression catalog', description: 'All shapes, eyes and palettes', mimeType: 'application/json' }
];

function readResource(uri) {
  if (uri === 'grok-icon://catalog') {
    return {
      contents: [{
        uri,
        mimeType: 'application/json',
        text: JSON.stringify({
          eyes: EYE_COUNT, shapes: SHAPE_IDS, palettes: PALETTE_IDS,
          Re: RE, viewBox: GEO.viewBox
        }, null, 2)
      }]
    };
  }
  throw new Error(`Unknown resource: ${uri}`);
}

/* ---------- JSON-RPC stdio transport ---------- */
function respond(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}
function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n');
}

function handleRequest(msg) {
  const { id, method, params } = msg;
  try {
    switch (method) {
      case 'initialize':
        return respond(id, {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: SERVER_NAME, version: VERSION }
        });
      case 'notifications/initialized':
        return; // no response for notification
      case 'ping':
        return respond(id, {});
      case 'tools/list':
        return respond(id, { tools: TOOLS });
      case 'tools/call': {
        const name = params && params.name;
        const args = params && params.arguments ? params.arguments : {};
        const result = callTool(name, args);
        return respond(id, result);
      }
      case 'resources/list':
        return respond(id, { resources: RESOURCES });
      case 'resources/read': {
        const uri = params && params.uri;
        return respond(id, readResource(uri));
      }
      case 'resources/templates/list':
        return respond(id, { resourceTemplates: [] });
      default:
        return respondError(id, -32601, `Method not found: ${method}`);
    }
  } catch (e) {
    return respondError(id, -32603, e.message || String(e));
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch (e) { continue; }
    if (msg && msg.jsonrpc === '2.0' && msg.id !== undefined) handleRequest(msg);
  }
});
process.stdin.on('end', () => process.exit(0));

/* Export for tests */
module.exports = { callTool, TOOLS, buildSvg, RESOURCES, GEO };
