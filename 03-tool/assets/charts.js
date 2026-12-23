/* 图表：雷达图、章节成熟度、差距分布。输出纯 SVG 字符串，屏幕与导出共用一套绘制（UMD，网页与 Node 共用）。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./i18n.js'));
  else root.Charts = factory(root.I18N);
})(typeof self !== 'undefined' ? self : this, function (I18N) {
  'use strict';

  var FONT = "'IBM Plex Sans', -apple-system, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC', system-ui, sans-serif";
  var MONO = "'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace";

  /* 导出图片固定用浅色，与 Teloa V5 HeroUI Pro 视觉体系对齐 */
  var LIGHT = {
    surface: '#ffffff', ink: '#18181b', ink2: '#52525b', muted: '#71717a', grid: '#e4e4e7', axis: '#d4d4d8',
    s1: '#006fee', s1light: '#b3d4f5', s1dark: '#005bc4', compare: '#a1a1aa',
    good: '#17c964', warning: '#f5a524', critical: '#ff383c', neutral: '#d4d4d8'
  };

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pct(v) { return v == null ? '—' : Math.round(v * 100) + '%'; }
  function n1(x) { return Math.round(x * 10) / 10; }
  function T(t, x, y, o) {
    o = o || {};
    return '<text x="' + n1(x) + '" y="' + n1(y) + '"' + (o.anchor ? ' text-anchor="' + o.anchor + '"' : '') +
      ' font-size="' + (o.size || 12) + '"' + (o.weight ? ' font-weight="' + o.weight + '"' : '') +
      (o.mono ? ' font-family="' + MONO + '"' : '') + ' fill="' + o.fill + '">' + esc(t) + '</text>';
  }
  function tipAttr(tip) { return ' data-tip="' + esc(tip) + '" tabindex="0" role="img" aria-label="' + esc(tip) + '"'; }

  /* 估算文字宽度，用于在不同语言下排版不越界：中日韩字符约一个字号宽，拉丁字符约半个字号 */
  function wide(c) {
    return (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) ||
      (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6);
  }
  function tw(s, size) {
    s = String(s);
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      w += wide(s.charCodeAt(i)) ? size : (ch === ' ' ? size * 0.3 : (/[A-Z0-9MWmw%]/.test(ch) ? size * 0.66 : size * 0.54));
    }
    return w;
  }
  /* 超宽时截断并加省略号；完整文字保留在悬停提示里 */
  function fit(s, size, max) {
    s = String(s);
    if (tw(s, size) <= max) return s;
    while (s.length > 1 && tw(s + '…', size) > max) s = s.slice(0, -1);
    return s.replace(/\s+$/, '') + '…';
  }
  /* 最多折成两行：有空格的语言按词断，中日韩按字断 */
  function wrap2(s, size, max) {
    s = String(s);
    if (tw(s, size) <= max) return [s];
    var hasWide = false;
    for (var k = 0; k < s.length; k++) if (wide(s.charCodeAt(k))) { hasWide = true; break; }
    var parts = /\s/.test(s) ? s.split(/(\s+)/) : s.split('');
    var hyphen = !hasWide && !/\s/.test(s); /* 单个超长的拉丁词（如德语复合词）按字母断开时补连字符 */
    var line = '';
    for (var i = 0; i < parts.length; i++) {
      if (line.trim() && tw(line + parts[i] + (hyphen ? '-' : ''), size) > max) break;
      line += parts[i];
    }
    var rest = s.slice(line.length).replace(/^\s+/, '');
    line = fit(line.replace(/\s+$/, ''), size, max);
    if (hyphen && rest) line += '-';
    return rest ? [line, fit(rest, size, max)] : [line];
  }
  /* 图例右侧的脚注：与图例重叠时换到下一行，返回追加的高度 */
  function footnote(text, legendEnd, ly, W, P) {
    var w = tw(text, 11.5);
    if (legendEnd + 16 + w <= W) return { s: T(text, W, ly, { anchor: 'end', size: 11.5, fill: P.muted }), h: 0 };
    return { s: T(fit(text, 11.5, W), 0, ly + 18, { size: 11.5, fill: P.muted }), h: 18 };
  }

  /* ---------- 雷达图 ---------- */
  function radar(opt, P) {
    var axes = opt.axes, n = axes.length;
    var W = 600, H = 492, cx = W / 2, cy = 232, R = 150;
    var ang = function (i) { return -Math.PI / 2 + i * 2 * Math.PI / n; };
    var pt = function (i, v) { var a = ang(i); return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
    var poly = function (vals) { return vals.map(function (v, i) { return pt(i, v == null ? 0 : v).map(n1).join(','); }).join(' '); };
    var s = '';
    [0.25, 0.5, 0.75].forEach(function (k) {
      s += '<polygon points="' + poly(axes.map(function () { return k; })) + '" fill="none" stroke="' + P.grid + '" stroke-width="1"/>';
    });
    s += '<polygon points="' + poly(axes.map(function () { return 1; })) + '" fill="none" stroke="' + P.axis + '" stroke-width="1"/>';
    axes.forEach(function (_, i) { var p = pt(i, 1); s += '<line x1="' + cx + '" y1="' + cy + '" x2="' + n1(p[0]) + '" y2="' + n1(p[1]) + '" stroke="' + P.grid + '" stroke-width="1"/>'; });
    [0.5, 1].forEach(function (k) { s += T(Math.round(k * 100) + '%', cx + 4, cy - R * k - 4, { size: 10, fill: P.muted }); });
    if (opt.compare) {
      s += '<polygon points="' + poly(axes.map(function (a) { return a.compare; })) + '" fill="none" stroke="' + P.compare + '" stroke-width="1.5" stroke-linejoin="round"/>';
    }
    s += '<polygon points="' + poly(axes.map(function (a) { return a.value; })) + '" fill="' + P.s1 + '" fill-opacity="0.12" stroke="' + P.s1 + '" stroke-width="2" stroke-linejoin="round"/>';
    axes.forEach(function (a, i) {
      var p = pt(i, a.value == null ? 0 : a.value);
      s += '<circle cx="' + n1(p[0]) + '" cy="' + n1(p[1]) + '" r="4" fill="' + (a.value == null ? P.surface : P.s1) + '" stroke="' + (a.value == null ? P.muted : P.surface) + '" stroke-width="2" data-tip="' + esc(a.tip) + '"/>';
    });
    axes.forEach(function (a, i) {
      var c = Math.cos(ang(i)), sn = Math.sin(ang(i));
      var x = cx + c * (R + 16), y = cy + sn * (R + 16);
      var anchor = c > 0.25 ? 'start' : (c < -0.25 ? 'end' : 'middle');
      var code = a.code ? a.code + ' ' : '';
      var room = anchor === 'start' ? W - x : (anchor === 'end' ? x : 2 * Math.min(x, W - x));
      var lines = wrap2(a.label, 12, Math.max(60, room - (code ? tw(code, 11) : 0) - 10));
      var extra = (lines.length - 1) * 14;
      var dy = sn < -0.6 ? -18 - extra : (sn > 0.6 ? 10 : -2 - extra / 2);
      s += '<g' + tipAttr(a.tip) + '>' +
        '<text x="' + n1(x) + '" y="' + n1(y + dy) + '" text-anchor="' + anchor + '" font-size="12" fill="' + P.ink + '">' +
        (code ? '<tspan font-family="' + MONO + '" font-size="11" fill="' + P.muted + '">' + esc(code) + '</tspan>' : '') + esc(lines[0]) +
        (lines[1] ? '<tspan x="' + n1(x) + '" dy="14">' + esc(lines[1]) + '</tspan>' : '') + '</text>' +
        T(pct(a.value) + (opt.compare ? '  ' + I18N.t('对比 {rate}', { rate: pct(a.compare) }) : ''), x, y + dy + extra + 15, { anchor: anchor, size: 11.5, weight: 600, fill: P.ink2 }) + '</g>';
    });
    var ly = H - 12, lx = 0, cur = fit(opt.currentLabel || I18N.t('本次评估'), 11.5, 200);
    s += '<line x1="' + lx + '" y1="' + (ly - 4) + '" x2="' + (lx + 16) + '" y2="' + (ly - 4) + '" stroke="' + P.s1 + '" stroke-width="2"/>' + T(cur, lx + 22, ly, { size: 11.5, fill: P.ink2 });
    var lend = lx + 22 + tw(cur, 11.5);
    if (opt.compare) {
      var cmpl = fit(opt.compareLabel || I18N.t('对比'), 11.5, 200);
      lx = lend + 20;
      s += '<line x1="' + lx + '" y1="' + (ly - 4) + '" x2="' + (lx + 16) + '" y2="' + (ly - 4) + '" stroke="' + P.compare + '" stroke-width="1.5"/>' + T(cmpl, lx + 22, ly, { size: 11.5, fill: P.ink2 });
      lend = lx + 22 + tw(cmpl, 11.5);
    }
    var f = footnote(I18N.t('外圈 = 目标等级内的适用要求全部满足'), lend, ly, W, P);
    s += f.s;
    return { w: W, h: H + f.h, body: s };
  }

  /* ---------- 章节成熟度（表格式图） ---------- */
  function maturity(opt, P) {
    var rows = opt.rows, t = opt.target, W = 660, top = 58, step = 38;
    var H = top + rows.length * step + 30;
    var lx = [232, 270, 308, 346], bx = 388, bw = 124, gx = W;
    var gapMaxW = gx - (bx + bw + 52);
    var s = '';
    s += T(fit(I18N.t('章'), 11.5, 190), 0, 16, { size: 11.5, fill: P.muted }) + T(fit(I18N.t('达成等级'), 11.5, 148), 289, 16, { anchor: 'middle', size: 11.5, fill: P.muted }) +
      T(fit(I18N.t('满足率'), 11.5, bw + 40), bx, 16, { size: 11.5, fill: P.muted }) + T(fit(I18N.t('差距'), 11.5, gapMaxW), gx, 16, { anchor: 'end', size: 11.5, fill: P.muted });
    [fit(I18N.t('未达'), 10.5, 42), 'L1', 'L2', 'L3'].forEach(function (k, i) {
      s += T(k, lx[i], 34, { anchor: 'middle', size: 10.5, weight: i === t ? 600 : 400, fill: i === t ? P.ink : P.muted, mono: i > 0 });
    });
    s += '<line x1="0" y1="42" x2="' + W + '" y2="42" stroke="' + P.axis + '" stroke-width="1"/>';
    rows.forEach(function (r, i) {
      var y = top + i * step + 4;
      if (i > 0) s += '<line x1="0" y1="' + (y - step / 2 - 2) + '" x2="' + W + '" y2="' + (y - step / 2 - 2) + '" stroke="' + P.grid + '" stroke-width="1"/>';
      s += '<g' + tipAttr(r.tip) + '>' + T(r.code, 0, y + 4, { size: 11.5, fill: P.muted, mono: true }) + T(fit(r.name, 13, lx[0] - 48), 34, y + 4, { size: 13, fill: P.ink }) + '</g>';
      s += '<line x1="' + lx[0] + '" y1="' + y + '" x2="' + lx[3] + '" y2="' + y + '" stroke="' + P.grid + '" stroke-width="2" stroke-linecap="round"/>';
      lx.forEach(function (x) { s += '<circle cx="' + x + '" cy="' + y + '" r="2.5" fill="' + P.axis + '"/>'; });
      var cap = r.maxApp || r.maxLevel;
      var effT = cap ? Math.min(t, cap) : t;
      if (r.achieved != null && r.achieved < effT) s += '<line x1="' + lx[r.achieved] + '" y1="' + y + '" x2="' + lx[effT] + '" y2="' + y + '" stroke="' + P.s1light + '" stroke-width="4" stroke-linecap="round"/>';
      s += '<circle cx="' + lx[effT] + '" cy="' + y + '" r="6.5" fill="' + P.surface + '" stroke="' + P.s1dark + '" stroke-width="2"/>';
      if (r.achieved != null) {
        s += '<circle cx="' + lx[r.achieved] + '" cy="' + y + '" r="5" fill="' + P.s1 + '" stroke="' + P.surface + '" stroke-width="2"' + tipAttr(I18N.t('{name}：当前达成 {level}，目标 L{t}', { name: r.name, level: r.achieved ? 'L' + r.achieved : I18N.t('未达 L1'), t: effT })) + '/>';
      }
      var rate = r.rate == null ? 0 : r.rate;
      s += '<rect x="' + bx + '" y="' + (y - 3) + '" width="' + bw + '" height="6" rx="3" fill="' + P.grid + '"/>';
      if (rate > 0) s += '<rect x="' + bx + '" y="' + (y - 3) + '" width="' + n1(Math.max(6, bw * rate)) + '" height="6" rx="3" fill="' + P.s1 + '"' + tipAttr(I18N.t('{name}：满足率 {rate}', { name: r.name, rate: pct(r.rate) })) + '/>';
      if (opt.compare && r.compare != null) s += '<line x1="' + n1(bx + bw * r.compare) + '" y1="' + (y - 7) + '" x2="' + n1(bx + bw * r.compare) + '" y2="' + (y + 7) + '" stroke="' + P.ink2 + '" stroke-width="1.5"/>';
      s += T(pct(r.rate), bx + bw + 8, y + 4, { size: 12.5, weight: 600, fill: P.ink });
      var gapLabel = r.rate == null ? '—' : (r.gap ? String(r.gap) : fit(I18N.t('达标'), 12.5, gapMaxW));
      s += T(gapLabel, gx, y + 4, { anchor: 'end', size: 12.5, weight: r.gap ? 600 : 400, fill: r.gap ? P.ink : P.ink2 });
    });
    var ly = H - 8, x = 0, lbl;
    lbl = I18N.t('当前');
    s += '<circle cx="' + (x + 5) + '" cy="' + (ly - 4) + '" r="4.5" fill="' + P.s1 + '"/>' + T(lbl, x + 14, ly, { size: 11.5, fill: P.ink2 });
    x += 14 + tw(lbl, 11.5) + 18;
    lbl = I18N.t('目标');
    s += '<circle cx="' + (x + 5) + '" cy="' + (ly - 4) + '" r="5" fill="' + P.surface + '" stroke="' + P.s1dark + '" stroke-width="2"/>' + T(lbl, x + 15, ly, { size: 11.5, fill: P.ink2 });
    x += 15 + tw(lbl, 11.5);
    if (opt.compare) {
      lbl = I18N.t('对比时的满足率');
      x += 18;
      s += '<line x1="' + (x + 5) + '" y1="' + (ly - 10) + '" x2="' + (x + 5) + '" y2="' + (ly + 2) + '" stroke="' + P.ink2 + '" stroke-width="1.5"/>' + T(lbl, x + 14, ly, { size: 11.5, fill: P.ink2 });
      x += 14 + tw(lbl, 11.5);
    }
    var f = footnote(I18N.t('达到某级 = 该级及以下的适用要求全部满足'), x, ly, W, P);
    s += f.s;
    return { w: W, h: H + f.h, body: s };
  }

  /* ---------- 差距分布（水平堆叠条） ---------- */
  function gapBars(opt, P) {
    var rows = opt.rows.filter(function (r) { return r.total > 0; });
    var W = 600, top = 6, step = 32, x1 = 548, bar = 12;
    /* 标签列宽度随最长的组件名变化，译文较长时不会越出左边界 */
    var labW = Math.max.apply(null, rows.map(function (r) { return tw(r.label, 12.5); }).concat([60]));
    var x0 = Math.min(200, Math.max(104, Math.ceil(labW) + 14));
    var H = top + Math.max(rows.length, 1) * step + 40;
    var max = Math.max.apply(null, rows.map(function (r) { return r.total; }).concat([1]));
    var k = (x1 - x0) / max;
    var parts = [
      { key: 'unmet', label: I18N.t('未满足'), color: P.critical },
      { key: 'partial', label: I18N.t('部分满足'), color: P.warning },
      { key: 'none', label: I18N.t('未评估'), color: P.neutral }
    ];
    var s = '';
    if (!rows.length) s += T(I18N.t('目标等级内没有差距条目'), W / 2, top + 30, { anchor: 'middle', size: 13, fill: P.ink2 });
    rows.forEach(function (r, i) {
      var y = top + i * step + 4, x = x0, segs = parts.filter(function (p) { return r[p.key] > 0; });
      s += T(fit(r.label, 12.5, x0 - 14), x0 - 12, y + bar / 2 + 4, { anchor: 'end', size: 12.5, fill: P.ink });
      s += '<rect x="' + x0 + '" y="' + y + '" width="' + (x1 - x0) + '" height="' + bar + '" rx="3" fill="' + P.grid + '" fill-opacity="0.55"/>';
      segs.forEach(function (p, j) {
        var lastSeg = j === segs.length - 1, w = Math.max(r[p.key] * k - (lastSeg ? 0 : 2), 2);
        var tip = I18N.t('{label}：{part} {n} 条', { label: r.label, part: p.label, n: r[p.key] });
        var rl = j === 0 ? 3 : 0, rr = lastSeg ? 3 : 0;
        s += '<path d="' + roundRect(x, y, w, bar, rl, rr) + '" fill="' + p.color + '"' + tipAttr(tip) + '/>';
        x += w + (lastSeg ? 0 : 2);
      });
      s += T(String(r.total), x + 8, y + bar / 2 + 4, { size: 12.5, weight: 600, fill: P.ink });
    });
    var ly = H - 8, lx = 0;
    parts.forEach(function (p) {
      s += '<rect x="' + lx + '" y="' + (ly - 9) + '" width="10" height="10" rx="2" fill="' + p.color + '"/>' + T(p.label, lx + 16, ly, { size: 11.5, fill: P.ink2 });
      lx += 16 + tw(p.label, 11.5) + 18;
    });
    var f = footnote(I18N.t('单位：条，只计目标等级内的适用要求'), lx - 18, ly, W, P);
    s += f.s;
    return { w: W, h: H + f.h, body: s };
  }
  function roundRect(x, y, w, h, rl, rr) {
    rl = Math.min(rl, w / 2); rr = Math.min(rr, w / 2);
    return 'M' + n1(x + rl) + ' ' + y + 'H' + n1(x + w - rr) + (rr ? 'Q' + n1(x + w) + ' ' + y + ' ' + n1(x + w) + ' ' + (y + rr) : '') +
      'V' + (y + h - rr) + (rr ? 'Q' + n1(x + w) + ' ' + (y + h) + ' ' + n1(x + w - rr) + ' ' + (y + h) : '') +
      'H' + n1(x + rl) + (rl ? 'Q' + n1(x) + ' ' + (y + h) + ' ' + n1(x) + ' ' + (y + h - rl) : '') +
      'V' + (y + rl) + (rl ? 'Q' + n1(x) + ' ' + y + ' ' + n1(x + rl) + ' ' + y : '') + 'Z';
  }

  function svg(chart, label) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + chart.w + ' ' + chart.h + '" font-family="' + FONT + '" role="group" aria-label="' + esc(label || '') + '" style="overflow:visible">' + chart.body + '</svg>';
  }

  /* 导出：标题、副标题、页脚和白底 */
  function exportSvg(chart, head) {
    var P = LIGHT, pad = 40, hh = head.subtitle ? 92 : 68, fh = 44;
    var W = chart.w + pad * 2, H = chart.h + hh + fh;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" font-family="' + FONT + '">' +
      '<rect width="' + W + '" height="' + H + '" fill="#ffffff"/>' +
      T(head.eyebrow || '', pad, 30, { size: 11.5, fill: P.muted }) +
      T(head.title, pad, 54, { size: 19, weight: 600, fill: P.ink }) +
      (head.subtitle ? T(head.subtitle, pad, 76, { size: 12.5, fill: P.ink2 }) : '') +
      '<g transform="translate(' + pad + ',' + hh + ')">' + chart.body + '</g>' +
      '<line x1="' + pad + '" y1="' + (H - fh + 8) + '" x2="' + (W - pad) + '" y2="' + (H - fh + 8) + '" stroke="' + P.grid + '"/>' +
      T(head.footer || '', pad, H - 16, { size: 11, fill: P.muted }) + '</svg>';
  }

  function toPng(svgText, scale) {
    return new Promise(function (resolve, reject) {
      var m = /width="(\d+)" height="(\d+)"/.exec(svgText);
      var w = +m[1], h = +m[2], k = scale || 2;
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = w * k; c.height = h * k;
        var g = c.getContext('2d');
        g.scale(k, k);
        g.drawImage(img, 0, 0, w, h);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('toBlob failed')); }, 'image/png');
      };
      img.onerror = function () { reject(new Error('svg render failed')); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);
    });
  }

  return { LIGHT: LIGHT, radar: radar, maturity: maturity, gapBars: gapBars, svg: svg, exportSvg: exportSvg, toPng: toPng, pct: pct };
});
