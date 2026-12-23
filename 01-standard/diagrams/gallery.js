/* Architecture gallery language switcher (external script for strict CSP compliance and file:// support). */
(function () {
  'use strict';

  var text = {
    'zh-CN': [
      '智能体安全基线架构图',
      '技术栈分层',
      '平台参考架构',
      '语言',
      '下载 PNG',
      '可编辑 SVG',
      '逻辑结构（Mermaid）',
      '基线正文',
      '两张图沿用统一布局；深蓝标出主要安全控制，橙色斜线表示按不可信处理。'
    ],
    'en': [
      'Agent Security Baseline Architecture',
      'Technology stack',
      'Platform reference architecture',
      'Language',
      'Download PNG',
      'Editable SVG',
      'Logical structure (Mermaid)',
      'Read the baseline',
      'Both figures share one layout. Dark blue marks the main security controls; orange hatching means treat as untrusted.'
    ],
    'ja': [
      'エージェント安全基線アーキテクチャ',
      '技術スタック',
      'プラットフォーム参照アーキテクチャ',
      '言語',
      'PNG をダウンロード',
      '編集可能な SVG',
      '論理構造（Mermaid）',
      '基線本文',
      'すべての言語で同じレイアウトを使用。濃い青は主要な安全制御、オレンジの斜線は信頼せず扱う部分を示す。'
    ],
    'ko': [
      '에이전트 보안 기준 아키텍처',
      '기술 스택',
      '플랫폼 참조 아키텍처',
      '언어',
      'PNG 다운로드',
      '편집 가능한 SVG',
      '논리 구조 (Mermaid)',
      '기준 본문',
      '모든 언어에 동일한 레이아웃을 사용합니다. 진한 파란색은 주요 보안 제어, 주황색 사선은 신뢰하지 않는 부분을 나타냅니다.'
    ],
    'de': [
      'Architektur der Agent-Sicherheitsbaseline',
      'Technologiestack',
      'Plattform-Referenzarchitektur',
      'Sprache',
      'PNG herunterladen',
      'Bearbeitbare SVG',
      'Logische Struktur (Mermaid)',
      'Baseline lesen',
      'Alle Sprachen nutzen dasselbe Layout. Dunkelblau markiert zentrale Sicherheitskontrollen; orange Schraffuren kennzeichnen nicht vertrauenswürdige Bereiche.'
    ],
    'fr': [
      'Architecture de la baseline de sécurité des agents',
      'Pile technologique',
      'Architecture de référence',
      'Langue',
      'Télécharger le PNG',
      'SVG modifiable',
      'Structure logique (Mermaid)',
      'Lire la baseline',
      'Toutes les langues partagent la même disposition. Le bleu foncé indique les contrôles principaux ; les hachures orange signalent les parties non fiables.'
    ],
    'es': [
      'Arquitectura de la línea base de seguridad de agentes',
      'Pila tecnológica',
      'Arquitectura de referencia',
      'Idioma',
      'Descargar PNG',
      'SVG editable',
      'Estructura lógica (Mermaid)',
      'Leer la línea base',
      'Todos los idiomas comparten la misma disposición. El azul oscuro indica los controles principales; el rayado naranja señala las partes no fiables.'
    ]
  };

  var selector = document.getElementById('language');
  if (!selector) return;

  function render(lang) {
    if (!Object.prototype.hasOwnProperty.call(text, lang)) lang = 'en';
    var t = text[lang];
    document.documentElement.lang = lang;
    document.title = t[0];
    document.getElementById('title').textContent = t[0];
    document.getElementById('language-label').textContent = t[3];
    document.getElementById('intro').textContent = t[8];
    document.getElementById('stack-heading').textContent = '4.1 ' + t[1];
    document.getElementById('reference-heading').textContent = '4.2 ' + t[2];
    selector.value = lang;
    document.querySelectorAll('figure').forEach(function (figure, i) {
      var base = lang + '/' + figure.dataset.name;
      var image = figure.querySelector('img');
      image.src = base + '.png';
      image.alt = t[i + 1];
      figure.querySelectorAll('a').forEach(function (link, index) {
        link.href = base + '.' + link.dataset.format;
        link.textContent = t[index + 4];
      });
    });
    var baseline = document.getElementById('baseline');
    baseline.textContent = t[7];
    baseline.href = 'https://github.com/teloa-ai/agent-baseline-assessor/blob/main/01-standard/' + lang + '/baseline-v1.0.md';
  }

  render(new URLSearchParams(location.search).get('lang') || 'en');
  selector.addEventListener('change', function () {
    render(selector.value);
    try {
      var url = new URL(location.href);
      url.searchParams.set('lang', selector.value);
      history.replaceState(null, '', url);
    } catch (e) { /* file:// in some browsers disallows replaceState */ }
  });
})();
