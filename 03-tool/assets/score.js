/* 评分规则。浏览器里挂在 window.Score，Node 里用 require 引入。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Score = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STATUSES = [
    { code: '', label: '未评估' },
    { code: 'met', label: '已满足' },
    { code: 'partial', label: '部分满足' },
    { code: 'unmet', label: '未满足' },
    { code: 'na', label: '不适用' }
  ];
  var LABEL = Object.create(null), CODE = Object.create(null);
  STATUSES.forEach(function (s) { LABEL[s.code] = s.label; CODE[s.label] = s.code; });

  function statusOf(items, id) {
    var it = items && items[id];
    return (it && it.status) || '';
  }

  function maxLevel(reqs) {
    var m = 0;
    for (var i = 0; i < reqs.length; i++) if (reqs[i].level > m) m = reqs[i].level;
    return m;
  }

  /* 达成等级：返回 null（全部不适用或空集合）或 0..3。
     达到 L 级需同时满足：
     1. 存在最低等级 = L 且适用的要求（防止无 L1 小节未评时白嫖 L1，或无 L3 维度满足 L2 后白嫖 L3）；
     2. 所有最低等级 ≤ L 且适用的要求均已满足。 */
  function achievedLevel(reqs, items) {
    var maxApp = 0;
    for (var j = 0; j < reqs.length; j++) {
      if (statusOf(items, reqs[j].id) !== 'na' && reqs[j].level > maxApp) maxApp = reqs[j].level;
    }
    if (maxApp === 0) return null;
    var a = 0;
    for (var L = 1; L <= maxApp; L++) {
      var ok = true, appAtL = 0;
      for (var i = 0; i < reqs.length; i++) {
        var q = reqs[i];
        if (q.level > L) continue;
        var s = statusOf(items, q.id);
        if (s === 'na') continue;
        if (q.level === L) appAtL++;
        if (s !== 'met') { ok = false; break; }
      }
      if (!ok) break;
      if (appAtL > 0) a = L;
    }
    return a;
  }

  /* 一组要求在目标等级下的统计。满足率 = 已满足 ÷ 适用条目；未评估按未满足计 */
  function stats(reqs, items, target) {
    var r = { total: reqs.length, inTarget: 0, applicable: 0, applicableAtTarget: 0, met: 0, metWithEvidence: 0, partial: 0, unmet: 0, na: 0, none: 0, gap: 0, l1Gap: 0, assessed: 0, rate: null, naRatio: 0, achieved: null, maxLevel: maxLevel(reqs), maxApplicableLevel: 0 };
    for (var i = 0; i < reqs.length; i++) {
      var q = reqs[i], it = items && items[q.id], s = (it && it.status) || '';
      if (s) r.assessed++;
      if (s !== 'na' && q.level > r.maxApplicableLevel) r.maxApplicableLevel = q.level;
      if (q.level === 1 && s !== 'met' && s !== 'na') r.l1Gap++;
      if (q.level > target) continue;
      r.inTarget++;
      if (s === 'na') { r.na++; continue; }
      r.applicable++;
      if (q.level === target) r.applicableAtTarget++;
      if (s === 'met') {
        r.met++;
        if (it && typeof it.evidence === 'string' && it.evidence.trim()) r.metWithEvidence++;
      } else {
        r.gap++;
        if (s === 'partial') r.partial++;
        else if (s === 'unmet') r.unmet++;
        else r.none++;
      }
    }
    r.rate = r.applicable ? r.met / r.applicable : null;
    r.naRatio = r.inTarget ? r.na / r.inTarget : 0;
    r.achieved = achievedLevel(reqs, items);
    return r;
  }

  function levelName(n) { return n == null ? '—' : (n > 0 ? 'L' + n : '未达 L1'); }

  function groupBy(reqs, key) {
    var m = {};
    reqs.forEach(function (q) { (m[q[key]] = m[q[key]] || []).push(q); });
    return m;
  }

  return { STATUSES: STATUSES, LABEL: LABEL, CODE: CODE, statusOf: statusOf, maxLevel: maxLevel, achievedLevel: achievedLevel, stats: stats, levelName: levelName, groupBy: groupBy };
});
