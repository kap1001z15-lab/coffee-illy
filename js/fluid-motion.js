/* Coffee Illy ERP — Apple Design Craft Fluid Motion & Spring Physics (v101.2.2) */
(function (rootScope) {
  'use strict';

  function prefersReducedMotion() {
    try {
      return typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (_) {
      return false;
    }
  }

  /**
   * WWDC Fluid Interfaces flick projection:
   * distance = (velocity / 1000) * decel / (1 - decel)
   */
  function project(velocityPxPerSec, decelerationRate) {
    const v = Number(velocityPxPerSec);
    const d = Number(decelerationRate == null ? 0.998 : decelerationRate);
    if (!Number.isFinite(v) || !Number.isFinite(d) || d <= 0 || d >= 1) return 0;
    return (v / 1000) * (d / (1 - d));
  }

  /**
   * Apple-style spring step using response (sec) and dampingRatio (1.0 = critical, ~0.8 = tactile bounce)
   */
  function springStep(state, target, opts, dtSec) {
    const o = opts || {};
    const response = Math.max(0.08, Number(o.response) || 0.34);
    const damping = Math.max(0.2, Number(o.damping) || 1.0);
    const dt = Math.min(0.033, Math.max(0.001, Number(dtSec) || 0.016));
    const omega = (2 * Math.PI) / response;
    const stiffness = omega * omega;
    const dampingCoeff = 2 * damping * omega;

    const x = Number(state.value) || 0;
    const v = Number(state.velocity) || 0;
    const force = (Number(target) - x) * stiffness;
    const nextV = (v + force * dt) / (1 + dampingCoeff * dt);
    const nextX = x + nextV * dt;
    return { value: nextX, velocity: nextV };
  }

  function animateSpring(cfg) {
    const target = Number(cfg.to) || 0;
    const precision = Number(cfg.precision) || 0.35;
    let cur = { value: Number(cfg.from) || 0, velocity: Number(cfg.velocity) || 0 };
    let rafId = 0;
    let cancelled = false;
    let lastTs = 0;

    if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
      if (typeof cfg.onUpdate === 'function') cfg.onUpdate(target, 0);
      if (typeof cfg.onComplete === 'function') cfg.onComplete();
      return { cancel: function () { cancelled = true; }, getState: function () { return { value: target, velocity: 0 }; } };
    }

    function tick(ts) {
      if (cancelled) return;
      const dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
      lastTs = ts;
      cur = springStep(cur, target, cfg, dt);
      const done = Math.abs(target - cur.value) < precision && Math.abs(cur.velocity) < precision * 8;
      if (done) {
        cur = { value: target, velocity: 0 };
        if (typeof cfg.onUpdate === 'function') cfg.onUpdate(target, 0);
        if (typeof cfg.onComplete === 'function') cfg.onComplete();
        return;
      }
      if (typeof cfg.onUpdate === 'function') cfg.onUpdate(cur.value, cur.velocity);
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);

    return {
      cancel: function () {
        cancelled = true;
        if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      },
      getState: function () { return { value: cur.value, velocity: cur.velocity }; }
    };
  }

  function createVelocityTracker() {
    const samples = [];
    return {
      add: function (pos, ts) {
        const now = Number(ts || Date.now());
        samples.push({ pos: Number(pos) || 0, ts: now });
        while (samples.length > 2 && now - samples[0].ts > 110) {
          samples.shift();
        }
      },
      getVelocity: function () {
        if (samples.length < 2) return 0;
        const first = samples[0];
        const last = samples[samples.length - 1];
        const dtMs = last.ts - first.ts;
        if (dtMs <= 2) return 0;
        return ((last.pos - first.pos) / dtMs) * 1000;
      }
    };
  }

  function isInteractiveTarget(el) {
    return !!(el && typeof el.closest === 'function' && el.closest('input,select,textarea,button,a,[contenteditable="true"]'));
  }

  function bindFluidSheet(bgEl, cardEl, opts) {
    if (!bgEl || !cardEl || cardEl.dataset.fluidSheetBound === '1') return;
    cardEl.dataset.fluidSheetBound = '1';
    const o = opts || {};
    let activeSpring = null;
    let dragging = false;
    let dragActivated = false;
    let inTopHandle = false;
    let pointerId = null;
    let startY = 0;
    let grabOffset = 0;
    let curY = 0;
    let tracker = null;

    function applyOffset(y) {
      curY = y;
      cardEl.style.transform = y === 0 ? '' : `translate3d(0, ${y.toFixed(1)}px, 0)`;
      const h = Math.max(260, cardEl.offsetHeight || 400);
      const progress = Math.max(0, Math.min(1, y / h));
      bgEl.style.background = y > 0 ? `rgba(12, 10, 9, ${(0.45 * (1 - progress * 0.85)).toFixed(3)})` : '';
    }

    function resetStyles() {
      cardEl.style.transform = '';
      cardEl.style.transition = '';
      bgEl.style.background = '';
      curY = 0;
    }

    cardEl.addEventListener('pointerdown', function (e) {
      if (!bgEl.classList.contains('open')) return;
      if (typeof o.canDismiss === 'function' && !o.canDismiss()) return;
      if (e.button && e.button !== 0) return;
      if (isInteractiveTarget(e.target)) return;

      const bodyEl = cardEl.querySelector('#modal-body');
      const rect = cardEl.getBoundingClientRect();
      inTopHandle = (e.clientY - rect.top) <= 56;
      if (!inTopHandle && bodyEl && bodyEl.scrollTop > 2) return;

      if (activeSpring) { activeSpring.cancel(); activeSpring = null; }
      dragging = true;
      dragActivated = inTopHandle;
      pointerId = e.pointerId;
      startY = e.clientY;
      grabOffset = curY;
      tracker = createVelocityTracker();
      tracker.add(e.clientY, e.timeStamp);
      if (dragActivated) {
        cardEl.style.transition = 'none';
        try { cardEl.setPointerCapture(pointerId); } catch (_) {}
      }
    });

    cardEl.addEventListener('pointermove', function (e) {
      if (!dragging || e.pointerId !== pointerId) return;
      const rawDy = (e.clientY - startY) + grabOffset;
      if (!dragActivated) {
        if (rawDy < -6) {
          dragging = false;
          return;
        }
        const bodyEl = cardEl.querySelector('#modal-body');
        if (rawDy > 8 && (!bodyEl || bodyEl.scrollTop <= 2)) {
          dragActivated = true;
          cardEl.style.transition = 'none';
          try { cardEl.setPointerCapture(pointerId); } catch (_) {}
        } else {
          return;
        }
      }
      const dy = rawDy >= 0 ? rawDy : -Math.pow(-rawDy, 0.72) * 0.45;
      tracker.add(e.clientY, e.timeStamp);
      applyOffset(dy);
    });

    function finishDrag(e) {
      if (!dragging || (e && e.pointerId !== pointerId)) return;
      dragging = false;
      if (!dragActivated) return;
      dragActivated = false;
      try { cardEl.releasePointerCapture(pointerId); } catch (_) {}
      const vy = tracker ? tracker.getVelocity() : 0;
      const projected = curY + project(vy, 0.998);
      const threshold = Math.min(185, Math.max(95, (cardEl.offsetHeight || 400) * 0.36));

      if (curY > 18 && (projected > threshold || vy > 720)) {
        const exitY = Math.max(420, (cardEl.offsetHeight || 420) + 60);
        activeSpring = animateSpring({
          from: curY,
          to: exitY,
          velocity: Math.max(300, vy),
          response: 0.28,
          damping: 1.0,
          onUpdate: applyOffset,
          onComplete: function () {
            activeSpring = null;
            resetStyles();
            if (typeof o.onDismiss === 'function') o.onDismiss();
          }
        });
      } else {
        activeSpring = animateSpring({
          from: curY,
          to: 0,
          velocity: vy,
          response: 0.32,
          damping: 0.86,
          onUpdate: applyOffset,
          onComplete: function () {
            activeSpring = null;
            resetStyles();
          }
        });
      }
    }

    cardEl.addEventListener('pointerup', finishDrag);
    cardEl.addEventListener('pointercancel', finishDrag);
  }

  function bindFluidDrawer(drawerEl, bgEl, opts) {
    if (!drawerEl || !bgEl || drawerEl.dataset.fluidDrawerBound === '1') return;
    drawerEl.dataset.fluidDrawerBound = '1';
    const o = opts || {};
    let activeSpring = null;
    let dragging = false;
    let edgeOpening = false;
    let hasMoved = false;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let curX = 0;
    let tracker = null;

    function isOffCanvasDrawer() {
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try {
          return window.getComputedStyle(drawerEl).position === 'fixed';
        } catch (_) {}
      }
      return true;
    }

    function getWidth() {
      return Math.max(240, drawerEl.offsetWidth || 280);
    }

    function applyX(x) {
      const w = getWidth();
      const clamped = x > 0 ? Math.pow(x, 0.65) * 0.35 : Math.max(-w, x);
      curX = clamped;
      drawerEl.style.transform = `translate3d(${clamped.toFixed(1)}px, 0, 0)`;
      const openRatio = Math.max(0, Math.min(1, 1 + clamped / w));
      bgEl.style.opacity = String(openRatio.toFixed(3));
    }

    function clearInline() {
      drawerEl.style.transform = '';
      drawerEl.style.transition = '';
      bgEl.style.opacity = '';
      curX = 0;
    }

    drawerEl.addEventListener('pointerdown', function (e) {
      if (!isOffCanvasDrawer()) return;
      if (!drawerEl.classList.contains('open')) return;
      if (e.button && e.button !== 0) return;
      if (isInteractiveTarget(e.target) && !e.target.closest('.admin-nav')) return;
      if (activeSpring) { activeSpring.cancel(); activeSpring = null; }
      dragging = true;
      edgeOpening = false;
      hasMoved = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      tracker = createVelocityTracker();
      tracker.add(e.clientX, e.timeStamp);
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('pointerdown', function (e) {
        if (!isOffCanvasDrawer()) return;
        if (drawerEl.classList.contains('open')) return;
        if (e.clientX > 24 || (e.button && e.button !== 0)) return;
        const mb = document.getElementById('modal-bg');
        if (mb && mb.classList.contains('open')) return;
        if (activeSpring) { activeSpring.cancel(); activeSpring = null; }
        dragging = true;
        edgeOpening = true;
        hasMoved = false;
        pointerId = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        curX = -getWidth();
        tracker = createVelocityTracker();
        tracker.add(e.clientX, e.timeStamp);
      }, { passive: true });

      document.addEventListener('pointermove', function (e) {
        if (!dragging || e.pointerId !== pointerId) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!hasMoved) {
          if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
            dragging = false;
            edgeOpening = false;
            return;
          }
          if (edgeOpening ? (dx < 8) : (Math.abs(dx) < 8)) return;
          hasMoved = true;
          drawerEl.style.transition = 'none';
          if (edgeOpening) {
            bgEl.hidden = false;
          } else if (!drawerEl.hasPointerCapture || !drawerEl.hasPointerCapture(pointerId)) {
            try { drawerEl.setPointerCapture(pointerId); } catch (_) {}
          }
        }
        if (edgeOpening) {
          tracker.add(e.clientX, e.timeStamp);
          applyX(Math.min(0, -getWidth() + dx));
        } else {
          tracker.add(e.clientX, e.timeStamp);
          applyX(dx);
        }
      }, { passive: true });

      function endDrawerDrag(e) {
        if (!dragging || (e && e.pointerId !== pointerId)) return;
        dragging = false;
        if (!hasMoved) {
          edgeOpening = false;
          return;
        }
        hasMoved = false;
        try { drawerEl.releasePointerCapture(pointerId); } catch (_) {}
        const w = getWidth();
        const vx = tracker ? tracker.getVelocity() : 0;
        const proj = curX + project(vx, 0.998);
        const shouldOpen = edgeOpening
          ? (proj > -w * 0.6 || vx > 420)
          : (proj > -w * 0.45 && vx > -480);

        if (shouldOpen) {
          if (typeof o.onOpen === 'function') o.onOpen();
          activeSpring = animateSpring({
            from: curX,
            to: 0,
            velocity: vx,
            response: 0.30,
            damping: 0.90,
            onUpdate: applyX,
            onComplete: function () { activeSpring = null; clearInline(); }
          });
        } else {
          activeSpring = animateSpring({
            from: curX,
            to: -w,
            velocity: Math.min(-180, vx),
            response: 0.28,
            damping: 1.0,
            onUpdate: applyX,
            onComplete: function () {
              activeSpring = null;
              clearInline();
              if (typeof o.onClose === 'function') o.onClose();
            }
          });
        }
        edgeOpening = false;
      }

      document.addEventListener('pointerup', endDrawerDrag);
      document.addEventListener('pointercancel', endDrawerDrag);
    }
  }

  let _pressBound = false;
  function initFluidPress() {
    if (_pressBound || typeof document === 'undefined') return;
    _pressBound = true;
    const SEL = '.chip-btn, .btn-lg, .date-pill, .bnav button, .admin-nav button, .adv-staff-row, .toast-undo-btn';
    let pressedEl = null;

    function releasePressed() {
      if (pressedEl) {
        pressedEl.classList.remove('is-fluid-pressed');
        pressedEl = null;
      }
    }

    document.addEventListener('pointerdown', function (e) {
      if (prefersReducedMotion()) return;
      const target = e.target && typeof e.target.closest === 'function' ? e.target.closest(SEL) : null;
      if (!target || target.disabled) return;
      releasePressed();
      pressedEl = target;
      pressedEl.classList.add('is-fluid-pressed');
    }, { passive: true });

    document.addEventListener('pointerup', releasePressed, { passive: true });
    document.addEventListener('pointercancel', releasePressed, { passive: true });
  }

  let _tabSpring = null;
  let _tabPos = { x: null, w: 0 };
  function syncFluidTabbar(navEl) {
    if (!navEl || typeof document === 'undefined') return;
    const activeBtn = navEl.querySelector('button.active');
    if (!activeBtn) return;

    let pill = navEl.querySelector('.bnav-fluid-pill');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'bnav-fluid-pill';
      pill.setAttribute('aria-hidden', 'true');
      navEl.insertBefore(pill, navEl.firstChild);
    }

    const navRect = navEl.getBoundingClientRect();
    if (navRect.height > navRect.width * 1.4) {
      pill.style.display = 'none';
      return;
    }
    pill.style.display = '';
    const btnRect = activeBtn.getBoundingClientRect();
    if (!navRect.width || !btnRect.width) return;

    const targetX = btnRect.left - navRect.left + 4;
    const targetW = Math.max(36, btnRect.width - 8);
    const startX = _tabPos.x != null ? _tabPos.x : targetX;
    const startW = _tabPos.w > 0 ? _tabPos.w : targetW;

    if (_tabSpring) { _tabSpring.cancel(); _tabSpring = null; }
    if (prefersReducedMotion() || _tabPos.x == null) {
      _tabPos = { x: targetX, w: targetW };
      pill.style.width = `${targetW.toFixed(1)}px`;
      pill.style.transform = `translate3d(${targetX.toFixed(1)}px, 0, 0)`;
      return;
    }

    _tabSpring = animateSpring({
      from: startX,
      to: targetX,
      response: 0.34,
      damping: 0.88,
      onUpdate: function (x) {
        const frac = Math.abs(targetX - startX) > 1 ? Math.max(0, Math.min(1, (x - startX) / (targetX - startX))) : 1;
        const w = startW + (targetW - startW) * frac;
        _tabPos = { x, w };
        pill.style.width = `${w.toFixed(1)}px`;
        pill.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
      },
      onComplete: function () {
        _tabSpring = null;
        _tabPos = { x: targetX, w: targetW };
        pill.style.width = `${targetW.toFixed(1)}px`;
        pill.style.transform = `translate3d(${targetX.toFixed(1)}px, 0, 0)`;
      }
    });
  }

  const api = {
    prefersReducedMotion,
    project,
    springStep,
    animateSpring,
    createVelocityTracker,
    bindFluidSheet,
    bindFluidDrawer,
    initFluidPress,
    syncFluidTabbar
  };

  if (typeof window !== 'undefined') window.CoffeeFluid = api;
  if (typeof rootScope !== 'undefined') rootScope.CoffeeFluid = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
