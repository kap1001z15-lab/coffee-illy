/* Coffee Illy ERP — Deep Multi-Option Analytical & NLU Advisor (v101.2.0) */
(function (rootScope) {
  'use strict';

  const WD_NAMES_SUN0 = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const WD_FULL_SUN0 = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
  const WD_ORDER_MON = [1, 2, 3, 4, 5, 6, 0];
  const MONTH_RU = {
    '01': 'Январь', '02': 'Февраль', '03': 'Март', '04': 'Апрель',
    '05': 'Май', '06': 'Июнь', '07': 'Июль', '08': 'Август',
    '09': 'Сентябрь', '10': 'Октябрь', '11': 'Ноябрь', '12': 'Декабрь'
  };
  const MONTH_STEMS = [
    ['01', 'январ'], ['02', 'феврал'], ['03', 'март'], ['04', 'апрел'],
    ['05', 'ма'], ['06', 'июн'], ['07', 'июл'], ['08', 'август'],
    ['09', 'сентябр'], ['10', 'октябр'], ['11', 'ноябр'], ['12', 'декабр']
  ];

  let _memoKey = '';
  let _memoVal = null;

  function clearCache() {
    _memoKey = '';
    _memoVal = null;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function round1(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
  }

  function pct1(num, denom) {
    const a = Number(num);
    const b = Number(denom);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return 0;
    return Math.round((a / b) * 1000) / 10;
  }

  function fmtPct1(val, showSign) {
    let n = round1(val);
    if (Object.is(n, -0)) n = 0;
    const sign = n < 0 ? '−' : (showSign && n > 0 ? '+' : '');
    return sign + Math.abs(n).toFixed(1).replace('.', ',') + '%';
  }

  function fmtRub(n) {
    const val = Math.round(Number(n) || 0);
    return val.toLocaleString('ru-RU') + ' ₽';
  }

  function parseIsoParts(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), iso: m[1] + '-' + m[2] + '-' + m[3] };
  }

  function weekdaySun0(iso) {
    const p = parseIsoParts(iso);
    if (!p) return null;
    return new Date(Date.UTC(p.y, p.m - 1, p.d, 12, 0, 0)).getUTCDay();
  }

  function daysBetweenIso(isoA, isoB) {
    const a = parseIsoParts(isoA);
    const b = parseIsoParts(isoB);
    if (!a || !b) return 999;
    return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
  }

  function daysInMonth(ym) {
    const m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
    if (!m) return 30;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  }

  function cashRev(c) {
    if (!c) return 0;
    const r = Number(c.revenue != null ? c.revenue : (c.total != null ? c.total : ((Number(c.cash) || 0) + (Number(c.card) || 0))));
    return Number.isFinite(r) ? r : 0;
  }

  function isIncidentResolved(inc) {
    return /реш|закр|resolved|closed/i.test(String((inc && inc.status) || ''));
  }

  function normalizeProductName(name) {
    return String(name || '')
      .replace(/\s+(?:шт|бут)\.?$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function classifySalesKind(s) {
    const raw = String((s && (s.rawKind || s.kind)) || '').toLowerCase();
    if (raw === 'coffee' || raw === 'кофе') return 'coffee';
    if (raw === 'non_coffee' || raw === 'не-кофе') return 'non_coffee';
    return 'review';
  }

  function resolvePlanForWeekday(plansArr, wdSun0) {
    const wdName = WD_NAMES_SUN0[wdSun0];
    const row = (Array.isArray(plansArr) ? plansArr : []).find(
      (p) => p && String(p.day || '').trim().toLowerCase() === wdName.toLowerCase()
    );
    if (!row) return { day: wdName, rev: 2200, checks: 70, avg: 32, isDayOff: false, roster: '' };
    const isDayOff = /^выходной$/i.test(String(row.roster || '').trim());
    const rev = isDayOff ? 0 : (Number(row.rev != null ? row.rev : (row.revenue != null ? row.revenue : 2200)) || 0);
    const checks = isDayOff ? 0 : (Number(row.checks != null ? row.checks : 70) || 0);
    const avg = isDayOff ? 0 : (Number(row.avg != null ? row.avg : (row.avgCheck != null ? row.avgCheck : 32)) || 0);
    return { day: wdName, rev, checks, avg, isDayOff, roster: String(row.roster || '') };
  }

  function buildFingerprint(st, managerOnly, todayIso) {
    const c = Array.isArray(st.cash) ? st.cash : [];
    const s = Array.isArray(st.salesLog) ? st.salesLog : [];
    const e = Array.isArray(st.expenses) ? st.expenses : [];
    const ch = Array.isArray(st.checklists) ? st.checklists : [];
    const inc = Array.isArray(st.incidents) ? st.incidents : [];
    const inv = Array.isArray(st.inventory) ? st.inventory : [];
    const exp = Array.isArray(st.expiryItems) ? st.expiryItems : [];
    const pl = Array.isArray(st.plans) ? st.plans : [];
    const sf = Array.isArray(st.staff) ? st.staff : [];
    const tx = st.txAnalytics || {};
    const firstC = c[0] ? c[0].date : '';
    const lastC = c[c.length - 1] ? c[c.length - 1].date : '';
    const plSig = pl.map((p) => `${p.day}:${p.rev || p.revenue || 0}:${p.roster || ''}`).join('|');
    const incOpen = inc.filter((x) => x && !isIncidentResolved(x)).length;
    return [
      st.rev || 0, managerOnly ? 1 : 0, todayIso,
      c.length, firstC, lastC,
      s.length, e.length, ch.length, inc.length, incOpen, inv.length, exp.length, sf.length,
      tx.totalChecks || 0, plSig
    ].join('~');
  }

  function analyze(state, opts) {
    const st = state || {};
    const options = opts || {};
    const managerOnly = !!options.managerOnly;
    const todayIso = String(options.todayIso || st.today || '').slice(0, 10) || '2026-12-10';

    const fp = buildFingerprint(st, managerOnly, todayIso);
    if (_memoKey === fp && _memoVal) {
      return _memoVal;
    }

    const cashList = (Array.isArray(st.cash) ? st.cash : [])
      .filter((c) => c && c.date && parseIsoParts(c.date) && cashRev(c) > 0)
      .slice()
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const salesList = Array.isArray(st.salesLog) ? st.salesLog : [];
    const expList = Array.isArray(st.expenses) ? st.expenses : [];
    const chkList = Array.isArray(st.checklists) ? st.checklists : [];
    const incList = Array.isArray(st.incidents) ? st.incidents : [];
    const invList = Array.isArray(st.inventory) ? st.inventory : [];
    const expiryList = Array.isArray(st.expiryItems) ? st.expiryItems : [];
    const plansArr = Array.isArray(st.plans) ? st.plans : [];
    const staffCatalog = Array.isArray(st.staff) ? st.staff : [];
    const txA = (st.txAnalytics && typeof st.txAnalytics === 'object') ? st.txAnalytics : null;

    const totalDays = cashList.length;
    let totalRev = 0;
    let totalCashAmt = 0;
    let totalCardAmt = 0;
    let totalChecks = 0;

    // 1. Single-pass cash indexing: byDate, byMonth, byWeekday, byStaff
    const cashByDate = new Map();
    const byMonthMap = new Map();
    const wdAgg = {};
    WD_ORDER_MON.forEach((wd) => {
      wdAgg[wd] = { wd, day: WD_NAMES_SUN0[wd], days: 0, revSum: 0, chkSum: 0, hitCount: 0, byBarista: new Map() };
    });

    const staffAccMap = new Map();
    const ensureStaffAcc = (nm, activeFlag) => {
      const key = String(nm || '').trim();
      if (!key) return null;
      if (!staffAccMap.has(key)) {
        staffAccMap.set(key, {
          name: key,
          active: activeFlag !== false,
          soloDays: 0,
          totalShifts: 0,
          rev: 0,
          cash: 0,
          card: 0,
          checks: 0,
          cof: 0,
          non: 0,
          checklistsDone: 0,
          lateCount: 0,
          problemsCount: 0,
          byWeekday: {},
          prodMap: new Map()
        });
      }
      const rec = staffAccMap.get(key);
      if (activeFlag === false) rec.active = false;
      return rec;
    };
    staffCatalog.forEach((s) => { if (s && s.name) ensureStaffAcc(s.name, s.active); });

    const latestCashIso = cashList.length ? String(cashList[cashList.length - 1].date).slice(0, 10) : todayIso;

    cashList.forEach((c) => {
      const iso = String(c.date).slice(0, 10);
      const rev = cashRev(c);
      const cashV = Number(c.cash) || 0;
      const cardV = Number(c.card) || 0;
      const chkV = Number(c.checks) || 0;
      const cofQ = Number(c.coffeeQty) || 0;
      const nonQ = Number(c.nonCoffeeQty) || 0;

      totalRev += rev;
      totalCashAmt += cashV;
      totalCardAmt += cardV;
      totalChecks += chkV;
      cashByDate.set(iso, c);

      // Month bucket
      const ym = iso.slice(0, 7);
      if (!byMonthMap.has(ym)) {
        byMonthMap.set(ym, { ym, days: 0, rev: 0, cash: 0, card: 0, checks: 0, bestDay: null, worstDay: null });
      }
      const m = byMonthMap.get(ym);
      m.days += 1;
      m.rev += rev;
      m.cash += cashV;
      m.card += cardV;
      m.checks += chkV;
      if (!m.bestDay || rev > m.bestDay.rev) m.bestDay = { date: iso, rev: Math.round(rev), barista: c.barista || '' };
      if (!m.worstDay || rev < m.worstDay.rev) m.worstDay = { date: iso, rev: Math.round(rev), barista: c.barista || '' };

      // Weekday bucket
      const wd = weekdaySun0(iso);
      if (wd != null && wdAgg[wd]) {
        const pl = resolvePlanForWeekday(plansArr, wd);
        wdAgg[wd].days += 1;
        wdAgg[wd].revSum += rev;
        wdAgg[wd].chkSum += chkV;
        if (!pl.isDayOff && pl.rev > 0 && rev >= pl.rev) wdAgg[wd].hitCount += 1;
      }

      // Staff shifts
      const shifts = Array.isArray(c.shifts) ? c.shifts : [];
      const bRaw = String(c.barista || '').trim();
      const isSolo = shifts.length === 1 && bRaw && !bRaw.includes(',');
      if (isSolo) {
        const stAcc = ensureStaffAcc(bRaw, true);
        if (stAcc) {
          stAcc.soloDays += 1;
          stAcc.totalShifts += 1;
          stAcc.rev += rev;
          stAcc.cash += cashV;
          stAcc.card += cardV;
          stAcc.checks += chkV;
          stAcc.cof += cofQ;
          stAcc.non += nonQ;
          if (wd != null) {
            const wdK = WD_NAMES_SUN0[wd];
            if (!stAcc.byWeekday[wdK]) stAcc.byWeekday[wdK] = { days: 0, rev: 0, checks: 0 };
            stAcc.byWeekday[wdK].days += 1;
            stAcc.byWeekday[wdK].rev += rev;
            stAcc.byWeekday[wdK].checks += chkV;
            if (wdAgg[wd]) {
              const bw = wdAgg[wd].byBarista.get(bRaw) || { name: bRaw, days: 0, rev: 0 };
              bw.days += 1;
              bw.rev += rev;
              wdAgg[wd].byBarista.set(bRaw, bw);
            }
          }
        }
      } else if (shifts.length > 1) {
        shifts.forEach((sh) => {
          const snm = String((sh && sh.name) || '').trim();
          if (!snm) return;
          const stAcc = ensureStaffAcc(snm, true);
          if (stAcc) stAcc.totalShifts += 1;
        });
      }
    });

    const overallAvgDay = totalDays > 0 ? Math.round(totalRev / totalDays) : 0;
    const overallAvgChk = totalChecks > 0 ? round1(totalRev / totalChecks) : 0;
    const overallChkPerDay = totalDays > 0 ? round1(totalChecks / totalDays) : 0;
    const cashSharePct = pct1(totalCashAmt, totalRev);

    // Monthly trend with MoM deltas
    const monthlyRaw = Array.from(byMonthMap.values()).sort((a, b) => a.ym.localeCompare(b.ym));
    const monthlyTrend = monthlyRaw.map((m, idx) => {
      const mm = m.ym.slice(5, 7);
      const avgDay = m.days > 0 ? Math.round(m.rev / m.days) : 0;
      const chkPerDay = m.days > 0 ? round1(m.checks / m.days) : 0;
      const avgChk = m.checks > 0 ? round1(m.rev / m.checks) : 0;
      const cardPct = pct1(m.card, m.rev);
      const prev = idx > 0 ? monthlyRaw[idx - 1] : null;
      const prevAvgDay = prev && prev.days > 0 ? prev.rev / prev.days : 0;
      const prevChkDay = prev && prev.days > 0 ? prev.checks / prev.days : 0;
      const prevAvgChk = prev && prev.checks > 0 ? prev.rev / prev.checks : 0;
      return {
        ym: m.ym,
        label: (MONTH_RU[mm] || m.ym) + ' ' + m.ym.slice(0, 4),
        shortLabel: MONTH_RU[mm] || m.ym,
        days: m.days,
        rev: Math.round(m.rev),
        cash: Math.round(m.cash),
        card: Math.round(m.card),
        checks: m.checks,
        avgDay,
        chkPerDay,
        avgChk,
        cardPct,
        bestDay: m.bestDay,
        worstDay: m.worstDay,
        avgDayDeltaPct: prevAvgDay > 0 ? round1(((avgDay - prevAvgDay) / prevAvgDay) * 100) : 0,
        chkDeltaPct: prevChkDay > 0 ? round1(((chkPerDay - prevChkDay) / prevChkDay) * 100) : 0,
        avgChkDeltaPct: prevAvgChk > 0 ? round1(((avgChk - prevAvgChk) / prevAvgChk) * 100) : 0
      };
    });

    // Weekday stats
    const weekdayStats = WD_ORDER_MON.map((wd) => {
      const a = wdAgg[wd];
      const pl = resolvePlanForWeekday(plansArr, wd);
      const avgRev = a.days > 0 ? Math.round(a.revSum / a.days) : 0;
      const avgChecks = a.days > 0 ? Math.round(a.chkSum / a.days) : 0;
      const avgChk = a.chkSum > 0 ? round1(a.revSum / a.chkSum) : 0;
      const hitRate = pct1(a.hitCount, a.days);
      const gap = pl.isDayOff ? 0 : (avgRev - pl.rev);
      const gapPct = (!pl.isDayOff && pl.rev > 0) ? round1((gap / pl.rev) * 100) : 0;
      const recPlanRev = pl.isDayOff ? 0 : (a.days >= 2 ? Math.round((avgRev * 1.05) / 50) * 50 : pl.rev);
      const recPlanChecks = pl.isDayOff ? 0 : (a.days >= 2 ? Math.max(1, Math.round(avgChecks * 1.05)) : pl.checks);
      const recPlanAvg = pl.isDayOff ? 0 : (a.days >= 2 && avgChk > 0 ? Math.round(avgChk) : pl.avg);
      const bestBaristaEntry = Array.from(a.byBarista.values())
        .filter((x) => x.days >= 1)
        .map((x) => ({ name: x.name, days: x.days, avgRev: Math.round(x.rev / x.days) }))
        .sort((x, y) => y.avgRev - x.avgRev)[0] || null;
      return {
        wd,
        day: a.day,
        days: a.days,
        avgRev,
        avgChecks,
        avgChk,
        curPlanRev: pl.rev,
        curPlanChecks: pl.checks,
        curPlanAvg: pl.avg,
        isDayOff: pl.isDayOff,
        roster: pl.roster,
        hitCount: a.hitCount,
        hitRate,
        gap,
        gapPct,
        recPlanRev,
        recPlanChecks,
        recPlanAvg,
        bestBarista: bestBaristaEntry,
        status: pl.isDayOff ? 'off' : (a.days >= 3 && hitRate < 25 && gap < -180 ? 'overstated' : (a.days >= 3 && hitRate >= 85 && avgRev > pl.rev * 1.12 ? 'understated' : 'ok'))
      };
    });

    // Anomalies (surge & dip days vs weekday norm)
    const wdAvgLookup = {};
    weekdayStats.forEach((w) => { wdAvgLookup[w.wd] = w.avgRev; });
    const anomalyDays = [];
    cashList.forEach((c) => {
      const wd = weekdaySun0(c.date);
      const norm = wdAvgLookup[wd] || overallAvgDay;
      if (!norm) return;
      const rev = cashRev(c);
      const devPct = round1(((rev - norm) / norm) * 100);
      if (Math.abs(devPct) >= 22) {
        anomalyDays.push({
          date: String(c.date).slice(0, 10),
          day: WD_NAMES_SUN0[wd],
          rev: Math.round(rev),
          norm,
          devPct,
          barista: String(c.barista || 'Бариста'),
          kind: devPct > 0 ? 'surge' : 'dip'
        });
      }
    });
    const surges = anomalyDays.filter((x) => x.kind === 'surge').sort((a, b) => b.devPct - a.devPct).slice(0, 5);
    const dips = anomalyDays.filter((x) => x.kind === 'dip').sort((a, b) => a.devPct - b.devPct).slice(0, 5);

    // 2. Hourly profile (txAnalytics)
    const hourlyProfile = [];
    let peakWindow = null;
    const deadHours = [];
    if (txA && txA.hourly && typeof txA.hourly === 'object') {
      const txDays = Math.max(1, Number(txA.daysCount) || totalDays || 1);
      const txTotRev = Math.max(1, Number(txA.totalRev) || totalRev || 1);
      for (let h = 7; h <= 22; h++) {
        const key = String(h).padStart(2, '0');
        const cell = txA.hourly[key] || { c: 0, s: 0 };
        const checks = Number(cell.c) || 0;
        const rev = Math.round(Number(cell.s) || 0);
        const chkPerDay = round1(checks / txDays);
        const sharePct = pct1(rev, txTotRev);
        const avgChk = checks > 0 ? round1(rev / checks) : 0;
        const zone = sharePct >= 8.5 ? 'peak' : (chkPerDay < 1.5 ? 'dead' : 'normal');
        hourlyProfile.push({ hour: h, label: key + ':00', checks, chkPerDay, rev, sharePct, avgChk, zone });
      }
      let bestSum = -1;
      let bestStart = 10;
      for (let i = 0; i <= hourlyProfile.length - 4; i++) {
        const s = hourlyProfile.slice(i, i + 4).reduce((acc, x) => acc + x.sharePct, 0);
        if (s > bestSum) { bestSum = s; bestStart = hourlyProfile[i].hour; }
      }
      if (bestSum > 0) {
        peakWindow = { from: String(bestStart).padStart(2, '0') + ':00', to: String(bestStart + 4).padStart(2, '0') + ':00', sharePct: round1(bestSum) };
      }
      hourlyProfile.forEach((hp) => {
        if ((hp.hour <= 7 || hp.hour >= 21) && hp.chkPerDay <= 2.2) deadHours.push(hp);
      });
    }

    // 3. Menu, ABC classification & 14-day product trends
    const prodMap = new Map();
    let salesSum = 0;
    let cofSum = 0;
    let nonSum = 0;
    let revwSum = 0;
    salesList.forEach((s) => {
      if (!s || !s.name) return;
      const qty = Number(s.qty) || 0;
      const sum = Number(s.sum) || 0;
      const price = Number(s.price) || (qty > 0 ? sum / qty : 0);
      if (qty <= 0 || sum <= 0) return;
      const norm = normalizeProductName(s.name);
      const kind = classifySalesKind(s);
      const dt = String(s.date || '').slice(0, 10);
      const age = dt ? daysBetweenIso(dt, latestCashIso) : 999;

      salesSum += sum;
      if (kind === 'coffee') cofSum += sum;
      else if (kind === 'non_coffee') nonSum += sum;
      else revwSum += sum;

      if (!prodMap.has(norm)) {
        prodMap.set(norm, {
          name: norm, kind, qty: 0, sum: 0, minPrice: price,
          recent14Sum: 0, prev14Sum: 0, byBarista: new Map()
        });
      }
      const p = prodMap.get(norm);
      p.qty += qty;
      p.sum += sum;
      if (price > 0 && price < p.minPrice) p.minPrice = price;
      if (age >= 0 && age < 14) p.recent14Sum += sum;
      else if (age >= 14 && age < 28) p.prev14Sum += sum;

      const sBar = String(s.barista || '').trim();
      if (sBar) {
        p.byBarista.set(sBar, (p.byBarista.get(sBar) || 0) + sum);
        const stAcc = staffAccMap.get(sBar);
        if (stAcc) stAcc.prodMap.set(norm, (stAcc.prodMap.get(norm) || 0) + sum);
      }
    });

    let cumShare = 0;
    const productIndex = Array.from(prodMap.values())
      .sort((a, b) => b.sum - a.sum)
      .map((p) => {
        const sharePct = pct1(p.sum, salesSum);
        cumShare = round1(cumShare + sharePct);
        const abcClass = cumShare <= 80 ? 'A' : (cumShare <= 95 ? 'B' : 'C');
        const trendPct = p.prev14Sum > 0 ? round1(((p.recent14Sum - p.prev14Sum) / p.prev14Sum) * 100) : 0;
        let topBarista = '';
        let topBarVal = -1;
        p.byBarista.forEach((v, k) => { if (v > topBarVal) { topBarVal = v; topBarista = k; } });
        return {
          name: p.name,
          kind: p.kind,
          qty: Math.round(p.qty * 10) / 10,
          sum: Math.round(p.sum),
          avgPrice: p.qty > 0 ? round1(p.sum / p.qty) : 0,
          minPrice: p.minPrice,
          sharePct,
          cumSharePct: Math.min(100, cumShare),
          abcClass,
          recent14Sum: Math.round(p.recent14Sum),
          prev14Sum: Math.round(p.prev14Sum),
          trendPct,
          topBarista
        };
      });

    const topProducts = productIndex.slice(0, 12);
    const freePriceAnomalies = productIndex.filter((p) => p.minPrice <= 2 && p.qty >= 15);
    const abcSummary = {
      A: { count: 0, sum: 0, sharePct: 0 },
      B: { count: 0, sum: 0, sharePct: 0 },
      C: { count: 0, sum: 0, sharePct: 0 },
      risingStars: productIndex.filter((p) => p.prev14Sum >= 200 && p.trendPct >= 20).slice(0, 4),
      fadingItems: productIndex.filter((p) => p.prev14Sum >= 200 && p.trendPct <= -20).slice(0, 4)
    };
    productIndex.forEach((p) => {
      abcSummary[p.abcClass].count += 1;
      abcSummary[p.abcClass].sum += p.sum;
    });
    ['A', 'B', 'C'].forEach((cls) => {
      abcSummary[cls].sharePct = pct1(abcSummary[cls].sum, salesSum);
    });

    // 4. Checklist & staff 360° profiles
    chkList.forEach((ch) => {
      if (!ch || !ch.who) return;
      const stAcc = staffAccMap.get(String(ch.who).trim());
      if (!stAcc) return;
      stAcc.checklistsDone += 1;
      if (ch.isLate) stAcc.lateCount += 1;
      stAcc.problemsCount += Number(ch.problems) || 0;
    });

    const staffProfiles = Array.from(staffAccMap.values())
      .filter((b) => b.soloDays >= 2)
      .map((b) => {
        const avgRev = Math.round(b.rev / b.soloDays);
        const avgChk = b.checks > 0 ? round1(b.rev / b.checks) : 0;
        const chkPerDay = round1(b.checks / b.soloDays);
        const addOnRatio = b.cof > 0 ? Math.round((b.non / b.cof) * 100) / 100 : 0;
        const cardPct = pct1(b.card, b.rev);
        const latePct = pct1(b.lateCount, b.checklistsDone);
        const vsTeamRevPct = overallAvgDay > 0 ? round1(((avgRev - overallAvgDay) / overallAvgDay) * 100) : 0;
        const vsTeamChkPct = overallAvgChk > 0 ? round1(((avgChk - overallAvgChk) / overallAvgChk) * 100) : 0;
        const topProds = Array.from(b.prodMap.entries()).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([nm, sm]) => ({ name: nm, sum: Math.round(sm) }));
        const wdEntries = Object.entries(b.byWeekday).map(([d, v]) => ({ day: d, days: v.days, avgRev: Math.round(v.rev / v.days) })).sort((x, y) => y.avgRev - x.avgRev);
        const efficiencyScore = clamp(
          Math.round(74 + vsTeamRevPct * 0.45 + (addOnRatio - 0.9) * 10 - latePct * 0.35),
          35, 99
        );
        const strengths = [];
        const growthAreas = [];
        if (vsTeamRevPct >= 4) strengths.push(`Выручка выше среднего на ${fmtPct1(vsTeamRevPct, true)}`);
        if (addOnRatio >= 1.1) strengths.push(`Сильные доппродажи (коэфф. ${addOnRatio})`);
        if (b.checklistsDone >= 3 && latePct <= 5) strengths.push(`Высокая дисциплина (опозданий ${fmtPct1(latePct)})`);
        if (vsTeamChkPct <= -4) growthAreas.push(`Средний чек ниже среднего (${avgChk} ₽ vs ${overallAvgChk} ₽)`);
        if (addOnRatio < 0.85 && b.cof > 0) growthAreas.push(`Низкий коэффициент допов (${addOnRatio})`);
        if (latePct > 15 && b.lateCount >= 2) growthAreas.push(`Опоздания по чек-листам (${fmtPct1(latePct)})`);
        return {
          name: b.name,
          active: b.active,
          days: b.soloDays,
          totalShifts: b.totalShifts,
          avgRev,
          avgChk,
          chkPerDay,
          cardPct,
          addOnRatio,
          checklistsDone: b.checklistsDone,
          lateCount: b.lateCount,
          latePct,
          vsTeamRevPct,
          vsTeamChkPct,
          byWeekday: b.byWeekday,
          bestWeekday: wdEntries[0] || null,
          topProducts: topProds,
          efficiencyScore,
          strengths,
          growthAreas
        };
      })
      .sort((a, b) => b.avgRev - a.avgRev);

    // 5. 3-Scenario Monthly Forecast
    let forecast = null;
    if (monthlyTrend.length >= 1) {
      const curM = monthlyTrend[monthlyTrend.length - 1];
      const prevM = monthlyTrend.length >= 2 ? monthlyTrend[monthlyTrend.length - 2] : null;
      const totDaysInM = daysInMonth(curM.ym);
      const paceAvg = curM.days >= 4 ? curM.avgDay : (overallAvgDay || curM.avgDay);
      const baseTotal = Math.round(paceAvg * totDaysInM);
      const conservativeTotal = Math.round(baseTotal * 0.92);
      const optimisticTotal = Math.round(baseTotal * 1.1);
      forecast = {
        ym: curM.ym,
        label: curM.label,
        elapsedDays: curM.days,
        totalDaysInMonth: totDaysInM,
        currentRev: curM.rev,
        paceAvgDay: paceAvg,
        conservative: conservativeTotal,
        base: baseTotal,
        optimistic: optimisticTotal,
        vsPrevMonthPct: prevM && prevM.rev > 0 ? round1(((baseTotal - prevM.rev) / prevM.rev) * 100) : 0
      };
    }

    // 6. Generate Multi-Option Insights
    const insights = [];
    let potentialMonthlyRub = 0;

    if (monthlyTrend.length >= 2) {
      const firstM = monthlyTrend[0];
      const latestM = monthlyTrend[monthlyTrend.length - 1];
      const peakChkM = monthlyTrend.slice().sort((a, b) => b.avgChk - a.avgChk)[0];
      if (latestM.chkPerDay >= firstM.chkPerDay * 1.1 && latestM.avgChk <= peakChkM.avgChk * 0.94 && peakChkM.ym !== latestM.ym) {
        const chkGap = round1(peakChkM.avgChk - latestM.avgChk);
        const upside = Math.round(chkGap * latestM.chkPerDay * 30);
        const trafficGrowPct = pct1(latestM.chkPerDay - firstM.chkPerDay, firstM.chkPerDay);
        potentialMonthlyRub += upside;
        insights.push({
          id: 'traffic_up_check_down',
          severity: 'growth',
          category: 'menu',
          title: 'Трафик вырос, но средний чек просел после лета',
          metric: `${firstM.chkPerDay} → ${latestM.chkPerDay} чек/дн (${fmtPct1(trafficGrowPct, true)}) · чек ${peakChkM.avgChk} → ${latestM.avgChk} ₽`,
          detail: `Поток гостей вырос на ${fmtPct1(trafficGrowPct, true)}, но средний чек ниже пикового (${peakChkM.label}) на ${chkGap} ₽. Возврат среднего чека принесёт до +${fmtRub(upside)}/мес.`,
          impactRub: upside,
          cta: { type: 'tab', tab: 'sales', label: 'Топ позиций →' },
          options: [
            { tag: 'Вариант А · Быстрый', title: 'Скрипт допродажи сиропа/молока', detail: 'Предлагать сироп (5 ₽) или двойной эспрессо (7 ₽) к каждому чёрному кофе.', impact: `+${fmtRub(Math.round(upside * 0.5))}/мес`, cta: { type: 'tab', tab: 'sales', label: 'Меню' } },
            { tag: 'Вариант Б · Комбо', title: 'Сет «Кофе + чизкейк/рулет»', detail: 'Утром 08:00–12:00 и в Вс предлагать комбо со скидкой 4–5 ₽ от раздельной цены.', impact: `+${fmtRub(upside)}/мес`, cta: { type: 'tab', tab: 'sales', label: 'Топ продаж' } },
            { tag: 'Вариант В · Сезон', title: 'Зимний флагман 28–35 ₽', detail: 'Ввести 2 авторских зимних напитка по цене летних Ice latte/Бамбл (28–35 ₽).', impact: `+${fmtRub(Math.round(upside * 0.75))}/мес`, cta: { type: 'tab', tab: 'team', label: 'ТТК и меню' } }
          ]
        });
      }
    }

    if (cashList.length >= 14) {
      const recent7 = cashList.slice(-7);
      const prev7 = cashList.slice(-14, -7);
      const rAvg = recent7.reduce((a, c) => a + cashRev(c), 0) / recent7.length;
      const pAvg = prev7.reduce((a, c) => a + cashRev(c), 0) / prev7.length;
      const diffPct = pAvg > 0 ? round1(((rAvg - pAvg) / pAvg) * 100) : 0;
      if (diffPct <= -10) {
        const lossMonth = Math.round(Math.abs(rAvg - pAvg) * 30);
        insights.push({
          id: 'recent_rev_drop',
          severity: diffPct <= -18 ? 'critical' : 'warn',
          category: 'revenue',
          title: `Просадка выручки за последние 7 смен (${fmtPct1(diffPct, true)})`,
          metric: `${fmtRub(rAvg)}/день против ${fmtRub(pAvg)}/день`,
          detail: 'Средняя дневная выручка последних 7 смен заметно ниже предыдущей недели.',
          impactRub: lossMonth,
          cta: { type: 'tab', tab: 'finances', label: 'Смены и касса →' },
          options: [
            { tag: 'Вариант А · Аудит', title: 'Проверить стоп-лист и склад', detail: 'Убедиться, что хиты (Американо, Капучино, Чизкейк) не пропадали из наличия.', impact: 'Устранение потерь', cta: { type: 'tab', tab: 'warehouse', label: 'Склад' } },
            { tag: 'Вариант Б · Смены', title: 'Усилить график в пиковые дни', detail: 'Переставить на Чт–Сб бариста с самым высоким средним чеком.', impact: '+8,0–12,0% к смене', cta: { type: 'tab', tab: 'planning', label: 'График' } }
          ]
        });
      } else if (diffPct >= 8) {
        insights.push({
          id: 'recent_rev_up',
          severity: 'growth',
          category: 'revenue',
          title: `Уверенный рост выручки (${fmtPct1(diffPct, true)} за 7 смен)`,
          metric: `${fmtRub(rAvg)}/день против ${fmtRub(pAvg)}/день`,
          detail: 'Последняя неделя идёт выше предыдущей. Закрепите темп и проверьте запас зерна/молока.',
          impactRub: Math.round((rAvg - pAvg) * 30),
          cta: { type: 'tab', tab: 'warehouse', label: 'Проверить склад →' },
          options: [
            { tag: 'Вариант А · Запасы', title: 'Увеличить страховой минимум на складе', detail: 'Поднять мин. остаток по зерну и молоку на +15,0%, чтобы не уйти в стоп.', impact: '0 простоев', cta: { type: 'tab', tab: 'warehouse', label: 'Склад' } },
            { tag: 'Вариант Б · Планы', title: 'Подтянуть недельные цели', detail: 'Зафиксировать новую планку через калибровку планов Пн–Вс.', impact: 'Рост KPI', cta: { type: 'calibrate_plans', label: 'Калибровка' } }
          ]
        });
      }
    }

    const overstatedDays = weekdayStats.filter((w) => w.status === 'overstated');
    if (overstatedDays.length > 0) {
      const worst = overstatedDays.slice().sort((a, b) => a.gap - b.gap)[0];
      insights.push({
        id: 'plans_overstated',
        severity: 'warn',
        category: 'plans',
        title: `Планы завышены в ${overstatedDays.map((w) => w.day).join(', ')}`,
        metric: `${worst.day}: факт ${fmtRub(worst.avgRev)} при плане ${fmtRub(worst.curPlanRev)} (вып. ${worst.hitCount}/${worst.days} · ${fmtPct1(worst.hitRate)})`,
        detail: 'Нереалистичный план держит команду в постоянном «минусе» и обесценивает бонусы за выполнение.',
        impactRub: 0,
        cta: { type: 'calibrate_plans', label: '✨ Откалибровать планы в 1 клик' },
        options: [
          { tag: 'Вариант А · Рекомендуемый', title: 'Мягкая калибровка (факт +5,0%)', detail: 'Сбалансированная цель: команда будет выполнять план в ~40–55% смен.', impact: 'Реалистичный KPI', cta: { type: 'calibrate_plans', label: 'Открыть +5,0%' } },
          { tag: 'Вариант Б · Рост', title: 'Амбициозная калибровка (факт +10,0%)', detail: 'Цель для рывка при запуске бонуса бариста за выполнение плана.', impact: 'Мотивация', cta: { type: 'calibrate_plans', label: 'Настроить' } },
          { tag: 'Вариант В · Ручной', title: 'Скорректировать только Сб и Вс', detail: 'Оставить будни без изменений, снизить завышенный план выходных.', impact: 'Точечно', cta: { type: 'tab', tab: 'planning', label: 'Смены и планы' } }
        ]
      });
    }

    if (txA && txA.buckets && txA.totalChecks > 0) {
      const lt20 = Number(txA.buckets.lt20) || 0;
      const lt20Pct = pct1(lt20, txA.totalChecks);
      if (lt20Pct >= 25) {
        const txDays = Math.max(1, Number(txA.daysCount) || totalDays || 1);
        const monthlyUpsell = Math.round((lt20 / txDays) * 0.25 * 10 * 30);
        potentialMonthlyRub += monthlyUpsell;
        insights.push({
          id: 'small_checks_upsell',
          severity: 'growth',
          category: 'menu',
          title: `${fmtPct1(lt20Pct)} чеков меньше 20 ₽ — главный резерв роста`,
          metric: `${lt20} из ${txA.totalChecks} чеков (голый кофе без добавок)`,
          detail: `Если каждый 4-й гость с чеком < 20 ₽ добавит сироп (5 ₽) или снек (+10 ₽ в среднем), выручка вырастет на +${fmtRub(monthlyUpsell)}/мес.`,
          impactRub: monthlyUpsell,
          cta: { type: 'tab', tab: 'sales', label: 'Открыть меню →' },
          options: [
            { tag: 'Вариант А · Напиток', title: 'Апселл сиропа / альт. молока', detail: 'Добавить вопрос бариста: «На классическом или с сиропом/альтернативным?»', impact: `+${fmtRub(Math.round(monthlyUpsell * 0.6))}/мес` },
            { tag: 'Вариант Б · Импульс', title: 'Выкладка у кассы (10–20 ₽)', detail: 'Шоколад 10–20 ₽ и печенье прямо у терминала оплаты.', impact: `+${fmtRub(monthlyUpsell)}/мес` }
          ]
        });
      }
    }

    if (freePriceAnomalies.length > 0) {
      const names = freePriceAnomalies.slice(0, 3).map((p) => `«${p.name}» (${p.qty} шт = ${fmtRub(p.sum)})`).join(', ');
      insights.push({
        id: 'pos_free_price_anomaly',
        severity: 'warn',
        category: 'menu',
        title: 'Свободная цена (1 ₽) искажает отчётность POS',
        metric: names,
        detail: 'Позиции пробиваются как 1 ₽ × сумма рублей, из-за чего ломается счётчик чашек и фудкост.',
        impactRub: 0,
        cta: { type: 'tab', tab: 'sales', label: 'Проверить позиции →' },
        options: [
          { tag: 'Вариант А · Порядок в POS', title: 'Завести кнопки по фиксированным ценам', detail: 'Например: «Десерт 35 ₽», «Десерт 45 ₽», «Авторский напиток 30 ₽».', impact: 'Точный фудкост' },
          { tag: 'Вариант Б · ТТК', title: 'Привязать техкарты к этим позициям', detail: 'Указать усреднённую себестоимость в разделе Команда и ТТК.', impact: 'Учёт маржи', cta: { type: 'tab', tab: 'team', label: 'ТТК' } }
        ]
      });
    }

    if (deadHours.length > 0) {
      const desc = deadHours.map((h) => `${h.label} (${h.chkPerDay} чек/дн)`).join(', ');
      insights.push({
        id: 'dead_shift_hours',
        severity: 'warn',
        category: 'hours',
        title: 'Почти пустые крайние часы работы кофейни',
        metric: desc,
        detail: 'В крайние часы поток меньше 2 чеков в день при полной оплате смены и электричества.',
        impactRub: 0,
        cta: { type: 'tab', tab: 'planning', label: 'Настроить график →' },
        options: [
          { tag: 'Вариант А · Экономия ФОТ', title: 'Тест режима 08:00–21:30', detail: 'Сократить смену на 1–1,5 ч в день в будни (потеря ~1,5% выручки при экономии 6–9% часов).', impact: 'Снижение ФОТ', cta: { type: 'tab', tab: 'planning', label: 'График' } },
          { tag: 'Вариант Б · Трафик', title: 'Акция «Утренний / Вечерний кофе»', detail: 'Дать −15,0% на вынос в 07:30–08:30 или десерты −20,0% после 20:30.', impact: 'Загрузка часов' },
          { tag: 'Вариант В · Операции', title: 'Перенести чек-листы и уборку', detail: 'Использовать тихие часы 21:00–22:00 для полной уборки и приёмки, не трогая дневной пик.', impact: 'Скорость в пик' }
        ]
      });
    }

    if (staffProfiles.length >= 2) {
      const upsellLeader = staffProfiles.slice().sort((a, b) => b.addOnRatio - a.addOnRatio)[0];
      const lagging = staffProfiles.filter(
        (b) => b.name !== upsellLeader.name && b.days >= 3 && (b.avgChk <= upsellLeader.avgChk - 2 || b.addOnRatio < upsellLeader.addOnRatio * 0.7)
      );
      if (lagging.length > 0) {
        const target = lagging[0];
        const diffPerDay = Math.max(0, Math.round((upsellLeader.avgChk - target.avgChk) * target.chkPerDay));
        const monthlyGain = diffPerDay * 15;
        if (monthlyGain > 0) potentialMonthlyRub += monthlyGain;
        insights.push({
          id: 'barista_upsell_gap',
          severity: 'growth',
          category: 'team',
          title: `Разрыв по доппродажам в команде (${target.name})`,
          metric: `${upsellLeader.name}: допы ${upsellLeader.addOnRatio} / чек ${upsellLeader.avgChk} ₽ vs ${target.name}: ${target.addOnRatio} / ${target.avgChk} ₽`,
          detail: `Обучение стандарту допродажи ${upsellLeader.name} даст +${fmtRub(diffPerDay)} за смену (~+${fmtRub(monthlyGain)}/мес).`,
          impactRub: monthlyGain,
          cta: { type: 'tab', tab: 'team', label: 'Команда и KPI →' },
          options: [
            { tag: 'Вариант А · Обучение', title: `Стажировка в паре с ${upsellLeader.name}`, detail: '1 совместная смена с разбором скрипта допродажи сиропа и десерта.', impact: `+${fmtRub(monthlyGain)}/мес`, cta: { type: 'tab', tab: 'team', label: 'Команда' } },
            { tag: 'Вариант Б · Мотивация', title: 'Бонус за средний чек ≥ 35 ₽', detail: 'Небольшая премия за смены со средним чеком выше целевого.', impact: '+5,0–8,0% чек', cta: { type: 'tab', tab: 'team', label: 'Ставки' } },
            { tag: 'Вариант В · График', title: 'Оптимальная расстановка Пт–Вс', detail: 'Ставить лидера по среднему чеку на выходные и пиковые дни.', impact: 'Быстрый эффект', cta: { type: 'tab', tab: 'planning', label: 'Смены' } }
          ]
        });
      }
    }

    if (!managerOnly && totalDays >= 5) {
      const recent10 = cashList.slice(-10);
      const noCounters = recent10.filter((c) => c.counterStart == null && c.counterEnd == null).length;
      if (cashSharePct >= 65 && noCounters >= Math.ceil(recent10.length * 0.7)) {
        insights.push({
          id: 'cash_no_counters',
          severity: 'warn',
          category: 'finance',
          title: `Наличные ${fmtPct1(cashSharePct)} выручки без счётчика кофемашины`,
          metric: `${noCounters} из ${recent10.length} последних смен без показаний счётчика`,
          detail: 'При высокой доле наличных без счётчика кофемашины невозможно сверить сваренные и пробитые чашки.',
          impactRub: 0,
          cta: { type: 'tab', tab: 'settings', label: 'Контроль смен →' },
          options: [
            { tag: 'Вариант А · Строгий', title: 'Включить обязательное фото счётчика', detail: 'В «Управлении» сделать фото счётчика обязательным при закрытии смены.', impact: '100% контроль', cta: { type: 'tab', tab: 'settings', label: 'Управление' } },
            { tag: 'Вариант Б · Безнал', title: 'Стимулировать QR/безнал', detail: 'Поставить заметный QR-тейблтент у кассы для снижения доли наличных.', impact: 'Прозрачность' }
          ]
        });
      }
      if (totalDays >= 15 && expList.length < 5) {
        insights.push({
          id: 'expenses_missing',
          severity: 'warn',
          category: 'finance',
          title: 'Расходы почти не заполняются — прибыль завышена',
          metric: `Всего ${expList.length} записей расходов за ${totalDays} смен`,
          detail: 'Без аренды, закупок и ФОТ в разделе «Финансы» отображается валовая выручка вместо реальной прибыли.',
          impactRub: 0,
          cta: { type: 'tab', tab: 'finances', label: 'Внести расходы →' },
          options: [
            { tag: 'Вариант А · Финансы', title: 'Внести постоянные расходы месяца', detail: 'Добавить аренду, налоги и коммуналку 1 раз в месяц в «Финансах».', impact: 'Честная маржа', cta: { type: 'tab', tab: 'finances', label: 'Финансы' } },
            { tag: 'Вариант Б · Смена', title: 'Фиксировать мелкие закупки сразу', detail: 'Приучить бариста/управляющего вносить молоко и расходники в день покупки.', impact: 'Без кассовых дыр', cta: { type: 'tab', tab: 'finances', label: 'Добавить расход' } }
          ]
        });
      }
    }

    const lowStock = invList.filter((it) => it && Number(it.stock || 0) <= Number(it.minStock || 0));
    if (lowStock.length > 0) {
      insights.push({
        id: 'warehouse_low_stock',
        severity: lowStock.some((x) => Number(x.stock || 0) <= 0) ? 'critical' : 'warn',
        category: 'ops',
        title: `Склад ниже минимума: ${lowStock.length} поз.`,
        metric: lowStock.slice(0, 3).map((x) => `${x.name} (${x.stock}/${x.minStock})`).join(', '),
        detail: 'Пополните критические остатки, чтобы избежать стоп-листа в пиковые часы.',
        impactRub: 0,
        cta: { type: 'tab', tab: 'warehouse', label: 'Открыть склад →' },
        options: [
          { tag: 'Вариант А · Заказ', title: 'Сформировать заявку поставщику', detail: 'В разделе «Склад» авто-заявка соберёт все позиции ниже минимума.', impact: 'За 1 минуту', cta: { type: 'tab', tab: 'warehouse', label: 'Склад' } },
          { tag: 'Вариант Б · Сверка', title: 'Провести быструю инвентаризацию', detail: 'Проверить, не забыли ли списать или оприходовать поставку.', impact: 'Точные остатки', cta: { type: 'tab', tab: 'warehouse', label: 'Инвентаризация' } }
        ]
      });
    }

    const expSoon = expiryList.filter((x) => x && x.expiresDate && daysBetweenIso(todayIso, String(x.expiresDate).slice(0, 10)) <= 2);
    if (expSoon.length > 0) {
      insights.push({
        id: 'warehouse_expiry_soon',
        severity: 'critical',
        category: 'ops',
        title: `Срочно проверить сроки годности (${expSoon.length} поз.)`,
        metric: expSoon.slice(0, 3).map((x) => `${x.name} (до ${x.expiresDate})`).join(', '),
        detail: 'Есть позиции со сроком годности сегодня/завтра или уже просроченные.',
        impactRub: 0,
        cta: { type: 'tab', tab: 'warehouse', label: 'Сроки годности →' },
        options: [
          { tag: 'Вариант А · Распродажа', title: 'Скидка −30,0% на позиции до завтра', detail: 'Продать десерты/молочку со скидкой, чем списать в 0 ₽.', impact: 'Возврат денег', cta: { type: 'tab', tab: 'warehouse', label: 'Сроки' } },
          { tag: 'Вариант Б · Списание', title: 'Списать просрочку со смены', detail: 'Убрать с витрины просроченное, чтобы не рисковать качеством.', impact: 'Стандарт ILLY', cta: { type: 'tab', tab: 'warehouse', label: 'Склад' } }
        ]
      });
    }

    const openInc = incList.filter((i) => i && !isIncidentResolved(i));
    if (openInc.length > 0) {
      const hasCrit = openInc.some((i) => /крит|сроч/i.test(String(i.priority || '')));
      insights.push({
        id: 'open_incidents_alert',
        severity: hasCrit ? 'critical' : 'warn',
        category: 'ops',
        title: `Открытые поломки/задачи: ${openInc.length}`,
        metric: openInc.slice(0, 2).map((i) => i.step || i.text || 'Поломка').join(', '),
        detail: 'Назначьте ответственного или закройте выполненные инциденты.',
        impactRub: 0,
        cta: { type: 'tab', tab: 'incidents', label: 'Открыть поломки →' },
        options: [
          { tag: 'Вариант А · Закрытие', title: 'Закрыть уже решённые задачи', detail: 'Перевести выполненные инциденты в статус «Решена», чтобы очистить очередь.', impact: 'Чистый дашборд', cta: { type: 'tab', tab: 'incidents', label: 'Поломки' } },
          { tag: 'Вариант Б · Ремонт', title: 'Назначить срок и ответственного', detail: 'По критичным поломкам зафиксировать комментарий для смены.', impact: 'Контроль' }
        ]
      });
    }

    const lateChks = chkList.filter((c) => c && c.isLate);
    if (lateChks.length >= 2) {
      const lateRate = pct1(lateChks.length, chkList.length);
      insights.push({
        id: 'checklist_lateness',
        severity: 'warn',
        category: 'ops',
        title: `Опоздания по чек-листам: ${lateChks.length} (${fmtPct1(lateRate)})`,
        metric: `${lateChks.length} из ${chkList.length} чек-листов сданы после дедлайна`,
        detail: 'Проверьте время дедлайнов или персональное назначение блоков в «Смены и планы».',
        impactRub: 0,
        cta: { type: 'tab', tab: 'checklists', label: 'Чек-листы →' },
        options: [
          { tag: 'Вариант А · Назначения', title: 'Персонально закрепить блоки', detail: 'Назначить «Открытие» и «Лайн Чек» на конкретного бариста смены.', impact: 'Ответственность', cta: { type: 'tab', tab: 'planning', label: 'Назначить' } },
          { tag: 'Вариант Б · Дедлайны', title: 'Сдвинуть дедлайн на 15–30 мин', detail: 'Если опоздания системные из-за утреннего потока гостей.', impact: 'Реалистичный тайминг', cta: { type: 'tab', tab: 'checklists', label: 'Блоки' } }
        ]
      });
    }

    const visibleInsights = managerOnly ? insights.filter((it) => it.category === 'ops') : insights;
    const sevWeight = { critical: 0, warn: 1, growth: 2, info: 3 };
    visibleInsights.sort((a, b) => (sevWeight[a.severity] - sevWeight[b.severity]) || ((b.impactRub || 0) - (a.impactRub || 0)));

    let scoreRev = 82;
    if (visibleInsights.some((i) => i.id === 'recent_rev_drop')) scoreRev = 58;
    else if (visibleInsights.some((i) => i.id === 'recent_rev_up')) scoreRev = 92;

    const avgHitList = weekdayStats.filter((w) => !w.isDayOff && w.days > 0);
    const scorePlans = avgHitList.length ? clamp(Math.round(avgHitList.reduce((a, w) => a + w.hitRate, 0) / avgHitList.length + 25), 35, 98) : 75;

    let scoreMenu = 85;
    if (freePriceAnomalies.length > 0) scoreMenu -= 15;
    if (visibleInsights.some((i) => i.id === 'small_checks_upsell')) scoreMenu -= 8;
    scoreMenu = clamp(scoreMenu, 40, 98);

    let scoreOps = 95 - lowStock.length * 4 - openInc.length * 8 - expSoon.length * 10 - Math.min(lateChks.length, 5) * 3;
    scoreOps = clamp(scoreOps, 30, 100);

    const healthScore = managerOnly ? scoreOps : clamp(Math.round(scoreRev * 0.3 + scorePlans * 0.25 + scoreMenu * 0.2 + scoreOps * 0.25), 25, 100);

    const result = {
      ok: true,
      managerOnly,
      healthScore,
      subScores: { revenue: scoreRev, plans: scorePlans, menu: scoreMenu, ops: scoreOps },
      potentialMonthlyRub: managerOnly ? 0 : Math.round(potentialMonthlyRub),
      summary: {
        totalDays,
        totalRev: Math.round(totalRev),
        totalChecks,
        overallAvgDay,
        overallAvgChk,
        overallChkPerDay,
        cashSharePct,
        salesSum: Math.round(salesSum),
        coffeeSharePct: pct1(cofSum, salesSum),
        nonCoffeeSharePct: pct1(nonSum, salesSum),
        reviewSharePct: pct1(revwSum, salesSum)
      },
      monthlyTrend,
      weekdayStats,
      hourlyProfile,
      peakWindow,
      deadHours,
      topProducts,
      productIndex,
      abcSummary,
      freePriceAnomalies,
      staffProfiles,
      baristaStats: staffProfiles,
      forecast,
      anomalies: { surges, dips },
      insights: visibleInsights,
      _cashByDate: cashByDate
    };

    _memoKey = fp;
    _memoVal = result;
    return result;
  }

  // === Dynamic Entity Extraction + Multi-Option NLU ===
  function russianStemToken(word) {
    const clean = String(word || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/gi, '');
    if (clean.length <= 3) return clean;
    return clean.replace(/(ами|ями|ого|ему|ому|ой|ей|ий|ый|ая|яя|ое|ее|ов|ев|а|я|и|ы|е|у|ю|ь)$/i, '');
  }

  function extractEntities(qNorm, a) {
    // 1. Staff match (longest token first, stem matching)
    const matchedStaff = [];
    const tokens = qNorm.split(/[^a-zа-я0-9]+/i).filter((t) => t.length >= 3);
    const tokenStems = tokens.map(russianStemToken);

    (a.staffProfiles || []).forEach((sp) => {
      const firstWord = String(sp.name || '').split(/[\s"«»]/)[0].toLowerCase().replace(/ё/g, 'е');
      const stem = russianStemToken(firstWord);
      if (stem.length < 3) return;
      if (tokenStems.some((ts) => ts === stem || (ts.length >= 4 && stem.startsWith(ts.slice(0, 4))) || (stem.length >= 4 && ts.startsWith(stem.slice(0, 4))))) {
        if (!matchedStaff.some((x) => x.name === sp.name)) matchedStaff.push(sp);
      }
    });

    // 2. Weekday match
    const wdRegexes = [
      [1, /понедел|\bпн\b/], [2, /вторник|\bвт\b/], [3, /сред|\bср\b/],
      [4, /четверг|\bчт\b/], [5, /пятниц|\bпт\b/], [6, /суббот|\bсб\b/], [0, /воскрес|\bвс\b/]
    ];
    let matchedWd = null;
    for (const [wd, re] of wdRegexes) {
      if (re.test(qNorm)) { matchedWd = wd; break; }
    }

    // 3. Months match (up to 2)
    const matchedMonths = [];
    MONTH_STEMS.forEach(([mm, st]) => {
      const re = new RegExp('(?:^|\\s)' + st + '[а-я]*', 'i');
      if (re.test(qNorm)) {
        const found = (a.monthlyTrend || []).find((m) => m.ym.endsWith('-' + mm));
        if (found && !matchedMonths.some((x) => x.ym === found.ym)) matchedMonths.push(found);
      }
    });

    // 4. Specific date match (YYYY-MM-DD or DD.MM)
    let matchedDate = null;
    const isoM = qNorm.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoM) matchedDate = isoM[1];
    else {
      const dmyM = qNorm.match(/\b(\d{1,2})\.(\d{1,2})(?:\.(20\d{2}))?\b/);
      if (dmyM) {
        const dd = String(dmyM[1]).padStart(2, '0');
        const mm = String(dmyM[2]).padStart(2, '0');
        const yr = dmyM[3] || '2026';
        matchedDate = `${yr}-${mm}-${dd}`;
      }
    }

    // 5. Product match (longest product name first)
    let matchedProduct = null;
    const sortedProds = (a.productIndex || []).slice().sort((x, y) => y.name.length - x.name.length);
    for (const p of sortedProds) {
      const pLow = p.name.toLowerCase().replace(/ё/g, 'е');
      if (pLow.length >= 3 && qNorm.includes(pLow)) { matchedProduct = p; break; }
      const pStem = russianStemToken(pLow.split(/\s+/)[0]);
      if (pStem.length >= 4 && tokenStems.includes(pStem)) { matchedProduct = p; break; }
    }

    // 6. Numeric what-if extraction
    const numM = qNorm.match(/(?:на|\+)\s*(\d+(?:[.,]\d+)?)\s*(%|проц|руб|₽|чек)?/);
    const numVal = numM ? Number(numM[1].replace(',', '.')) : null;
    const numUnit = numM && numM[2] ? numM[2] : '';

    return { matchedStaff, matchedWd, matchedMonths, matchedDate, matchedProduct, numVal, numUnit };
  }

  function answerQuestion(query, analysis, state) {
    const qNorm = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
    const a = (analysis && analysis.summary) ? analysis : analyze(state || analysis || {});
    const ins = a.insights || [];
    const ent = extractEntities(qNorm, a);

    // Manager role safety guard on financial topics
    if (a.managerOnly && /выручк|прибыл|расход|план|касс|финанс|прогноз|сравн.*месяц|сколько заработ|что если/.test(qNorm)) {
      const ops = ins.filter((x) => x.category === 'ops');
      return {
        title: '🔧 Операционный фокус (роль: Управляющий)',
        summary: 'Финансовые суммы и выручка доступны только владельцу. Ниже — актуальные операционные приоритеты по смене:',
        metrics: [{ label: 'Операционка', value: `${a.subScores.ops}/100` }, { label: 'Сигналов', value: String(ops.length) }],
        bullets: ops.length ? ops.map((x) => `• ${x.title}: ${x.metric}`) : ['Склад, сроки годности, поломки и чек-листы в норме.'],
        options: ops[0] && ops[0].options ? ops[0].options : [],
        cta: ops[0] ? ops[0].cta : { type: 'tab', tab: 'warehouse', label: 'Склад →' },
        followUps: ['Что со складом и поломками?', 'Какие опоздания по чек-листам?']
      };
    }

    // 1. What-If Simulation ("что если поднять ср. чек на 3 ₽" / "+10% чеков")
    if (!a.managerOnly && /если|смодел|прибав|поднять|сниз/.test(qNorm) && ent.numVal && ent.numVal > 0) {
      const baseDays = 30;
      const chkDay = a.summary.overallChkPerDay || 70;
      const avgChk = a.summary.overallAvgChk || 33;
      const baseMonth = Math.round(chkDay * avgChk * baseDays);
      let liftMonth = 0;
      let scenarioDesc = '';
      if (/чек/.test(qNorm) && !/колич|поток|трафик/.test(qNorm) && !/проц|%/.test(ent.numUnit)) {
        liftMonth = Math.round(ent.numVal * chkDay * baseDays);
        scenarioDesc = `Рост среднего чека на +${ent.numVal} ₽ (${avgChk} → ${round1(avgChk + ent.numVal)} ₽)`;
      } else if (/проц|%/.test(ent.numUnit)) {
        liftMonth = Math.round(baseMonth * (ent.numVal / 100));
        scenarioDesc = `Рост выручки/потока на +${fmtPct1(ent.numVal)}`;
      } else {
        liftMonth = Math.round(ent.numVal * avgChk * baseDays);
        scenarioDesc = `+${ent.numVal} дополнительных чеков в день`;
      }
      const liftPct = pct1(liftMonth, baseMonth);
      return {
        title: `⚡ Моделирование: ${scenarioDesc}`,
        summary: `При текущем потоке (${chkDay} чек/дн, ср. чек ${avgChk} ₽) это даст ~+${fmtRub(liftMonth)}/мес (${fmtPct1(liftPct, true)}).`,
        metrics: [
          { label: 'Текущий темп/мес', value: fmtRub(baseMonth) },
          { label: 'Прирост/мес', value: `+${fmtRub(liftMonth)}` },
          { label: 'Рост в %', value: fmtPct1(liftPct, true) }
        ],
        bullets: [
          `Осторожный эффект (50% реализации): +${fmtRub(Math.round(liftMonth * 0.5))}/мес`,
          `Базовый эффект (100% реализации): +${fmtRub(liftMonth)}/мес`,
          `Оптимистичный эффект (с допродажей десерта): +${fmtRub(Math.round(liftMonth * 1.3))}/мес`
        ],
        options: [
          { tag: 'Вариант А · Чек', title: 'Допродажа сиропа/молока (5 ₽)', detail: 'Нужен апселл каждому 2-му гостю с чёрным кофе.', impact: `+${fmtRub(Math.round(2.5 * chkDay * baseDays))}/мес`, cta: { type: 'tab', tab: 'sales', label: 'Продажи' } },
          { tag: 'Вариант Б · Комбо', title: 'Акция «Кофе + десерт»', detail: 'Поднимает чек сразу на 25–35 ₽ на 15–20% заказов.', impact: `+${fmtRub(liftMonth)}/мес`, cta: { type: 'tab', tab: 'team', label: 'Команда' } }
        ],
        followUps: ['Прогноз на этот месяц', 'Кто из бариста лучше допродаёт?']
      };
    }

    // 2. Staffing Recommendation for a Weekday ("кого поставить на субботу?")
    if (!a.managerOnly && ent.matchedWd != null && /кого|постав|лучше|смен|бариста/.test(qNorm)) {
      const wdName = WD_NAMES_SUN0[ent.matchedWd];
      const ranked = (a.staffProfiles || []).map((sp) => {
        const wRec = sp.byWeekday && sp.byWeekday[wdName];
        const wAvg = wRec && wRec.days > 0 ? Math.round(wRec.rev / wRec.days) : sp.avgRev;
        return { name: sp.name, wDays: wRec ? wRec.days : 0, wAvg, overallAvg: sp.avgRev, addOn: sp.addOnRatio, latePct: sp.latePct, score: sp.efficiencyScore };
      }).sort((x, y) => (y.wAvg - x.wAvg) || (y.score - x.score));
      const top1 = ranked[0];
      const top2 = ranked[1];
      return {
        title: `📅 Кого ставить в ${WD_FULL_SUN0[ent.matchedWd]} (${wdName})`,
        summary: top1
          ? `Лучший выбор на ${wdName}: ${top1.name} (средняя выручка ${fmtRub(top1.wAvg)}${top1.wDays ? ` за ${top1.wDays} см. в ${wdName}` : ' в целом'}).`
          : 'Недостаточно данных по сменам для рейтинга.',
        metrics: ranked.slice(0, 3).map((r) => ({ label: r.name, value: `${fmtRub(r.wAvg)}/дн` })),
        bullets: ranked.map((r, idx) => `${idx + 1}. ${r.name}: ${fmtRub(r.wAvg)}/дн · допы ${r.addOn} · опозданий ${fmtPct1(r.latePct)} · рейтинг ${r.score}/100`),
        options: [
          top1 ? { tag: 'Вариант А · Максимум выручки', title: `Поставить ${top1.name}`, detail: `Наивысшая ожидаемая выручка в ${wdName} и стабильный средний чек.`, impact: fmtRub(top1.wAvg), cta: { type: 'tab', tab: 'planning', label: 'Назначить' } } : null,
          top2 ? { tag: 'Вариант Б · Усиление в 2 руки', title: `Пара ${top1.name} + ${top2.name}`, detail: 'Актуально на пиковые часы 10:00–15:00 для ускорения очереди.', impact: '0 потерь в пик', cta: { type: 'tab', tab: 'planning', label: 'График' } } : null
        ].filter(Boolean),
        cta: { type: 'tab', tab: 'planning', label: 'Открыть Смены и планы →' },
        followUps: top1 ? [`Разбор: ${top1.name}`, `Что с планом на ${wdName}?`] : []
      };
    }

    // 3. Head-to-Head Comparison of 2+ Employees
    if (!a.managerOnly && ent.matchedStaff.length >= 2) {
      const b1 = ent.matchedStaff[0];
      const b2 = ent.matchedStaff[1];
      const revDiffPct = pct1(b1.avgRev - b2.avgRev, b2.avgRev);
      const chkDiffPct = pct1(b1.avgChk - b2.avgChk, b2.avgChk);
      const leaderRev = b1.avgRev >= b2.avgRev ? b1 : b2;
      const leaderAdd = b1.addOnRatio >= b2.addOnRatio ? b1 : b2;
      return {
        title: `⚖️ Сравнение: ${b1.name} vs ${b2.name}`,
        summary: `По выручке/день впереди ${leaderRev.name} (${fmtRub(leaderRev.avgRev)}), по доппродажам лидирует ${leaderAdd.name} (коэфф. ${leaderAdd.addOnRatio}).`,
        metrics: [
          { label: b1.name, value: `${fmtRub(b1.avgRev)} · ${b1.avgChk} ₽` },
          { label: b2.name, value: `${fmtRub(b2.avgRev)} · ${b2.avgChk} ₽` },
          { label: 'Разница выручки', value: fmtPct1(revDiffPct, true) }
        ],
        bullets: [
          `Выручка за смену: ${b1.name} ${fmtRub(b1.avgRev)} (${b1.days} см.) vs ${b2.name} ${fmtRub(b2.avgRev)} (${b2.days} см.) — разница ${fmtPct1(revDiffPct, true)}`,
          `Средний чек: ${b1.avgChk} ₽ vs ${b2.avgChk} ₽ (${fmtPct1(chkDiffPct, true)})`,
          `Доппродажи (не-кофе/кофе): ${b1.addOnRatio} vs ${b2.addOnRatio}`,
          `Дисциплина чек-листов (опоздания): ${fmtPct1(b1.latePct)} vs ${fmtPct1(b2.latePct)}`
        ],
        options: [
          { tag: 'Вариант А · Синергия', title: `Обмен опытом ${leaderAdd.name} → партнёру`, detail: 'Передать скрипт допродаж и работу с витриной.', impact: '+5,0–8,0% чек', cta: { type: 'tab', tab: 'team', label: 'Команда' } },
          { tag: 'Вариант Б · Расписание', title: `Ставить ${leaderRev.name} на Пт–Вс`, detail: 'Использовать сильного продавца в дни максимального трафика.', impact: 'Макс. касса', cta: { type: 'tab', tab: 'planning', label: 'График' } }
        ],
        cta: { type: 'tab', tab: 'team', label: 'Открыть Команду →' },
        followUps: [`Разбор: ${b1.name}`, `Разбор: ${b2.name}`]
      };
    }

    // 4. Single Employee 360° Dossier
    if (!a.managerOnly && ent.matchedStaff.length === 1) {
      const sp = ent.matchedStaff[0];
      const upsidePerShift = sp.vsTeamChkPct < 0 ? Math.max(0, Math.round((a.summary.overallAvgChk - sp.avgChk) * sp.chkPerDay)) : 0;
      return {
        title: `👤 Досье сотрудника: ${sp.name}`,
        summary: `Индекс эффективности: ${sp.efficiencyScore}/100. За ${sp.days} одиночных смен средняя выручка ${fmtRub(sp.avgRev)} (${fmtPct1(sp.vsTeamRevPct, true)} к среднему по кофейне).`,
        metrics: [
          { label: 'Выручка / смена', value: fmtRub(sp.avgRev) },
          { label: 'Средний чек', value: `${sp.avgChk} ₽` },
          { label: 'Коэфф. допов', value: String(sp.addOnRatio) },
          { label: 'Опоздания', value: fmtPct1(sp.latePct) }
        ],
        bullets: [
          `Поток: ${sp.chkPerDay} чек/дн · доля безнала: ${fmtPct1(sp.cardPct)}`,
          sp.bestWeekday ? `Лучший день недели: ${sp.bestWeekday.day} (${fmtRub(sp.bestWeekday.avgRev)} за ${sp.bestWeekday.days} см.)` : 'Мало данных по дням недели',
          sp.topProducts.length ? `Топ продаж на смене: ${sp.topProducts.slice(0, 3).map((x) => x.name).join(', ')}` : 'Нет детальных продаж по сменам',
          ...(sp.strengths.length ? [`Сильные стороны: ${sp.strengths.join('; ')}`] : []),
          ...(sp.growthAreas.length ? [`Зоны роста: ${sp.growthAreas.join('; ')}`] : [])
        ],
        options: [
          { tag: 'Вариант А · Рост чека', title: 'Цель по доппродажам на смену', detail: upsidePerShift > 0 ? `Подтянуть средний чек до ${a.summary.overallAvgChk} ₽ даст +${fmtRub(upsidePerShift)}/смену.` : 'Удерживать высокий коэффициент допродаж через сезонное меню.', impact: upsidePerShift > 0 ? `+${fmtRub(upsidePerShift * 15)}/мес` : 'Удержание', cta: { type: 'tab', tab: 'team', label: 'Табель и ставки' } },
          { tag: 'Вариант Б · График', title: sp.bestWeekday ? `Закрепить за ${sp.bestWeekday.day} и выходными` : 'Оптимизировать график смен', detail: 'Ставить на дни, где у сотрудника максимальная конверсия.', impact: 'Стабильный план', cta: { type: 'tab', tab: 'planning', label: 'График' } }
        ],
        cta: { type: 'tab', tab: 'team', label: 'Открыть Команду →' },
        followUps: ['Сравнить всех бариста', 'Кого поставить на субботу?']
      };
    }

    // 5. Specific Date Breakdown
    if (!a.managerOnly && ent.matchedDate && a._cashByDate && a._cashByDate.has(ent.matchedDate)) {
      const c = a._cashByDate.get(ent.matchedDate);
      const rev = cashRev(c);
      const wd = weekdaySun0(ent.matchedDate);
      const pl = resolvePlanForWeekday((state && state.plans) || [], wd);
      const planPct = pct1(rev, pl.rev);
      const avgC = c.checks > 0 ? round1(rev / c.checks) : 0;
      return {
        title: `📆 Разбор смены ${ent.matchedDate} (${pl.day})`,
        summary: `Выручка ${fmtRub(rev)} (${fmtPct1(planPct)} от плана ${fmtRub(pl.rev)}). Работал(а): ${c.barista || 'Бариста'}.`,
        metrics: [
          { label: 'Выручка', value: fmtRub(rev) },
          { label: 'План %', value: fmtPct1(planPct) },
          { label: 'Чеков / Ср. чек', value: `${c.checks} / ${avgC} ₽` }
        ],
        bullets: [
          `Наличные: ${fmtRub(c.cash)} (${fmtPct1(pct1(c.cash, rev))}) · Безнал: ${fmtRub(c.card)} (${fmtPct1(pct1(c.card, rev))})`,
          c.topItems ? `Хиты дня: ${c.topItems}` : 'Нет данных по хитам дня',
          `Кофе: ${c.coffeeQty || 0} шт · Не-кофе: ${c.nonCoffeeQty || 0} шт`
        ],
        options: [
          { tag: 'Вариант А', title: 'Открыть этот день в Финансах', detail: 'Посмотреть детализацию чеков и продаж за эту дату.', impact: 'Детали', cta: { type: 'tab', tab: 'finances', label: 'Финансы' } }
        ],
        followUps: ['Где аномальные провалы и рекорды?', 'Что с планами на неделю?']
      };
    }

    // 6. Month-vs-Month Comparison (2 Months)
    if (!a.managerOnly && ent.matchedMonths.length >= 2) {
      const m1 = ent.matchedMonths[0];
      const m2 = ent.matchedMonths[1];
      const revPct = pct1(m2.avgDay - m1.avgDay, m1.avgDay);
      const chkPct = pct1(m2.chkPerDay - m1.chkPerDay, m1.chkPerDay);
      const avgChkPct = pct1(m2.avgChk - m1.avgChk, m1.avgChk);
      return {
        title: `📊 Сравнение: ${m1.label} vs ${m2.label}`,
        summary: `Выручка/день изменилась на ${fmtPct1(revPct, true)}, поток чеков — на ${fmtPct1(chkPct, true)}, средний чек — на ${fmtPct1(avgChkPct, true)}.`,
        metrics: [
          { label: m1.shortLabel + ' ⌀/дн', value: fmtRub(m1.avgDay) },
          { label: m2.shortLabel + ' ⌀/дн', value: fmtRub(m2.avgDay) },
          { label: 'Динамика', value: fmtPct1(revPct, true) }
        ],
        bullets: [
          `Чеков в день: ${m1.chkPerDay} → ${m2.chkPerDay} (${fmtPct1(chkPct, true)})`,
          `Средний чек: ${m1.avgChk} ₽ → ${m2.avgChk} ₽ (${fmtPct1(avgChkPct, true)})`,
          `Доля безнала: ${fmtPct1(m1.cardPct)} → ${fmtPct1(m2.cardPct)}`
        ],
        options: [
          { tag: 'Вариант А · Фокус', title: avgChkPct < 0 ? 'Подтянуть средний чек к уровню прошлого периода' : 'Удержать темп роста трафика', detail: `Разница в среднем чеке ${round1(m2.avgChk - m1.avgChk)} ₽ напрямую влияет на итоговую маржу.`, impact: 'Управляемый рост', cta: { type: 'tab', tab: 'sales', label: 'Меню и продажи' } },
          { tag: 'Вариант Б · Прогноз', title: 'Посмотреть прогноз на текущий месяц', detail: 'Оценить, на какую сумму выйдет точка по текущему темпу.', impact: '3 сценария', cta: { type: 'tab', tab: 'finances', label: 'Финансы' } }
        ],
        followUps: ['Прогноз на этот месяц', 'ABC анализ меню']
      };
    }

    // 7. Single Month Deep Dive (skip if explicitly asking for a forecast)
    if (!a.managerOnly && ent.matchedMonths.length === 1 && !/прогноз|сколько заработ|конец месяца|выйдем/.test(qNorm)) {
      const m = ent.matchedMonths[0];
      return {
        title: `🗓 Итоги месяца: ${m.label}`,
        summary: `За ${m.days} смен выручка составила ${fmtRub(m.rev)} (${fmtRub(m.avgDay)}/день), ${m.checks} чеков со средним чеком ${m.avgChk} ₽.`,
        metrics: [
          { label: 'Выручка', value: fmtRub(m.rev) },
          { label: 'В день ⌀', value: fmtRub(m.avgDay) },
          { label: 'Ср. чек', value: `${m.avgChk} ₽` },
          { label: 'Безнал %', value: fmtPct1(m.cardPct) }
        ],
        bullets: [
          `Поток: ${m.chkPerDay} чеков/день · Наличные: ${fmtPct1(100 - m.cardPct)}`,
          m.bestDay ? `Лучший день: ${m.bestDay.date} (${fmtRub(m.bestDay.rev)}, ${m.bestDay.barista})` : '',
          m.worstDay ? `Самый слабый день: ${m.worstDay.date} (${fmtRub(m.worstDay.rev)}, ${m.worstDay.barista})` : '',
          m.avgDayDeltaPct ? `К прошлому месяцу: ${fmtPct1(m.avgDayDeltaPct, true)} по выручке/день` : ''
        ].filter(Boolean),
        options: [
          { tag: 'Вариант А', title: 'Сравнить с другим месяцем', detail: 'Напишите, например: «сравни август и ноябрь».', impact: 'Динамика' },
          { tag: 'Вариант Б', title: 'Прогноз конца месяца', detail: 'Оценка финальной выручки по текущему темпу.', impact: '3 сценария', cta: { type: 'tab', tab: 'finances', label: 'Финансы' } }
        ],
        followUps: ['Прогноз на этот месяц', 'Где проседаем и что исправить?']
      };
    }

    // 8. Specific Product Card
    if (!a.managerOnly && ent.matchedProduct) {
      const p = ent.matchedProduct;
      return {
        title: `☕ Позиция: ${p.name} (Класс ${p.abcClass})`,
        summary: `Выручка ${fmtRub(p.sum)} (${fmtPct1(p.sharePct)} от всех продаж), продано ${p.qty} шт. по средней цене ${p.avgPrice} ₽.`,
        metrics: [
          { label: 'Выручка', value: fmtRub(p.sum) },
          { label: 'Доля меню', value: fmtPct1(p.sharePct) },
          { label: 'Класс ABC', value: p.abcClass },
          { label: 'Тренд 14 дн.', value: p.prev14Sum > 0 ? fmtPct1(p.trendPct, true) : '—' }
        ],
        bullets: [
          `Накопленная доля в рейтинге меню: ${fmtPct1(p.cumSharePct)}`,
          p.topBarista ? `Больше всего продаёт: ${p.topBarista}` : '',
          p.prev14Sum > 0 ? `Последние 14 дней: ${fmtRub(p.recent14Sum)} против ${fmtRub(p.prev14Sum)} ранее` : ''
        ].filter(Boolean),
        options: [
          { tag: 'Вариант А · Промо', title: 'Связать в комбо с хитом', detail: 'Если класс B/C — предлагать в паре с Американо/Капучино.', impact: 'Рост ср. чека', cta: { type: 'tab', tab: 'sales', label: 'Продажи' } },
          { tag: 'Вариант Б · ТТК', title: 'Проверить фудкост по техкарте', detail: 'Убедиться, что маржа позиции выше 65,0%.', impact: 'Контроль маржи', cta: { type: 'tab', tab: 'team', label: 'ТТК' } }
        ],
        followUps: ['ABC анализ меню', 'Что по меню и чекам?']
      };
    }

    // 9. Specific Weekday Analysis
    if (!a.managerOnly && ent.matchedWd != null) {
      const w = (a.weekdayStats || []).find((x) => x.wd === ent.matchedWd);
      if (w) {
        return {
          title: `📅 Аналитика: ${WD_FULL_SUN0[w.wd]} (${w.day})`,
          summary: w.isDayOff
            ? `${w.day} отмечен как выходной.`
            : `Средний факт ${fmtRub(w.avgRev)} за ${w.days} дн. при плане ${fmtRub(w.curPlanRev)} (откл. ${fmtPct1(w.gapPct, true)}, выполнено ${w.hitCount}/${w.days} · ${fmtPct1(w.hitRate)}).`,
          metrics: [
            { label: 'Факт ⌀', value: fmtRub(w.avgRev) },
            { label: 'План', value: fmtRub(w.curPlanRev) },
            { label: 'Выполнение', value: fmtPct1(w.hitRate) },
            { label: 'Рек. план', value: fmtRub(w.recPlanRev) }
          ],
          bullets: [
            `Среднее чеков: ${w.avgChecks} шт. · Средний чек: ${w.avgChk} ₽`,
            w.bestBarista ? `Сильнейший бариста в ${w.day}: ${w.bestBarista.name} (${fmtRub(w.bestBarista.avgRev)}/дн)` : ''
          ].filter(Boolean),
          options: [
            { tag: 'Вариант А · План', title: `Установить план ${fmtRub(w.recPlanRev)}`, detail: 'Калибровка цели (+5,0% к реальному факту).', impact: 'Точный KPI', cta: { type: 'calibrate_plans', label: 'Калибровать' } },
            { tag: 'Вариант Б · Смена', title: `Подобрать бариста на ${w.day}`, detail: 'Поставить сотрудника с лучшим средним чеком.', impact: '+5,0–10,0%', cta: { type: 'tab', tab: 'planning', label: 'График' } }
          ],
          followUps: [`Кого поставить в ${w.day}?`, 'Что с планами на неделю?']
        };
      }
    }

    // 10. Monthly Forecast
    if (!a.managerOnly && /прогноз|сколько заработ|конец месяца|выйдем/.test(qNorm)) {
      const f = a.forecast;
      if (!f) {
        return { title: '📈 Прогноз месяца', summary: 'Недостаточно закрытых смен для расчёта прогноза.', bullets: [], options: [], followUps: ['Где проседаем?'] };
      }
      return {
        title: `📈 Прогноз на ${f.label} (3 сценария)`,
        summary: `За ${f.elapsedDays} из ${f.totalDaysInMonth} дней собрано ${fmtRub(f.currentRev)} (темп ${fmtRub(f.paceAvgDay)}/день). Базовый прогноз месяца: ${fmtRub(f.base)}.`,
        metrics: [
          { label: 'Осторожный (−8,0%)', value: fmtRub(f.conservative) },
          { label: 'Базовый темп', value: fmtRub(f.base) },
          { label: 'С апселлом (+10,0%)', value: fmtRub(f.optimistic) }
        ],
        bullets: [
          f.vsPrevMonthPct ? `К прошлому месяцу базовый прогноз: ${fmtPct1(f.vsPrevMonthPct, true)}` : '',
          `Потенциал допродаж для выхода в оптимистичный сценарий: +${fmtRub(a.potentialMonthlyRub)}/мес`
        ].filter(Boolean),
        options: [
          { tag: 'Вариант А · База', title: 'Удержать текущий темп', detail: 'Контролировать наличие хитов на складе и выход бариста по графику.', impact: fmtRub(f.base), cta: { type: 'tab', tab: 'warehouse', label: 'Склад' } },
          { tag: 'Вариант Б · Ускорение', title: 'Включить фокус на средний чек', detail: 'Если поднять чек на +3 ₽ — выходим в верхний сценарий.', impact: fmtRub(f.optimistic), cta: { type: 'tab', tab: 'sales', label: 'Продажи' } }
        ],
        followUps: ['Что если поднять чек на 3 ₽?', 'Где проседаем?']
      };
    }

    // 11. ABC Menu Analysis
    if (!a.managerOnly && /\babc\b|абс|ассортимент|убрать|продвигать|падающ|растущ/.test(qNorm)) {
      const abc = a.abcSummary;
      return {
        title: '🏆 ABC-анализ меню и тренды позиций',
        summary: `Класс A (${abc.A.count} поз.) даёт ${fmtPct1(abc.A.sharePct)} выручки, класс B (${abc.B.count} поз.) — ${fmtPct1(abc.B.sharePct)}, класс C (${abc.C.count} поз.) — ${fmtPct1(abc.C.sharePct)}.`,
        metrics: [
          { label: `A (${abc.A.count} поз.)`, value: fmtPct1(abc.A.sharePct) },
          { label: `B (${abc.B.count} поз.)`, value: fmtPct1(abc.B.sharePct) },
          { label: `C (${abc.C.count} поз.)`, value: fmtPct1(abc.C.sharePct) }
        ],
        bullets: [
          `Топ-3 драйвера: ${(a.topProducts || []).slice(0, 3).map((p) => `${p.name} (${fmtPct1(p.sharePct)})`).join(', ')}`,
          abc.risingStars.length ? `Растут за 14 дн.: ${abc.risingStars.map((p) => `${p.name} (${fmtPct1(p.trendPct, true)})`).join(', ')}` : 'Явно растущих позиций за 14 дней не выявлено',
          abc.fadingItems.length ? `Просели за 14 дн.: ${abc.fadingItems.map((p) => `${p.name} (${fmtPct1(p.trendPct, true)})`).join(', ')}` : 'Критично падающих позиций за 14 дней нет'
        ],
        options: [
          { tag: 'Вариант А · Оптимизация', title: 'Сократить балласт класса C', detail: 'Убрать неходовые позиции с долгим сроком хранения, чтобы не морозить деньги.', impact: 'Меньше списаний', cta: { type: 'tab', tab: 'sales', label: 'Таблица продаж' } },
          { tag: 'Вариант Б · Маржа', title: 'Продвигать растущие позиции класса B', detail: 'Вынести растущие напитки на видное место меню-борда.', impact: '+4,0–7,0% выручки' }
        ],
        followUps: ['Что по меню и чекам?', 'Как работает Капучино?']
      };
    }

    // 12. Outlier Anomalies ("аномалии / рекорды / провалы")
    if (!a.managerOnly && /аномал|провал|рекорд|худш|лучш дн|почему упал/.test(qNorm)) {
      const { surges, dips } = a.anomalies || { surges: [], dips: [] };
      return {
        title: '⚡ Аномальные дни (рекорды и провалы)',
        summary: `Найдено ${surges.length} сильных всплесков и ${dips.length} резких просадок (отклонение ≥ 22,0% от нормы дня недели).`,
        metrics: [
          { label: 'Макс. всплеск', value: surges[0] ? `${fmtRub(surges[0].rev)} (${fmtPct1(surges[0].devPct, true)})` : '—' },
          { label: 'Макс. провал', value: dips[0] ? `${fmtRub(dips[0].rev)} (${fmtPct1(dips[0].devPct, true)})` : '—' }
        ],
        bullets: [
          ...surges.slice(0, 3).map((x) => `🟢 ${x.date} (${x.day}): ${fmtRub(x.rev)} — ${fmtPct1(x.devPct, true)} к норме (${x.barista})`),
          ...dips.slice(0, 3).map((x) => `🔴 ${x.date} (${x.day}): ${fmtRub(x.rev)} — ${fmtPct1(x.devPct, true)} к норме (${x.barista})`)
        ],
        options: [
          { tag: 'Вариант А', title: 'Разобрать лучший день', detail: surges[0] ? `Спросите: «что было ${surges[0].date}» для детального разбора.` : 'Изучите хиты рекордных дней.', impact: 'Повторить успех' },
          { tag: 'Вариант Б', title: 'Проверить провалы по чек-листам', detail: 'Сверить даты просадок с поломками и опозданиями.', impact: 'Профилактика', cta: { type: 'tab', tab: 'incidents', label: 'Поломки' } }
        ],
        followUps: surges[0] ? [`Что было ${surges[0].date}?`, `Что было ${dips[0] ? dips[0].date : ''}?`.trim()] : []
      };
    }

    // 13. Systemic Intents (Plans, Hours, Team, Menu, Finance, Ops, Growth, Default Synthesis)
    if (!a.managerOnly && /план|график|выходн|недел/.test(qNorm)) {
      const over = (a.weekdayStats || []).filter((w) => w.status === 'overstated');
      const best = (a.weekdayStats || []).slice().sort((x, y) => y.avgRev - x.avgRev)[0];
      return {
        title: '📅 Разбор планов и дней недели',
        summary: over.length ? `Планы завышены в ${over.map((w) => w.day).join(', ')} — команда редко достигает цели.` : 'Планы по дням недели в целом соответствуют факту.',
        metrics: best ? [{ label: 'Сильнейший день', value: `${best.day} (${fmtRub(best.avgRev)})` }, { label: 'Завышено дней', value: String(over.length) }] : [],
        bullets: (a.weekdayStats || []).filter((w) => !w.isDayOff).map((w) => `${w.day}: факт ${fmtRub(w.avgRev)} vs план ${fmtRub(w.curPlanRev)} (вып. ${fmtPct1(w.hitRate)}) → рек. ${fmtRub(w.recPlanRev)}`),
        options: [
          { tag: 'Вариант А · Быстро', title: 'Откалибровать планы на +5,0% к факту', detail: 'Одной кнопкой обновить цели Пн–Вс в Google Таблице.', impact: 'Реалистичный KPI', cta: { type: 'calibrate_plans', label: '✨ Калибровать' } },
          { tag: 'Вариант Б · Ручной', title: 'Настроить график и смены вручную', detail: 'Открыть таблицу Пн–Вс и задать смены.', impact: 'Гибкость', cta: { type: 'tab', tab: 'planning', label: 'Смены и планы' } }
        ],
        cta: over.length ? { type: 'calibrate_plans', label: '✨ Откалибровать планы Пн–Вс' } : { type: 'tab', tab: 'planning', label: 'Открыть Смены и планы →' },
        followUps: ['Кого поставить на субботу?', 'Прогноз на этот месяц']
      };
    }

    if (!a.managerOnly && /час|пик|утро|вечер|закрыв|открыв|расписан/.test(qNorm)) {
      const hasHr = Array.isArray(a.hourlyProfile) && a.hourlyProfile.length > 0;
      return {
        title: '🕒 Почасовой профиль трафика',
        summary: hasHr && a.peakWindow ? `Главный пик: ${a.peakWindow.from}–${a.peakWindow.to} (${fmtPct1(a.peakWindow.sharePct)} всей выручки).` : 'Почасовая статистика появится после синхронизации транзакций.',
        metrics: hasHr && a.peakWindow ? [{ label: 'Пиковое окно', value: `${a.peakWindow.from}–${a.peakWindow.to}` }, { label: 'Доля пика', value: fmtPct1(a.peakWindow.sharePct) }, { label: 'Тихих часов', value: String((a.deadHours || []).length) }] : [],
        bullets: hasHr
          ? [...(a.deadHours || []).map((h) => `🔴 Слабый час ${h.label}: ${h.chkPerDay} чек/дн (${fmtRub(h.rev)})`), ...a.hourlyProfile.filter((h) => h.zone === 'peak').map((h) => `🟢 Пиковый час ${h.label}: ${h.chkPerDay} чек/дн (${fmtPct1(h.sharePct)} выручки)`)]
          : ['Нажмите ↻ для загрузки агрегата транзакций с сервера.'],
        options: (ins.find((x) => x.id === 'dead_shift_hours') || {}).options || [{ tag: 'Вариант А', title: 'Проверить график смен', detail: 'Сопоставить часы работы 07:30–22:30 с фактическим потоком.', impact: 'Экономия ФОТ', cta: { type: 'tab', tab: 'planning', label: 'График' } }],
        cta: { type: 'tab', tab: 'planning', label: 'Открыть график смен →' },
        followUps: ['Кого поставить на субботу?', 'Где проседаем?']
      };
    }

    if (!a.managerOnly && /команд|бариста|сотрудник|смен|кто лучш|персонал/.test(qNorm)) {
      const bs = a.staffProfiles || [];
      const topRev = bs.slice().sort((x, y) => y.avgRev - x.avgRev)[0];
      const topUps = bs.slice().sort((x, y) => y.addOnRatio - x.addOnRatio)[0];
      return {
        title: '👥 Сравнительный анализ бариста',
        summary: bs.length ? `Лидер по выручке/день: ${topRev.name} (${fmtRub(topRev.avgRev)}). Лидер по доппродажам: ${topUps.name} (коэфф. ${topUps.addOnRatio}).` : 'Недостаточно одиночных смен для сравнения.',
        metrics: topRev ? [{ label: 'Топ выручка', value: `${topRev.name}` }, { label: 'Топ допродажи', value: `${topUps.name}` }, { label: 'Сотрудников', value: String(bs.length) }] : [],
        bullets: bs.map((b) => `${b.name} (${b.days} см.): ${fmtRub(b.avgRev)}/дн (${fmtPct1(b.vsTeamRevPct, true)}) · чек ${b.avgChk} ₽ · допы ${b.addOnRatio} · опозд. ${fmtPct1(b.latePct)}`),
        options: (ins.find((x) => x.id === 'barista_upsell_gap') || {}).options || [{ tag: 'Вариант А', title: 'Перейти в раздел Команда', detail: 'Посмотреть ставки, табель и личные показатели.', impact: 'Контроль ФОТ', cta: { type: 'tab', tab: 'team', label: 'Команда' } }],
        cta: { type: 'tab', tab: 'team', label: 'Команда и табель →' },
        followUps: bs.slice(0, 2).map((b) => `Разбор: ${b.name}`)
      };
    }

    if (!a.managerOnly && /меню|кофе|чек|сироп|десерт|продаж|хит|товар/.test(qNorm)) {
      const top5 = (a.topProducts || []).slice(0, 5);
      return {
        title: '☕ Меню и структура чеков',
        summary: `Доля кофе: ${fmtPct1(a.summary.coffeeSharePct)}, не-кофе и добавки: ${fmtPct1(a.summary.nonCoffeeSharePct)}, прочее: ${fmtPct1(a.summary.reviewSharePct)}.`,
        metrics: [
          { label: 'Кофе', value: fmtPct1(a.summary.coffeeSharePct) },
          { label: 'Не-кофе / Допы', value: fmtPct1(a.summary.nonCoffeeSharePct) },
          { label: 'Прочее', value: fmtPct1(a.summary.reviewSharePct) }
        ],
        bullets: top5.map((p, i) => `${i + 1}. ${p.name} [${p.abcClass}] — ${fmtRub(p.sum)} (${fmtPct1(p.sharePct)}, ${p.qty} шт.)`)
          .concat(ins.filter((x) => x.category === 'menu').map((x) => `💡 ${x.title}: ${x.metric}`)),
        options: (ins.find((x) => x.id === 'small_checks_upsell') || ins.find((x) => x.id === 'traffic_up_check_down') || {}).options || [],
        cta: { type: 'tab', tab: 'sales', label: 'Топ продаж →' },
        followUps: ['ABC анализ меню', 'Что если поднять чек на 3 ₽?']
      };
    }

    if (!a.managerOnly && /финанс|касс|налич|безнал|расход|прибыл|счетчик|деньг/.test(qNorm)) {
      return {
        title: '💰 Финансы и кассовый контроль',
        summary: `Выручка за ${a.summary.totalDays} дн.: ${fmtRub(a.summary.totalRev)} (ср. ${fmtRub(a.summary.overallAvgDay)}/дн). Доля наличных: ${fmtPct1(a.summary.cashSharePct)}.`,
        metrics: [
          { label: 'Выручка', value: fmtRub(a.summary.totalRev) },
          { label: 'В день ⌀', value: fmtRub(a.summary.overallAvgDay) },
          { label: 'Наличные %', value: fmtPct1(a.summary.cashSharePct) }
        ],
        bullets: ins.filter((x) => x.category === 'finance' || x.category === 'revenue').map((x) => `• ${x.title} — ${x.metric}`),
        options: (ins.find((x) => x.id === 'cash_no_counters') || ins.find((x) => x.id === 'expenses_missing') || {}).options || [],
        cta: { type: 'tab', tab: 'finances', label: 'Открыть финансы →' },
        followUps: ['Прогноз на этот месяц', 'Где проседаем?']
      };
    }

    if (/склад|остат|поломк|чек-лист|дисциплин|опозд/.test(qNorm)) {
      const ops = ins.filter((x) => x.category === 'ops');
      return {
        title: '🔧 Операционка: склад, поломки и чек-листы',
        summary: ops.length ? `Найдено ${ops.length} операционных сигналов, требующих внимания.` : 'На складе, по поломкам и чек-листам всё чисто!',
        metrics: [{ label: 'Операционка', value: `${a.subScores.ops}/100` }, { label: 'Сигналов', value: String(ops.length) }],
        bullets: ops.map((x) => `• ${x.title}: ${x.metric}`),
        options: ops[0] && ops[0].options ? ops[0].options : [],
        cta: ops[0] ? ops[0].cta : { type: 'tab', tab: 'warehouse', label: 'Открыть склад →' },
        followUps: ['Где проседаем?', 'Как работают бариста?']
      };
    }

    if (!a.managerOnly && /выручк|выраст|увелич|заработ|рост|резерв/.test(qNorm)) {
      const growths = ins.filter((x) => x.severity === 'growth' || (x.impactRub || 0) > 0);
      return {
        title: '🚀 Точки роста выручки',
        summary: a.potentialMonthlyRub > 0 ? `Расчётный потенциал роста: до +${fmtRub(a.potentialMonthlyRub)}/мес без увеличения аренды.` : 'Основные точки роста — работа со средним чеком и допродажами.',
        metrics: [{ label: 'Резерв/мес', value: `+${fmtRub(a.potentialMonthlyRub)}` }, { label: 'Ср. чек', value: `${a.summary.overallAvgChk} ₽` }],
        bullets: growths.length ? growths.map((g) => `• ${g.title} (${g.impactRub ? '+' + fmtRub(g.impactRub) + '/мес' : g.metric})`) : ['Сфокусируйтесь на допродаже сиропов и десертов к каждому третьему чеку.'],
        options: growths[0] && growths[0].options ? growths[0].options : [],
        cta: growths[0] ? growths[0].cta : { type: 'tab', tab: 'sales', label: 'Открыть продажи →' },
        followUps: ['Что если поднять чек на 3 ₽?', 'ABC анализ меню']
      };
    }

    // Default / Executive Synthesis
    const topIssues = ins.slice(0, 4);
    return {
      title: `🧠 Диагностика кофейни · Индекс здоровья ${a.healthScore}/100`,
      summary: a.potentialMonthlyRub > 0
        ? `Найдено ${ins.length} инсайтов. Расчётный резерв роста: +${fmtRub(a.potentialMonthlyRub)}/мес.`
        : `Проанализировано ${a.summary.totalDays} смен. Главные акценты ниже.`,
      metrics: [
        { label: 'Индекс', value: `${a.healthScore}/100` },
        { label: 'Сигналов', value: String(ins.length) },
        ...(a.potentialMonthlyRub > 0 ? [{ label: 'Потенциал', value: `+${fmtRub(a.potentialMonthlyRub)}/мес` }] : [])
      ],
      bullets: topIssues.length
        ? topIssues.map((x) => `${x.severity === 'critical' ? '🔴' : (x.severity === 'warn' ? '🟠' : '🟢')} ${x.title} — ${x.metric}`)
        : ['Критичных отклонений не обнаружено — кофейня работает стабильно.'],
      options: (topIssues[0] && topIssues[0].options) ? topIssues[0].options : [],
      cta: topIssues[0] ? topIssues[0].cta : null,
      followUps: a.managerOnly ? ['Что со складом и поломками?'] : ['Как увеличить выручку?', 'Что с планами на неделю?', 'Прогноз на этот месяц']
    };
  }

  const api = { analyze, answerQuestion, clearCache, round1, pct1, fmtPct1 };
  if (typeof window !== 'undefined') window.CoffeeAdvisor = api;
  if (typeof globalThis !== 'undefined') globalThis.CoffeeAdvisor = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
