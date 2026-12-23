/* Teloa V5 Tactile Micro-Motion & Zero-Drift HeroUI Custom Select Engine
   Zero external dependencies · Strict CSP safe · Accessible combobox/listbox semantics
   1. Smooth sliding active indicator pill (.hui-tab-glide) for .tabs and .seg
   2. Global zero-drift HeroUI custom select portal (#huiSelectPortal)
   3. Subtle pointer-follow radial specular sheen (--hx, --hy) on interactive cards
   4. Tactile spring ripple feedback on primary CTA buttons */
(function () {
  'use strict';

  var prefersReduced = function () {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  };

  /* ── 1. Sliding Pill Indicator for .tabs and .seg ── */
  function syncGlide(bar, activeSel, scrollIntoView) {
    if (!bar) return;
    var active = bar.querySelector(activeSel);
    var glide = null;
    for (var i = 0; i < bar.children.length; i++) {
      if (bar.children[i].classList && bar.children[i].classList.contains('hui-tab-glide')) {
        glide = bar.children[i];
        break;
      }
    }
    if (!active) {
      if (glide) glide.style.opacity = '0';
      return;
    }
    var w = active.offsetWidth;
    if (!w) return;
    var isNew = !glide;
    if (isNew) {
      glide = document.createElement('span');
      glide.className = 'hui-tab-glide';
      glide.setAttribute('aria-hidden', 'true');
      bar.insertBefore(glide, bar.firstChild);
    }
    var x = active.offsetLeft;
    if (isNew || !bar.classList.contains('hui-glide-on')) {
      glide.style.transition = 'none';
      glide.style.width = w + 'px';
      glide.style.transform = 'translateX(' + x + 'px)';
      glide.style.opacity = '1';
      bar.classList.add('hui-glide-on');
      void glide.offsetWidth;
      glide.style.transition = '';
    } else {
      glide.style.width = w + 'px';
      glide.style.transform = 'translateX(' + x + 'px)';
      glide.style.opacity = '1';
    }
    if (scrollIntoView && bar.scrollWidth > bar.clientWidth && active.scrollIntoView) {
      try { active.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch (e) {}
    }
  }

  function syncAllGlides(scrollTabs) {
    var navs = document.querySelectorAll('.tabs');
    for (var i = 0; i < navs.length; i++) syncGlide(navs[i], 'a[aria-current="page"]', !!scrollTabs);
    var segs = document.querySelectorAll('.seg');
    for (var j = 0; j < segs.length; j++) syncGlide(segs[j], 'button[aria-pressed="true"]', false);
  }

  var glideRaf = 0;
  function scheduleGlideSync(scrollTabs) {
    if (glideRaf) return;
    glideRaf = requestAnimationFrame(function () {
      glideRaf = 0;
      syncAllGlides(scrollTabs);
    });
  }

  /* ── 2. Subtle Pointer-Follow Specular Sheen on Interactive Cards ── */
  var SHEEN_SEL = '.cell, .ov, .kpi, .security-stickers figure';
  var sheenRaf = 0, pendingCard = null, pendingX = 0, pendingY = 0;
  document.addEventListener('pointermove', function (e) {
    if (prefersReduced()) return;
    var card = e.target && e.target.closest ? e.target.closest(SHEEN_SEL) : null;
    if (!card) return;
    pendingCard = card;
    pendingX = e.clientX;
    pendingY = e.clientY;
    if (!sheenRaf) {
      sheenRaf = requestAnimationFrame(function () {
        sheenRaf = 0;
        var target = pendingCard;
        pendingCard = null;
        if (!target || !target.isConnected) return;
        var r = target.getBoundingClientRect();
        target.style.setProperty('--hx', (pendingX - r.left) + 'px');
        target.style.setProperty('--hy', (pendingY - r.top) + 'px');
      });
    }
  }, { passive: true });

  /* ── 3. Tactile Ripple on Primary CTA Buttons ── */
  document.addEventListener('pointerdown', function (e) {
    if (prefersReduced() || e.button !== 0) return;
    var btn = e.target && e.target.closest ? e.target.closest('.btn.primary:not(:disabled)') : null;
    if (!btn) return;
    var r = btn.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 0.65;
    var rip = document.createElement('span');
    rip.className = 'hui-ripple';
    rip.style.width = size + 'px';
    rip.style.height = size + 'px';
    rip.style.left = (e.clientX - r.left - size / 2) + 'px';
    rip.style.top = (e.clientY - r.top - size / 2) + 'px';
    btn.appendChild(rip);
    setTimeout(function () { if (rip.parentNode) rip.parentNode.removeChild(rip); }, 520);
  }, { passive: true });

  /* ── 4. Zero-Drift HeroUI Custom Select Portal ── */
  var CHEV_SVG = '<svg class="hui-sel-chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  var CHECK_SVG = '<svg class="hui-sel-chk" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5 9.5 17 19 7.5"/></svg>';
  var portalEl = null;
  var activeState = null;
  var selUid = 0;
  var selObservers = [];

  function pruneObservers() {
    for (var i = selObservers.length - 1; i >= 0; i--) {
      if (!selObservers[i].sel.isConnected) {
        try { selObservers[i].obs.disconnect(); } catch (e) {}
        selObservers.splice(i, 1);
      }
    }
  }

  function ensurePortal() {
    if (portalEl && document.body.contains(portalEl)) return portalEl;
    portalEl = document.createElement('div');
    portalEl.id = 'huiSelectPortal';
    portalEl.className = 'hui-sel-portal';
    portalEl.setAttribute('role', 'listbox');
    portalEl.hidden = true;
    portalEl.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    portalEl.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    portalEl.addEventListener('click', function (e) { e.stopPropagation(); });
    document.body.appendChild(portalEl);
    return portalEl;
  }

  function closePortal(restoreFocus) {
    if (!activeState) return;
    var st = activeState;
    activeState = null;
    st.btn.setAttribute('aria-expanded', 'false');
    st.btn.removeAttribute('aria-activedescendant');
    st.wrap.classList.remove('open');
    if (portalEl) {
      portalEl.classList.remove('open');
      portalEl.hidden = true;
      portalEl.innerHTML = '';
    }
    if (restoreFocus && st.btn && document.body.contains(st.btn)) {
      try { st.btn.focus(); } catch (err) {}
    }
  }

  function getSelectedLabel(sel) {
    if (sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]) {
      return sel.options[sel.selectedIndex].textContent || '';
    }
    return sel.options[0] ? (sel.options[0].textContent || '') : '';
  }

  function syncTrigger(sel, wrap, btn, lbl, srField) {
    lbl.textContent = getSelectedLabel(sel);
    btn.disabled = !!sel.disabled;
    wrap.classList.toggle('is-disabled', !!sel.disabled);
    var fieldLabel = '';
    if (sel.id) {
      var extLabel = document.querySelector('label[for="' + (window.CSS && CSS.escape ? CSS.escape(sel.id) : sel.id) + '"]');
      if (extLabel) {
        if (!extLabel.id) extLabel.id = 'hui-extlbl-' + (++selUid);
        btn.setAttribute('aria-labelledby', extLabel.id + ' ' + lbl.id);
        return;
      }
    }
    fieldLabel = sel.getAttribute('aria-label') || '';
    if (fieldLabel && srField) {
      srField.textContent = fieldLabel;
      btn.setAttribute('aria-labelledby', srField.id + ' ' + lbl.id);
    } else {
      btn.removeAttribute('aria-labelledby');
    }
  }

  function commitSelect(sel, idx, wrap, btn, lbl, srField) {
    if (idx < 0 || idx >= sel.options.length) return;
    var opt = sel.options[idx];
    if (!opt || opt.disabled) return;
    var changed = sel.selectedIndex !== idx;
    sel.selectedIndex = idx;
    syncTrigger(sel, wrap, btn, lbl, srField);
    closePortal(true);
    if (changed) {
      try {
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (err) {}
    }
  }

  function nextEnabledIdx(list, start, step) {
    if (!list.length) return -1;
    var n = list.length;
    var idx = ((start % n) + n) % n;
    for (var k = 0; k < n; k++) {
      if (!list[idx].disabled) return idx;
      idx = ((idx + step) % n + n) % n;
    }
    return -1;
  }

  function setActiveOption(idx, step) {
    if (!activeState || !activeState.optEls.length) return;
    var list = activeState.optEls;
    var target = nextEnabledIdx(list, idx, step || 1);
    if (target < 0) return;
    activeState.focusIdx = target;
    for (var i = 0; i < list.length; i++) list[i].classList.toggle('is-focus', i === target);
    activeState.btn.setAttribute('aria-activedescendant', list[target].id);
    try {
      if (portalEl) {
        var opt = list[target];
        if (opt.offsetTop < portalEl.scrollTop) portalEl.scrollTop = opt.offsetTop;
        else if (opt.offsetTop + opt.offsetHeight > portalEl.scrollTop + portalEl.clientHeight) {
          portalEl.scrollTop = opt.offsetTop + opt.offsetHeight - portalEl.clientHeight;
        }
      }
    } catch (err) {}
  }

  function positionPortal(btn, portal) {
    var rect = btn.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight, pad = 12;
    portal.style.visibility = 'hidden';
    portal.style.maxHeight = '300px';
    portal.style.minWidth = Math.min(Math.max(rect.width, 140), vw - pad * 2) + 'px';
    portal.style.maxWidth = Math.min(Math.max(rect.width, 320), vw - pad * 2) + 'px';
    portal.style.width = '';
    portal.style.left = '0px';
    portal.style.top = '0px';
    portal.hidden = false;

    var naturalW = Math.min(Math.max(portal.offsetWidth, rect.width), vw - pad * 2);
    var naturalH = portal.scrollHeight;
    portal.style.width = naturalW + 'px';

    var left = rect.left;
    if (left + naturalW > vw - pad) left = vw - naturalW - pad;
    if (left < pad) left = pad;

    var spaceBelow = vh - rect.bottom - pad;
    var spaceAbove = rect.top - pad;
    var placeTop = spaceBelow < Math.min(naturalH, 240) + 8 && spaceAbove > spaceBelow;
    var maxH, top;
    if (placeTop) {
      maxH = Math.min(300, Math.max(96, spaceAbove - 6));
      top = Math.max(pad, rect.top - Math.min(naturalH, maxH) - 6);
      portal.setAttribute('data-placement', 'top');
    } else {
      maxH = Math.min(300, Math.max(96, spaceBelow - 6));
      top = rect.bottom + 6;
      portal.setAttribute('data-placement', 'bottom');
    }
    portal.style.left = Math.round(left) + 'px';
    portal.style.top = Math.round(top) + 'px';
    portal.style.maxHeight = Math.round(maxH) + 'px';
    portal.style.visibility = '';
  }

  function openPortal(sel, wrap, btn, lbl, srField) {
    if (sel.disabled) return;
    if (activeState && activeState.sel === sel) { closePortal(true); return; }
    closePortal(false);

    var portal = ensurePortal();
    portal.innerHTML = '';
    var optEls = [];
    var selectedItemIdx = 0;

    for (var i = 0; i < sel.options.length; i++) {
      (function (opt, nativeIdx) {
        var item = document.createElement('button');
        item.type = 'button';
        item.id = 'hui-opt-' + nativeIdx;
        item.className = 'hui-sel-opt';
        item.setAttribute('role', 'option');
        var isSel = nativeIdx === sel.selectedIndex;
        item.setAttribute('aria-selected', isSel ? 'true' : 'false');
        if (isSel) { item.classList.add('is-selected'); selectedItemIdx = optEls.length; }
        if (opt.disabled) { item.disabled = true; item.classList.add('is-disabled'); }
        var tx = document.createElement('span');
        tx.className = 'hui-sel-opt-tx';
        tx.textContent = opt.textContent || '';
        item.appendChild(tx);
        if (isSel) {
          var ic = document.createElement('span');
          ic.className = 'hui-sel-opt-ic';
          ic.innerHTML = CHECK_SVG;
          item.appendChild(ic);
        }
        item.addEventListener('mouseenter', function () {
          if (item.disabled) return;
          var idxInList = optEls.indexOf(item);
          if (idxInList !== -1) setActiveOption(idxInList, 1);
        });
        item.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          commitSelect(sel, nativeIdx, wrap, btn, lbl, srField);
        });
        item._nativeIdx = nativeIdx;
        optEls.push(item);
        portal.appendChild(item);
      })(sel.options[i], i);
    }

    if (!optEls.length) return;
    positionPortal(btn, portal);
    btn.setAttribute('aria-expanded', 'true');
    wrap.classList.add('open');
    activeState = { sel: sel, wrap: wrap, btn: btn, lbl: lbl, srField: srField, optEls: optEls, focusIdx: selectedItemIdx };
    setActiveOption(selectedItemIdx, 1);
    requestAnimationFrame(function () {
      if (portalEl && activeState) portalEl.classList.add('open');
    });
  }

  function enhanceSelect(sel) {
    if (!sel || sel.tagName !== 'SELECT') return;
    if (sel.getAttribute('data-hui-select-bound') === '1') return;
    if (sel.multiple || (sel.size && sel.size > 1) || sel.hasAttribute('data-native-select')) return;
    if (!sel.parentNode) return;

    sel.setAttribute('data-hui-select-bound', '1');
    var uid = ++selUid;
    var isLang = sel.id === 'langSel';
    var wrap = document.createElement('span');
    wrap.className = 'hui-sel-wrap' + (isLang ? ' hui-sel-sm' : '');

    var srField = document.createElement('span');
    srField.id = 'hui-sr-' + uid;
    srField.className = 'sr';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hui-sel-btn';
    btn.setAttribute('role', 'combobox');
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-controls', 'huiSelectPortal');
    btn.setAttribute('aria-expanded', 'false');

    if (isLang && window.Icons) {
      btn.insertAdjacentHTML('beforeend', window.Icons.svg('globe', 'hui-sel-lead'));
    }

    var lbl = document.createElement('span');
    lbl.id = 'hui-lbl-' + uid;
    lbl.className = 'hui-sel-lbl';
    btn.appendChild(lbl);
    btn.insertAdjacentHTML('beforeend', CHEV_SVG);

    sel.parentNode.insertBefore(wrap, sel);
    sel.classList.add('hui-sel-native');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');
    wrap.appendChild(sel);
    wrap.appendChild(srField);
    wrap.appendChild(btn);

    syncTrigger(sel, wrap, btn, lbl, srField);

    btn.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
    btn.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      openPortal(sel, wrap, btn, lbl, srField);
    });
    if (sel.id) {
      var extLbl = document.querySelector('label[for="' + (window.CSS && CSS.escape ? CSS.escape(sel.id) : sel.id) + '"]');
      if (extLbl) {
        extLbl.addEventListener('click', function (e) {
          e.preventDefault();
          btn.focus();
          openPortal(sel, wrap, btn, lbl, srField);
        });
      }
    }

    var typeBuf = '', typeTimer = null;
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!activeState || activeState.sel !== sel) openPortal(sel, wrap, btn, lbl, srField);
        else if (e.key === 'ArrowDown') setActiveOption(activeState.focusIdx + 1, 1);
        else if (e.key === 'ArrowUp') setActiveOption(activeState.focusIdx - 1, -1);
        else {
          var cur = activeState.optEls[activeState.focusIdx];
          if (cur) commitSelect(sel, cur._nativeIdx, wrap, btn, lbl, srField);
        }
      } else if (e.key === 'Escape' && activeState && activeState.sel === sel) {
        e.preventDefault();
        e.stopPropagation();
        closePortal(true);
      } else if (e.key === 'Home' && activeState && activeState.sel === sel) {
        e.preventDefault();
        setActiveOption(0, 1);
      } else if (e.key === 'End' && activeState && activeState.sel === sel) {
        e.preventDefault();
        setActiveOption(activeState.optEls.length - 1, -1);
      } else if (e.key === 'Tab' && activeState && activeState.sel === sel) {
        closePortal(false);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        typeBuf += e.key.toLowerCase();
        clearTimeout(typeTimer);
        typeTimer = setTimeout(function () { typeBuf = ''; }, 500);
        for (var i = 0; i < sel.options.length; i++) {
          var o = sel.options[i];
          if (!o.disabled && (o.textContent || '').trim().toLowerCase().indexOf(typeBuf) === 0) {
            if (activeState && activeState.sel === sel) setActiveOption(i, 1);
            else commitSelect(sel, i, wrap, btn, lbl, srField);
            break;
          }
        }
      }
    });

    sel.addEventListener('change', function () { syncTrigger(sel, wrap, btn, lbl, srField); });

    try {
      var valDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      if (valDesc && valDesc.get && valDesc.set) {
        Object.defineProperty(sel, 'value', {
          configurable: true,
          get: function () { return valDesc.get.call(this); },
          set: function (v) { valDesc.set.call(this, v); syncTrigger(sel, wrap, btn, lbl, srField); }
        });
      }
      var idxDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
      if (idxDesc && idxDesc.get && idxDesc.set) {
        Object.defineProperty(sel, 'selectedIndex', {
          configurable: true,
          get: function () { return idxDesc.get.call(this); },
          set: function (v) { idxDesc.set.call(this, v); syncTrigger(sel, wrap, btn, lbl, srField); }
        });
      }
    } catch (e) {}

    var selObs = new MutationObserver(function () { syncTrigger(sel, wrap, btn, lbl, srField); });
    selObs.observe(sel, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'selected', 'aria-label'] });
    selObservers.push({ sel: sel, obs: selObs });
  }

  function enhanceAllSelects(root) {
    pruneObservers();
    var scope = root && root.querySelectorAll ? root : document;
    var list = scope.querySelectorAll('select:not([data-hui-select-bound="1"])');
    for (var i = 0; i < list.length; i++) enhanceSelect(list[i]);
    if (activeState && (!document.body.contains(activeState.sel) || !document.body.contains(activeState.btn) || !activeState.btn.offsetParent)) {
      closePortal(false);
    }
  }

  function onOutsidePress(e) {
    if (!activeState) return;
    if (portalEl && portalEl.contains(e.target)) return;
    if (activeState.wrap && activeState.wrap.contains(e.target)) return;
    closePortal(false);
  }
  if (window.PointerEvent) document.addEventListener('pointerdown', onOutsidePress, true);
  else document.addEventListener('mousedown', onOutsidePress, true);

  document.addEventListener('keydown', function (e) {
    if (!activeState) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePortal(true); }
  }, true);

  window.addEventListener('hashchange', function () {
    if (activeState) closePortal(false);
  });

  window.addEventListener('resize', function () {
    if (activeState) closePortal(false);
    scheduleGlideSync(false);
  }, { passive: true });

  document.addEventListener('scroll', function (e) {
    if (!activeState) return;
    if (portalEl && (e.target === portalEl || portalEl.contains(e.target))) return;
    closePortal(false);
  }, true);

  function syncAll() {
    enhanceAllSelects(document);
    scheduleGlideSync(true);
  }

  window.Motion = { sync: syncAll };

  var selectRaf = 0;
  function scheduleSelectEnhance() {
    if (selectRaf) return;
    selectRaf = requestAnimationFrame(function () {
      selectRaf = 0;
      enhanceAllSelects(document);
    });
  }

  function isIgnoredMutationTarget(node) {
    var el = node && node.nodeType === 1 ? node : (node && node.parentElement);
    if (!el || !el.closest) return false;
    return !!el.closest('#tip, #toast, #huiSelectPortal, .hui-ripple');
  }

  var observer = new MutationObserver(function (records) {
    var relevant = false;
    for (var i = 0; i < records.length; i++) {
      if (!isIgnoredMutationTarget(records[i].target)) { relevant = true; break; }
    }
    if (!relevant) return;
    scheduleGlideSync(false);
    scheduleSelectEnhance();
  });

  function boot() {
    syncAll();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { scheduleGlideSync(false); });
    }
    if (document.body) {
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['aria-current', 'aria-pressed']
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
