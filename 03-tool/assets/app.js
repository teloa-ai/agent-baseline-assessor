/* 自评工具主程序。纯前端：评估数据只保存在本浏览器，不向任何服务器发送。 */
(function () {
  'use strict';

  var B = window.BASELINE, S = window.Score, ST = window.State, CH = window.Charts, WB = window.Workbook;
  var REQ = B.requirements;
  var BYID = Object.create(null), ORDER = Object.create(null), SEC = Object.create(null), CHAP = Object.create(null);
  REQ.forEach(function (q, i) { BYID[q.id] = q; ORDER[q.id] = i; });
  B.sections.forEach(function (s) { SEC[s.id] = s; });
  B.chapters.forEach(function (c) { CHAP[c.id] = c; });
  var SECREQ = S.groupBy(REQ, 'section'), CHREQ = S.groupBy(REQ, 'chapter'), COMPREQ = S.groupBy(REQ, 'component');
  var KEY = { a: 'aiab.assessment.v1', c: 'aiab.compare.v1', u: 'aiab.ui.v1', l: 'assessor.lang', th: 'assessor.theme' };
  var LEVEL_LABEL = { 1: '底线', 2: '标准', 3: '增强' };
  /* 模块顶层的中文只作为源文；用到时再翻译，切换语言后才会生效 */
  function LL(n) { return I18N.t(LEVEL_LABEL[n]); }
  function LN(n) { return n == null ? '—' : (n > 0 ? S.levelName(n) : I18N.t('未达 L1')); }
  function STL(code) { return I18N.t(S.LABEL[code || '']); }
  var BTNS = [
    { code: 'met', label: '已满足', cls: 'met' },
    { code: 'partial', label: '部分满足', cls: 'partial' },
    { code: 'unmet', label: '未满足', cls: 'unmet' },
    { code: 'na', label: '不适用', cls: 'na' }
  ];
  var DOTCLS = { met: 'met', partial: 'partial', unmet: 'unmet', na: 'na', '': 'none' };
  function IC(name, cls) { return window.Icons ? window.Icons.svg(name, cls) : ''; }
  function syncMotion() { if (window.Motion && window.Motion.sync) window.Motion.sync(); }

  /* ---------- 工具 ---------- */
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function pct(v) { return v == null ? '—' : Math.round(v * 100) + '%'; }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  var store = {
    get: function (k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* 忽略 */ } }
  };

  function blank() { return ST.blank(B, today()); }
  function cleanItems(raw) { return ST.cleanItems(raw, BYID, S); }
  function cleanMeta(m) { return ST.cleanMeta(m); }
  function fromObject(o) { return ST.fromObject(o, BYID, S, I18N.t); }

  var DROPPED = 0;   // 基线修订后，本地保存的评估里已不存在的编号
  var A = (function () {
    var s = store.get(KEY.a);
    if (!s) return blank();
    try { var f = fromObject(s); DROPPED = f.unknown.length; var a = blank(); a.items = f.items; a.meta = Object.assign(a.meta, f.meta); a.target = f.target || 2; a.updatedAt = s.updatedAt || a.updatedAt; return a; } catch (e) { return blank(); }
  })();
  var CMP = (function () {
    var c = store.get(KEY.c);
    if (!c || !c.items) return null;
    return { label: ST.str(c.label, 80) || '', items: cleanItems(c.items).items, meta: cleanMeta(c.meta), at: c.at };
  })();
  function cmpLabel() { return (CMP && CMP.label) || I18N.t('对比'); }
  function colonSep() { var l = I18N.getLocale(); return (l === 'zh-CN' || l === 'ja') ? '：' : ': '; }
  var booted = false;
  var UI = Object.assign({ view: 'chapter', radar: 'ch', inTargetOnly: false, q: '', fch: '', fcomp: '', flv: '', fst: '', inTarget: true }, store.get(KEY.u) || {});
  var saveTimer = null;
  function save(now) {
    A.updatedAt = new Date().toISOString();
    clearTimeout(saveTimer);
    var go = function () { saveTimer = null; if (!store.set(KEY.a, A)) toast(I18N.t('浏览器不允许本地保存，请定期导出 JSON 备份')); };
    if (now) go(); else saveTimer = setTimeout(go, 300);
  }
  function saveUI() { store.set(KEY.u, UI); }

  /* ---------- 下载：在 claude.ai 里走 downloads 能力，其他环境直接下载 ---------- */
  var dlPromise = (window.claude && typeof window.claude.use === 'function') ? window.claude.use('downloads').catch(function () { return null; }) : Promise.resolve(null);
  function saveFile(name, data, mime) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
    return dlPromise.then(function (dl) {
      if (dl) {
        return dl.save({ filename: name, data: blob }).then(function () { toast(I18N.t('已保存 {name}', { name: name })); }, function (e) {
          if (e && e.code === 'declined') toast(I18N.t('已取消保存'));
          else toast(I18N.t('这里无法保存文件（{reason}）', { reason: (e && e.code) || I18N.t('未知原因') }));
        });
      }
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = name; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast(I18N.t('已下载 {name}', { name: name }));
    });
  }
  function fileBase() {
    var org = (A.meta.org || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
    return (org ? org + '_' : '') + I18N.t('智能体安全基线自评') + '_' + (A.meta.date || today());
  }

  var localePromises = Object.create(null);
  function loadLocale(code) {
    if (!code || I18N.hasLocale(code)) return Promise.resolve();
    if (!localePromises[code]) {
      localePromises[code] = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'data/i18n.' + encodeURIComponent(code) + '.js';
        s.onload = function () { resolve(); };
        s.onerror = function () { delete localePromises[code]; reject(new Error('i18n load failed: ' + code)); };
        document.head.appendChild(s);
      });
    }
    return localePromises[code];
  }
  function loadAllLocales() {
    return Promise.all(I18N.LOCALES.map(function (l) {
      return loadLocale(l.code).catch(function () { return null; });
    }));
  }

  var excelPromise = null;
  function loadExcel() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (!excelPromise) {
      excelPromise = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'vendor/exceljs.min.js';
        s.onload = function () { window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error(I18N.t('ExcelJS 未就绪'))); };
        s.onerror = function () { excelPromise = null; reject(new Error(I18N.t('Excel 组件加载失败'))); };
        document.head.appendChild(s);
      });
    }
    return excelPromise;
  }

  /* ---------- 提示与轻提示 ---------- */
  var toastTimer = null;
  function toast(msg, actLabel, act) {
    var t = $('#toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (actLabel ? '<button type="button" id="toast-act">' + esc(actLabel) + '</button>' : '');
    t.hidden = false;
    if (actLabel) $('#toast-act').onclick = function () { t.hidden = true; act(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, actLabel ? 8000 : 3200);
  }
  function hideTip() { var tip = $('#tip'); if (tip && !tip.hidden) tip.hidden = true; }
  function showTip(el, x, y) {
    var tip = $('#tip');
    var txt = el.getAttribute('data-tip') || '';
    if (tip.textContent !== txt) tip.textContent = txt;
    tip.hidden = false;
    var r = el.getBoundingClientRect();
    var px = x != null ? x : r.left + r.width / 2, py = y != null ? y : r.top;
    var w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, px - w / 2)) + 'px';
    tip.style.top = (py - h - 12 < 8 ? py + 18 : py - h - 12) + 'px';
  }
  document.addEventListener('pointerover', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); });
  document.addEventListener('pointermove', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); });
  document.addEventListener('pointerout', function (e) { if (e.target.closest && e.target.closest('[data-tip]')) hideTip(); });
  document.addEventListener('focusin', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el); });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('scroll', hideTip, true);

  /* ---------- 共用的小部件 ---------- */
  function levelChip(n, maxL) {
    var effT = maxL ? Math.min(A.target, maxL) : A.target;
    return '<span class="chip lvl' + (n != null && n >= effT ? ' ok' : '') + '">' + esc(LN(n)) + '</span>';
  }
  function stackBar(st) {
    var parts = [['met', st.met], ['partial', st.partial], ['unmet', st.unmet], ['none', st.none], ['na', st.na]].filter(function (p) { return p[1] > 0; });
    return '<div class="stack" role="img" aria-label="' + I18N.t('已满足') + ' ' + st.met + I18N.t('，部分满足') + ' ' + st.partial + I18N.t('，未满足') + ' ' + st.unmet + I18N.t('，未评估') + ' ' + st.none + I18N.t('，不适用') + ' ' + st.na + '">' +
      parts.map(function (p) { return '<i class="' + p[0] + '" style="flex:' + p[1] + '"></i>'; }).join('') + '</div>';
  }
  function legendStatus(withOut) {
    return '<div class="legend" aria-label="' + I18N.t('图例') + '"><span><i class="sw met"></i>' + I18N.t('已满足') + '</span><span><i class="sw partial"></i>' + I18N.t('部分满足') + '</span><span><i class="sw unmet"></i>' + I18N.t('未满足') + '</span><span><i class="sw none"></i>' + I18N.t('未评估') + '</span><span><i class="sw na"></i>' + I18N.t('不适用') + '</span>' +
      (withOut ? '<span><i class="sw out"></i>' + I18N.t('高于目标等级') + '</span><span class="cond-key">' + IC('cond', 'ti-xs') + I18N.t('按条件适用') + '</span>' : '') + '</div>';
  }
  function levelStats() { return [1, 2, 3].map(function (L) { return { L: L, st: S.stats(REQ, A.items, L) }; }); }

  /* ---------- 顶栏 ---------- */
  function renderTop() {
    $('#who').textContent = A.meta.org || '';
    $('#who').title = A.meta.org || '';
    $$('#targetSeg button').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.dataset.t === A.target)); });
    syncMotion();
  }

  /* ---------- 概览条（矩阵页顶部） ---------- */
  function overview() {
    var t = A.target, all = S.stats(REQ, A.items, t);
    var done = REQ.filter(function (q) { return S.statusOf(A.items, q.id); }).length;
    var html = '<div class="overview">';
    html += '<div class="ov"><div class="h"><b>' + I18N.t('当前达成') + '</b>' + (all.applicable === 0 ? '<span class="chip">' + I18N.t('无适用要求') + '</span>' : (all.achieved != null && all.achieved >= t ? '<span class="chip ok">' + I18N.t('已达目标') + '</span>' : '<span class="chip">' + I18N.t('目标 L') + t + '</span>')) + '</div>' +
      '<div class="big">' + esc(LN(all.achieved)) + '</div>' +
      '<div class="s">' + I18N.t('目标内满足率 {rate}，还差 {gap} 条 · 已评估 {done}/{total}', { rate: pct(all.rate), gap: all.gap, done: done, total: REQ.length }) + '</div></div>';
    levelStats().forEach(function (x) {
      var st = x.st, ok = all.achieved != null && all.achieved >= x.L;
      var noApp = st.applicable === 0 || (st.gap === 0 && st.applicableAtTarget === 0);
      html += '<div class="ov"><div class="h"><b>L' + x.L + ' <span class="muted" style="font-weight:400">' + LL(x.L) + '</span></b>' +
        (noApp ? '<span class="chip">' + I18N.t('无适用要求') + '</span>' : (ok ? '<span class="chip ok">' + IC('checkCircle', 'ti-xs') + I18N.t('已达到') + '</span>' : '<span class="chip">' + I18N.t('差 {n} 条', { n: st.gap }) + '</span>')) + '</div>' +
        '<div class="row"><span>' + I18N.t('已满足 <b class="num">{met}</b> / {applicable} 条适用', { met: st.met, applicable: st.applicable }) + '</span><span class="num">' + pct(st.rate) + '</span></div>' +
        stackBar(st) +
        '<div class="s">' + I18N.t('部分满足 {partial} · 未满足 {unmet} · 未评估 {none} · 不适用 {na}', { partial: st.partial, unmet: st.unmet, none: st.none, na: st.na }) + '</div></div>';
    });
    return html + '</div>';
  }

  /* ---------- 覆盖矩阵 ---------- */
  function segs(reqs) {
    return '<span class="segs" aria-hidden="true">' + reqs.map(function (q) {
      var s = S.statusOf(A.items, q.id);
      return '<i class="' + (q.level > A.target ? 'out' : DOTCLS[s]) + '"></i>';
    }).join('') + '</span>';
  }
  function renderMatrix() {
    var t = A.target;
    var head = '<div class="page-head"><div class="t"><h2>' + I18N.t('覆盖矩阵') + '</h2><div class="sub">' + esc(I18N.t('{title} v{version} · 目标等级 L{t} {level}，范围内 {n} 条要求', { title: I18N.t(B.title), version: B.version, t: t, level: LL(t), n: S.stats(REQ, A.items, t).inTarget })) + '</div></div>' +
      '<div class="tools"><div class="seg" role="group" aria-label="' + I18N.t('视图') + '"><button type="button" data-view="chapter" aria-pressed="' + (UI.view === 'chapter') + '">' + IC('grid', 'ti-sm') + I18N.t('按章') + '</button><button type="button" data-view="heat" aria-pressed="' + (UI.view === 'heat') + '">' + IC('sheet', 'ti-sm') + I18N.t('组件 × 章') + '</button></div>' +
      '<label class="check"><input type="checkbox" id="inTargetOnly"' + (UI.inTargetOnly ? ' checked' : '') + '>' + I18N.t('只看目标等级内') + '</label></div></div>';
    var body = UI.view === 'heat' ? heatTable() : chapterMatrix();
    $('#p-matrix').innerHTML = head + overview() +
      '<div class="toolbar">' + (UI.view === 'heat'
        ? '<div class="ramp"><span>' + I18N.t('满足率') + '</span><span class="bar"><i style="background:var(--heat-1)"></i><i style="background:var(--heat-2)"></i><i style="background:var(--heat-3)"></i><i style="background:var(--heat-4)"></i><i style="background:var(--heat-5)"></i><i style="background:var(--heat-6)"></i></span><span>0% → 100%</span></div><span class="note">' + I18N.t('斜纹表示全部不适用或高于目标等级，横线表示该组件在这一章没有要求。点格子查看对应要求。') + '</span>'
        : legendStatus(true) + '<span class="note spacer">' + I18N.t('每格一个小节，底部色条一段代表一条要求。点格子逐条评估。') + '</span>') + '</div>' + body;
  }
  function chapterMatrix() {
    var t = A.target, rows = '', lastStage = null;
    B.chapters.forEach(function (c) {
      if (c.stage && c.stage !== lastStage) {
        lastStage = c.stage;
        rows += '<div class="mx-stage">' + esc(I18N.t(c.stage)) + '</div>';
      }
      var st = S.stats(CHREQ[c.id], A.items, t), cells = '';
      B.sections.filter(function (s) { return s.chapter === c.id; }).forEach(function (sec) {
        var rs = SECREQ[sec.id], ss = S.stats(rs, A.items, t);
        if (UI.inTargetOnly && !ss.inTarget) return;
        var out = !ss.inTarget, done = ss.applicable > 0 && ss.gap === 0;
        var frac = out ? I18N.t('高于目标') : (ss.applicable ? ss.met + '/' + ss.applicable : I18N.t('不适用'));
        cells += '<button type="button" class="cell' + (out ? ' out' : '') + (done ? ' done' : '') + '" data-sec="' + sec.id + '" aria-label="' + esc(sec.id + ' ' + I18N.t(sec.name) + I18N.t('，') + frac) + '">' +
          '<span class="ch"><span class="code">' + sec.id + '</span>' + (sec.applies ? '<span data-tip="' + esc(I18N.t('本节适用于{applies}', { applies: I18N.t(sec.applies) })) + '">' + IC('cond', 'ti-xs') + '</span>' : '') +
          '<span class="frac">' + (done ? IC('checkCircle', 'ti-xs') : '') + frac + '</span></span>' +
          '<span class="nm">' + esc(I18N.t(sec.name)) + '</span>' + segs(rs) + '</button>';
      });
      rows += '<div class="mx-row"><div class="mx-ch"><div class="l1"><span class="code">' + c.id + '</span><span class="stage">' + esc(I18N.t(c.stage)) + '</span></div>' +
        '<h3>' + esc(I18N.t(c.name)) + '</h3><div class="q">' + esc(I18N.t(c.question)) + '</div>' +
        '<div class="m"><div class="meter"><i style="width:' + ((st.rate || 0) * 100).toFixed(1) + '%"></i></div><span class="pct">' + pct(st.rate) + '</span>' +
        '<span>' + I18N.t('满足 {met}/{applicable}', { met: st.met, applicable: st.applicable }) + '</span>' + levelChip(st.achieved, st.maxLevel) + '</div></div>' +
        '<div class="mx-cells">' + cells + '</div></div>';
    });
    return '<div class="mx">' + rows + '</div>';
  }
  function heatClass(rate) { return rate >= 1 ? 'h6' : rate >= 0.8 ? 'h5' : rate >= 0.6 ? 'h4' : rate >= 0.4 ? 'h3' : rate >= 0.2 ? 'h2' : ''; }
  function heatTable() {
    var t = A.target;
    var html = '<div class="heat-wrap"><table class="heat"><colgroup><col class="c-name">' + B.chapters.map(function () { return '<col>'; }).join('') + '<col class="c-tot"></colgroup><thead><tr><th scope="col">' + I18N.t('落点组件') + '</th>' +
      B.chapters.map(function (c) { var nm = I18N.t(c.name); return '<th scope="col" data-tip="' + esc(c.id + ' ' + nm) + '"><span class="code">' + c.id + '</span><span class="ch-nm">' + esc(nm) + '</span></th>'; }).join('') +
      '<th scope="col" class="c-tot-h">' + I18N.t('合计') + '</th></tr></thead><tbody>';
    B.components.forEach(function (cp) {
      var all = COMPREQ[cp.name] || [], tot = S.stats(all, A.items, t);
      html += '<tr><th scope="row">' + esc(I18N.t(cp.name)) + '<small title="' + esc(I18N.t(cp.trust)) + '">' + esc(I18N.t(cp.trust.split(/[，；]/)[0])) + '</small></th>';
      B.chapters.forEach(function (c) {
        var rs = all.filter(function (q) { return q.chapter === c.id; });
        if (UI.inTargetOnly) rs = rs.filter(function (q) { return q.level <= t; });
        if (!rs.length) { html += '<td><span class="hc void" aria-hidden="true">—</span></td>'; return; }
        var st = S.stats(rs, A.items, t), rawLabel = I18N.t(cp.name) + ' × ' + c.id + ' ' + I18N.t(c.name);
        if (!st.applicable) {
          html += '<td><button type="button" class="hc na" data-cc="' + esc(cp.name) + '|' + c.id + '" aria-label="' + esc(rawLabel + I18N.t('，') + (st.inTarget ? I18N.t('全部不适用') : I18N.t('高于目标等级'))) + '"><small>' + (st.inTarget ? I18N.t('不适用') : I18N.t('高于目标')) + '</small></button></td>';
          return;
        }
        html += '<td><button type="button" class="hc ' + heatClass(st.rate) + '" data-cc="' + esc(cp.name) + '|' + c.id + '" data-tip="' + esc(I18N.t('{label}：满足 {met}/{applicable}，差 {gap} 条', { label: rawLabel, met: st.met, applicable: st.applicable, gap: st.gap })) + '" aria-label="' + esc(I18N.t('{label}，满足 {met}/{applicable}', { label: rawLabel, met: st.met, applicable: st.applicable })) + '"><b>' + st.met + '/' + st.applicable + '</b><small>' + pct(st.rate) + '</small></button></td>';
      });
      html += '<td class="tot"><b>' + pct(tot.rate) + '</b><small>' + I18N.t('差 {n} 条', { n: tot.gap }) + '</small></td></tr>';
    });
    return html + '</tbody></table></div>';
  }

  /* ---------- 要求条目 ---------- */
  function reqPreviewHtml(it) {
    if (!it || !(it.evidence || it.owner || it.due)) return '';
    return '<div class="req-meta-preview">' +
      (it.evidence ? '<span>' + IC('edit', 'ti-xs') + esc(it.evidence.replace(/\s+/g, ' ')) + '</span>' : '') +
      (it.owner ? '<span>' + IC('user', 'ti-xs') + esc(I18N.t('负责人') + colonSep() + it.owner) + '</span>' : '') +
      (it.due ? '<span class="mono">' + IC('cal', 'ti-xs') + esc(it.due) + '</span>' : '') + '</div>';
  }
  function reqRow(q, ctx) {
    var it = A.items[q.id] || {}, s = it.status || '', above = q.level > A.target;
    var has = !!(it.evidence || it.owner || it.due), pid = ctx + '-' + q.id.replace(/\./g, '_');
    var preview = ctx === 'l' ? reqPreviewHtml(it) : '';
    return '<article class="req' + (above ? ' dim' : '') + '" data-id="' + q.id + '">' +
      '<div class="req-main"><div class="req-body">' +
      '<div class="req-head"><span class="rid">' + q.id + '</span><span class="lv' + (q.level === 1 ? ' l1' : '') + '" title="' + I18N.t('最低等级') + '">L' + q.level + '</span><span class="tag" title="' + I18N.t('落点组件') + '">' + esc(I18N.t(q.component)) + '</span>' +
      (q.applies ? '<span class="tag cond-tag" tabindex="0" data-tip="' + esc(I18N.t('本条适用于{applies}', { applies: I18N.t(q.applies) })) + '">' + IC('cond', 'ti-xs') + I18N.t('按条件适用') + '</span>' : '') +
      (above ? '<span class="tag">' + I18N.t('高于目标等级') + '</span>' : '') + '</div>' +
      '<p class="req-text">' + esc(I18N.t(q.text)) + '</p>' + preview + '</div>' +
      '<div class="status" role="group" aria-label="' + q.id + ' ' + I18N.t('的状态') + '">' +
      BTNS.map(function (b) {
        return '<button type="button" aria-pressed="' + (s === b.code) + '" data-set="' + b.code + '"><i class="dot ' + b.cls + '"></i>' + I18N.t(b.label) + '</button>';
      }).join('') + '</div></div>' +
      '<details class="req-more"' + (has && ctx === 'd' ? ' open' : '') + '><summary class="' + (has ? 'has-note' : '') + '">' + (has ? I18N.t('证据与跟踪（已填写）') : I18N.t('证据与跟踪')) + '</summary>' +
      '<div class="grid"><label class="full" for="' + pid + '-ev">' + I18N.t('证据与说明') + '<textarea id="' + pid + '-ev" data-f="evidence" rows="3" maxlength="4000" placeholder="' + I18N.t('例如：网关已按目标域名绑定凭证，配置见 …') + '">' + esc(it.evidence || '') + '</textarea></label>' +
      '<label for="' + pid + '-ow">' + I18N.t('负责人') + '<input type="text" id="' + pid + '-ow" data-f="owner" maxlength="80" value="' + esc(it.owner || '') + '"></label>' +
      '<label for="' + pid + '-du">' + I18N.t('计划完成') + '<input type="text" id="' + pid + '-du" data-f="due" maxlength="20" placeholder="' + I18N.t('如 2026-12') + '" value="' + esc(it.due || '') + '"></label></div></details>' +
      '</article>';
  }
  function setStatus(id, code) {
    var it = A.items[id] || {};
    it.status = it.status === code ? '' : code;
    if (it.status || it.evidence || it.owner || it.due) A.items[id] = it; else delete A.items[id];
    save();
    refreshRows([id]);
  }
  function setField(id, f, v) {
    var it = A.items[id] || { status: '' };
    v = v.slice(0, f === 'evidence' ? 4000 : (f === 'owner' ? 80 : 20));
    if (v.trim()) it[f] = v; else delete it[f];
    if (it.status || it.evidence || it.owner || it.due) A.items[id] = it; else delete A.items[id];
    save();
  }
  function refreshRows(ids) {
    ids.forEach(function (id) {
      $$('.req[data-id="' + id + '"]').forEach(function (el) {
        var ctx = el.closest('.drawer') ? 'd' : 'l';
        var open = $('details', el).open;
        var ae = document.activeElement;
        var refocus = ae && el.contains(ae) && ae.hasAttribute('data-set') ? ae.getAttribute('data-set') : null;
        var tmp = document.createElement('div');
        tmp.innerHTML = reqRow(BYID[id], ctx);
        var n = tmp.firstChild;
        if (open) $('details', n).open = true;
        el.replaceWith(n);
        if (refocus !== null) { var b = $('[data-set="' + refocus + '"]', n); if (b) b.focus({ preventScroll: true }); }
      });
    });
    renderTop();
    if (current === 'matrix') renderMatrix();
    if (current === 'items') updateItemsCount();
    if (drawer) renderDrawerHead();
  }

  /* ---------- 抽屉：一个小节，或一个组件在一章里的要求 ---------- */
  var drawer = null, lastFocus = null;
  function drawerReqs() {
    if (drawer.sec) return SECREQ[drawer.sec];
    return (COMPREQ[drawer.comp] || []).filter(function (q) { return q.chapter === drawer.ch && (!UI.inTargetOnly || q.level <= A.target); });
  }
  function openDrawer(spec, focusReq) {
    var wasOpen = !!drawer;
    drawer = spec;
    if (!wasOpen) lastFocus = document.activeElement;
    hideTip();
    var root = $('#drawer-root');
    document.body.classList.add('drawer-open');
    $$('header.app-bar, main, footer.app-footer').forEach(function (x) { x.inert = true; });
    root.innerHTML = '<div class="scrim" data-close></div><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-title"><header id="dr-head"></header><div class="body" id="dr-body"></div></aside>';
    renderDrawerHead();
    $('#dr-body').innerHTML = drawerReqs().map(function (q) { return reqRow(q, 'd'); }).join('');
    var target = focusReq ? $('.req[data-id="' + focusReq + '"]', root) : null;
    if (target) { target.scrollIntoView({ block: 'center' }); $('[data-set]', target).focus({ preventScroll: true }); }
    else $('#dr-close').focus();
  }
  function renderDrawerHead() {
    var reqs = drawerReqs(), ss = S.stats(reqs, A.items, A.target), title, sub, extra = '';
    if (drawer.sec) {
      var sec = SEC[drawer.sec], c = CHAP[sec.chapter];
      title = sec.id + ' ' + esc(I18N.t(sec.name));
      sub = c.id + ' ' + esc(I18N.t(c.name));
      if (sec.applies) extra += '<div class="cond">' + IC('info', 'ti-sm') + '<span>' + esc(I18N.t('本节适用于{applies}。不具备该能力时整节记为不适用。', { applies: I18N.t(sec.applies) })) + '</span></div>';
      extra += '<div class="actions">' + (sec.applies ? '<button type="button" class="btn sm" data-secset="na">' + I18N.t('整节标为不适用') + '</button>' : '') + '<button type="button" class="btn sm ghost" data-secset="">' + IC('trash', 'ti-sm') + I18N.t('清空本节状态') + '</button></div>';
    } else {
      var ch = CHAP[drawer.ch];
      title = esc(I18N.t(drawer.comp)) + ' · ' + ch.id + ' ' + esc(I18N.t(ch.name));
      sub = esc(I18N.t('落点为{comp}、属于 {ch} 的要求', { comp: I18N.t(drawer.comp), ch: ch.id }));
    }
    $('#dr-head').innerHTML = '<div class="row"><h2 id="dr-title">' + title + '</h2><button type="button" class="btn sm" id="dr-close" data-close aria-label="' + I18N.t('关闭') + '">' + IC('close', 'ti-sm') + I18N.t('关闭') + '</button></div>' +
      '<div class="note">' + I18N.t('{sub} · 目标内满足 {met}/{applicable} · 达成 {level}', { sub: sub, met: ss.met, applicable: ss.applicable, level: esc(LN(ss.achieved)) }) + '</div>' + stackBar(ss) + extra;
  }
  function closeDrawer() {
    drawer = null;
    $('#drawer-root').innerHTML = '';
    document.body.classList.remove('drawer-open');
    $$('header.app-bar, main, footer.app-footer').forEach(function (x) { x.inert = false; });
    if (current === 'items') renderItemsList();
    if (current === 'results') renderResults();
    var lf = lastFocus;
    if (lf && !lf.isConnected && lf.getAttribute) {
      ['data-sec', 'data-open-sec', 'data-open-req', 'data-cc'].some(function (k) {
        var v = lastFocus.getAttribute(k);
        if (v == null) return false;
        var m = document.querySelector('[' + k + '="' + (window.CSS && CSS.escape ? CSS.escape(v) : v) + '"]');
        if (m) lf = m;
        return !!m;
      });
    }
    if (lf && lf.isConnected) lf.focus({ preventScroll: true });
  }
  function setSection(secId, code) {
    var ids = SECREQ[secId].map(function (q) { return q.id; });
    ids.forEach(function (id) {
      var it = A.items[id] || {};
      it.status = code;
      if (it.status || it.evidence || it.owner || it.due) A.items[id] = it; else delete A.items[id];
    });
    save();
    refreshRows(ids);
  }

  /* ---------- 逐条评估 ---------- */
  function renderItems() {
    var opts = function (list, val) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); };
    $('#p-items').innerHTML =
      '<div class="page-head"><div class="t"><h2>' + I18N.t('逐条评估') + '</h2><div class="sub">' + I18N.t('标记状态，填写证据、负责人和计划完成时间。修改会自动保存在本浏览器。') + '</div></div></div>' +
      '<div class="toolbar filter-bar">' +
      '<label for="f-q" class="sr">' + I18N.t('搜索') + '</label><span class="search-wrap">' + IC('search', 'ti-sm') + '<input type="search" id="f-q" placeholder="' + I18N.t('搜索编号或要求内容') + '" value="' + esc(UI.q) + '"></span>' +
      '<label for="f-ch" class="sr">' + I18N.t('章') + '</label><select id="f-ch">' + opts([['', I18N.t('全部章')]].concat(B.chapters.map(function (c) { return [c.id, c.id + ' ' + I18N.t(c.name)]; })), UI.fch) + '</select>' +
      '<label for="f-comp" class="sr">' + I18N.t('落点组件') + '</label><select id="f-comp">' + opts([['', I18N.t('全部组件')]].concat(B.components.map(function (c) { return [c.name, I18N.t(c.name)]; })), UI.fcomp) + '</select>' +
      '<label for="f-lv" class="sr">' + I18N.t('最低等级') + '</label><select id="f-lv">' + opts([['', I18N.t('全部等级')], ['1', 'L1'], ['2', 'L2'], ['3', 'L3']], UI.flv) + '</select>' +
      '<label for="f-st" class="sr">' + I18N.t('状态') + '</label><select id="f-st">' + opts([['', I18N.t('全部状态')], ['none', I18N.t('未评估')], ['met', I18N.t('已满足')], ['partial', I18N.t('部分满足')], ['unmet', I18N.t('未满足')], ['na', I18N.t('不适用')], ['gap', I18N.t('差距（目标内未满足）')]], UI.fst) + '</select>' +
      '<label class="check"><input type="checkbox" id="f-in"' + (UI.inTarget ? ' checked' : '') + '>' + I18N.t('只看目标等级内') + '</label>' +
      '<span class="count spacer" id="itemsCount"></span></div><div class="list" id="itemsList"></div>';
    renderItemsList();
  }
  function filtered() {
    return ST.filterRequirements(REQ, A.items, A.target, UI, S, { t: I18N.t, sections: SEC });
  }
  function renderItemsList() {
    var list = filtered(), html = '', lastSec = null;
    list.forEach(function (q) {
      if (q.section !== lastSec) {
        lastSec = q.section;
        var sec = SEC[q.section];
        html += '<div class="sec-head"><h3>' + sec.id + ' ' + esc(I18N.t(sec.name)) + '</h3>' + (sec.applies ? '<span class="cond">' + IC('cond', 'ti-xs') + esc(I18N.t('本节适用于{applies}', { applies: I18N.t(sec.applies) })) + '</span>' : '') +
          '<button type="button" class="btn sm ghost" data-open-sec="' + sec.id + '" style="margin-left:auto">' + IC('panel', 'ti-sm') + I18N.t('在侧栏打开本节') + '</button></div>';
      }
      html += reqRow(q, 'l');
    });
    $('#itemsList').innerHTML = html || '<div class="empty">' + I18N.t('没有符合筛选条件的要求。') + '</div>';
    updateItemsCount(list.length);
  }
  function updateItemsCount(n) {
    var el = $('#itemsCount');
    if (!el) return;
    if (n == null) n = $$('#itemsList .req').length;
    var all = S.stats(REQ, A.items, A.target);
    el.textContent = I18N.t('显示 {n} 条 · 目标内差距 {gap} 条', { n: n, gap: all.gap });
  }

  /* ---------- 评估报告 ---------- */
  function palette() {
    var cs = getComputedStyle(document.documentElement), g = function (k) { return cs.getPropertyValue('--c-' + k).trim(); };
    return { surface: g('surface'), ink: g('ink'), ink2: g('ink2'), muted: g('muted'), grid: g('grid'), axis: g('axis'), s1: g('s1'), s1light: g('s1light'), s1dark: g('s1dark'), compare: g('compare'), good: g('good'), warning: g('warning'), critical: g('critical'), neutral: g('neutral') };
  }
  function chartSpecs() {
    var t = A.target, cmp = !!CMP, cl = CMP ? I18N.t('对比：') + cmpLabel() : '';
    var chAxes = B.chapters.map(function (c) {
      var st = S.stats(CHREQ[c.id], A.items, t), cs = CMP ? S.stats(CHREQ[c.id], CMP.items, t) : null;
      return { code: c.id, label: I18N.t(c.name), value: st.rate, compare: cs ? cs.rate : null, st: st, cs: cs,
        tip: I18N.t('{code} {name}：满足率 {rate}（{met}/{applicable}），达成 {level}', { code: c.id, name: I18N.t(c.name), rate: pct(st.rate), met: st.met, applicable: st.applicable, level: LN(st.achieved) }) + (cs ? I18N.t('；对比 {rate}', { rate: pct(cs.rate) }) : '') };
    });
    var cpAxes = B.components.map(function (cp) {
      var rs = COMPREQ[cp.name] || [], st = S.stats(rs, A.items, t), cs = CMP ? S.stats(rs, CMP.items, t) : null;
      return { label: I18N.t(cp.name), value: st.rate, compare: cs ? cs.rate : null, st: st, cs: cs,
        tip: I18N.t('{name}：满足率 {rate}（{met}/{applicable}），达成 {level}', { name: I18N.t(cp.name), rate: pct(st.rate), met: st.met, applicable: st.applicable, level: LN(st.achieved) }) + (cs ? I18N.t('；对比 {rate}', { rate: pct(cs.rate) }) : '') };
    });
    var mRows = chAxes.map(function (a) {
      return { code: a.code, name: a.label, achieved: a.st.achieved, maxLevel: a.st.maxLevel, maxApp: a.st.maxApplicableLevel, gap: a.st.gap, rate: a.st.rate, compare: a.cs ? a.cs.rate : null, compareAchieved: a.cs ? a.cs.achieved : null, tip: a.tip };
    });
    var gRows = cpAxes.map(function (a) { return { label: a.label, unmet: a.st.unmet, partial: a.st.partial, none: a.st.none, total: a.st.gap }; })
      .sort(function (x, y) { return y.total - x.total; });
    return {
      'radar': UI.radar === 'comp'
        ? { title: I18N.t('满足率雷达 · 按落点组件'), build: function (P) { return CH.radar({ axes: cpAxes, compare: cmp, compareLabel: cl }, P); } }
        : { title: I18N.t('满足率雷达 · 按章'), build: function (P) { return CH.radar({ axes: chAxes, compare: cmp, compareLabel: cl }, P); } },
      'maturity': { title: I18N.t('章节成熟度'), build: function (P) { return CH.maturity({ rows: mRows, target: t, compare: cmp }, P); } },
      'gapdist': { title: I18N.t('差距分布'), build: function (P) { return CH.gapBars({ rows: gRows }, P); } },
      _ch: chAxes, _cp: cpAxes
    };
  }
  var GAP_PREVIEW = 14, UI_GAPALL = false;
  function ladder(achieved, t) {
    var steps = [[I18N.t('未达 L1'), I18N.t('起点')], ['L1', I18N.t('底线')], ['L2', I18N.t('标准')], ['L3', I18N.t('增强')]];
    var html = '<div class="ladder" role="img" aria-label="' + esc(I18N.t('当前{level}，目标 L{t}', { level: LN(achieved), t: t })) + '">';
    if (achieved != null && achieved > 0) html += '<span class="fill" style="left:12.5%;width:' + (achieved * 25) + '%"></span>';
    if (achieved != null && achieved < t) html += '<span class="gapline" style="left:' + (12.5 + achieved * 25) + '%;width:' + ((t - achieved) * 25) + '%"></span>';
    steps.forEach(function (s, i) {
      var cls = 'step' + (achieved != null && i <= achieved ? ' reached' : '') + (achieved != null && i === achieved ? ' current' : '') + (i === t ? ' target' : '');
      var flag = achieved != null && i === achieved && i === t ? I18N.t('当前 · 已达标') : achieved != null && i === achieved ? I18N.t('当前') : i === t ? I18N.t('目标') : '';
      var si = i > 0 ? S.stats(REQ, A.items, i) : null;
      var sub = s[1] + (achieved != null && i > achieved ? ' · ' + (si && si.gap === 0 && si.applicableAtTarget === 0 ? I18N.t('无适用要求') : I18N.t('差 {n} 条', { n: si ? si.gap : 0 })) : '');
      html += '<div class="' + cls + '">' + (flag ? '<span class="flag">' + flag + '</span>' : '') + '<span class="node"></span><span class="lbl">' + s[0] + '<small>' + sub + '</small></span></div>';
    });
    return html + '</div>';
  }
  function renderResults() {
    var t = A.target, all = S.stats(REQ, A.items, t), P = palette(), specs = chartSpecs();
    var done = REQ.filter(function (q) { return S.statusOf(A.items, q.id); }).length;
    var cmpAll = CMP ? S.stats(REQ, CMP.items, t) : null;
    var m = A.meta;
    var meta = [m.org || I18N.t('未填写评估对象'), m.date ? I18N.t('评估日期 {date}', { date: m.date }) : '', m.assessor ? I18N.t('评估人 {name}', { name: m.assessor }) : '', I18N.t('目标 L{t} {level}', { t: t, level: LL(t) })].filter(Boolean).map(esc).join(' · ');
    var html = '<div class="page-head"><div class="t"><h2>' + I18N.t('评估报告') + '</h2><div class="sub">' + meta + '</div></div><div class="tools no-print">' +
      (CMP ? '<span class="chip accent">' + IC('compare', 'ti-xs') + I18N.t('对比：') + esc(cmpLabel()) + '</span>' : '') +
      '<button type="button" class="btn primary" id="exXlsx2">' + IC('sheet', 'ti-sm') + I18N.t('导出 Excel') + '</button>' +
      (window.top === window.self ? '<button type="button" class="btn" id="printBtn">' + IC('print', 'ti-sm') + I18N.t('打印或存为 PDF') + '</button>' : '') + '</div></div>';

    // 结论：成熟度阶梯 + 等级达成
    var insight;
    if (all.achieved == null) {
      insight = I18N.t('无适用要求');
    } else if (all.achieved < t) {
      var next = all.achieved + 1;
      while (next <= t && S.stats(REQ, A.items, next).gap === 0 && S.stats(REQ, A.items, next).applicableAtTarget === 0) next++;
      var ng = next <= t ? S.stats(REQ, A.items, next).gap : 0;
      if (next > t || ng === 0) {
        insight = I18N.t('目标等级内没有差距。') + ' ' + I18N.t('当前达成 · 目标 L{t} {level}', { t: t, level: LL(t) }) + '（<b>' + esc(LN(all.achieved)) + '</b>）。';
      } else {
        insight = I18N.t('再满足 <b>{ng}</b> 条要求即可达到 <b>L{next}</b>', { ng: ng, next: next }) + (next < t ? I18N.t('；距目标 L{t} 共差 <b>{gap}</b> 条', { t: t, gap: all.gap }) : '') + (all.none ? I18N.t('。目标内还有 {none} 条未评估，评估完成前结论可能变化。', { none: all.none }) : I18N.t('。'));
      }
    } else {
      var nextUp = all.achieved < 3 ? S.stats(REQ, A.items, all.achieved + 1) : null;
      insight = I18N.t('已达到目标等级 <b>L{t}</b>', { t: t }) + (all.achieved > t ? I18N.t('，当前达成 <b>{level}</b>。', { level: LN(all.achieved) }) : I18N.t('。')) + (nextUp && nextUp.gap > 0 ? I18N.t('继续满足 {n} 条要求可达到 L{next}。', { n: nextUp.gap, next: all.achieved + 1 }) : '');
    }
    // 第一行：四项指标
    var delta = cmpAll && all.rate != null && cmpAll.rate != null ? Math.round((all.rate - cmpAll.rate) * 100) : null;
    var lvSegs = [1, 2, 3].map(function (L) { return '<i class="' + (all.achieved != null && L <= all.achieved ? 'on' : 'off') + (L === t ? ' tgt' : '') + '" title="L' + L + ' ' + LL(L) + '"></i>'; }).join('');
    html += '<div class="posture-strip">' +
      '<div class="kpi lvl-kpi"><span class="l">' + I18N.t('成熟度') + '<span class="chip">' + I18N.t('目标 L{t}', { t: t }) + '</span></span>' +
      '<span class="v">' + esc(LN(all.achieved)) + '</span><div class="lvbar" role="img" aria-label="' + esc(I18N.t('已达到 {level}，目标 L{t}', { level: LN(all.achieved), t: t })) + '">' + lvSegs + '</div>' +
      '<span class="s">' + I18N.t('当前达成 · 目标 L{t} {level}', { t: t, level: LL(t) }) + '</span>' +
      (t > 1 && all.l1Gap > 0 ? '<span class="s down">' + I18N.t('L1 底线仍差 {n} 条', { n: all.l1Gap }) + '</span>' : (cmpAll ? '<span class="s muted">' + I18N.t('对比时 {level}', { level: esc(LN(cmpAll.achieved)) }) + '</span>' : '<span class="s muted">' + I18N.t('该级及以下的适用要求全部满足才算达到') + '</span>')) + '</div>' +
      '<div class="kpi"><span class="l">' + I18N.t('目标内满足率') + '</span>' +
      '<span class="v num">' + (all.rate == null ? '—' : Math.round(all.rate * 100) + '<small>%</small>') + '</span><div class="meter"><i style="width:' + ((all.rate || 0) * 100).toFixed(1) + '%"></i></div>' +
      '<span class="s">' + I18N.t('{met} / {applicable} 条适用要求已满足', { met: all.met, applicable: all.applicable }) + '</span>' +
      (all.met > 0 ? '<span class="s muted">' + I18N.t('已填证据 {ev}/{met} 条', { ev: all.metWithEvidence, met: all.met }) + '</span>' : '') +
      (delta != null ? '<span class="s ' + (delta >= 0 ? 'up' : 'down') + '">' + (delta >= 0 ? I18N.t('较对比提升 {n} 个百分点', { n: Math.abs(delta) }) : I18N.t('较对比下降 {n} 个百分点', { n: Math.abs(delta) })) + '</span>' : '') + '</div>' +
      '<div class="kpi"><span class="l">' + I18N.t('差距条目') + '</span><span class="v num">' + all.gap + '<small>' + I18N.t('条') + '</small></span>' +
      stackBar({ met: 0, partial: all.partial, unmet: all.unmet, none: all.none, na: 0 }) +
      '<span class="s">' + I18N.t('未满足 {unmet} · 部分满足 {partial} · 未评估 {none}', { unmet: all.unmet, partial: all.partial, none: all.none }) + '</span>' +
      (all.na > 0 ? '<span class="s ' + (all.naRatio >= 0.2 ? 'down' : 'muted') + '">' + I18N.t('不适用占比 {rate}（{na}/{total}）', { rate: pct(all.naRatio), na: all.na, total: all.inTarget }) + '</span>' : '') +
      (cmpAll ? '<span class="s muted">' + (all.gap <= cmpAll.gap ? I18N.t('较对比减少 {n} 条', { n: Math.abs(all.gap - cmpAll.gap) }) : I18N.t('较对比增加 {n} 条', { n: Math.abs(all.gap - cmpAll.gap) })) + '</span>' : '') + '</div>' +
      '<div class="kpi"><span class="l">' + I18N.t('评估进度') + '</span><span class="v num">' + Math.round(done / REQ.length * 100) + '<small>%</small></span><div class="meter"><i style="width:' + (done / REQ.length * 100).toFixed(1) + '%"></i></div>' +
      '<span class="s">' + I18N.t('{done} / {total} 条已评估', { done: done, total: REQ.length }) + '</span><span class="s muted">' + I18N.t('目标内未评估 {n} 条', { n: all.none }) + '</span></div></div>';

    // 第二行：等级达成 + 优先处理
    html += '<div class="rep-top"><section class="card hero"><div class="card-head"><div class="t"><h3>' + I18N.t('等级达成') + '</h3><p>' + I18N.t('L1、L2、L3 逐级累积，阶梯上标出当前位置和目标') + '</p></div></div>' +
      ladder(all.achieved, t) + '<p class="insight">' + insight + '</p><div class="lvl-rows">' +
      levelStats().map(function (x) {
        var st = x.st, ok = all.achieved != null && all.achieved >= x.L;
        var noApp = st.applicable === 0 || (st.gap === 0 && st.applicableAtTarget === 0);
        return '<div class="lvl-row"><span class="n">L' + x.L + '<small>' + LL(x.L) + '</small></span>' + stackBar(st) +
          '<span class="v' + (ok ? ' ok' : '') + '">' + (noApp ? '—' : (ok ? I18N.t('已达到') : st.met + ' / ' + st.applicable)) + '</span></div>';
      }).join('') + '</div>' + legendStatus(false) + '</section>';
    var gaps = ST.sortGaps(REQ, A.items, t, ORDER, S);
    html += '<section class="card"><div class="card-head"><div class="t"><h3>' + I18N.t('优先处理') + '</h3><p>' + I18N.t('目标等级内尚未满足的要求，L1 与未满足排在前面') + '</p></div>' + (gaps.length ? '<button type="button" class="linkish more no-print" data-jump="gaplist">' + I18N.t('完整差距清单 →') + '</button>' : '') + '</div>' +
      (gaps.length ? '<div class="prio">' + gaps.slice(0, 6).map(function (q) {
        var it = A.items[q.id] || {};
        return '<button type="button" data-open-req="' + q.id + '"><span class="rid">' + q.id + '</span><span class="tx">' + esc(I18N.t(q.text)) + '</span>' +
          '<span class="meta"><span class="lv">L' + q.level + '</span><span class="st"><i class="dot ' + DOTCLS[it.status || ''] + '"></i>' + STL(it.status) + '</span>' + (it.owner ? '<span>' + esc(it.owner) + '</span>' : '') + '</span></button>';
      }).join('') + '</div><div class="prio-foot">' + I18N.t('共 {total} 条，按等级、状态排序后的前 {n} 条。', { total: gaps.length, n: Math.min(6, gaps.length) }) + '</div>' : '<div class="empty">' + I18N.t('目标等级内没有差距。') + '</div>') + '</section></div>';

    // 图表
    var acts = function (k) { return '<button type="button" class="btn sm" data-dl="' + k + ':png">' + IC('download', 'ti-xs') + 'PNG</button><button type="button" class="btn sm" data-dl="' + k + ':svg">' + IC('download', 'ti-xs') + 'SVG</button>'; };
    html += '<div class="grid2">' +
      '<section class="card"><div class="card-head"><div class="t"><h3>' + I18N.t('满足率雷达') + '</h3><p>' + I18N.t('目标等级 L{t} 内，各维度已满足的适用要求占比', { t: t }) + '</p></div><div class="acts no-print">' +
      '<div class="seg" role="group" aria-label="' + I18N.t('雷达维度') + '"><button type="button" data-radar="ch" aria-pressed="' + (UI.radar !== 'comp') + '">' + I18N.t('按章') + '</button><button type="button" data-radar="comp" aria-pressed="' + (UI.radar === 'comp') + '">' + I18N.t('按组件') + '</button></div>' + acts('radar') + '</div></div>' +
      '<div class="chart" id="ch-radar">' + CH.svg(specs.radar.build(P), specs.radar.title) + '</div></section>' +
      '<section class="card"><div class="card-head"><div class="t"><h3>' + I18N.t('章节成熟度') + '</h3><p>' + I18N.t('每章当前达成的等级、满足率和差距条目') + '</p></div><div class="acts no-print">' + acts('maturity') + '</div></div>' +
      '<div class="chart" id="ch-maturity">' + CH.svg(specs.maturity.build(P), specs.maturity.title) + '</div></section></div>';
    var row = function (name, a) {
      var st = a.st;
      return '<tr><td>' + esc(name) + '</td><td class="n">' + st.met + ' / ' + st.applicable + '</td><td class="n">' + st.partial + '</td><td class="n">' + st.unmet + '</td><td class="n">' + st.none + '</td><td class="n">' + st.na + '</td><td class="n"><b>' + pct(st.rate) + '</b></td><td>' + levelChip(st.achieved, st.maxLevel) + '</td>' + (CMP ? '<td class="n">' + pct(a.cs.rate) + '</td>' : '') + '</tr>';
    };
    html += '<div class="grid2">' +
      '<section class="card"><div class="card-head"><div class="t"><h3>' + I18N.t('差距分布') + '</h3><p>' + I18N.t('目标等级内尚未满足的要求，按落点组件和状态拆分') + '</p></div><div class="acts no-print">' + acts('gapdist') + '</div></div>' +
      '<div class="chart" id="ch-gapdist">' + CH.svg(specs.gapdist.build(P), specs.gapdist.title) + '</div></section>' +
      '<section class="card"><div class="card-head"><div class="t"><h3>' + I18N.t('按落点组件统计') + '</h3><p>' + I18N.t('与雷达图同一口径，便于把差距分派给对应团队') + '</p></div></div>' +
      '<div class="tablewrap"><table class="data"><thead><tr><th>' + I18N.t('落点组件') + '</th><th class="n">' + I18N.t('已满足') + '</th><th class="n">' + I18N.t('部分满足') + '</th><th class="n">' + I18N.t('未满足') + '</th><th class="n">' + I18N.t('未评估') + '</th><th class="n">' + I18N.t('不适用') + '</th><th class="n">' + I18N.t('满足率') + '</th><th>' + I18N.t('达成') + '</th>' + (CMP ? '<th class="n">' + I18N.t('对比') + '</th>' : '') + '</tr></thead><tbody>' +
      specs._cp.map(function (a) { return row(a.label, a); }).join('') + '</tbody></table></div></section></div>';

    html += '<section class="card" id="gaplist"><div class="card-head"><div class="t"><h3>' + I18N.t('差距清单') + '</h3><p>' + I18N.t('目标等级内尚未满足的 {n} 条要求，按等级和状态排序。点编号打开评估。', { n: gaps.length }) + '</p></div></div>' +
      (gaps.length ? '<div class="tablewrap"><table class="data' + (gaps.length > GAP_PREVIEW && !UI_GAPALL ? ' collapsed' : '') + '"><thead><tr><th>' + I18N.t('编号') + '</th><th>' + I18N.t('要求') + '</th><th>' + I18N.t('等级') + '</th><th>' + I18N.t('落点组件') + '</th><th>' + I18N.t('状态') + '</th><th>' + I18N.t('负责人') + '</th><th>' + I18N.t('计划完成') + '</th></tr></thead><tbody>' +
        gaps.map(function (q, i) {
          var it = A.items[q.id] || {};
          return '<tr' + (i >= GAP_PREVIEW ? ' class="extra"' : '') + '><td><button type="button" class="linkish" data-open-req="' + q.id + '">' + q.id + '</button></td><td>' + esc(I18N.t(q.text)) + '</td><td><span class="lv">L' + q.level + '</span></td><td>' + esc(I18N.t(q.component)) + '</td><td><span class="st"><i class="dot ' + DOTCLS[it.status || ''] + '"></i>' + STL(it.status) + '</span></td><td>' + esc(it.owner || '') + '</td><td>' + esc(it.due || '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (gaps.length > GAP_PREVIEW ? '<div class="more-row no-print"><button type="button" class="btn" data-gapall="1">' + (UI_GAPALL ? I18N.t('收起，只看前 {n} 条', { n: GAP_PREVIEW }) : I18N.t('显示全部 {n} 条', { n: gaps.length })) + '</button></div>' : '') : '<div class="empty">' + (all.applicable ? (all.achieved != null && all.achieved >= t ? I18N.t('目标等级内没有差距，已经达到 L{t}。', { t: t }) : I18N.t('目标等级内没有差距。')) : I18N.t('无适用要求')) + '</div>') + '</section>';
    $('#p-results').innerHTML = html;
  }
  function downloadChart(key, fmt) {
    var sp = chartSpecs()[key];
    var head = {
      eyebrow: I18N.t(B.title) + ' v' + B.version,
      title: sp.title,
      subtitle: I18N.t('{org} · 目标等级 L{t} · 评估日期 {date}', { org: A.meta.org || I18N.t('未填写评估对象'), t: A.target, date: A.meta.date || today() }) + (CMP ? I18N.t(' · 对比 {label}', { label: cmpLabel() }) : ''),
      footer: I18N.t('共 {total} 条要求 · 满足率 = 已满足 ÷ 适用要求，未评估按未满足计 · 导出于 {date}', { total: B.counts.total, date: today() })
    };
    var svg = CH.exportSvg(sp.build(CH.LIGHT), head);
    var name = fileBase() + '_' + sp.title.replace(/\s*·\s*/g, '_');
    if (fmt === 'svg') return saveFile(name + '.svg', svg, 'image/svg+xml');
    return CH.toPng(svg, 2).then(function (blob) { return saveFile(name + '.png', blob); }, function () { toast(I18N.t('图片生成失败，请改用 SVG')); });
  }

  /* ---------- 数据 ---------- */
  function renderData() {
    var m = A.meta;
    $('#p-data').innerHTML = '<div class="page-head"><div class="t"><h2>' + I18N.t('数据') + '</h2><div class="sub">' + I18N.t('评估数据只保存在这个浏览器里，不会上传。需要留档或交给别人复核时，请导出文件。') + '</div></div></div><div class="data-layout">' +
      '<div class="data-col">' +
      '<section class="card"><div class="card-head"><div class="t"><h3>' + IC('edit') + I18N.t('评估信息') + '</h3><p>' + I18N.t('会写进导出的 Excel、报告页和图片页眉') + '</p></div></div><div class="form">' +
      '<label for="m-org">' + I18N.t('评估对象') + '<input type="text" id="m-org" data-meta="org" maxlength="120" placeholder="' + I18N.t('组织、平台或系统名称') + '" value="' + esc(m.org) + '"></label>' +
      '<label for="m-scope">' + I18N.t('评估范围') + '<textarea id="m-scope" data-meta="scope" maxlength="300" rows="3" placeholder="' + I18N.t('例如：生产环境的员工助手与运维 Agent') + '">' + esc(m.scope) + '</textarea></label>' +
      '<label for="m-assessor">' + I18N.t('评估人') + '<input type="text" id="m-assessor" data-meta="assessor" maxlength="80" value="' + esc(m.assessor) + '"></label>' +
      '<label for="m-date">' + I18N.t('评估日期') + '<input type="date" id="m-date" data-meta="date" value="' + esc(m.date) + '"></label></div></section>' +
      '<section class="card"><div class="card-head"><div class="t"><h3 class="danger-h">' + IC('trash') + I18N.t('重新开始') + '</h3><p>' + I18N.t('清空当前浏览器里的评估状态、证据和评估信息') + '</p></div></div>' +
      '<div class="actions" id="resetBox"><button type="button" class="btn danger" id="resetBtn">' + IC('trash', 'ti-sm') + I18N.t('清空当前评估') + '</button></div></section>' +
      '</div><div class="data-col">' +
      '<section class="card"><div class="card-head"><div class="t"><h3>' + IC('download') + I18N.t('导出') + '</h3><p>' + I18N.t('JSON 是完整记录，可以随时导回；Excel 是离线评估表，含汇总公式和差距清单') + '</p></div></div>' +
      '<div class="actions"><button type="button" class="btn primary" id="exJson">' + IC('doc', 'ti-sm') + I18N.t('导出 JSON') + '</button><button type="button" class="btn" id="exXlsx">' + IC('sheet', 'ti-sm') + I18N.t('导出 Excel') + '</button><button type="button" class="btn ghost" id="exTpl">' + IC('download', 'ti-sm') + I18N.t('下载空白评估表') + '</button></div>' +
      '<p class="note">' + I18N.t('换电脑或清理浏览器前，请先导出 JSON。') + '</p></section>' +

      '<section class="card"><div class="card-head"><div class="t"><h3>' + IC('upload') + I18N.t('导入') + '</h3><p>' + I18N.t('支持本工具导出的 JSON，以及离线填写的 Excel 评估表') + '</p></div></div>' +
      '<div class="drop" id="dropMain"><span class="drop-ic">' + IC('upload') + '</span><span>' + I18N.t('把 .json 或 .xlsx 拖到这里') + '</span><label class="btn" for="fileMain">' + IC('upload', 'ti-sm') + I18N.t('选择文件') + '</label><input type="file" id="fileMain" accept=".json,.xlsx" class="sr"></div>' +
      '<p class="note">' + I18N.t('导入会替换当前评估，导入后 8 秒内可以撤销。') + '</p></section>' +

      '<section class="card"><div class="card-head"><div class="t"><h3>' + IC('compare') + I18N.t('对比') + '</h3><p>' + I18N.t('载入上一次的评估结果，在报告页叠加显示') + '</p></div></div>' +
      (CMP ? '<p class="note">' + I18N.t('当前对比：') + '<b>' + esc(cmpLabel()) + '</b>' + (CMP.meta.date ? I18N.t('（评估日期 {date}）', { date: esc(CMP.meta.date) }) : '') + '</p>' : '') +
      '<div class="actions"><label class="btn" for="fileCmp">' + IC('upload', 'ti-sm') + (CMP ? I18N.t('更换对比文件') : I18N.t('载入对比文件')) + '</label><input type="file" id="fileCmp" accept=".json,.xlsx" class="sr">' +
      (CMP ? '<button type="button" class="btn ghost" id="cmpClear">' + IC('close', 'ti-sm') + I18N.t('取消对比') + '</button>' : '') + '</div></section>' +
      '</div></div>';
  }
  function importFile(file, asCompare) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { toast(I18N.t('文件超过 20 MB，不像是评估文件')); return; }
    var name = file.name.toLowerCase(), p;
    if (/\.json$/.test(name)) {
      p = file.text().then(function (t) { return fromObject(JSON.parse(t)); });
    } else if (/\.xlsx$/.test(name)) {
      p = Promise.all([loadExcel(), file.arrayBuffer(), loadAllLocales()]).then(function (r) {
        var wb = new r[0].Workbook();
        return wb.xlsx.load(r[1]).then(function () {
          var x = WB.parse(wb, B, S, { t: I18N.t, dicts: I18N.dictionaries() }), c = cleanItems(x.items);
          return { items: c.items, meta: cleanMeta(x.meta), target: x.target, version: x.version, unknown: x.unknown, bad: x.badStatus, missing: x.missingCols || [], tampered: x.tamperedLevels || [] };
        });
      });
    } else { toast(I18N.t('只支持 .json 和 .xlsx 文件')); return; }
    p.then(function (res) {
      var n = Object.keys(res.items).length;
      var warn = (res.unknown.length ? I18N.t('，忽略未知编号 {n} 个', { n: res.unknown.length }) : '') +
        (res.bad.length ? I18N.t('，{n} 条状态无法识别', { n: res.bad.length }) : '') +
        (res.missing && res.missing.length ? I18N.t('，未找到这些列，未导入：{cols}', { cols: res.missing.join(I18N.t('、')) }) : '') +
        (res.version && res.version !== B.version ? I18N.t('，基线版本为 v{ver}（当前 v{cur}）', { ver: res.version, cur: B.version }) : '') +
        (res.tampered && res.tampered.length ? I18N.t('，检测到 {n} 条等级与当前基线不一致，已按当前基线为准', { n: res.tampered.length }) : '');
      if (asCompare) {
        CMP = { label: file.name.replace(/\.(json|xlsx)$/i, '').slice(0, 80), items: res.items, meta: res.meta, at: new Date().toISOString() };
        store.set(KEY.c, CMP);
        toast(I18N.t('已载入对比：{n} 条有记录', { n: n }) + warn);
      } else {
        var prev = JSON.parse(JSON.stringify(A));
        var a = blank();
        a.items = res.items;
        a.meta = Object.assign(a.meta, res.meta);
        a.target = res.target || A.target;
        A = a;
        save(true);
        toast(I18N.t('已导入 {n} 条记录', { n: n }) + warn, I18N.t('撤销'), function () { A = prev; save(true); rerender(); toast(I18N.t('已撤销导入')); });
      }
      rerender();
    }, function (e) { toast(I18N.t('导入失败：{msg}', { msg: (e && e.message) || I18N.t('文件无法读取') })); });
  }
  function exportXlsx(empty) {
    toast(I18N.t('正在生成 Excel…'));
    return loadExcel().then(function (XL) {
      var src = empty ? { target: 2, items: {}, meta: {} } : A;
      return WB.build(XL, B, src, S, { t: I18N.t, locale: I18N.getLocale() }).xlsx.writeBuffer();
    }).then(function (buf) {
      var name = empty ? I18N.t(B.title) + '_' + I18N.t('评估表') + '.xlsx' : fileBase() + '.xlsx';
      return saveFile(name, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    }, function (e) { toast(I18N.t('Excel 生成失败：{msg}', { msg: (e && e.message) || I18N.t('未知错误') })); });
  }

  /* ---------- 说明 ---------- */
  function diagramsUrl() {
    var base = location.protocol === 'file:' ? '../01-standard/diagrams/index.html' : '01-standard/diagrams/';
    return base + '?lang=' + encodeURIComponent(I18N.getLocale());
  }
  function renderAbout() {
    var c = B.counts;
    var teloaPath = I18N.getLocale() === 'zh-CN' ? '' : 'en/';
    $('#p-about').innerHTML = '<div class="page-head"><div class="t"><h2>' + I18N.t('说明') + '</h2><div class="sub">' + I18N.t('{title} v{version}（{date}）', { title: esc(I18N.t(B.title)), version: esc(B.version), date: esc(B.date) }) + '</div></div></div>' +
      '<div class="card security-intro"><img src="assets/brand/teloa-security.webp" width="140" height="140" alt="" aria-hidden="true"><div><h3>Teloa AI Security</h3><p>' + I18N.t('Teloa AI Security 是源于 Teloa 开发实践的 AI 安全研究与开源计划，关注智能体身份、授权、执行边界与安全治理，并将设计经验整理为开放基线、参考架构和评估工具。') + '</p><p class="security-signature"><a href="https://github.com/cybermaxluo" target="_blank" rel="noopener">' + I18N.t('作者：Max Luo') + ' · @cybermaxluo</a></p></div></div>' +
      '<div class="cols about-projects"><div class="card prose"><h3>' + I18N.t('关于本项目') + '</h3><p>' + I18N.t('本项目将 Teloa 开发中的工具授权、人工审批、凭据管理、执行隔离与协作数据可见性等设计经验，整理为企业智能体身份与授权安全基线、参考架构及自评工具。基线面向各类智能体平台开放使用与评审，不依赖 Teloa 的具体实现。') + '</p><div class="about-links">' +
      '<a href="https://github.com/teloa-ai/agent-baseline-assessor" target="_blank" rel="noopener">' + I18N.t('项目 GitHub') + IC('ext', 'ti-xs') + '</a><a href="' + esc(docUrl()) + '" target="_blank" rel="noopener">' + I18N.t('基线文档') + IC('ext', 'ti-xs') + '</a><a href="' + esc(diagramsUrl()) + '" target="_blank" rel="noopener">' + I18N.t('参考架构') + IC('ext', 'ti-xs') + '</a></div></div>' +
      '<div class="card prose"><h3>Teloa · AI-Native Team Studio</h3><p><strong>' + I18N.t('让每个人，都拥有自己的 AI 团队。') + '</strong></p><p>' + I18N.t('Teloa 是用于组建、管理和运行 AI 员工团队的 AI-Native Team Studio。为员工配置职责、知识、技能、工具、记忆与权限，让不同岗位在同一个工作平台中协作交付成果。你可以先从一个具体任务开始，再逐步建立自己的团队和工作方式。') + '</p><div class="about-links">' +
      '<a href="https://teloa.dev/' + teloaPath + '" target="_blank" rel="noopener">' + I18N.t('Teloa 官网') + IC('ext', 'ti-xs') + '</a><a href="https://github.com/teloa-ai/teloa" target="_blank" rel="noopener">Teloa GitHub' + IC('ext', 'ti-xs') + '</a><a href="https://teloa.dev/docs/' + teloaPath + '" target="_blank" rel="noopener">' + I18N.t('产品文档') + IC('ext', 'ti-xs') + '</a><a href="https://teloa.dev/market/' + teloaPath + '" target="_blank" rel="noopener">' + I18N.t('资源市场') + IC('ext', 'ti-xs') + '</a></div></div></div>' +
      '<div class="security-companion"><h3>' + I18N.t('小松鼠 Teloa，加入安全团队') + '</h3><div class="security-stickers">' +
      '<figure><img src="assets/brand/teloa-security.webp" width="88" height="88" alt="" aria-hidden="true" loading="lazy"><figcaption>' + I18N.t('先核验身份') + '</figcaption></figure>' +
      '<figure><img src="assets/brand/teloa-focused.png" width="88" height="88" alt="" aria-hidden="true" loading="lazy"><figcaption>' + I18N.t('权限要收敛') + '</figcaption></figure>' +
      '<figure><img src="assets/brand/teloa-nailed-it.png" width="88" height="88" alt="" aria-hidden="true" loading="lazy"><figcaption>' + I18N.t('证据要留好') + '</figcaption></figure></div></div><div class="card about-guide">' +
      '<p>' + I18N.t('本工具用于对照《{title}》做自评。基线共 {total} 条要求，分布在 {chapters} 章 {sections} 个小节：L1 {l1} 条，L2 在此基础上增加 {l2} 条，L3 再增加 {l3} 条。完整条文、术语、架构和威胁模型见 <a href="{url}" target="_blank" rel="noopener">基线文档</a>。', { title: esc(I18N.t(B.title)), total: c.total, chapters: B.chapters.length, sections: c.sections, l1: c.L1, l2: c.L2, l3: c.L3, url: esc(docUrl()) }) + '</p>' +
      '<div class="about-guide-grid"><section class="prose"><h3>' + I18N.t('怎么评') + '</h3><ul>' +
      '<li>' + I18N.t('先在应用栏选目标等级。L1 是底线，L2 是主流企业安全评审的标准，L3 面向高监管行业和高敏感数据。') + '</li>' +
      '<li>' + I18N.t('在覆盖矩阵点开小节，或在逐条评估页筛选后逐条标记状态，并填写证据、负责人和计划完成时间。') + '</li>' +
      '<li>' + I18N.t('平台不具备某项能力时（例如不支持 MCP），对应小节整节标为不适用，不计入满足率。') + '</li></ul>' +
      '</section><section class="prose"><h3>' + I18N.t('怎么算') + '</h3><ul>' +
      '<li>' + I18N.t('满足率 = 已满足 ÷ 适用要求，只统计目标等级内的要求。部分满足和未评估都按未满足计。') + '</li>' +
      '<li>' + I18N.t('达到某一级，要求该级及以下的全部适用要求都已满足。差一条，就停在下一级。') + '</li>' +
      '<li>' + I18N.t('差距条目 = 目标等级内、适用、但还没有满足的要求。') + '</li></ul>' +
      '</section><section class="prose"><h3>' + I18N.t('数据放在哪') + '</h3><ul>' +
      '<li>' + I18N.t('评估数据只保存在当前浏览器的本地存储里，页面不向任何服务器发送数据。') + '</li>' +
      '<li>' + I18N.t('需要留档、换电脑或交给别人复核时，在数据页导出 JSON 或 Excel。两种文件都能再导回。') + '</li>' +
      '<li>' + I18N.t('离线填写的 Excel 评估表可以导回本工具，状态、证据、负责人和计划完成会按编号回填。') + '</li></ul>' +
      '</section><section class="prose"><h3>' + I18N.t('两个视角') + '</h3><p>' + I18N.t('章回答「要求什么」：V1 至 V7 沿一次 Agent 行为的发生顺序排列，V8 至 V10 按跨会话持续存在的数据、Agent 和审计组织。落点组件回答「在哪里实现」，评估时可以按组件把差距分派给对应团队。') + '</p>' +
      '</section><section class="prose about-notes"><h3>' + I18N.t('第三方组件') + '</h3><p>' + I18N.t('Excel 读写使用 ExcelJS（MIT 许可），字体使用 IBM Plex（SIL Open Font License）。') + '</p></section></div></div>';
  }

  /* ---------- 语言 ---------- */
  /* 静态文字：data-i18n 写文本，data-i18n-attr="属性名|属性名" 写属性；源文优先取显式 source 属性，否则取第一次的属性值 */
  function applyStatic() {
    document.documentElement.lang = I18N.getLocale();
    $$('[data-i18n]').forEach(function (el) { el.textContent = I18N.t(el.getAttribute('data-i18n')); });
    $$('[data-i18n-attr]').forEach(function (el) {
      el._i18nSrc = el._i18nSrc || {};
      el.getAttribute('data-i18n-attr').split('|').forEach(function (attr) {
        attr = attr.trim();
        if (!attr) return;
        if (!(attr in el._i18nSrc)) el._i18nSrc[attr] = el.getAttribute('data-i18n-source-' + attr) || el.getAttribute(attr) || '';
        el.setAttribute(attr, I18N.t(el._i18nSrc[attr]));
      });
    });
  }
  function buildLangSelect() {
    $('#langSel').innerHTML = I18N.LOCALES.map(function (l) { return '<option value="' + l.code + '" lang="' + l.code + '">' + esc(l.name) + '</option>'; }).join('');
    $('#langSel').value = I18N.getLocale();
  }
  function renderTargetSeg() {
    $('#targetSeg').innerHTML = [1, 2, 3].map(function (n) { return '<button type="button" data-t="' + n + '" aria-pressed="false">L' + n + '<small>' + LL(n) + '</small></button>'; }).join('');
  }
  /* 切换语言：不刷新页面，重新套用静态文字并重绘当前视图；评估数据和自动保存不受影响 */
  /* 基线正文链接：打开当前界面语言对应的译本 */
  function docUrl() { return String(B.docUrl || '').replace('{lang}', encodeURIComponent(I18N.getLocale())); }
  var langSeq = 0;
  function setLang(code) {
    var seq = ++langSeq;
    var target = I18N.match(code) || I18N.DEFAULT;
    return loadLocale(target).catch(function () { /* 加载失败时回退到已有词典或中文 */ }).then(function () {
      if (seq !== langSeq) return;
      I18N.setLocale(target);
      $('#langSel').value = I18N.getLocale();
      /* 地址里带 ?lang= 时同步改掉，否则刷新后又会回到参数指定的语言 */
      try {
        if (/[?&]lang=/.test(location.search)) {
          var qs = location.search.replace(/([?&])lang=[^&#]*/, '$1lang=' + encodeURIComponent(I18N.getLocale()));
          history.replaceState(null, '', location.pathname + qs + location.hash);
        }
      } catch (e) { /* file:// 下部分浏览器不允许改地址，忽略 */ }
      applyStatic();
      renderTargetSeg();
      renderTop();
      renderTab();
    });
  }

  /* ---------- 路由与整体刷新 ---------- */
  var TABS = ['matrix', 'items', 'results', 'data', 'about'];
  var current = 'matrix';
  function route() {
    var h = (location.hash || '').replace('#', '');
    current = TABS.indexOf(h) >= 0 ? h : 'matrix';
    hideTip();
    TABS.forEach(function (t) { $('#p-' + t).hidden = t !== current; });
    $$('.tabs a').forEach(function (a) { a.setAttribute('aria-current', a.getAttribute('href') === '#' + current ? 'page' : 'false'); });
    window.scrollTo(0, 0);
    renderTab();
  }
  function renderTab() {
    ({ matrix: renderMatrix, items: renderItems, results: renderResults, data: renderData, about: renderAbout })[current]();
    syncMotion();
  }
  function rerender() { renderTop(); renderTab(); if (drawer) openDrawer(drawer); }

  /* ---------- 事件 ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('button, [data-close]');
    if (!el) return;
    var reqEl = el.closest('.req');
    if (el.hasAttribute('data-set') && reqEl) { setStatus(reqEl.dataset.id, el.dataset.set); return; }
    if (el.hasAttribute('data-close')) { closeDrawer(); return; }
    if (el.dataset.sec) { openDrawer({ sec: el.dataset.sec }); return; }
    if (el.dataset.cc) { var p2 = el.dataset.cc.split('|'); openDrawer({ comp: p2[0], ch: p2[1] }); return; }
    if (el.dataset.openSec) { openDrawer({ sec: el.dataset.openSec }); return; }
    if (el.dataset.openReq) { openDrawer({ sec: BYID[el.dataset.openReq].section }, el.dataset.openReq); return; }
    if (el.hasAttribute('data-secset') && drawer && drawer.sec) { setSection(drawer.sec, el.getAttribute('data-secset')); return; }
    if (el.dataset.view) { var v = el.dataset.view; UI.view = v; saveUI(); renderMatrix(); var vb = $('[data-view="' + v + '"]'); if (vb) vb.focus({ preventScroll: true }); return; }
    if (el.dataset.jump) { var tg = document.getElementById(el.dataset.jump); if (tg) { tg.scrollIntoView({ behavior: 'smooth', block: 'start' }); var fb = tg.querySelector('h3'); if (fb) { fb.setAttribute('tabindex', '-1'); fb.focus({ preventScroll: true }); } } return; }
    if (el.dataset.gapall) { UI_GAPALL = !UI_GAPALL; renderResults(); if (!UI_GAPALL) { var gl = document.getElementById('gaplist'); if (gl) gl.scrollIntoView({ block: 'start' }); } var gb = $('[data-gapall="1"]'); if (gb) gb.focus({ preventScroll: true }); return; }
    if (el.dataset.radar) { var rv = el.dataset.radar; UI.radar = rv; saveUI(); renderResults(); var rb = $('[data-radar="' + rv + '"]'); if (rb) rb.focus({ preventScroll: true }); return; }
    if (el.dataset.t) { A.target = +el.dataset.t; save(); rerender(); return; }
    if (el.dataset.dl) { var p = el.dataset.dl.split(':'); downloadChart(p[0], p[1]); return; }
    switch (el.id) {
      case 'themeBtn': toggleTheme(); break;
      case 'exJson': saveFile(fileBase() + '.json', JSON.stringify(A, null, 2), 'application/json'); break;
      case 'exXlsx': case 'exXlsx2': exportXlsx(false); break;
      case 'exTpl': exportXlsx(true); break;
      case 'cmpClear': CMP = null; store.del(KEY.c); toast(I18N.t('已取消对比')); renderData(); break;
      case 'printBtn': window.print(); break;
      case 'resetBtn':
        $('#resetBox').innerHTML = '<span class="confirm">' + I18N.t('确定清空？这一步不能撤销。') + '<button type="button" class="btn danger" id="resetYes">' + I18N.t('清空') + '</button><button type="button" class="btn" id="resetNo">' + I18N.t('取消') + '</button></span>';
        $('#resetNo').focus();
        break;
      case 'resetNo': renderData(); break;
      case 'resetYes': A = blank(); save(true); rerender(); toast(I18N.t('已清空当前评估')); break;
    }
  });
  var searchTimer = null;
  document.addEventListener('input', function (e) {
    var el = e.target;
    if (el.dataset.f) { var r = el.closest('.req'); if (r) setField(r.dataset.id, el.dataset.f, el.value); return; }
    if (el.dataset.meta) { A.meta[el.dataset.meta] = el.value.slice(0, +el.getAttribute('maxlength') || 120); save(); renderTop(); return; }
    if (el.id === 'f-q') {
      UI.q = el.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { searchTimer = null; saveUI(); renderItemsList(); }, 100);
    }
  });
  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.id === 'langSel') { setLang(el.value); return; }
    if (el.id === 'inTargetOnly') { UI.inTargetOnly = el.checked; saveUI(); renderMatrix(); var cb = $('#inTargetOnly'); if (cb) cb.focus({ preventScroll: true }); return; }
    var map = { 'f-ch': 'fch', 'f-comp': 'fcomp', 'f-lv': 'flv', 'f-st': 'fst' };
    if (map[el.id]) { UI[map[el.id]] = el.value; saveUI(); renderItemsList(); return; }
    if (el.id === 'f-in') { UI.inTarget = el.checked; saveUI(); renderItemsList(); return; }
    if (el.id === 'fileMain') { importFile(el.files[0], false); el.value = ''; return; }
    if (el.id === 'fileCmp') { importFile(el.files[0], true); el.value = ''; return; }
    if (el.dataset.f) {
      var r = el.closest('.req');
      if (r) {
        var s = $('summary', r), it = A.items[r.dataset.id] || {}, has = !!(it.evidence || it.owner || it.due);
        s.className = has ? 'has-note' : '';
        s.textContent = has ? I18N.t('证据与跟踪（已填写）') : I18N.t('证据与跟踪');
        if (!r.closest('.drawer')) {
          var body = $('.req-body', r), oldP = $('.req-meta-preview', r), nextH = reqPreviewHtml(it);
          if (oldP) oldP.remove();
          if (body && nextH) body.insertAdjacentHTML('beforeend', nextH);
        }
      }
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      hideTip();
      if (drawer) { closeDrawer(); return; }
    }
    if (e.key === 'Tab' && drawer) {
      var drawerEl = $('.drawer');
      var f = $$('.drawer button, .drawer textarea, .drawer input, .drawer summary').filter(function (x) { return x.getClientRects().length && !x.closest('details:not([open]) > :not(summary)'); });
      if (!f.length) return;
      if (drawerEl && !drawerEl.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); return; }
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  ['dragover', 'dragleave', 'drop'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      var d = e.target.closest && e.target.closest('#dropMain');
      if (!d) return;
      e.preventDefault();
      if (type === 'dragleave' && e.relatedTarget && d.contains(e.relatedTarget)) return;
      d.classList.toggle('over', type === 'dragover');
      if (type === 'drop' && e.dataTransfer.files[0]) importFile(e.dataTransfer.files[0], false);
    });
  });
  window.addEventListener('hashchange', function () { if (booted) route(); });
  window.addEventListener('storage', function (e) {
    if (!booted) return;
    if (e.key === KEY.a) {
      if (!e.newValue) { A = blank(); rerender(); return; }
      try { var f = fromObject(JSON.parse(e.newValue)); A.items = f.items; A.meta = Object.assign(A.meta, f.meta); A.target = f.target || A.target; rerender(); } catch (x) { /* 忽略 */ }
    } else if (e.key === KEY.c) {
      if (!e.newValue) { CMP = null; rerender(); return; }
      try { var c = JSON.parse(e.newValue); if (c && c.items) { CMP = { label: ST.str(c.label, 80) || '', items: cleanItems(c.items).items, meta: cleanMeta(c.meta), at: c.at }; rerender(); } } catch (x) { /* 忽略 */ }
    } else if (e.key === KEY.l && e.newValue) {
      setLang(e.newValue);
    } else if (e.key === KEY.th) {
      if (e.newValue === 'dark' || e.newValue === 'light') document.documentElement.setAttribute('data-theme', e.newValue);
      else document.documentElement.removeAttribute('data-theme');
      updateThemeBtn();
    }
  });
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function isDark() {
    var attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    return !!(mq && mq.matches);
  }
  function updateThemeBtn() {
    var btn = $('#themeBtn');
    if (btn) {
      btn.innerHTML = isDark() ? IC('sun') : IC('moon');
      btn.setAttribute('aria-pressed', String(isDark()));
    }
  }
  function applyTheme(t) {
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
      try { localStorage.setItem(KEY.th, t); } catch (e) { /* 忽略 */ }
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    updateThemeBtn();
  }
  function toggleTheme() { applyTheme(isDark() ? 'light' : 'dark'); }
  (function initTheme() {
    try {
      var saved = localStorage.getItem(KEY.th);
      if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);
    } catch (e) { /* 忽略 */ }
    updateThemeBtn();
  })();
  var reTheme = function () { updateThemeBtn(); if (current === 'results') renderResults(); };
  if (mq && mq.addEventListener) mq.addEventListener('change', reTheme);
  new MutationObserver(reTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  // 打印和存为 PDF 时一律用浅色，图表随 data-theme 重绘；结束后恢复原设置
  var printTheme = null;
  window.addEventListener('beforeprint', function () {
    printTheme = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', 'light');
  });
  window.addEventListener('afterprint', function () {
    if (printTheme == null) document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', printTheme);
  });
  // 关闭或切走页面时立即写入，避免 300ms 防抖丢掉最后的输入
  window.addEventListener('pagehide', function () { if (saveTimer) save(true); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && saveTimer) save(true); });

  /* ---------- 启动 ---------- */
  function boot() {
    booted = true;
    $('#ver').textContent = 'v' + B.version;
    buildLangSelect();
    applyStatic();
    renderTargetSeg();
    renderTop();
    route();
    if (DROPPED) { save(true); toast(I18N.t('基线已修订，已移除 {n} 条当前版本 v{version} 中不存在的编号', { n: DROPPED, version: B.version })); }
    window.__app = { get A() { return A; }, get CMP() { return CMP; }, importFile: importFile, exportXlsx: exportXlsx, downloadChart: downloadChart, chartSpecs: chartSpecs, setLang: setLang };
  }
  loadLocale(I18N.getLocale()).catch(function () { /* 加载失败时回退中文继续启动 */ }).then(boot);
})();
