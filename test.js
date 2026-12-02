'use strict';
const assert = require('assert');
const { callTool, TOOLS, buildSvg, RESOURCES, GEO } = require('./index.js');

function parse(res) { return JSON.parse(res.content[0].text); }

assert.ok(GEO && GEO.eyes.length === 25, 'geometry data loaded with 25 eyes');
assert.ok(TOOLS.length >= 8, 'at least 8 tools exposed');

const info = parse(callTool('server_info', {}));
assert.strictEqual(info.name, 'grok-icon-mcp');
assert.strictEqual(info.eyes, 25);

const catalog = parse(callTool('list_expressions', {}));
assert.strictEqual(catalog.shapes, 18);
assert.strictEqual(catalog.palettes, 11);

const eyes = parse(callTool('list_eyes', {}));
assert.strictEqual(eyes.count, 25);

const shapes = parse(callTool('list_shapes', {}));
assert.strictEqual(shapes.count, 18);
assert.ok(shapes.shapes.some(s => s.id === 'blob'));

const palettes = parse(callTool('list_palettes', {}));
assert.strictEqual(palettes.count, 11);

const svg = callTool('render_icon_svg', { shape: 'blob', eye: 3, palette: 'blue', size: 240 }).content[0].text;
assert.ok(svg.startsWith('<svg'), 'SVG output starts with <svg');
assert.ok(svg.includes('<polygon'), 'SVG contains eye polygons');
assert.ok(svg.includes('</svg>'), 'SVG closes');

const animated = buildSvg({ shape: 'pebble', eye: 0, t: 1234 });
assert.ok(animated.includes('t=1234'), 'animated SVG includes time');

const pose = parse(callTool('get_expression_pose', { shape: 'blob', eye: 0 }));
assert.ok(pose.eyeCentroids && pose.eyeCentroids.length === 2, 'pose returns 2 eye centroids');

const h1 = parse(callTool('hash_expression', { shape: 'blob', eye: 0 }));
const h2 = parse(callTool('hash_expression', { shape: 'blob', eye: 0 }));
assert.strictEqual(h1.sha256, h2.sha256, 'hash is stable');
assert.notStrictEqual(
  parse(callTool('hash_expression', { shape: 'blob', eye: 1 })).sha256,
  h1.sha256,
  'different eye -> different hash'
);

console.log('OK: all MCP service tests passed');
