/* 评估状态、数据清洗、筛选与排序逻辑。浏览器挂在 window.State，Node 用 require 引入（UMD）。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.State = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SCHEMA = 'agent-identity-baseline-assessment/1';
  var has = function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); };
  var ident = function (s) { return s; };

  function str(v, max) {
    return typeof v === 'string' ? v.trim().slice(0, max) : '';
  }

  function blank(B, dateStr) {
    return {
      schema: SCHEMA,
      baseline: { title: B.title, version: B.version },
      meta: { org: '', scope: '', assessor: '', date: dateStr || '' },
      target: 2,
      items: {},
      updatedAt: new Date().toISOString()
    };
  }

  /* 清洗外部数据：只认基线里存在的编号和已知状态 */
  function cleanItems(raw, byId, Score) {
    var out = Object.create(null), unknown = [], bad = [];
    if (!raw || typeof raw !== 'object') return { items: out, unknown: unknown, bad: bad };
    Object.keys(raw).forEach(function (id) {
      var v = raw[id];
      if (!byId || !has(byId, id)) { unknown.push(id); return; }
      if (!v || typeof v !== 'object') return;
      var st = typeof v.status === 'string' ? v.status : '';
      if (has(Score.CODE, st)) st = Score.CODE[st];
      if (!has(Score.LABEL, st)) { if (st) bad.push(id); st = ''; }
      var it = { status: st };
      var ev = str(v.evidence, 4000), ow = str(v.owner, 80), du = str(v.due, 20);
      if (ev) it.evidence = ev;
      if (ow) it.owner = ow;
      if (du) it.due = du;
      if (st || ev || ow || du) out[id] = it;
    });
    return { items: out, unknown: unknown, bad: bad };
  }

  function cleanMeta(m) {
    m = m && typeof m === 'object' ? m : {};
    return {
      org: str(m.org, 120),
      scope: str(m.scope, 300),
      assessor: str(m.assessor, 80),
      date: str(m.date, 20)
    };
  }

  function fromObject(o, byId, Score, tr) {
    tr = tr || ident;
    if (!o || typeof o !== 'object' || !o.items || typeof o.items !== 'object' || Array.isArray(o.items)) {
      throw new Error(tr('文件里没有评估数据'));
    }
    var c = cleanItems(o.items, byId, Score);
    var t = [1, 2, 3].indexOf(+o.target) >= 0 ? +o.target : null;
    return {
      items: c.items,
      meta: cleanMeta(o.meta),
      target: t,
      unknown: c.unknown,
      bad: c.bad,
      version: o.baseline && o.baseline.version
    };
  }

  /* 筛选要求条目：搜索同时匹配编号、当前语言译文、中文原文、组件名、小节名以及已填证据/负责人 */
  function filterRequirements(reqs, items, target, ui, Score, opts) {
    opts = opts || {};
    var tr = opts.t || ident;
    var sections = opts.sections || null;
    var q = (ui.q || '').trim().toLowerCase();
    return reqs.filter(function (r) {
      var s = Score.statusOf(items, r.id);
      if (ui.inTarget && r.level > target) return false;
      if (ui.fch && r.chapter !== ui.fch) return false;
      if (ui.fcomp && r.component !== ui.fcomp) return false;
      if (ui.flv && r.level !== +ui.flv) return false;
      if (ui.fst) {
        if (ui.fst === 'none' && s) return false;
        if (ui.fst === 'gap' && (r.level > target || s === 'met' || s === 'na')) return false;
        if (['met', 'partial', 'unmet', 'na'].indexOf(ui.fst) >= 0 && s !== ui.fst) return false;
      }
      if (q) {
        var it = (items && items[r.id]) || {};
        var sec = sections && has(sections, r.section) ? sections[r.section] : null;
        var hit = r.id.toLowerCase().indexOf(q) >= 0 ||
          String(tr(r.text)).toLowerCase().indexOf(q) >= 0 ||
          r.text.toLowerCase().indexOf(q) >= 0 ||
          String(tr(r.component)).toLowerCase().indexOf(q) >= 0 ||
          (sec && String(tr(sec.name)).toLowerCase().indexOf(q) >= 0) ||
          (it.evidence && String(it.evidence).toLowerCase().indexOf(q) >= 0) ||
          (it.owner && String(it.owner).toLowerCase().indexOf(q) >= 0);
        if (!hit) return false;
      }
      return true;
    });
  }

  /* 差距条目排序：按等级升序、状态严重度（未满足 > 部分满足 > 未评估）、基线原顺序 */
  function sortGaps(reqs, items, target, orderMap, Score) {
    var sev = { unmet: 0, partial: 1, '': 2 };
    return reqs.filter(function (q) {
      var s = Score.statusOf(items, q.id);
      return q.level <= target && s !== 'met' && s !== 'na';
    }).sort(function (a, b) {
      return a.level - b.level ||
        sev[Score.statusOf(items, a.id)] - sev[Score.statusOf(items, b.id)] ||
        orderMap[a.id] - orderMap[b.id];
    });
  }

  return {
    SCHEMA: SCHEMA,
    str: str,
    blank: blank,
    cleanItems: cleanItems,
    cleanMeta: cleanMeta,
    fromObject: fromObject,
    filterRequirements: filterRequirements,
    sortGaps: sortGaps
  };
});
