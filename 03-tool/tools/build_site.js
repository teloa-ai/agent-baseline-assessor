#!/usr/bin/env node
/* 统一组装可发布的静态站点目录（默认 03-tool/_site）。
   GitHub Pages、Cloudflare Pages 与私有化静态托管共用这份清单，避免各环境遗漏文件或打入 README 专用大图。
   用法：npm run build:site [输出目录] */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TOOL_ROOT = path.join(__dirname, '..');
const REPO_ROOT = path.join(TOOL_ROOT, '..');
const OUT = path.resolve(TOOL_ROOT, process.argv[2] || '_site');

const EXCLUDE_BRAND = new Set(['README.md', 'readme-hero.html', 'teloa-security-master.png']);
const isReadmeHero = (name) => /^readme-hero\.[^.]+\.png$/.test(name);

function copyTree(src, dst, filter) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      const s = path.join(src, entry);
      if (filter && !filter(s, entry)) continue;
      copyTree(s, path.join(dst, entry), filter);
    }
    return;
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function statsOf(dir) {
  let files = 0, bytes = 0;
  (function walk(p) {
    for (const entry of fs.readdirSync(p)) {
      const full = path.join(p, entry);
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full);
      else { files++; bytes += st.size; }
    }
  })(dir);
  return { files, bytes };
}

function buildSite(outDir) {
  const target = outDir || OUT;
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });

  for (const f of ['index.html', 'architecture.html', '_headers']) {
    copyTree(path.join(TOOL_ROOT, f), path.join(target, f));
  }

  copyTree(path.join(TOOL_ROOT, 'assets'), path.join(target, 'assets'), (full, name) => {
    const rel = path.relative(path.join(TOOL_ROOT, 'assets'), full).replace(/\\/g, '/');
    if (rel.startsWith('brand/') && (EXCLUDE_BRAND.has(name) || isReadmeHero(name))) return false;
    return true;
  });

  // 浏览器只加载 baseline.js 和 i18n.*.js，不需要 baseline.json
  copyTree(path.join(TOOL_ROOT, 'data'), path.join(target, 'data'), (_full, name) => name.endsWith('.js'));
  copyTree(path.join(TOOL_ROOT, 'vendor'), path.join(target, 'vendor'));
  copyTree(path.join(TOOL_ROOT, 'offline'), path.join(target, 'offline'));

  const diagrams = path.join(REPO_ROOT, '01-standard', 'diagrams');
  if (fs.existsSync(diagrams)) {
    copyTree(diagrams, path.join(target, '01-standard', 'diagrams'), (_full, name) => name !== 'README.md');
  }
  const examples = path.join(REPO_ROOT, '02-usage', 'examples');
  if (fs.existsSync(examples)) {
    copyTree(examples, path.join(target, 'examples'));
  }

  // 给构建产物的 index.html 静态资源加内容哈希查询参数，避免 CDN / 浏览器强缓存旧版 CSS/JS
  const idxPath = path.join(target, 'index.html');
  const idxHtml = fs.readFileSync(idxPath, 'utf8').replace(/(href|src)="((?:assets|data)\/[^"?]+\.(?:css|js))"/g, (m, attr, rel) => {
    const f = path.join(target, rel);
    if (!fs.existsSync(f)) return m;
    const h = crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 8);
    return `${attr}="${rel}?v=${h}"`;
  });
  fs.writeFileSync(idxPath, idxHtml);

  return statsOf(target);
}

if (require.main === module) {
  const res = buildSite(OUT);
  const mb = (res.bytes / (1024 * 1024)).toFixed(2);
  console.log(`site built: ${path.relative(TOOL_ROOT, OUT)} (${res.files} files, ${mb} MB)`);
}

module.exports = { buildSite };
