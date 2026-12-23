#!/usr/bin/env node
/* 自检：评分规则、xlsx 生成与回读、多语言词典与往返是否一致。用法：npm test */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const ExcelJS = require('exceljs');
const B = require('../data/baseline.json');
const Score = require('../assets/score.js');
const State = require('../assets/state.js');
const Charts = require('../assets/charts.js');
const Workbook = require('../assets/workbook.js');
const I18N = require('../assets/i18n.js');
const L10N = require('./i18n_node.js');
const { buildSite } = require('./build_site.js');

const DIR = path.join(__dirname, '..', 'i18n');
const CJK = /[\u3000-\u303f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/; // 汉字、假名、谚文、中文标点与全角符号

const codes = ['met', 'partial', 'unmet', 'na', ''];
let seed = 7;
const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
const items = {};
B.requirements.forEach((q, i) => {
  const s = q.level === 1 && i % 9 ? 'met' : codes[Math.floor(rnd() * 5)];
  if (s || i % 3 === 0) items[q.id] = { status: s, evidence: i % 4 ? '' : `证据 ${q.id}\n第二行`, owner: i % 5 ? '' : '张三', due: i % 7 ? '' : '2026-12' };
});
const A = { target: 2, meta: { org: '示例公司 · Agent 平台', scope: '生产环境', assessor: '安全团队', date: '2026-10-07' }, items };

/* 把一个 xlsx 对象写到内存再读回，模拟用户下载后重新导入 */
async function roundTrip(wb) {
  const buf = await wb.xlsx.writeBuffer();
  const wb2 = new ExcelJS.Workbook();
  await wb2.xlsx.load(buf);
  return { buf, wb2 };
}
function strings(o, acc) {
  if (typeof o === 'string') acc.push(o);
  else if (Array.isArray(o)) o.forEach((x) => strings(x, acc));
  else if (o && typeof o === 'object') Object.values(o).forEach((x) => strings(x, acc));
  return acc;
}

(async () => {
  // 首次访问默认英文；显式语言链接和手动保存的语言仍优先。
  const i18nSource = fs.readFileSync(path.join(__dirname, '../assets/i18n.js'), 'utf8');
  function browserLocale({ search = '', saved = null, browserLanguage = 'en-US', storageBlocked = false } = {}) {
    const sandbox = {
      window: {}, document: {}, location: { search }, navigator: { language: browserLanguage },
      localStorage: {
        getItem() { if (storageBlocked) throw new Error('Storage blocked'); return saved; },
        setItem() {}
      }
    };
    vm.runInNewContext(i18nSource, sandbox);
    return sandbox.I18N.getLocale();
  }
  for (const browserLanguage of ['zh-CN', 'en-US', 'ja-JP', 'ko-KR', 'de-DE', 'fr-FR', 'es-ES']) {
    assert.strictEqual(browserLocale({ browserLanguage }), 'en', '首次访问默认英文，不跟随浏览器语言');
  }
  assert.strictEqual(browserLocale({ saved: 'fr' }), 'fr', '保留手动选择的语言');
  assert.strictEqual(browserLocale({ search: '?lang=zh-CN', saved: 'fr' }), 'zh-CN', '中文入口优先于已保存的语言');
  assert.strictEqual(browserLocale({ search: '?lang=ja-JP', saved: 'fr' }), 'ja', '显式语言链接仍可打开译本');
  assert.strictEqual(browserLocale({ search: '?lang=unknown', saved: 'es' }), 'es', '未知参数回退到已保存的语言');
  assert.strictEqual(browserLocale({ saved: 'unknown', browserLanguage: 'en-US' }), 'en');
  assert.strictEqual(browserLocale({ storageBlocked: true }), 'en', '禁用存储时仍默认英文');

  // 1. 评分规则的基本性质（含防空真白嫖 L1/L3 回归测试）
  const all = Score.stats(B.requirements, items, 2);
  assert.strictEqual(all.inTarget, B.counts.L1 + B.counts.L2);
  assert.strictEqual(all.applicable, all.inTarget - all.na);
  assert.strictEqual(all.gap, all.partial + all.unmet + all.none);
  assert.ok(all.metWithEvidence <= all.met);
  assert.strictEqual(all.maxLevel, 3);
  const allMet = Object.fromEntries(B.requirements.map(q => [q.id, { status: 'met' }]));
  const allNa = Object.fromEntries(B.requirements.map(q => [q.id, { status: 'na' }]));
  assert.strictEqual(Score.achievedLevel(B.requirements, allMet), 3);
  assert.strictEqual(Score.achievedLevel(B.requirements, {}), 0);
  assert.strictEqual(Score.achievedLevel(B.requirements, allNa), null, '全部不适用不得判为 L3');
  assert.strictEqual(Score.levelName(null), '—');
  // 无 L1 小节（如 V3.8）未评时不得白嫖 L1；全满足后仅达 L2 不得白嫖 L3
  const v38 = B.requirements.filter(q => q.section === 'V3.8');
  assert.strictEqual(Score.achievedLevel(v38, {}), 0, '无 L1 小节未评估不得白嫖 L1');
  assert.strictEqual(Score.achievedLevel(v38, allMet), 2, '无 L3 小节全满足仅达 L2，不得白嫖 L3');
  // 无 L3 章节（V5、V7）全满足时仅达 L2；V1 的唯一 L3 标 na 时仅达 L2
  const v5 = B.requirements.filter(q => q.chapter === 'V5');
  const v7 = B.requirements.filter(q => q.chapter === 'V7');
  assert.strictEqual(Score.achievedLevel(v5, allMet), 2, 'V5 无 L3 条目，不得白嫖 L3');
  assert.strictEqual(Score.achievedLevel(v7, allMet), 2, 'V7 无 L3 条目，不得白嫖 L3');
  const v1 = B.requirements.filter(q => q.chapter === 'V1');
  const v1NoL3 = Object.fromEntries(v1.map(q => [q.id, { status: q.level === 3 ? 'na' : 'met' }]));
  assert.strictEqual(Score.achievedLevel(v1, v1NoL3), 2, 'V1 的 L3 全标不适用时仅达 L2');
  // V4.2.2 / V4.2.3 条级适用条件未丢失
  const reqById = Object.fromEntries(B.requirements.map(q => [q.id, q]));
  assert.ok(reqById['V4.2.2'].applies && reqById['V4.2.3'].applies, 'V4.2.2 和 V4.2.3 应保留条级适用条件');
  assert.ok(!reqById['V4.2.1'].applies, 'V4.2.1 应为所有平台适用');

  // 2. 多语言核心：zh-CN 原样返回，缺词条回退，{name} 占位符
  const L = L10N.init('zh-CN');
  assert.strictEqual(L.getLocale(), 'zh-CN');
  assert.strictEqual(L.t('底线'), '底线');
  assert.strictEqual(L.t('共 {n} 条，{m}', { n: 3, m: 'x' }), '共 3 条，x');
  assert.strictEqual(L.t('共 {n} 条'), '共 {n} 条');
  L.setLocale('en');
  assert.strictEqual(L.t('一个没有译文的词'), '一个没有译文的词', '缺词条应回退到中文');
  assert.strictEqual(L.t('底线'), 'Baseline', 'en 词典应生效');
  L.setLocale('zh-CN');
  assert.strictEqual(L.setLocale('xx'), 'en', '未知语言回退到默认英文');
  assert.strictEqual(L10N.init().getLocale(), 'en', 'Node 端默认英文');

  // 3. 生成 → 写出 → 读回（中文）+ 防篡改与全不适用公式结果校验
  const wb = Workbook.build(ExcelJS, B, A, Score);
  const { buf, wb2 } = await roundTrip(wb);
  const p = Workbook.parse(wb2, B, Score);
  assert.strictEqual(p.matched, B.requirements.length);
  assert.deepStrictEqual(p.unknown, []);
  assert.deepStrictEqual(p.tamperedLevels, []);
  assert.strictEqual(p.version, B.version);
  assert.strictEqual(p.target, 2);
  assert.deepStrictEqual(p.meta, A.meta);
  // 校验 V4.2.2 在 Excel 第 10 列写入了条级适用条件而非「所有平台」
  const v422Idx = B.requirements.findIndex(q => q.id === 'V4.2.2');
  assert.strictEqual(wb2.worksheets[0].getRow(v422Idx + 2).getCell(10).value, reqById['V4.2.2'].applies);
  // 校验全不适用与 L1+L2 满足/L3 全不适用工作簿公式与缓存结果一致（防公式回退）
  const wbNa = Workbook.build(ExcelJS, B, { target: 2, meta: {}, items: allNa }, Score);
  const fL1 = wbNa.worksheets[1].getCell(5, 9).value;
  const fDim = wbNa.worksheets[1].getCell(14, 13).value;
  assert.strictEqual(fL1.result, '—', '全不适用时 L1 结论应为 —');
  assert.ok(/IF\(B5-F5=0,"—"/.test(fL1.formula) && /COUNTIFS\([^)]*,1,/.test(fL1.formula), '汇总行 5 结论公式必须校验适用数与本级适用数');
  assert.strictEqual(fDim.result, '—', '全不适用时维度达成等级应为 —');
  assert.ok(/IF\(COUNTIFS\([^)]*"<=3"[^)]*\)=0,"—"/.test(fDim.formula) && /AND\(COUNTIFS\(/.test(fDim.formula), '维度达成公式必须同时校验适用数与逐级适用数');
  const l12MetL3Na = Object.fromEntries(B.requirements.map(q => [q.id, { status: q.level === 3 ? 'na' : 'met' }]));
  const wbL3Na = Workbook.build(ExcelJS, B, { target: 3, meta: {}, items: l12MetL3Na }, Score);
  assert.strictEqual(wbL3Na.worksheets[1].getCell(7, 9).value.result, '—', 'L3 全部不适用时，汇总表 L3 结论不得显示已达到');
  assert.strictEqual(wbL3Na.worksheets[1].getCell(14 + B.components.length, 13).value.result, 'L2', 'L3 全部不适用时，合计达成等级应为 L2');
  // 校验离线篡改与清空最低等级列均能被 parse 检出
  wb2.worksheets[0].getRow(2).getCell(6).value = 'L3';
  wb2.worksheets[0].getRow(3).getCell(6).value = '';
  const { wb2: wbTampered } = await roundTrip(wb2);
  const ptamp = Workbook.parse(wbTampered, B, Score);
  assert.deepStrictEqual(ptamp.tamperedLevels, [B.requirements[0].id, B.requirements[1].id], '应检出被离线篡改或清空的最低等级');
  for (const q of B.requirements) {
    const a = items[q.id] || {}, b = p.items[q.id] || {};
    assert.strictEqual(b.status || '', a.status || '', q.id + ' 状态');
    assert.strictEqual(b.evidence || '', a.evidence || '', q.id + ' 证据');
    assert.strictEqual(b.owner || '', a.owner || '', q.id + ' 负责人');
    assert.strictEqual(b.due || '', a.due || '', q.id + ' 计划完成');
  }

  // 4. 词典覆盖：每个存在的语言都要有非空译文，并覆盖基线与源文清单里的中文字符串
  const need = new Set(strings(B, []).filter((s) => CJK.test(s)));
  const srcFile = path.join(DIR, 'source-baseline.json');
  if (fs.existsSync(srcFile)) {
    const list = JSON.parse(fs.readFileSync(srcFile, 'utf8'));
    (Array.isArray(list) ? list : Object.keys(list)).filter((s) => CJK.test(s)).forEach((s) => need.add(s));
  }
  // 代码里的界面文字：I18N.t('…')、data-i18n 和 data-i18n-attr 指向的属性值，以及热力表里截取的信任标签
  const ROOT = path.join(__dirname, '..');
  const unq = (s) => s.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  for (const f of ['assets/app.js', 'assets/state.js', 'assets/charts.js', 'assets/workbook.js']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/(?:I18N\.t|\btr)\(\s*'((?:[^'\\]|\\.)*)'/g)) if (CJK.test(m[1])) need.add(unq(m[1]));
  }
  // workbook.js 里表名、表头和状态名
  {
    Object.values(Workbook.SHEETS).forEach((v) => need.add(v));
    (Workbook.HEADS || []).filter((v) => CJK.test(v)).forEach((v) => need.add(v));
    Score.STATUSES.forEach((st) => { if (CJK.test(st.label)) need.add(st.label); });
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/data-i18n="([^"]*)"/g)) if (CJK.test(m[1])) need.add(m[1]);
  for (const m of html.matchAll(/<[^>]*data-i18n-attr="([^"]+)"[^>]*>/g)) {
    for (const a of m[1].split('|')) {
      const v = m[0].match(new RegExp('\\sdata-i18n-source-' + a.trim() + '="([^"]*)"')) || m[0].match(new RegExp('\\s' + a.trim() + '="([^"]*)"'));
      if (v && CJK.test(v[1])) need.add(v[1]);
    }
  }
  B.components.forEach((c) => need.add(c.trust.split(/[，；]/)[0]));
  const present = I18N.LOCALES.filter((l) => l.code !== I18N.SOURCE && fs.existsSync(path.join(DIR, l.code + '.json')));
  for (const { code } of present) {
    const dict = JSON.parse(fs.readFileSync(path.join(DIR, code + '.json'), 'utf8'));
    for (const [k, v] of Object.entries(dict)) assert.ok(typeof v === 'string' && v.trim() !== '', `${code}：「${k}」的译文为空`);
    const missing = [...need].filter((s) => !Object.prototype.hasOwnProperty.call(dict, s));
    assert.deepStrictEqual(missing, [], `${code}.json 缺少 ${missing.length} 条中文字符串：${missing.join('；')}`);
    // 译文与原文的占位符和 HTML 标签必须一致；原文没有的英文双引号不能出现在译文里（译文会拼进 HTML 属性）
    const ph = (x) => (x.match(/\{\w+\}/g) || []).sort().join(' ');
    const tags = (x) => (x.match(/<\/?[a-z]+\b/gi) || []).map((z) => z.toLowerCase()).sort().join(' ');
    for (const [k, v] of Object.entries(dict)) {
      assert.strictEqual(ph(v), ph(k), `${code}：「${k}」的占位符与原文不一致`);
      assert.strictEqual(tags(v), tags(k), `${code}：「${k}」的 HTML 标签与原文不一致`);
      if (!k.includes('"')) assert.ok(!v.includes('"'), `${code}：「${k}」的译文含英文双引号，会破坏 HTML 属性，请改用当地引号`);
    }
  }

  // 5. 其他语言导出的 Excel 能导回同样的评分结果，且英文工作簿汇总表不应残留未翻译汉字
  for (const { code } of present) {
    L10N.init(code);
    const wbL = Workbook.build(ExcelJS, B, A, Score, { t: I18N.t });
    if (code === 'en') {
      wbL.worksheets[1].eachRow((row, r) => {
        row.eachCell((cell, c) => {
          const v = cell.value && typeof cell.value === 'object' && 'formula' in cell.value ? cell.value.result : cell.value;
          if (typeof v === 'string') assert.ok(!CJK.test(v), `英文 Excel 汇总页 R${r}C${c} 残留未翻译中文：${v}`);
        });
      });
    }
    const { wb2: wbBack } = await roundTrip(wbL);
    const pl = Workbook.parse(wbBack, B, Score, { t: I18N.t, dicts: I18N.dictionaries() });
    assert.strictEqual(pl.matched, B.requirements.length, code + ' 条数');
    assert.deepStrictEqual(pl.unknown, [], code + ' 未知编号');
    assert.deepStrictEqual(pl.badStatus, [], code + ' 状态无法识别');
    assert.strictEqual(pl.target, 2, code + ' 目标等级');
    assert.deepStrictEqual(pl.meta, A.meta, code + ' 评估信息');
    for (const q of B.requirements) {
      const a = items[q.id] || {}, b = pl.items[q.id] || {};
      assert.strictEqual(b.status || '', a.status || '', `${code} ${q.id} 状态`);
      assert.strictEqual(b.evidence || '', a.evidence || '', `${code} ${q.id} 证据`);
      assert.strictEqual(b.owner || '', a.owner || '', `${code} ${q.id} 负责人`);
      assert.strictEqual(b.due || '', a.due || '', `${code} ${q.id} 计划完成`);
    }
  }
  L10N.init('zh-CN');

  // 6. 改动过的文件：用户插入一列、删掉差距清单页后，仍按表头和表名读对（德语导出、日语界面导入）
  {
    L10N.init('de');
    const { wb2: t1 } = await roundTrip(Workbook.build(ExcelJS, B, A, Score, { t: I18N.t }));
    t1.worksheets[0].spliceColumns(12, 0, ['X']);
    t1.removeWorksheet(t1.worksheets[2].id);
    const { wb2: t2 } = await roundTrip(t1);
    L10N.init('ja');
    const pt = Workbook.parse(t2, B, Score, { t: I18N.t, dicts: I18N.dictionaries() });
    assert.deepStrictEqual(pt.missingCols, [], '插列后应仍能找到证据、负责人和计划完成列');
    assert.deepStrictEqual(pt.meta, A.meta, '删掉一页后评估信息仍应读出');
    for (const q of B.requirements) {
      const a = items[q.id] || {}, b = pt.items[q.id] || {};
      assert.strictEqual(b.status || '', a.status || '', `插列后 ${q.id} 状态`);
      assert.strictEqual(b.evidence || '', a.evidence || '', `插列后 ${q.id} 证据`);
      assert.strictEqual(b.owner || '', a.owner || '', `插列后 ${q.id} 负责人`);
    }
    L10N.init('zh-CN');
  }

  // 7. State：多语言搜索、清洗与排序
  {
    const byId = Object.create(null), order = Object.create(null), secMap = Object.create(null);
    B.requirements.forEach((q, i) => { byId[q.id] = q; order[q.id] = i; });
    B.sections.forEach((s) => { secMap[s.id] = s; });

    L10N.init('en');
    const enHits = State.filterRequirements(B.requirements, items, 3, { q: 'credential', inTarget: false }, Score, { t: I18N.t, sections: secMap });
    assert.ok(enHits.length > 0, '英文模式下搜索 credential 应能命中译文');
    const idHits = State.filterRequirements(B.requirements, items, 3, { q: 'v4.2.1', inTarget: false }, Score, { t: I18N.t, sections: secMap });
    assert.strictEqual(idHits.length, 1);
    assert.strictEqual(idHits[0].id, 'V4.2.1');
    const ownerHits = State.filterRequirements(B.requirements, items, 3, { q: '张三', inTarget: false }, Score, { t: I18N.t, sections: secMap });
    assert.ok(ownerHits.length > 0, '搜索应能命中已填写的负责人');

    L10N.init('ja');
    const jaHits = State.filterRequirements(B.requirements, items, 3, { q: '認証', inTarget: false }, Score, { t: I18N.t, sections: secMap });
    assert.ok(jaHits.length > 0, '日文模式下搜索 認証 应能命中译文');
    L10N.init('zh-CN');

    const raw = JSON.parse('{"items":{"V1.1.1":{"status":"已满足","evidence":"  ok  ","owner":"' + 'x'.repeat(100) + '"},"V99.9.9":{"status":"met"},"__proto__":{"status":"met"},"V1.1.2":{"status":"bogus"}},"target":2}');
    const cleaned = State.fromObject(raw, byId, Score, I18N.t);
    assert.strictEqual(cleaned.items['V1.1.1'].status, 'met');
    assert.strictEqual(cleaned.items['V1.1.1'].evidence, 'ok');
    assert.strictEqual(cleaned.items['V1.1.1'].owner.length, 80);
    assert.ok(cleaned.unknown.includes('V99.9.9'));
    assert.ok(cleaned.unknown.includes('__proto__'));
    assert.deepStrictEqual(cleaned.bad, ['V1.1.2']);
    assert.throws(() => State.fromObject({ items: [] }, byId, Score, I18N.t));

    const gaps = State.sortGaps(B.requirements, items, 2, order, Score);
    for (let i = 1; i < gaps.length; i++) {
      assert.ok(gaps[i - 1].level <= gaps[i].level, '差距清单应按等级升序排列');
    }
  }

  // 8. Charts：纯 SVG 输出无 NaN / undefined（涵盖长词语言与对比模式）
  {
    const chReq = Score.groupBy(B.requirements, 'chapter');
    const cpReq = Score.groupBy(B.requirements, 'component');
    for (const code of ['en', 'zh-CN', 'de']) {
      L10N.init(code);
      const chAxes = B.chapters.map((c) => {
        const st = Score.stats(chReq[c.id], items, 2);
        return { code: c.id, label: I18N.t(c.name), value: st.rate, compare: 0.5, st, tip: c.id };
      });
      const cpRows = B.components.map((c) => {
        const st = Score.stats(cpReq[c.name] || [], items, 2);
        return { label: I18N.t(c.name), unmet: st.unmet, partial: st.partial, none: st.none, total: st.gap };
      });
      const mRows = chAxes.map((a) => ({ code: a.code, name: a.label, achieved: a.st.achieved, maxLevel: a.st.maxLevel, gap: a.st.gap, rate: a.st.rate, compare: 0.5, tip: a.tip }));
      const mRowsNa = chAxes.map((a) => ({ code: a.code, name: a.label, achieved: null, maxLevel: a.st.maxLevel, gap: 0, rate: null, compare: null, tip: a.tip }));
      for (const built of [
        Charts.radar({ axes: chAxes, compare: true, compareLabel: 'prev' }, Charts.LIGHT),
        Charts.maturity({ rows: mRows, target: 2, compare: true }, Charts.LIGHT),
        Charts.maturity({ rows: mRowsNa, target: 3, compare: false }, Charts.LIGHT),
        Charts.gapBars({ rows: cpRows }, Charts.LIGHT),
        Charts.gapBars({ rows: [] }, Charts.LIGHT)
      ]) {
        const out = Charts.exportSvg(built, { eyebrow: 'T', title: 'H', subtitle: 'S', footer: 'F' });
        assert.ok(out.startsWith('<svg ') && out.endsWith('</svg>'), `${code} SVG 应完整闭合`);
        assert.ok(!/\bNaN\b|\bundefined\b/.test(out), `${code} SVG 不应含 NaN 或 undefined`);
      }
    }
    L10N.init('zh-CN');
  }

  // 9. CSP 合规检查：部署的 HTML 不允许内联 <script> 或内联 on*= 事件处理
  {
    const htmlFiles = [
      path.join(ROOT, 'index.html'),
      path.join(ROOT, 'architecture.html'),
      path.join(ROOT, '..', '01-standard', 'diagrams', 'index.html')
    ];
    for (const f of htmlFiles) {
      const content = fs.readFileSync(f, 'utf8');
      for (const m of content.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        assert.ok(/\bsrc\s*=/i.test(m[1]) && m[2].trim() === '', `${path.basename(f)} 含内联 <script>，违反严格 CSP script-src 'self'`);
      }
      assert.ok(!/\son[a-z]+\s*=/i.test(content), `${path.basename(f)} 含内联事件属性 on*=，违反严格 CSP`);
    }
  }

  // 10. 派生产物一致性：data/baseline.js 与 baseline.json、data/i18n.*.js 与 i18n/*.json 必须同步
  {
    const bSandbox = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data/baseline.js'), 'utf8'), bSandbox);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(bSandbox.window.BASELINE)), B, 'data/baseline.js 与 data/baseline.json 不一致，请重新运行 build_data.py');

    for (const { code } of present) {
      const jsonDict = JSON.parse(fs.readFileSync(path.join(DIR, code + '.json'), 'utf8'));
      let registered = null;
      const dSandbox = { I18N: { register(c, d) { assert.strictEqual(c, code); registered = JSON.parse(JSON.stringify(d)); } } };
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, `data/i18n.${code}.js`), 'utf8'), dSandbox);
      assert.deepStrictEqual(registered, jsonDict, `data/i18n.${code}.js 与 i18n/${code}.json 不一致，请运行 npm run build:i18n`);
    }
  }

  // 11. 站点组装一致性：build_site 产出完整且排除 README 专用大图与非运行时文件
  {
    const tmpSite = fs.mkdtempSync(path.join(os.tmpdir(), 'assessor-site-'));
    try {
      buildSite(tmpSite);
      for (const rel of [
        'index.html', 'architecture.html', '_headers',
        'assets/app.js', 'assets/icons.js', 'assets/motion.js', 'assets/state.js', 'assets/architecture-redirect.js',
        'data/baseline.js', 'data/i18n.en.js', 'vendor/exceljs.min.js',
        'offline/baseline-assessment.xlsx',
        '01-standard/diagrams/index.html', '01-standard/diagrams/gallery.js',
        'examples/demo-assessment.json'
      ]) {
        assert.ok(fs.existsSync(path.join(tmpSite, rel)), `build_site 缺少文件：${rel}`);
      }
      for (const rel of [
        'data/baseline.json',
        'assets/brand/readme-hero.en.png',
        'assets/brand/readme-hero.html',
        'assets/brand/teloa-security-master.png'
      ]) {
        assert.ok(!fs.existsSync(path.join(tmpSite, rel)), `build_site 不应打包非站点文件：${rel}`);
      }
    } finally {
      fs.rmSync(tmpSite, { recursive: true, force: true });
    }
  }

  if (process.argv[2]) { fs.writeFileSync(process.argv[2], Buffer.from(buf)); }
  console.log(`ok：${B.requirements.length} 条往返一致（中文与 ${present.length} 种其他语言）；目标 L2 满足率 ${Math.round(all.rate * 100)}%，达成 ${Score.levelName(all.achieved)}，差距 ${all.gap} 条`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
