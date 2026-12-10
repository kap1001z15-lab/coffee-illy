/* Coffee Illy ERP — Owner & Manager Analytical Advisor (v100.8.0) */
(function (rootScope) {
  'use strict';

  const WD_NAMES_SUN0 = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const WD_ORDER_MON = [1, 2, 3, 4, 5, 6, 0];
  const MONTH_RU = {
    '01': 'Январь', '02': 'Февраль', '03': 'Март', '04': 'Апрель',
    '05': 'Май', '06': 'Июнь', '07': 'Июль', '08': 'Август',
    '09': 'Сентябрь', '10': 'Октябрь', '11': 'Ноябрь', '12': 'Декабрь'
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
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
    const msA = Date.UTC(a.y, a.m - 1, a.d);
    const msB = Date.UTC(b.y, b.m - 1, b.d);
    return Math.round((msB - msA) / 86400000);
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

  function analyze(state, opts) {
    const st = state || {};
    const options = opts || {};
    const managerOnly = !!options.managerOnly;
    const todayIso = String(options.todayIso || st.today || '').slice(0, 10) || '2026-12-10';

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
    const txA = (st.txAnalytics && typeof st.txAnalytics === 'object') ? st.txAnalytics : null;

    const totalDays = cashList.length;
    const totalRev = cashList.reduce((a, c) => a + cashRev(c), 0);
    const totalCashAmt = cashList.reduce((a, c) => a + (Number(c.cash) || 0), 0);
    const totalCardAmt = cashList.reduce((a, c) => a + (Number(c.card) || 0), 0);
    const totalChecks = cashList.reduce((a, c) => a + (Number(c.checks) || 0), 0);
    const overallAvgDay = totalDays > 0 ? Math.round(totalRev / totalDays) : 0;
    const overallAvgChk = totalChecks > 0 ? Math.round((totalRev / totalChecks) * 10) / 10 : 0;
    const cashSharePct = totalRev > 0 ? Math.round((totalCashAmt / totalRev) * 1000) / 10 : 0;

    // 1. Monthly trend aggregation
    const byMonthMap = new Map();
    cashList.forEach((c) => {
      const ym = String(c.date).slice(0, 7);
      if (!byMonthMap.has(ym)) {
        byMonthMap.set(ym, { ym, days: 0, rev: 0, cash: 0, card: 0, checks: 0 });
      }
      const m = byMonthMap.get(ym);
      m.days += 1;
      m.rev += cashRev(c);
      m.cash += Number(c.cash) || 0;
      m.card += Number(c.card) || 0;
      m.checks += Number(c.checks) || 0;
    });
    const monthlyTrend = Array.from(byMonthMap.values())
      .sort((a, b) => a.ym.localeCompare(b.ym))
      .map((m) => {
        const mm = m.ym.slice(5, 7);
        return {
          ym: m.ym,
          label: (MONTH_RU[mm] || m.ym) + ' ' + m.ym.slice(0, 4),
          days: m.days,
          rev: Math.round(m.rev),
          avgDay: m.days > 0 ? Math.round(m.rev / m.days) : 0,
          chkPerDay: m.days > 0 ? Math.round((m.checks / m.days) * 10) / 10 : 0,
          avgChk: m.checks > 0 ? Math.round((m.rev / m.checks) * 10) / 10 : 0,
          cardPct: m.rev > 0 ? Math.round((m.card / m.rev) * 1000) / 10 : 0
        };
      });

    // 2. Weekday plan calibration
    const wdAgg = {};
    WD_ORDER_MON.forEach((wd) => {
      wdAgg[wd] = { wd, day: WD_NAMES_SUN0[wd], days: 0, revSum: 0, chkSum: 0, hitCount: 0 };
    });
    cashList.forEach((c) => {
      const wd = weekdaySun0(c.date);
      if (wd == null || !wdAgg[wd]) return;
      const rev = cashRev(c);
      const pl = resolvePlanForWeekday(plansArr, wd);
      wdAgg[wd].days += 1;
      wdAgg[wd].revSum += rev;
      wdAgg[wd].chkSum += Number(c.checks) || 0;
      if (!pl.isDayOff && pl.rev > 0 && rev >= pl.rev) {
        wdAgg[wd].hitCount += 1;
      }
    });

    const weekdayStats = WD_ORDER_MON.map((wd) => {
      const a = wdAgg[wd];
      const pl = resolvePlanForWeekday(plansArr, wd);
      const avgRev = a.days > 0 ? Math.round(a.revSum / a.days) : 0;
      const avgChecks = a.days > 0 ? Math.round(a.chkSum / a.days) : 0;
      const avgChk = a.chkSum > 0 ? Math.round((a.revSum / a.chkSum) * 10) / 10 : 0;
      const hitRate = a.days > 0 ? Math.round((a.hitCount / a.days) * 100) : 0;
      const gap = pl.isDayOff ? 0 : (avgRev - pl.rev);
      const recPlanRev = pl.isDayOff ? 0 : (a.days >= 2 ? Math.round((avgRev * 1.05) / 50) * 50 : pl.rev);
      const recPlanChecks = pl.isDayOff ? 0 : (a.days >= 2 ? Math.max(1, Math.round(avgChecks * 1.05)) : pl.checks);
      const recPlanAvg = pl.isDayOff ? 0 : (a.days >= 2 && avgChk > 0 ? Math.round(avgChk) : pl.avg);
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
        recPlanRev,
        recPlanChecks,
        recPlanAvg,
        status: pl.isDayOff ? 'off' : (a.days >= 3 && hitRate < 25 && gap < -180 ? 'overstated' : (a.days >= 3 && hitRate >= 85 && avgRev > pl.rev * 1.12 ? 'understated' : 'ok'))
      };
    });

    // 3. Hourly profile & dead/peak hours (from txAnalytics)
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
        const chkPerDay = Math.round((checks / txDays) * 10) / 10;
        const sharePct = Math.round((rev / txTotRev) * 1000) / 10;
        const zone = sharePct >= 8.5 ? 'peak' : (chkPerDay < 1.5 ? 'dead' : 'normal');
        hourlyProfile.push({ hour: h, label: key + ':00', checks, chkPerDay, rev, sharePct, zone });
      }
      // Find best 4-hour contiguous peak window
      let bestSum = -1;
      let bestStart = 10;
      for (let i = 0; i <= hourlyProfile.length - 4; i++) {
        const s = hourlyProfile.slice(i, i + 4).reduce((acc, x) => acc + x.sharePct, 0);
        if (s > bestSum) {
          bestSum = s;
          bestStart = hourlyProfile[i].hour;
        }
      }
      if (bestSum > 0) {
        peakWindow = {
          from: String(bestStart).padStart(2, '0') + ':00',
          to: String(bestStart + 4).padStart(2, '0') + ':00',
          sharePct: Math.round(bestSum * 10) / 10
        };
      }
      hourlyProfile.forEach((hp) => {
        if ((hp.hour <= 7 || hp.hour >= 21) && hp.chkPerDay <= 2.2) {
          deadHours.push(hp);
        }
      });
    }

    // 4. Menu, POS anomaly & check buckets
    const prodMap = new Map();
    let salesSum = 0;
    let cofSum = 0;
    let nonSum = 0;
    let revwSum = 0;
    const freePriceAnomalies = [];
    salesList.forEach((s) => {
      if (!s || !s.name) return;
      const qty = Number(s.qty) || 0;
      const sum = Number(s.sum) || 0;
      const price = Number(s.price) || (qty > 0 ? sum / qty : 0);
      if (qty <= 0 || sum <= 0) return;
      const norm = normalizeProductName(s.name);
      const kind = classifySalesKind(s);
      salesSum += sum;
      if (kind === 'coffee') cofSum += sum;
      else if (kind === 'non_coffee') nonSum += sum;
      else revwSum += sum;

      if (!prodMap.has(norm)) {
        prodMap.set(norm, { name: norm, kind, qty: 0, sum: 0, minPrice: price });
      }
      const p = prodMap.get(norm);
      p.qty += qty;
      p.sum += sum;
      if (price > 0 && price < p.minPrice) p.minPrice = price;
    });
    const topProducts = Array.from(prodMap.values())
      .sort((a, b) => b.sum - a.sum)
      .slice(0, 12);
    prodMap.forEach((p) => {
      if (p.minPrice <= 2 && p.qty >= 15) {
        freePriceAnomalies.push(p);
      }
    });

    // 5. Barista benchmarking (solo full-day shifts + checklist lateness)
    const barMap = new Map();
    cashList.forEach((c) => {
      const shifts = Array.isArray(c.shifts) ? c.shifts : [];
      const bRaw = String(c.barista || '').trim();
      if (shifts.length !== 1 || !bRaw || bRaw.includes(',')) return;
      if (!barMap.has(bRaw)) {
        barMap.set(bRaw, { name: bRaw, days: 0, rev: 0, checks: 0, cof: 0, non: 0, lateCount: 0 });
      }
      const b = barMap.get(bRaw);
      b.days += 1;
      b.rev += cashRev(c);
      b.checks += Number(c.checks) || 0;
      b.cof += Number(c.coffeeQty) || 0;
      b.non += Number(c.nonCoffeeQty) || 0;
    });
    chkList.forEach((ch) => {
      if (!ch || !ch.isLate || !ch.who) return;
      const who = String(ch.who).trim();
      if (barMap.has(who)) {
        barMap.get(who).lateCount += 1;
      }
    });
    const baristaStats = Array.from(barMap.values())
      .filter((b) => b.days >= 2)
      .map((b) => ({
        name: b.name,
        days: b.days,
        avgRev: Math.round(b.rev / b.days),
        avgChk: b.checks > 0 ? Math.round((b.rev / b.checks) * 10) / 10 : 0,
        chkPerDay: Math.round((b.checks / b.days) * 10) / 10,
        addOnRatio: b.cof > 0 ? Math.round((b.non / b.cof) * 100) / 100 : 0,
        lateCount: b.lateCount
      }))
      .sort((a, b) => b.avgRev - a.avgRev);

    // 6. Generate Insights
    const insights = [];
    let potentialMonthlyRub = 0;

    // 6A. Recent 14 shifts vs previous 14 shifts / monthly traffic vs avgCheck
    if (monthlyTrend.length >= 2) {
      const firstM = monthlyTrend[0];
      const latestM = monthlyTrend[monthlyTrend.length - 1];
      const peakChkM = monthlyTrend.slice().sort((a, b) => b.avgChk - a.avgChk)[0];
      if (latestM.chkPerDay >= firstM.chkPerDay * 1.1 && latestM.avgChk <= peakChkM.avgChk * 0.94 && peakChkM.ym !== latestM.ym) {
        const chkGap = Math.round((peakChkM.avgChk - latestM.avgChk) * 10) / 10;
        const upside = Math.round(chkGap * latestM.chkPerDay * 30);
        potentialMonthlyRub += upside;
        insights.push({
          id: 'traffic_up_check_down',
          severity: 'growth',
          category: 'menu',
          title: 'Трафик вырос, но средний чек просел после лета',
          metric: `${firstM.chkPerDay} → ${latestM.chkPerDay} чек/дн · ср. чек ${peakChkM.avgChk} → ${latestM.avgChk} ₽`,
          detail: `Поток гостей вырос на ${Math.round(((latestM.chkPerDay - firstM.chkPerDay) / Math.max(1, firstM.chkPerDay)) * 100)}%, но средний чек ниже пикового (${peakChkM.label}) на ${chkGap} ₽. Возврат ср. чека через комбо «кофе + десерт» и сезонные напитки даст до +${fmtRub(upside)}/мес.`,
          impactRub: upside,
          cta: { type: 'tab', tab: 'sales', label: 'Топ позиций →' }
        });
      }
    }

    if (cashList.length >= 14) {
      const recent7 = cashList.slice(-7);
      const prev7 = cashList.slice(-14, -7);
      const rAvg = recent7.reduce((a, c) => a + cashRev(c), 0) / recent7.length;
      const pAvg = prev7.reduce((a, c) => a + cashRev(c), 0) / prev7.length;
      const diffPct = pAvg > 0 ? Math.round(((rAvg - pAvg) / pAvg) * 100) : 0;
      if (diffPct <= -10) {
        const lossMonth = Math.round(Math.abs(rAvg - pAvg) * 30);
        insights.push({
          id: 'recent_rev_drop',
          severity: diffPct <= -18 ? 'critical' : 'warn',
          category: 'revenue',
          title: `Просадка выручки за последние 7 смен (${diffPct}%)`,
          metric: `${fmtRub(rAvg)}/день против ${fmtRub(pAvg)}/день`,
          detail: 'Средняя дневная выручка последних 7 смен снизилась относительно предыдущей недели. Проверьте состав смен, остатки хитов и погодные/конкурентные факторы.',
          impactRub: lossMonth,
          cta: { type: 'tab', tab: 'finances', label: 'Смены и касса →' }
        });
      } else if (diffPct >= 8) {
        insights.push({
          id: 'recent_rev_up',
          severity: 'growth',
          category: 'revenue',
          title: `Уверенный рост выручки (+${diffPct}% за 7 смен)`,
          metric: `${fmtRub(rAvg)}/день против ${fmtRub(pAvg)}/день`,
          detail: 'Последняя неделя идёт выше предыдущей. Закрепите результат проверкой наличия топ-позиций на складе.',
          impactRub: Math.round((rAvg - pAvg) * 30),
          cta: { type: 'tab', tab: 'warehouse', label: 'Проверить склад →' }
        });
      }
    }

    // 6B. Weekday plan calibration insight
    const overstatedDays = weekdayStats.filter((w) => w.status === 'overstated');
    if (overstatedDays.length > 0) {
      const worst = overstatedDays.slice().sort((a, b) => a.gap - b.gap)[0];
      insights.push({
        id: 'plans_overstated',
        severity: 'warn',
        category: 'plans',
        title: `Планы завышены в ${overstatedDays.map((w) => w.day).join(', ')}`,
        metric: `${worst.day}: факт ${fmtRub(worst.avgRev)} при плане ${fmtRub(worst.curPlanRev)} (вып. ${worst.hitCount}/${worst.days})`,
        detail: 'Нереалистичный план демотивирует команду и держит дашборд в «красной зоне». Советник рассчитал оптимальные цели (+5% к факту по каждому дню).',
        impactRub: 0,
        cta: { type: 'calibrate_plans', label: '✨ Откалибровать планы в 1 клик' }
      });
    }

    // 6C. Check buckets (<20 ₽ upsell)
    if (txA && txA.buckets && txA.totalChecks > 0) {
      const lt20 = Number(txA.buckets.lt20) || 0;
      const lt20Pct = Math.round((lt20 / txA.totalChecks) * 1000) / 10;
      if (lt20Pct >= 25) {
        const txDays = Math.max(1, Number(txA.daysCount) || totalDays || 1);
        const monthlyUpsell = Math.round((lt20 / txDays) * 0.25 * 10 * 30);
        potentialMonthlyRub += monthlyUpsell;
        insights.push({
          id: 'small_checks_upsell',
          severity: 'growth',
          category: 'menu',
          title: `${lt20Pct}% чеков меньше 20 ₽ — главный резерв роста`,
          metric: `${lt20} из ${txA.totalChecks} чеков (голый кофе без добавок)`,
          detail: `Если хотя бы каждый 4-й гость с минимальным чеком добавит сироп (5 ₽), молоко или снек (+10 ₽ в среднем), это принесёт около +${fmtRub(monthlyUpsell)}/мес на том же трафике.`,
          impactRub: monthlyUpsell,
          cta: { type: 'tab', tab: 'sales', label: 'Открыть меню →' }
        });
      }
    }

    // 6D. Free-price 1 ₽ POS anomaly
    if (freePriceAnomalies.length > 0) {
      const names = freePriceAnomalies.slice(0, 3).map((p) => `«${p.name}» (${p.qty} шт = ${fmtRub(p.sum)})`).join(', ');
      insights.push({
        id: 'pos_free_price_anomaly',
        severity: 'warn',
        category: 'menu',
        title: 'Свободная цена (1 ₽) искажает отчётность POS',
        metric: names,
        detail: 'Позиции пробиваются как 1 ₽ × сумма рублей, из-за чего в статистике отображаются тысячи «штук» вместо реального количества. Заведите фиксированные кнопки в POS по ценам.',
        impactRub: 0,
        cta: { type: 'tab', tab: 'sales', label: 'Проверить позиции →' }
      });
    }

    // 6E. Dead opening / closing hours
    if (deadHours.length > 0) {
      const desc = deadHours.map((h) => `${h.label} (${h.chkPerDay} чек/дн)`).join(', ');
      insights.push({
        id: 'dead_shift_hours',
        severity: 'warn',
        category: 'hours',
        title: 'Почти пустые крайние часы работы кофейни',
        metric: desc,
        detail: 'В указанные часы поток составляет менее 2 чеков в день. Проверьте рентабельность графика 07:30–22:30: сокращение крайних 30–60 минут экономит ФОТ и свет почти без потери выручки.',
        impactRub: 0,
        cta: { type: 'tab', tab: 'planning', label: 'Настроить график →' }
      });
    }

    // 6F. Barista upsell / coaching
    if (baristaStats.length >= 2) {
      const upsellLeader = baristaStats.slice().sort((a, b) => b.addOnRatio - a.addOnRatio)[0];
      const lagging = baristaStats.filter(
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
          detail: `Обучение скрипту допродажи (сироп, альтернативное молоко, десерт к кофе) по стандарту ${upsellLeader.name} даст +${fmtRub(diffPerDay)} за смену (~+${fmtRub(monthlyGain)}/мес).`,
          impactRub: monthlyGain,
          cta: { type: 'tab', tab: 'team', label: 'Команда и KPI →' }
        });
      }
    }

    // 6G. Cash share + missing counters + missing expenses
    if (!managerOnly && totalDays >= 5) {
      const recent10 = cashList.slice(-10);
      const noCounters = recent10.filter((c) => c.counterStart == null && c.counterEnd == null).length;
      if (cashSharePct >= 65 && noCounters >= Math.ceil(recent10.length * 0.7)) {
        insights.push({
          id: 'cash_no_counters',
          severity: 'warn',
          category: 'finance',
          title: `Наличные ${cashSharePct}% выручки без счётчика кофемашины`,
          metric: `${noCounters} из ${recent10.length} последних смен без показаний счётчика`,
          detail: 'При высокой доле наличных без ежедневного фото/ввода счётчика кофемашины невозможно сверить сваренные и пробитые чашки.',
          impactRub: 0,
          cta: { type: 'tab', tab: 'settings', label: 'Контроль смен →' }
        });
      }
      if (totalDays >= 15 && expList.length < 5) {
        insights.push({
          id: 'expenses_missing',
          severity: 'warn',
          category: 'finance',
          title: 'Расходы почти не заполняются — прибыль завышена',
          metric: `Всего ${expList.length} записей расходов за ${totalDays} смен`,
          detail: 'Внесите регулярные расходы (закупка зерна и молока, аренда, ФОТ) в разделе «Финансы», чтобы видеть реальную чистую прибыль и маржу.',
          impactRub: 0,
          cta: { type: 'tab', tab: 'finances', label: 'Внести расходы →' }
        });
      }
    }

    // 6H. Operational alerts (Warehouse, Expiry, Incidents, Checklist Lateness)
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
        cta: { type: 'tab', tab: 'warehouse', label: 'Открыть склад →' }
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
        cta: { type: 'tab', tab: 'warehouse', label: 'Сроки годности →' }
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
        cta: { type: 'tab', tab: 'incidents', label: 'Открыть поломки →' }
      });
    }

    const lateChks = chkList.filter((c) => c && c.isLate);
    if (lateChks.length >= 2) {
      insights.push({
        id: 'checklist_lateness',
        severity: 'warn',
        category: 'ops',
        title: `Опоздания по чек-листам: ${lateChks.length}`,
        metric: 'Есть просроченные блоки',
        detail: 'Проверьте время дедлайнов или персональное назначение чек-листов в разделе «Смены и планы».',
        impactRub: 0,
        cta: { type: 'tab', tab: 'checklists', label: 'Чек-листы →' }
      });
    }

    // Filter for managerOnly (no financial / revenue / plans insights)
    const visibleInsights = managerOnly
      ? insights.filter((it) => it.category === 'ops')
      : insights;

    const sevWeight = { critical: 0, warn: 1, growth: 2, info: 3 };
    visibleInsights.sort((a, b) => (sevWeight[a.severity] - sevWeight[b.severity]) || ((b.impactRub || 0) - (a.impactRub || 0)));

    // 7. Health Score calculation (0-100)
    let scoreRev = 82;
    if (visibleInsights.some((i) => i.id === 'recent_rev_drop')) scoreRev = 58;
    else if (visibleInsights.some((i) => i.id === 'recent_rev_up')) scoreRev = 92;

    const avgHitRate = weekdayStats.filter((w) => !w.isDayOff && w.days > 0);
    const scorePlans = avgHitRate.length
      ? clamp(Math.round(avgHitRate.reduce((a, w) => a + w.hitRate, 0) / avgHitRate.length + 25), 35, 98)
      : 75;

    let scoreMenu = 85;
    if (freePriceAnomalies.length > 0) scoreMenu -= 15;
    if (visibleInsights.some((i) => i.id === 'small_checks_upsell')) scoreMenu -= 8;
    scoreMenu = clamp(scoreMenu, 40, 98);

    let scoreOps = 95 - lowStock.length * 4 - openInc.length * 8 - expSoon.length * 10 - Math.min(lateChks.length, 5) * 3;
    scoreOps = clamp(scoreOps, 30, 100);

    const healthScore = managerOnly
      ? scoreOps
      : clamp(Math.round(scoreRev * 0.3 + scorePlans * 0.25 + scoreMenu * 0.2 + scoreOps * 0.25), 25, 100);

    return {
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
        cashSharePct,
        salesSum: Math.round(salesSum),
        coffeeSharePct: salesSum > 0 ? Math.round((cofSum / salesSum) * 1000) / 10 : 0,
        nonCoffeeSharePct: salesSum > 0 ? Math.round((nonSum / salesSum) * 1000) / 10 : 0,
        reviewSharePct: salesSum > 0 ? Math.round((revwSum / salesSum) * 1000) / 10 : 0
      },
      monthlyTrend,
      weekdayStats,
      hourlyProfile,
      peakWindow,
      deadHours,
      topProducts,
      baristaStats,
      insights: visibleInsights
    };
  }

  function answerQuestion(query, analysis, state) {
    const q = String(query || '').toLowerCase().replace(/ё/g, 'е').trim();
    const a = analysis || analyze(state || {});
    const ins = a.insights || [];

    if (/план|график|суббот|воскрес|выходн|недел/.test(q)) {
      const over = (a.weekdayStats || []).filter((w) => w.status === 'overstated');
      const best = (a.weekdayStats || []).slice().sort((x, y) => y.avgRev - x.avgRev)[0];
      return {
        title: '📅 Разбор планов и дней недели',
        summary: over.length
          ? `Планы завышены в ${over.map((w) => w.day).join(', ')} — из-за этого статус почти всегда «ниже плана».`
          : 'Планы по дням недели в целом соответствуют реальному трафику.',
        bullets: (a.weekdayStats || []).filter((w) => !w.isDayOff).map(
          (w) => `${w.day}: факт ${fmtRub(w.avgRev)} vs план ${fmtRub(w.curPlanRev)} (вып. ${w.hitCount}/${w.days}) → рек. ${fmtRub(w.recPlanRev)}`
        ).concat(best ? [`Самый сильный день недели: ${best.day} (${fmtRub(best.avgRev)}/дн, ср. чек ${best.avgChk} ₽).`] : []),
        cta: over.length ? { type: 'calibrate_plans', label: '✨ Откалибровать планы Пн–Вс' } : { type: 'tab', tab: 'planning', label: 'Открыть Смены и планы →' }
      };
    }

    if (/час|пик|утро|вечер|закрыв|открыв|расписан/.test(q)) {
      const hasHr = Array.isArray(a.hourlyProfile) && a.hourlyProfile.length > 0;
      return {
        title: '🕒 Почасовой профиль трафика',
        summary: hasHr && a.peakWindow
          ? `Главный пик: ${a.peakWindow.from}–${a.peakWindow.to} (${a.peakWindow.sharePct}% всей выручки).`
          : 'Детальная почасовая статистика появится после синхронизации транзакций.',
        bullets: hasHr
          ? [
              ...(a.deadHours || []).map((h) => `Слабый час ${h.label}: всего ${h.chkPerDay} чек/дн (${fmtRub(h.rev)} за период)`),
              ...a.hourlyProfile.filter((h) => h.zone === 'peak').map((h) => `Пиковый час ${h.label}: ${h.chkPerDay} чек/дн (${h.sharePct}% выручки)`)
            ]
          : ['Нажмите ↻ для загрузки агрегата транзакций с сервера.'],
        cta: { type: 'tab', tab: 'planning', label: 'Открыть график смен →' }
      };
    }

    if (/команд|бариста|сотрудник|смен|кто лучш|персонал/.test(q)) {
      const bs = a.baristaStats || [];
      const topRev = bs.slice().sort((x, y) => y.avgRev - x.avgRev)[0];
      const topUps = bs.slice().sort((x, y) => y.addOnRatio - x.addOnRatio)[0];
      return {
        title: '👥 Анализ работы бариста',
        summary: bs.length
          ? `Лидер по выручке/день: ${topRev.name} (${fmtRub(topRev.avgRev)}). Лидер по доппродажам: ${topUps.name} (коэфф. ${topUps.addOnRatio}).`
          : 'Недостаточно одиночных смен для сравнения.',
        bullets: bs.map((b) => `${b.name} (${b.days} см.): ${fmtRub(b.avgRev)}/дн · ср. чек ${b.avgChk} ₽ · допы ${b.addOnRatio}${b.lateCount ? ` · опозд. ${b.lateCount}` : ''}`),
        cta: { type: 'tab', tab: 'team', label: 'Команда и табель →' }
      };
    }

    if (/меню|кофе|чек|сироп|десерт|продаж|хит|товар/.test(q)) {
      const top5 = (a.topProducts || []).slice(0, 5);
      return {
        title: '☕ Меню и структура чеков',
        summary: `Доля кофе: ${a.summary.coffeeSharePct}%, не-кофе и добавки: ${a.summary.nonCoffeeSharePct}%, прочее: ${a.summary.reviewSharePct}%.`,
        bullets: top5.map((p, i) => `${i + 1}. ${p.name} — ${fmtRub(p.sum)} (${p.qty} шт.)`)
          .concat(ins.filter((x) => x.category === 'menu').map((x) => `💡 ${x.title}: ${x.metric}`)),
        cta: { type: 'tab', tab: 'sales', label: 'Топ продаж →' }
      };
    }

    if (/финанс|касс|налич|безнал|расход|прибыл|счетчик|деньг/.test(q)) {
      return {
        title: '💰 Финансы и кассовый контроль',
        summary: `Выручка за ${a.summary.totalDays} дн.: ${fmtRub(a.summary.totalRev)} (ср. ${fmtRub(a.summary.overallAvgDay)}/дн). Доля наличных: ${a.summary.cashSharePct}%.`,
        bullets: ins.filter((x) => x.category === 'finance' || x.category === 'revenue').map((x) => `• ${x.title} — ${x.metric}`),
        cta: { type: 'tab', tab: 'finances', label: 'Открыть финансы →' }
      };
    }

    if (/склад|остат|поломк|чек-лист|дисциплин/.test(q)) {
      const ops = ins.filter((x) => x.category === 'ops');
      return {
        title: '🔧 Операционка: склад, поломки и чек-листы',
        summary: ops.length ? `Найдено ${ops.length} операционных сигналов, требующих внимания.` : 'На складе, по поломкам и чек-листам всё чисто!',
        bullets: ops.map((x) => `• ${x.title}: ${x.metric}`),
        cta: ops[0] ? ops[0].cta : { type: 'tab', tab: 'warehouse', label: 'Открыть склад →' }
      };
    }

    if (/выручк|выраст|увелич|заработ|рост|резерв/.test(q)) {
      const growths = ins.filter((x) => x.severity === 'growth' || (x.impactRub || 0) > 0);
      return {
        title: '🚀 Точки роста выручки',
        summary: a.potentialMonthlyRub > 0
          ? `Расчётный потенциал роста: до +${fmtRub(a.potentialMonthlyRub)}/мес без увеличения аренды.`
          : 'Основные точки роста — работа со средним чеком и допродажами на смене.',
        bullets: growths.length
          ? growths.map((g) => `• ${g.title} (${g.impactRub ? '+' + fmtRub(g.impactRub) + '/мес' : g.metric})`)
          : ['Сфокусируйтесь на допродаже сиропов и десертов к каждому третьему чеку.'],
        cta: growths[0] ? growths[0].cta : { type: 'tab', tab: 'sales', label: 'Открыть продажи →' }
      };
    }

    // Default / "где проседаем" / general brief
    const topIssues = ins.slice(0, 4);
    return {
      title: `🧠 Диагностика кофейни · Индекс здоровья ${a.healthScore}/100`,
      summary: a.potentialMonthlyRub > 0
        ? `Найдено ${ins.length} инсайтов. Потенциал роста: +${fmtRub(a.potentialMonthlyRub)}/мес.`
        : `Проанализировано ${a.summary.totalDays} смен. Главные акценты ниже.`,
      bullets: topIssues.length
        ? topIssues.map((x) => `${x.severity === 'critical' ? '🔴' : (x.severity === 'warn' ? '🟠' : '🟢')} ${x.title} — ${x.metric}`)
        : ['Критичных отклонений не обнаружено — кофейня работает стабильно.'],
      cta: topIssues[0] ? topIssues[0].cta : null
    };
  }

  const api = { analyze, answerQuestion };
  if (typeof window !== 'undefined') window.CoffeeAdvisor = api;
  if (typeof globalThis !== 'undefined') globalThis.CoffeeAdvisor = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
