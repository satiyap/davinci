#!/usr/bin/env node
// Generates gallery-node.html from all example DSL files using the node-cli renderer

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { parse } from '../node-cli/src/parser.js';
import { render } from '../node-cli/src/renderer.js';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../node-cli/', import.meta.url));
const { Resvg } = require('@resvg/resvg-js');

const helpDir = new URL('./help/', import.meta.url).pathname;
const dslFiles = readdirSync(helpDir).filter(f => f.endsWith('.dsl')).sort();

const titles = {
  '01-participants': 'Participant Types',
  '02-messages': 'Messages & Arrows',
  '03-delays': 'Delayed Messages',
  '04-activation': 'Activation',
  '05-notes': 'Notes',
  '06-fragments': 'Fragments',
  '07-create-destroy': 'Create & Destroy',
  '08-spacing': 'Spacing & Dividers',
  '09-autonumber': 'Autonumbering',
  '10-boxes-groups': 'Boxes & Groups',
  '11-global-styles': 'Global Styles',
  '12-lifeline-styles': 'Lifeline Styles',
  '13-text-formatting': 'Text Formatting',
  '14-multiline-title': 'Multiline Title',
  '15-bottom-participants': 'Bottom Participants',
  '16-frames': 'Frames',
  '17-complex': 'E-Commerce Flow',
  '18-ott-streaming': 'OTT Streaming',
  '19-food-delivery': 'Food Delivery',
  '20-cicd': 'CI/CD Pipeline',
};

function esc(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

let toc = '', examples = '';

dslFiles.forEach((file, i) => {
  const num = String(i + 1).padStart(2, '0');
  const key = file.replace('.dsl', '');
  const title = titles[key] || key;
  const dsl = readFileSync(helpDir + file, 'utf-8');
  const svg = render(parse(dsl));
  const pngBuf = new Resvg(svg, { font: { loadSystemFonts: true } }).render().asPng();
  const pngB64 = pngBuf.toString('base64');

  toc += `      <li><a href="#ex-${num}">${i + 1}. ${title}</a></li>\n`;
  examples += `  <div class="example" id="ex-${num}">
    <div class="example-header">${i + 1}. ${title}</div>
    <div class="example-content">
      <div class="dsl-panel">
        <h3>DSL Source</h3>
        <pre>${esc(dsl.trimEnd())}</pre>
      </div>
      <div class="render-panel">
        <div class="tab-bar"><button class="tab active" onclick="switchTab(this,'svg')">SVG</button><button class="tab" onclick="switchTab(this,'png')">PNG</button></div>
        <div class="tab-content svg-content">${svg}</div>
        <div class="tab-content png-content" style="display:none"><img src="data:image/png;base64,${pngB64}" alt="${title}" /></div>
      </div>
    </div>
  </div>\n`;
});

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Davinci Node CLI — Example Gallery</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }
    h1 { text-align: center; color: #1e3a8a; margin-bottom: 8px; }
    .subtitle { text-align: center; color: #64748b; margin-bottom: 30px; font-size: 14px; }
    .example { background: white; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); margin-bottom: 30px; overflow: hidden; }
    .example-header { background: #1e40af; color: white; padding: 12px 20px; font-size: 18px; font-weight: 600; }
    .example-content { display: grid; grid-template-columns: minmax(300px, 400px) 1fr; gap: 0; }
    @media (max-width: 900px) { .example-content { grid-template-columns: 1fr; } }
    .dsl-panel { border-right: 1px solid #e5e7eb; background: #1e1e1e; }
    .dsl-panel h3 { margin: 0; padding: 10px 15px; background: #2d2d2d; color: #888; font-size: 12px; font-weight: 500; text-transform: uppercase; }
    .dsl-panel pre { margin: 0; padding: 15px; color: #d4d4d4; font-family: 'Fira Code', Consolas, monospace; font-size: 12px; line-height: 1.4; overflow-x: auto; white-space: pre-wrap; word-break: break-word; }
    .render-panel { background: #fafafa; overflow: auto; }
    .tab-bar { display: flex; gap: 0; background: #e5e7eb; }
    .tab { padding: 8px 20px; border: none; background: transparent; cursor: pointer; font-size: 13px; font-weight: 600; color: #64748b; }
    .tab.active { background: #fafafa; color: #1e40af; }
    .tab-content { padding: 20px; }
    .tab-content svg, .tab-content img { max-width: 100%; height: auto; }
    .toc { background: white; border-radius: 12px; padding: 20px; margin-bottom: 30px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
    .toc h2 { margin: 0 0 15px 0; color: #1e3a8a; }
    .toc-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; list-style: none; padding: 0; margin: 0; }
    .toc-list a { color: #1e40af; text-decoration: none; padding: 8px 12px; border-radius: 6px; display: block; }
    .toc-list a:hover { background: #eff6ff; }
  </style>
</head>
<body>
  <h1>Davinci Node CLI — Example Gallery</h1>
  <p class="subtitle">Generated by <code>node-cli</code> · SVG + PNG output via resvg</p>
  <div class="toc">
    <h2>Table of Contents</h2>
    <ul class="toc-list">
${toc}    </ul>
  </div>
${examples}  <script>
    function switchTab(btn, type) {
      const panel = btn.closest('.render-panel');
      panel.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      panel.querySelector('.svg-content').style.display = type === 'svg' ? '' : 'none';
      panel.querySelector('.png-content').style.display = type === 'png' ? '' : 'none';
    }
  </script>
</body>
</html>`;

writeFileSync(new URL('./gallery-node.html', import.meta.url).pathname, html);
console.log('Written examples/gallery-node.html');
