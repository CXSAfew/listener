'use strict';

(() => {
  const STORAGE_KEY = 'fumin_gold_tracker_v1';
  const MG = 1000; // 1g = 1000mg to prevent floating-point drift

  const SAMPLE_SMS = [
    '【重庆富民银行】您的账户7007于12-30 22:22以759.94元/克卖出黄金2.00克，合计1519.88元，可用余额5464.33元',
    '【重庆富民银行】您的账户7007于12-31 09:05以754.79元/克买入黄金5.00克，合计3773.95元，可用余额1663.38元'
  ].join('\n');

  const NAV_ICONS = {
    positions: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>',
    simulator: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="11" x2="10" y2="11"/><line x1="14" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="10" y2="15"/><line x1="14" y1="15" x2="16" y2="15"/></svg>',
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"/></svg>'
  };

  function createDemoState() {
    return {
      version: 1,
      isDemo: true,
      currentPrice: 758.50,
      priceUpdatedAt: '',
      sellFeePerGram: 2.00,
      colorMode: 'cn',
      bucketStep: 5,
      transactions: [
        // 阶段 #1（已清仓完结示例）
        { id: 'demo-1', type: 'buy', price: 732.50, grams: 5.00, feePerGram: 0, time: '2026-11-10T10:15', note: '演示：首笔建仓' },
        { id: 'demo-2', type: 'buy', price: 740.20, grams: 3.00, feePerGram: 0, time: '2026-11-18T14:30', note: '演示：回调补仓' },
        { id: 'demo-3', type: 'sell', price: 748.80, grams: 8.00, feePerGram: 2.00, time: '2026-12-02T11:20', note: '演示：全仓止盈完结' },
        // 阶段 #2（当前进行中示例，含富民真实价格风格记录）
        { id: 'demo-4', type: 'buy', price: 746.30, grams: 4.00, feePerGram: 0, time: '2026-12-12T09:40', note: '演示：低位建仓' },
        { id: 'demo-5', type: 'buy', price: 751.60, grams: 3.50, feePerGram: 0, time: '2026-12-19T15:10', note: '演示：分批加仓' },
        { id: 'demo-6', type: 'buy', price: 763.80, grams: 4.00, feePerGram: 0, time: '2026-12-26T10:05', note: '演示：高位追仓' },
        { id: 'demo-7', type: 'sell', price: 759.94, grams: 2.00, feePerGram: 2.00, time: '2026-12-30T22:22', note: '示例短信：卖出2g' },
        { id: 'demo-8', type: 'buy', price: 754.79, grams: 5.00, feePerGram: 0, time: '2026-12-31T09:05', note: '示例短信：买入5g' }
      ]
    };
  }

  function createEmptyState(prevSettings) {
    return {
      version: 1,
      isDemo: false,
      currentPrice: prevSettings ? prevSettings.currentPrice : 758.50,
      priceUpdatedAt: prevSettings ? prevSettings.priceUpdatedAt : '',
      sellFeePerGram: prevSettings ? prevSettings.sellFeePerGram : 2.00,
      colorMode: prevSettings ? prevSettings.colorMode : 'cn',
      bucketStep: prevSettings ? prevSettings.bucketStep : 5,
      transactions: []
    };
  }

  // --- Safe helpers ---
  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function toMg(g) {
    return Math.round(Number(g) * MG);
  }

  function fromMg(mg) {
    return mg / MG;
  }

  function fmtMoney(val, showSign = false) {
    const n = Number(val) || 0;
    const abs = Math.abs(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (showSign) {
      if (n > 0.004) return `+¥${abs}`;
      if (n < -0.004) return `-¥${abs}`;
      return `¥0.00`;
    }
    return n < -0.004 ? `-¥${abs}` : `¥${abs}`;
  }

  function fmtPrice(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return '--';
    return n.toFixed(2);
  }

  function fmtGrams(val) {
    return (Number(val) || 0).toFixed(2);
  }

  function fmtDateTimeShort(iso) {
    if (!iso) return '';
    return iso.replace('T', ' ').slice(0, 16);
  }

  function nowLocalInput() {
    const d = new Date();
    const pad = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function pnlClass(val) {
    if (val > 0.004) return 'is-gain';
    if (val < -0.004) return 'is-loss';
    return 'is-flat';
  }

  function genId(prefix = 'tx') {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return `${prefix}-${window.crypto.randomUUID().slice(0, 8)}`;
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setSvgIcon(container, svgString) {
    const doc = new DOMParser().parseFromString(svgString, 'image/svg+xml');
    const svg = doc.documentElement;
    if (svg && svg.nodeName.toLowerCase() === 'svg') {
      container.replaceChildren(document.importNode(svg, true));
    }
  }

  function validateTransaction(tx) {
    if (!tx || typeof tx !== 'object') return null;
    const type = tx.type === 'sell' ? 'sell' : tx.type === 'buy' ? 'buy' : null;
    const price = Number(tx.price);
    const grams = Number(tx.grams);
    const feePerGram = Math.max(0, Number(tx.feePerGram) || 0);
    const time = typeof tx.time === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(tx.time)
      ? tx.time.slice(0, 16)
      : nowLocalInput();
    if (!type || !Number.isFinite(price) || price <= 0 || price > 100000) return null;
    if (!Number.isFinite(grams) || grams <= 0 || grams > 100000) return null;
    return {
      id: typeof tx.id === 'string' && tx.id.trim() ? tx.id.slice(0, 64) : genId(),
      type,
      price: round2(price),
      grams: round2(grams),
      feePerGram: type === 'sell' ? round2(feePerGram) : 0,
      time,
      note: typeof tx.note === 'string' ? tx.note.slice(0, 60) : ''
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDemoState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return createDemoState();
      const txs = Array.isArray(parsed.transactions)
        ? parsed.transactions.map(validateTransaction).filter(Boolean)
        : [];
      return {
        version: 1,
        isDemo: Boolean(parsed.isDemo),
        currentPrice: Number.isFinite(Number(parsed.currentPrice)) && Number(parsed.currentPrice) > 0
          ? round2(Number(parsed.currentPrice))
          : 758.50,
        priceUpdatedAt: typeof parsed.priceUpdatedAt === 'string' ? parsed.priceUpdatedAt.slice(0, 32) : '',
        sellFeePerGram: Number.isFinite(Number(parsed.sellFeePerGram)) && Number(parsed.sellFeePerGram) >= 0
          ? round2(Number(parsed.sellFeePerGram))
          : 2.00,
        colorMode: parsed.colorMode === 'intl' ? 'intl' : 'cn',
        bucketStep: [2, 5, 10].includes(Number(parsed.bucketStep)) ? Number(parsed.bucketStep) : 5,
        transactions: txs
      };
    } catch {
      return createDemoState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast('本地存储空间不足，未能保存');
    }
  }

  // --- Core Lowest-Price-First Engine ---
  function computeEngine(transactions, currentPrice, defaultSellFee) {
    const sorted = [...transactions].sort((a, b) => {
      if (a.time !== b.time) return a.time.localeCompare(b.time);
      if (a.type !== b.type) return a.type === 'buy' ? -1 : 1;
      return a.id.localeCompare(b.id);
    });

    const completedPhases = [];
    const txMetaMap = new Map();
    let activeLots = [];
    let phaseNum = 1;
    let phaseStart = null;
    let totalBuyAmount = 0;
    let totalSellAmount = 0;
    let totalBuyMg = 0;
    let totalSellMg = 0;
    let totalFee = 0;
    let realizedProfit = 0;
    let phaseTxCount = 0;
    let minBuyPrice = Infinity;
    let maxBuyPrice = 0;

    function resetPhaseCounters() {
      phaseStart = null;
      totalBuyAmount = 0;
      totalSellAmount = 0;
      totalBuyMg = 0;
      totalSellMg = 0;
      totalFee = 0;
      realizedProfit = 0;
      phaseTxCount = 0;
      minBuyPrice = Infinity;
      maxBuyPrice = 0;
    }

    for (const tx of sorted) {
      if (!phaseStart) phaseStart = tx.time;
      phaseTxCount += 1;

      if (tx.type === 'buy') {
        const mg = toMg(tx.grams);
        activeLots.push({
          id: tx.id,
          price: tx.price,
          originalMg: mg,
          remainingMg: mg,
          time: tx.time,
          note: tx.note || ''
        });
        totalBuyMg += mg;
        totalBuyAmount += fromMg(mg) * tx.price;
        if (tx.price < minBuyPrice) minBuyPrice = tx.price;
        if (tx.price > maxBuyPrice) maxBuyPrice = tx.price;
        txMetaMap.set(tx.id, { phaseNum, realizedProfit: null, feeTotal: 0, matchedLots: [], overflowMg: 0 });
      } else {
        // Sell: lowest buy price first!
        const sellMg = toMg(tx.grams);
        let needMg = sellMg;
        const feePerGram = Number.isFinite(tx.feePerGram) ? tx.feePerGram : defaultSellFee;
        const feeTotal = fromMg(sellMg) * feePerGram;
        let grossPnl = 0;
        const matchedLots = [];

        activeLots.sort((a, b) => {
          if (a.price !== b.price) return a.price - b.price;
          return a.time.localeCompare(b.time);
        });

        for (const lot of activeLots) {
          if (needMg <= 0) break;
          if (lot.remainingMg <= 0) continue;
          const takeMg = Math.min(lot.remainingMg, needMg);
          lot.remainingMg -= takeMg;
          needMg -= takeMg;
          const takeG = fromMg(takeMg);
          const partPnl = takeG * (tx.price - lot.price);
          grossPnl += partPnl;
          matchedLots.push({
            buyPrice: lot.price,
            grams: takeG,
            partPnl
          });
        }

        // Remove fully consumed lots
        activeLots = activeLots.filter((l) => l.remainingMg > 0);
        const soldProfit = grossPnl - feeTotal;
        totalSellMg += sellMg;
        totalSellAmount += fromMg(sellMg) * tx.price;
        totalFee += feeTotal;
        realizedProfit += soldProfit;

        txMetaMap.set(tx.id, {
          phaseNum,
          realizedProfit: soldProfit,
          feeTotal,
          matchedLots,
          overflowMg: needMg
        });

        // Cycle completed when remaining position hits 0g!
        const remMg = activeLots.reduce((sum, l) => sum + l.remainingMg, 0);
        if (remMg === 0 && totalBuyMg > 0) {
          const startD = new Date(phaseStart);
          const endD = new Date(tx.time);
          const days = Math.max(1, Math.round((endD - startD) / 86400000) + 1);
          completedPhases.push({
            phaseNum,
            startTime: phaseStart,
            endTime: tx.time,
            days,
            totalBuyGrams: fromMg(totalBuyMg),
            totalSellGrams: fromMg(totalSellMg),
            totalBuyAmount,
            totalSellAmount,
            totalFee,
            realizedProfit,
            roi: totalBuyAmount > 0 ? (realizedProfit / totalBuyAmount) * 100 : 0,
            txCount: phaseTxCount,
            minBuyPrice: minBuyPrice === Infinity ? 0 : minBuyPrice,
            maxBuyPrice
          });
          phaseNum += 1;
          resetPhaseCounters();
        }
      }
    }

    // Sort active lots from lowest price to highest (matching sell order!)
    activeLots.sort((a, b) => {
      if (a.price !== b.price) return a.price - b.price;
      return a.time.localeCompare(b.time);
    });

    // Compute live unrealized summary at currentPrice
    let totalRemMg = 0;
    let totalCost = 0;
    let profitableMg = 0;
    let profitableNetPnl = 0;
    let underwaterMg = 0;

    const enrichedLots = activeLots.map((lot, idx) => {
      const remG = fromMg(lot.remainingMg);
      const origG = fromMg(lot.originalMg);
      const breakEven = lot.price + defaultSellFee;
      const netPerGram = currentPrice - lot.price - defaultSellFee;
      const netPnl = netPerGram * remG;
      const isProfitable = netPerGram > 0.0001;

      totalRemMg += lot.remainingMg;
      totalCost += lot.price * remG;
      if (isProfitable) {
        profitableMg += lot.remainingMg;
        profitableNetPnl += netPnl;
      } else {
        underwaterMg += lot.remainingMg;
      }

      return {
        ...lot,
        orderIndex: idx + 1,
        remainingGrams: remG,
        originalGrams: origG,
        breakEven,
        netPerGram,
        netPnl,
        isProfitable,
        gapToBreakEven: Math.max(0, breakEven - currentPrice)
      };
    });

    const totalGrams = fromMg(totalRemMg);
    const avgPrice = totalGrams > 0 ? totalCost / totalGrams : 0;
    const totalSellFeeIfAll = totalGrams * defaultSellFee;
    const marketValueNet = totalGrams * currentPrice - totalSellFeeIfAll;
    const netPnlTotal = marketValueNet - totalCost;
    const netPnlPct = totalCost > 0 ? (netPnlTotal / totalCost) * 100 : 0;
    const portfolioBreakEven = totalGrams > 0 ? avgPrice + defaultSellFee : 0;

    return {
      activePhaseNum: phaseNum,
      completedPhases,
      activeLots: enrichedLots,
      txMetaMap,
      sortedTx: sorted,
      summary: {
        totalGrams,
        totalCost,
        avgPrice,
        marketValueNet,
        netPnlTotal,
        netPnlPct,
        portfolioBreakEven,
        profitableGrams: fromMg(profitableMg),
        profitableNetPnl,
        underwaterGrams: fromMg(underwaterMg),
        profitRatio: totalRemMg > 0 ? (profitableMg / totalRemMg) * 100 : 0,
        activeRealizedProfit: realizedProfit
      }
    };
  }

  function simulateSell(activeLots, sellGrams, currentPrice, sellFeePerGram) {
    let needMg = toMg(sellGrams);
    const maxMg = activeLots.reduce((s, l) => s + l.remainingMg, 0);
    if (needMg > maxMg) needMg = maxMg;

    const results = [];
    let totalConsumedMg = 0;
    let totalGrossProceeds = 0;
    let totalCostConsumed = 0;
    let remainingCost = 0;
    let remainingMg = 0;

    for (const lot of activeLots) {
      const takeMg = needMg > 0 ? Math.min(lot.remainingMg, needMg) : 0;
      needMg -= takeMg;
      const keepMg = lot.remainingMg - takeMg;
      const takeG = fromMg(takeMg);
      const keepG = fromMg(keepMg);

      totalConsumedMg += takeMg;
      totalGrossProceeds += takeG * currentPrice;
      totalCostConsumed += takeG * lot.price;
      remainingMg += keepMg;
      remainingCost += keepG * lot.price;

      const feePart = takeG * sellFeePerGram;
      const netProfitPart = takeG * (currentPrice - lot.price - sellFeePerGram);

      results.push({
        lot,
        takeGrams: takeG,
        keepGrams: keepG,
        status: takeMg === 0 ? 'keep' : takeMg === lot.remainingMg ? 'all' : 'partial',
        feePart,
        netProfitPart
      });
    }

    const soldGrams = fromMg(totalConsumedMg);
    const totalFee = soldGrams * sellFeePerGram;
    const netProfit = totalGrossProceeds - totalFee - totalCostConsumed;
    const postGrams = fromMg(remainingMg);
    const postAvg = postGrams > 0 ? remainingCost / postGrams : 0;

    return {
      soldGrams,
      totalGrossProceeds,
      totalFee,
      netProfit,
      postGrams,
      postAvg,
      willCompletePhase: maxMg > 0 && remainingMg === 0,
      results
    };
  }

  // --- Fumin Bank SMS Parser ---
  function parseFuminSMS(rawText, defaultSellFee) {
    if (!rawText || typeof rawText !== 'string') return [];
    const results = [];
    const regex = /(?:(\d{4})[-/年])?(\d{1,2})[-/月](\d{1,2})日?\s*(\d{1,2}:\d{2})[^\d]{0,12}?(\d+(?:\.\d+)?)\s*元\/克\s*(买入|卖出)\s*黄金\s*(\d+(?:\.\d+)?)\s*克/g;
    const nowYear = new Date().getFullYear();

    let m;
    while ((m = regex.exec(rawText)) !== null) {
      const year = m[1] ? Number(m[1]) : nowYear;
      const month = String(m[2]).padStart(2, '0');
      const day = String(m[3]).padStart(2, '0');
      const hmParts = m[4].split(':');
      const timeStr = `${year}-${month}-${day}T${hmParts[0].padStart(2, '0')}:${hmParts[1]}`;
      const price = round2(Number(m[5]));
      const type = m[6] === '卖出' ? 'sell' : 'buy';
      const grams = round2(Number(m[7]));
      const feePerGram = type === 'sell' ? defaultSellFee : 0;

      if (price > 0 && grams > 0) {
        const key = `${type}|${timeStr}|${price.toFixed(2)}|${grams.toFixed(2)}`;
        results.push({
          key,
          type,
          price,
          grams,
          feePerGram,
          time: timeStr,
          note: '富民短信导入'
        });
      }
    }
    return results;
  }

  function isDuplicateTx(candidate, existingList) {
    return existingList.some(
      (tx) =>
        tx.type === candidate.type &&
        tx.time.slice(0, 16) === candidate.time.slice(0, 16) &&
        Math.abs(tx.price - candidate.price) < 0.005 &&
        Math.abs(tx.grams - candidate.grams) < 0.005
    );
  }

  // --- Global UI state ---
  let state = loadState();
  let breakdownMode = 'exact';
  let historyMode = 'tx';
  let simGrams = 0;
  let parsedSmsQueue = [];
  let toastTimer = null;

  function showToast(msg) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 2600);
  }

  let confirmResolver = null;
  function askConfirm(title, message, okLabel = '确认') {
    const dialog = document.getElementById('confirm-dialog');
    document.getElementById('confirm-dialog-title').textContent = title;
    document.getElementById('confirm-dialog-message').textContent = message;
    document.getElementById('confirm-ok-btn').textContent = okLabel;
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  function renderAll() {
    document.body.classList.toggle('color-intl', state.colorMode === 'intl');
    const engine = computeEngine(state.transactions, state.currentPrice, state.sellFeePerGram);

    document.getElementById('header-phase-label').textContent = `阶段 #${engine.activePhaseNum} · 低价先出`;
    document.getElementById('price-fee-badge').textContent = `卖出费 ¥${state.sellFeePerGram.toFixed(2)}/g`;
    const priceInput = document.getElementById('current-price-input');
    if (document.activeElement !== priceInput) {
      priceInput.value = state.currentPrice.toFixed(2);
    }
    document.getElementById('price-updated-text').textContent = state.priceUpdatedAt
      ? `手动更新于 ${state.priceUpdatedAt}（请以富民 App 实时赎回价为准）`
      : '可点击 +/- 微调或直接输入富民 App 实时卖出价';

    document.getElementById('setting-fee').value = state.sellFeePerGram.toFixed(2);
    document.getElementById('setting-color-mode').value = state.colorMode;

    renderPositions(engine);
    renderSimulator(engine);
    renderHistory(engine);
    renderShortcutUrl();

    document.getElementById('demo-banner').hidden = !state.isDemo;
  }

  function renderPositions(engine) {
    const s = engine.summary;
    document.getElementById('sum-grams').textContent = fmtGrams(s.totalGrams);
    const pnlEl = document.getElementById('sum-net-pnl');
    pnlEl.textContent = fmtMoney(s.netPnlTotal, true);
    pnlEl.className = `hero-pnl ${pnlClass(s.netPnlTotal)}`;

    const pctEl = document.getElementById('sum-net-pnl-pct');
    const sign = s.netPnlPct > 0.004 ? '+' : '';
    pctEl.textContent = s.totalCost > 0 ? `${sign}${s.netPnlPct.toFixed(2)}%` : '0.00%';
    pctEl.className = `hero-pnl-pct ${pnlClass(s.netPnlTotal)}`;

    document.getElementById('sum-cost').textContent = fmtMoney(s.totalCost);
    document.getElementById('sum-avg-price').textContent = s.totalGrams > 0 ? `¥${fmtPrice(s.avgPrice)}/g` : '--';
    document.getElementById('sum-market-value').textContent = fmtMoney(s.marketValueNet);
    document.getElementById('sum-breakeven').textContent = s.totalGrams > 0 ? `¥${fmtPrice(s.portfolioBreakEven)}/g` : '--';

    document.getElementById('sum-profit-grams').textContent = fmtGrams(s.profitableGrams);
    const pAmtEl = document.getElementById('sum-profit-net');
    pAmtEl.textContent = fmtMoney(s.profitableNetPnl, true);
    pAmtEl.className = `profit-strip-amt ${s.profitableNetPnl > 0 ? 'is-gain' : 'is-flat'}`;
    document.getElementById('sum-profit-sub').textContent = s.profitableGrams > 0
      ? `卖出这 ${fmtGrams(s.profitableGrams)}g 扣费后净赚 ${fmtMoney(s.profitableNetPnl)}`
      : '当前金价下暂无可盈利价位（已计入卖出手续费）';

    document.getElementById('profit-progress-bar').style.width = `${Math.min(100, Math.max(0, s.profitRatio)).toFixed(1)}%`;
    document.getElementById('profit-ratio-label').textContent = `盈利占比 ${s.profitRatio.toFixed(1)}%`;
    document.getElementById('underwater-ratio-label').textContent = `待回本 ${fmtGrams(s.underwaterGrams)} g`;

    document.getElementById('view-exact-btn').classList.toggle('active', breakdownMode === 'exact');
    document.getElementById('view-exact-btn').setAttribute('aria-pressed', String(breakdownMode === 'exact'));
    document.getElementById('view-bucket-btn').classList.toggle('active', breakdownMode === 'bucket');
    document.getElementById('view-bucket-btn').setAttribute('aria-pressed', String(breakdownMode === 'bucket'));
    document.getElementById('bucket-controls').hidden = breakdownMode !== 'bucket';
    document.querySelectorAll('[data-bucket]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.bucket) === state.bucketStep);
    });

    const listEl = document.getElementById('lots-list');
    listEl.replaceChildren();

    if (engine.activeLots.length === 0) {
      listEl.appendChild(el('div', 'empty-state', '当前空仓（0.00 g）。点击右上角「短信导入」或「+」录入交易记录吧。'));
      return;
    }

    if (breakdownMode === 'exact') {
      const maxG = Math.max(...engine.activeLots.map((l) => l.remainingGrams), 0.01);
      for (const lot of engine.activeLots) {
        const card = el('article', `lot-card ${lot.isProfitable ? 'is-profitable' : 'is-waiting'}`);

        const top = el('div', 'lot-top');
        const pw = el('div', 'lot-price-wrap');
        pw.appendChild(el('span', 'lot-price', `¥${fmtPrice(lot.price)}/g`));
        pw.appendChild(el('span', 'lot-order-tag', `出仓第${lot.orderIndex}位`));
        top.appendChild(pw);

        const badge = el(
          'span',
          `status-badge ${lot.isProfitable ? 'status-gain' : 'status-wait'}`,
          lot.isProfitable ? `盈利 ${fmtMoney(lot.netPnl, true)}` : `待回本 差¥${lot.gapToBreakEven.toFixed(2)}/g`
        );
        top.appendChild(badge);
        card.appendChild(top);

        const mid = el('div', 'lot-mid');
        const leftMid = el('span');
        leftMid.append('剩余 ');
        leftMid.appendChild(el('strong', '', `${fmtGrams(lot.remainingGrams)} g`));
        if (lot.remainingMg < lot.originalMg) {
          leftMid.append(` / 原 ${fmtGrams(lot.originalGrams)} g`);
        }
        const ratio = s.totalGrams > 0 ? (lot.remainingGrams / s.totalGrams) * 100 : 0;
        const rightMid = el('span', '', `仓位占比 ${ratio.toFixed(1)}%`);
        mid.append(leftMid, rightMid);
        card.appendChild(mid);

        const track = el('div', 'lot-bar-track');
        const fill = el('div', `lot-bar-fill ${lot.isProfitable ? 'gain-fill' : ''}`);
        fill.style.width = `${Math.max(4, (lot.remainingGrams / maxG) * 100).toFixed(1)}%`;
        track.appendChild(fill);
        card.appendChild(track);

        const bottom = el('div', 'lot-bottom');
        bottom.appendChild(el('span', '', `保本价 ¥${fmtPrice(lot.breakEven)}/g · 本金 ${fmtMoney(lot.price * lot.remainingGrams)}`));
        bottom.appendChild(el('span', '', fmtDateTimeShort(lot.time)));
        card.appendChild(bottom);

        listEl.appendChild(card);
      }
    } else {
      const step = state.bucketStep;
      const bucketMap = new Map();
      for (const lot of engine.activeLots) {
        const low = Math.floor(lot.price / step) * step;
        const high = low + step;
        const key = `${low}-${high}`;
        if (!bucketMap.has(key)) {
          bucketMap.set(key, { low, high, gramsMg: 0, cost: 0, netPnl: 0, count: 0 });
        }
        const b = bucketMap.get(key);
        b.gramsMg += lot.remainingMg;
        b.cost += lot.price * lot.remainingGrams;
        b.netPnl += lot.netPnl;
        b.count += 1;
      }

      const buckets = [...bucketMap.values()].sort((a, b) => a.low - b.low);
      const maxG = Math.max(...buckets.map((b) => fromMg(b.gramsMg)), 0.01);

      for (const b of buckets) {
        const grams = fromMg(b.gramsMg);
        const avg = grams > 0 ? b.cost / grams : 0;
        const isGain = b.netPnl > 0.004;
        const ratio = s.totalGrams > 0 ? (grams / s.totalGrams) * 100 : 0;

        const card = el('article', `lot-card ${isGain ? 'is-profitable' : 'is-waiting'}`);
        const top = el('div', 'lot-top');
        const pw = el('div', 'lot-price-wrap');
        pw.appendChild(el('span', 'lot-price', `¥${b.low} ~ ¥${b.high}`));
        pw.appendChild(el('span', 'lot-order-tag', `${b.count}笔`));
        top.appendChild(pw);
        top.appendChild(el(
          'span',
          `status-badge ${isGain ? 'status-gain' : 'status-wait'}`,
          fmtMoney(b.netPnl, true)
        ));
        card.appendChild(top);

        const mid = el('div', 'lot-mid');
        const lm = el('span');
        lm.append('区间持仓 ');
        lm.appendChild(el('strong', '', `${fmtGrams(grams)} g`));
        lm.append(` · 均价 ¥${fmtPrice(avg)}`);
        mid.append(lm, el('span', '', `占 ${ratio.toFixed(1)}%`));
        card.appendChild(mid);

        const track = el('div', 'lot-bar-track');
        const fill = el('div', `lot-bar-fill ${isGain ? 'gain-fill' : ''}`);
        fill.style.width = `${Math.max(4, (grams / maxG) * 100).toFixed(1)}%`;
        track.appendChild(fill);
        card.appendChild(track);

        listEl.appendChild(card);
      }
    }
  }

  function renderSimulator(engine) {
    const totalG = engine.summary.totalGrams;
    const slider = document.getElementById('sim-grams-slider');
    const input = document.getElementById('sim-grams-input');
    slider.max = String(Math.max(totalG, 0.01));
    slider.disabled = totalG <= 0;
    if (simGrams > totalG) simGrams = totalG;

    slider.value = String(simGrams);
    if (document.activeElement !== input) {
      input.value = simGrams.toFixed(2);
    }

    const sim = simulateSell(engine.activeLots, simGrams, state.currentPrice, state.sellFeePerGram);

    const netEl = document.getElementById('sim-net-profit');
    netEl.textContent = fmtMoney(sim.netProfit, true);
    netEl.className = `sim-stat-value ${pnlClass(sim.netProfit)}`;

    document.getElementById('sim-fee').textContent = fmtMoney(sim.totalFee);
    document.getElementById('sim-gross-proceeds').textContent = fmtMoney(sim.totalGrossProceeds);
    document.getElementById('sim-post-avg').textContent = sim.postGrams > 0 ? `¥${fmtPrice(sim.postAvg)}/g` : '已清仓';
    document.getElementById('sim-cycle-alert').hidden = !sim.willCompletePhase;
    document.getElementById('btn-execute-sim').disabled = sim.soldGrams <= 0;

    document.getElementById('sim-consume-summary').textContent = sim.soldGrams > 0
      ? `将出清 ${fmtGrams(sim.soldGrams)} g，剩 ${fmtGrams(sim.postGrams)} g`
      : '请选择卖出克重';

    const previewList = document.getElementById('sim-preview-list');
    previewList.replaceChildren();

    if (engine.activeLots.length === 0) {
      previewList.appendChild(el('div', 'empty-state', '当前无持仓可供试算。'));
      return;
    }

    for (const r of sim.results) {
      const cls = r.status === 'all' ? 'is-consumed-all' : r.status === 'partial' ? 'is-consumed-partial' : 'is-waiting';
      const card = el('article', `lot-card ${cls}`);
      const top = el('div', 'lot-top');
      top.appendChild(el('span', 'lot-price', `买入 ¥${fmtPrice(r.lot.price)}/g`));

      let badgeText = '保留持有';
      let badgeCls = 'status-wait';
      if (r.status === 'all') {
        badgeText = `全部出清 ${fmtGrams(r.takeGrams)}g`;
        badgeCls = 'status-sim';
      } else if (r.status === 'partial') {
        badgeText = `部分出清 ${fmtGrams(r.takeGrams)}g`;
        badgeCls = 'status-sim';
      }
      top.appendChild(el('span', `status-badge ${badgeCls}`, badgeText));
      card.appendChild(top);

      const mid = el('div', 'lot-mid');
      if (r.takeGrams > 0) {
        const profitEl = el('span', pnlClass(r.netProfitPart), `此档净利 ${fmtMoney(r.netProfitPart, true)}`);
        const keepEl = el('span', '', `余 ${fmtGrams(r.keepGrams)}g · 费 ${fmtMoney(r.feePart)}`);
        mid.append(profitEl, keepEl);
      } else {
        mid.append(
          el('span', '', `原持 ${fmtGrams(r.lot.remainingGrams)} g`),
          el('span', '', `保本 ¥${fmtPrice(r.lot.breakEven)}`)
        );
      }
      card.appendChild(mid);
      previewList.appendChild(card);
    }
  }

  function renderHistory(engine) {
    document.getElementById('hist-tx-btn').classList.toggle('active', historyMode === 'tx');
    document.getElementById('hist-tx-btn').setAttribute('aria-pressed', String(historyMode === 'tx'));
    document.getElementById('hist-phases-btn').classList.toggle('active', historyMode === 'phases');
    document.getElementById('hist-phases-btn').setAttribute('aria-pressed', String(historyMode === 'phases'));
    document.getElementById('hist-tx-view').hidden = historyMode !== 'tx';
    document.getElementById('hist-phases-view').hidden = historyMode !== 'phases';

    const txListEl = document.getElementById('tx-list');
    txListEl.replaceChildren();
    document.getElementById('tx-count-label').textContent = `${engine.sortedTx.length} 笔`;

    if (engine.sortedTx.length === 0) {
      txListEl.appendChild(el('div', 'empty-state', '暂无交易记录。点击右上角「短信导入」或「+」添加。'));
    } else {
      for (const tx of [...engine.sortedTx].reverse()) {
        const meta = engine.txMetaMap.get(tx.id) || {};
        const card = el('article', 'tx-card');

        const top = el('div', 'tx-top');
        const left = el('div', 'tx-left');
        left.appendChild(el('span', `tx-type-pill ${tx.type === 'buy' ? 'tx-buy' : 'tx-sell'}`, tx.type === 'buy' ? '买入' : '卖出'));
        left.appendChild(el('span', 'tx-main-text', `${fmtGrams(tx.grams)}g @ ¥${fmtPrice(tx.price)}`));
        top.appendChild(left);
        top.appendChild(el('span', 'tx-phase-tag', `阶段 #${meta.phaseNum || 1}`));
        card.appendChild(top);

        const metaRow = el('div', 'tx-meta');
        const amtText = `金额 ${fmtMoney(tx.price * tx.grams)}`;
        metaRow.appendChild(el('span', '', `${fmtDateTimeShort(tx.time)} · ${amtText}`));
        if (tx.type === 'sell' && meta.realizedProfit !== null) {
          metaRow.appendChild(el('span', pnlClass(meta.realizedProfit), `净利 ${fmtMoney(meta.realizedProfit, true)} (费 ${fmtMoney(meta.feeTotal)})`));
        } else if (tx.note) {
          metaRow.appendChild(el('span', '', tx.note));
        }
        card.appendChild(metaRow);

        if (tx.type === 'sell' && meta.matchedLots && meta.matchedLots.length > 0) {
          const matchText = meta.matchedLots.map((m) => `¥${fmtPrice(m.buyPrice)}×${fmtGrams(m.grams)}g`).join(' + ');
          card.appendChild(el('div', 'lot-bottom', `低价匹配：${matchText}`));
        }
        if (tx.type === 'sell' && meta.overflowMg > 0) {
          card.appendChild(el('div', 'form-error', `提醒：卖出克重超过当时可用持仓 ${fmtGrams(fromMg(meta.overflowMg))}g，请检查是否漏录买入记录。`));
        }

        const actions = el('div', 'tx-actions');
        const editBtn = el('button', 'text-btn', '编辑');
        editBtn.type = 'button';
        editBtn.addEventListener('click', () => openTxDialog(tx));
        const delBtn = el('button', 'text-btn text-btn-danger', '删除');
        delBtn.type = 'button';
        delBtn.addEventListener('click', async () => {
          const ok = await askConfirm('删除交易记录', `确定删除 ${fmtDateTimeShort(tx.time)} 的${tx.type === 'buy' ? '买入' : '卖出'} ${fmtGrams(tx.grams)}g 记录吗？删除后将自动重算所有阶段。`, '删除');
          if (ok) {
            state.transactions = state.transactions.filter((item) => item.id !== tx.id);
            saveState();
            renderAll();
            showToast('已删除并重新计算持仓');
          }
        });
        actions.append(editBtn, delBtn);
        card.appendChild(actions);

        txListEl.appendChild(card);
      }
    }

    const phasesEl = document.getElementById('phases-list');
    phasesEl.replaceChildren();
    const totalSettled = engine.completedPhases.reduce((s, p) => s + p.realizedProfit, 0);
    const totalPnlEl = document.getElementById('phase-total-pnl');
    totalPnlEl.textContent = `累计已结算 ${fmtMoney(totalSettled, true)}`;
    totalPnlEl.className = `section-sub ${pnlClass(totalSettled)}`;

    if (engine.completedPhases.length === 0) {
      phasesEl.appendChild(el('div', 'empty-state', '尚无已完结阶段。\n每次持仓全部清仓（归零）后，系统会自动将那一阶段归档到此处，方便复盘总盈利与周期天数。'));
    } else {
      for (const p of [...engine.completedPhases].reverse()) {
        const card = el('article', 'phase-card');
        const head = el('div', 'phase-head');
        head.appendChild(el('h3', 'phase-title', `阶段 #${p.phaseNum}（已清仓）`));
        head.appendChild(el('span', `phase-pnl ${pnlClass(p.realizedProfit)}`, fmtMoney(p.realizedProfit, true)));
        card.appendChild(head);

        card.appendChild(el('p', 'price-updated', `${fmtDateTimeShort(p.startTime)} 至 ${fmtDateTimeShort(p.endTime)} · 共 ${p.days} 天 · ${p.txCount} 笔`));

        const grid = el('div', 'phase-grid');
        const addStat = (label, val) => {
          const item = el('span');
          item.append(`${label} `);
          item.appendChild(el('strong', '', val));
          grid.appendChild(item);
        };
        addStat('收益率', `${p.roi >= 0 ? '+' : ''}${p.roi.toFixed(2)}%`);
        addStat('总克重', `${fmtGrams(p.totalBuyGrams)} g`);
        addStat('累计买入', fmtMoney(p.totalBuyAmount));
        addStat('累计卖出', fmtMoney(p.totalSellAmount));
        addStat('手续费', fmtMoney(p.totalFee));
        addStat('买价区间', `¥${fmtPrice(p.minBuyPrice)} ~ ¥${fmtPrice(p.maxBuyPrice)}`);
        card.appendChild(grid);
        phasesEl.appendChild(card);
      }
    }
  }

  function renderShortcutUrl() {
    const base = `${window.location.origin}${window.location.pathname}`;
    document.getElementById('shortcut-url-template').textContent = `${base}?sms=URL编码后的信息内容`;
  }

  let modalTxType = 'buy';

  function updateModalTxType(type) {
    modalTxType = type;
    const buyBtn = document.getElementById('tx-type-buy');
    const sellBtn = document.getElementById('tx-type-sell');
    buyBtn.classList.toggle('active-buy', type === 'buy');
    buyBtn.setAttribute('aria-pressed', String(type === 'buy'));
    sellBtn.classList.toggle('active-sell', type === 'sell');
    sellBtn.setAttribute('aria-pressed', String(type === 'sell'));
    document.getElementById('tx-fee-field').hidden = type !== 'sell';
    const feeInput = document.getElementById('tx-fee');
    if (type === 'sell' && Number(feeInput.value) === 0) {
      feeInput.value = state.sellFeePerGram.toFixed(2);
    } else if (type === 'buy') {
      feeInput.value = '0';
    }
    updateTxCalcPreview();
  }

  function updateTxCalcPreview() {
    const price = Number(document.getElementById('tx-price').value) || 0;
    const grams = Number(document.getElementById('tx-grams').value) || 0;
    const fee = modalTxType === 'sell' ? (Number(document.getElementById('tx-fee').value) || 0) : 0;
    const gross = price * grams;
    const feeTotal = fee * grams;
    document.getElementById('tx-calc-preview').textContent = modalTxType === 'sell'
      ? `成交额：${fmtMoney(gross)} · 手续费：${fmtMoney(feeTotal)} · 净到账：${fmtMoney(gross - feeTotal)}`
      : `成交金额：${fmtMoney(gross)}`;
  }

  function openTxDialog(editTx = null, preset = null) {
    const dialog = document.getElementById('tx-dialog');
    document.getElementById('tx-form-error').hidden = true;
    if (editTx) {
      document.getElementById('tx-dialog-title').textContent = '编辑交易记录';
      document.getElementById('tx-edit-id').value = editTx.id;
      document.getElementById('tx-price').value = editTx.price.toFixed(2);
      document.getElementById('tx-grams').value = editTx.grams.toFixed(2);
      document.getElementById('tx-fee').value = (editTx.feePerGram || 0).toFixed(2);
      document.getElementById('tx-time').value = editTx.time;
      document.getElementById('tx-note').value = editTx.note || '';
      updateModalTxType(editTx.type);
    } else {
      document.getElementById('tx-dialog-title').textContent = preset && preset.type === 'sell' ? '记录卖出（低价先出）' : '记一笔交易';
      document.getElementById('tx-edit-id').value = '';
      document.getElementById('tx-price').value = preset && preset.price ? preset.price.toFixed(2) : state.currentPrice.toFixed(2);
      document.getElementById('tx-grams').value = preset && preset.grams ? preset.grams.toFixed(2) : '';
      document.getElementById('tx-fee').value = preset && preset.type === 'sell' ? state.sellFeePerGram.toFixed(2) : '0';
      document.getElementById('tx-time').value = nowLocalInput();
      document.getElementById('tx-note').value = preset && preset.note ? preset.note : '';
      updateModalTxType(preset && preset.type === 'sell' ? 'sell' : 'buy');
    }
    dialog.showModal();
  }

  function renderSmsParseResult() {
    const raw = document.getElementById('sms-textarea').value;
    const container = document.getElementById('sms-parse-result');
    container.replaceChildren();
    parsedSmsQueue = parseFuminSMS(raw, state.sellFeePerGram);

    if (!raw.trim()) {
      document.getElementById('sms-confirm-btn').disabled = true;
      return;
    }

    if (parsedSmsQueue.length === 0) {
      container.appendChild(el('p', 'form-error', '未能识别出富民银行黄金交易格式，请确认包含「元/克买入/卖出黄金X克」字段。'));
      document.getElementById('sms-confirm-btn').disabled = true;
      return;
    }

    let newCount = 0;
    for (const item of parsedSmsQueue) {
      const dup = isDuplicateTx(item, state.transactions);
      item.isDup = dup;
      if (!dup) newCount += 1;

      const row = el('div', `sms-item ${dup ? 'is-dup' : ''}`);
      const top = el('div', 'sms-item-top');
      top.appendChild(el('span', item.type === 'sell' ? 'is-gain' : '', `${item.type === 'buy' ? '买入' : '卖出'} ${fmtGrams(item.grams)}g @ ¥${fmtPrice(item.price)}`));
      top.appendChild(el('span', '', dup ? '已存在(跳过)' : '待导入'));
      row.appendChild(top);
      row.appendChild(el('div', 'sms-item-sub', `${fmtDateTimeShort(item.time)}${item.type === 'sell' ? ` · 卖出费 ¥${item.feePerGram.toFixed(2)}/g` : ''}`));
      container.appendChild(row);
    }

    const btn = document.getElementById('sms-confirm-btn');
    btn.disabled = newCount === 0;
    btn.textContent = newCount > 0 ? `确认导入 (${newCount} 笔)` : '无新记录可导入';
  }

  function openSmsDialog(prefillText = '') {
    const dialog = document.getElementById('sms-dialog');
    if (prefillText) {
      document.getElementById('sms-textarea').value = prefillText;
    }
    renderSmsParseResult();
    dialog.showModal();
  }

  function switchTab(tabName) {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle('active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.hidden = panel.id !== `panel-${tabName}`;
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleExportJson() {
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadFile(`富民积存金备份_${dateTag}.json`, JSON.stringify(state, null, 2), 'application/json;charset=utf-8');
    showToast('已导出 JSON 备份文件');
  }

  function handleExportCsv() {
    const engine = computeEngine(state.transactions, state.currentPrice, state.sellFeePerGram);
    const header = ['时间', '阶段', '类型', '单价(元/克)', '克重(g)', '手续费(元/克)', '金额(元)', '已实现净盈亏(元)', '备注'];
    const lines = [header.join(',')];
    for (const tx of engine.sortedTx) {
      const meta = engine.txMetaMap.get(tx.id) || {};
      const row = [
        fmtDateTimeShort(tx.time),
        `阶段${meta.phaseNum || 1}`,
        tx.type === 'buy' ? '买入' : '卖出',
        tx.price.toFixed(2),
        tx.grams.toFixed(2),
        (tx.feePerGram || 0).toFixed(2),
        (tx.price * tx.grams).toFixed(2),
        meta.realizedProfit !== null && meta.realizedProfit !== undefined ? meta.realizedProfit.toFixed(2) : '',
        `"${(tx.note || '').replace(/"/g, '""')}"`
      ];
      lines.push(row.join(','));
    }
    const dateTag = new Date().toISOString().slice(0, 10);
    downloadFile(`富民积存金明细_${dateTag}.csv`, `\uFEFF${lines.join('\n')}`, 'text/csv;charset=utf-8');
    showToast('已导出 CSV 表格');
  }

  function bindEvents() {
    Object.entries(NAV_ICONS).forEach(([key, svg]) => {
      const iconContainer = document.getElementById(`icon-${key}`);
      if (iconContainer) setSvgIcon(iconContainer, svg);
    });

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('btn-open-add').addEventListener('click', () => openTxDialog());
    document.getElementById('btn-open-sms').addEventListener('click', () => openSmsDialog());

    const priceInput = document.getElementById('current-price-input');
    const applyPrice = (newVal) => {
      const v = round2(Number(newVal));
      if (!Number.isFinite(v) || v <= 0 || v > 99999) return;
      state.currentPrice = v;
      state.priceUpdatedAt = nowLocalInput().replace('T', ' ').slice(5, 16);
      saveState();
      renderAll();
    };
    priceInput.addEventListener('input', () => {
      const v = Number(priceInput.value);
      if (Number.isFinite(v) && v > 0 && v < 100000) {
        state.currentPrice = round2(v);
        state.priceUpdatedAt = nowLocalInput().replace('T', ' ').slice(5, 16);
        saveState();
        renderAll();
      }
    });
    document.querySelectorAll('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyPrice(state.currentPrice + Number(btn.dataset.step));
      });
    });

    document.getElementById('view-exact-btn').addEventListener('click', () => {
      breakdownMode = 'exact';
      renderAll();
    });
    document.getElementById('view-bucket-btn').addEventListener('click', () => {
      breakdownMode = 'bucket';
      renderAll();
    });
    document.querySelectorAll('[data-bucket]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.bucketStep = Number(btn.dataset.bucket);
        saveState();
        renderAll();
      });
    });

    const simSlider = document.getElementById('sim-grams-slider');
    const simInput = document.getElementById('sim-grams-input');
    simSlider.addEventListener('input', () => {
      simGrams = round2(Number(simSlider.value) || 0);
      renderSimulator(computeEngine(state.transactions, state.currentPrice, state.sellFeePerGram));
    });
    simInput.addEventListener('input', () => {
      simGrams = Math.max(0, round2(Number(simInput.value) || 0));
      renderSimulator(computeEngine(state.transactions, state.currentPrice, state.sellFeePerGram));
    });
    document.getElementById('sim-btn-profit').addEventListener('click', () => {
      const eng = computeEngine(state.transactions, state.currentPrice, state.sellFeePerGram);
      simGrams = eng.summary.profitableGrams;
      renderSimulator(eng);
    });
    document.getElementById('sim-btn-all').addEventListener('click', () => {
      const eng = computeEngine(state.transactions, state.currentPrice, state.sellFeePerGram);
      simGrams = eng.summary.totalGrams;
      renderSimulator(eng);
    });
    document.querySelectorAll('[data-sim-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const eng = computeEngine(state.transactions, state.currentPrice, state.sellFeePerGram);
        simGrams = Math.min(eng.summary.totalGrams, Number(btn.dataset.simPreset));
        renderSimulator(eng);
      });
    });
    document.getElementById('btn-execute-sim').addEventListener('click', () => {
      if (simGrams <= 0) return;
      openTxDialog(null, {
        type: 'sell',
        price: state.currentPrice,
        grams: simGrams,
        note: '由试算器记录卖出'
      });
    });

    document.getElementById('hist-tx-btn').addEventListener('click', () => {
      historyMode = 'tx';
      renderAll();
    });
    document.getElementById('hist-phases-btn').addEventListener('click', () => {
      historyMode = 'phases';
      renderAll();
    });

    document.getElementById('setting-fee').addEventListener('change', (e) => {
      const v = round2(Number(e.target.value));
      if (Number.isFinite(v) && v >= 0 && v <= 100) {
        state.sellFeePerGram = v;
        saveState();
        renderAll();
        showToast(`默认卖出手续费已设为 ¥${v.toFixed(2)}/g`);
      }
    });
    document.getElementById('setting-color-mode').addEventListener('change', (e) => {
      state.colorMode = e.target.value === 'intl' ? 'intl' : 'cn';
      saveState();
      renderAll();
    });
    document.getElementById('btn-copy-shortcut').addEventListener('click', async () => {
      const base = `${window.location.origin}${window.location.pathname}?sms=`;
      try {
        await navigator.clipboard.writeText(base);
        showToast('已复制 URL 前缀，请在快捷指令末尾拼接变量');
      } catch {
        showToast('复制失败，请手动长按上方模板复制');
      }
    });

    document.getElementById('btn-clear-demo').addEventListener('click', async () => {
      const ok = await askConfirm('清空演示数据', '将清除所有演示记录，保留你的参考金价和手续费设置，开始正式记账。', '清空');
      if (ok) {
        state = createEmptyState(state);
        saveState();
        simGrams = 0;
        renderAll();
        showToast('已清空，可以导入富民短信开始记录了');
      }
    });
    document.getElementById('btn-load-demo').addEventListener('click', async () => {
      const ok = await askConfirm('恢复演示数据', '将用内置的演示数据覆盖当前本地记录，建议先导出 JSON 备份。', '恢复演示');
      if (ok) {
        state = createDemoState();
        saveState();
        simGrams = 0;
        renderAll();
        showToast('已恢复演示数据');
      }
    });
    document.getElementById('btn-clear-all').addEventListener('click', async () => {
      const ok = await askConfirm('清空全部数据', '确定永久清空手机本地保存的所有交易记录吗？此操作无法撤销。', '确认清空');
      if (ok) {
        state = createEmptyState(state);
        saveState();
        simGrams = 0;
        renderAll();
        showToast('全部数据已清空');
      }
    });
    document.getElementById('btn-export-json').addEventListener('click', handleExportJson);
    document.getElementById('btn-export-csv').addEventListener('click', handleExportCsv);
    document.getElementById('btn-import-json').addEventListener('click', () => {
      document.getElementById('import-file-input').click();
    });
    document.getElementById('import-file-input').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) {
        showToast('备份文件过大（超过 5MB）');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!parsed || !Array.isArray(parsed.transactions)) {
            showToast('无效的备份文件格式');
            return;
          }
          const validTxs = parsed.transactions.map(validateTransaction).filter(Boolean);
          state.transactions = validTxs;
          state.isDemo = false;
          if (Number.isFinite(Number(parsed.sellFeePerGram)) && Number(parsed.sellFeePerGram) >= 0) {
            state.sellFeePerGram = round2(Number(parsed.sellFeePerGram));
          }
          if (Number.isFinite(Number(parsed.currentPrice)) && Number(parsed.currentPrice) > 0) {
            state.currentPrice = round2(Number(parsed.currentPrice));
          }
          saveState();
          renderAll();
          showToast(`已成功恢复 ${validTxs.length} 笔记录`);
        } catch {
          showToast('解析 JSON 失败，请检查文件');
        }
      };
      reader.readAsText(file, 'utf-8');
      e.target.value = '';
    });

    const txDialog = document.getElementById('tx-dialog');
    document.getElementById('tx-dialog-close').addEventListener('click', () => txDialog.close());
    document.getElementById('tx-cancel-btn').addEventListener('click', () => txDialog.close());
    document.getElementById('tx-type-buy').addEventListener('click', () => updateModalTxType('buy'));
    document.getElementById('tx-type-sell').addEventListener('click', () => updateModalTxType('sell'));
    ['tx-price', 'tx-grams', 'tx-fee'].forEach((id) => {
      document.getElementById(id).addEventListener('input', updateTxCalcPreview);
    });
    document.getElementById('tx-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const errEl = document.getElementById('tx-form-error');
      const editId = document.getElementById('tx-edit-id').value;
      const candidate = validateTransaction({
        id: editId || genId(),
        type: modalTxType,
        price: document.getElementById('tx-price').value,
        grams: document.getElementById('tx-grams').value,
        feePerGram: modalTxType === 'sell' ? document.getElementById('tx-fee').value : 0,
        time: document.getElementById('tx-time').value,
        note: document.getElementById('tx-note').value.trim()
      });
      if (!candidate) {
        errEl.textContent = '请输入有效的单价、克重与时间。';
        errEl.hidden = false;
        return;
      }
      if (editId) {
        const idx = state.transactions.findIndex((t) => t.id === editId);
        if (idx >= 0) state.transactions[idx] = candidate;
      } else {
        state.transactions.push(candidate);
      }
      saveState();
      txDialog.close();
      renderAll();
      showToast(editId ? '已更新记录' : '已保存交易记录');
    });

    const smsDialog = document.getElementById('sms-dialog');
    document.getElementById('sms-dialog-close').addEventListener('click', () => smsDialog.close());
    document.getElementById('sms-cancel-btn').addEventListener('click', () => smsDialog.close());
    document.getElementById('sms-textarea').addEventListener('input', renderSmsParseResult);
    document.getElementById('btn-sms-fill-sample').addEventListener('click', () => {
      document.getElementById('sms-textarea').value = SAMPLE_SMS;
      renderSmsParseResult();
    });
    document.getElementById('btn-sms-clear').addEventListener('click', () => {
      document.getElementById('sms-textarea').value = '';
      renderSmsParseResult();
    });
    document.getElementById('sms-confirm-btn').addEventListener('click', () => {
      const toAdd = parsedSmsQueue.filter((item) => !item.isDup);
      if (toAdd.length === 0) return;
      for (const item of toAdd) {
        const valid = validateTransaction({
          id: genId('sms'),
          type: item.type,
          price: item.price,
          grams: item.grams,
          feePerGram: item.feePerGram,
          time: item.time,
          note: item.note
        });
        if (valid) state.transactions.push(valid);
      }
      saveState();
      smsDialog.close();
      document.getElementById('sms-textarea').value = '';
      renderAll();
      showToast(`已成功导入 ${toAdd.length} 笔富民交易`);
    });

    const confirmDialog = document.getElementById('confirm-dialog');
    confirmDialog.addEventListener('close', () => {
      const val = confirmDialog.returnValue;
      confirmDialog.returnValue = '';
      if (confirmResolver) {
        const fn = confirmResolver;
        confirmResolver = null;
        fn(val === 'confirm');
      }
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = outside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && outside(e, dialog)) dialog.close();
        });
      }
    }
  }

  function checkIncomingShortcut() {
    const params = new URLSearchParams(window.location.search);
    const smsParam = params.get('sms');
    if (smsParam && smsParam.trim()) {
      window.history.replaceState({}, '', window.location.pathname);
      openSmsDialog(smsParam.trim().slice(0, 2000));
    }
  }

  function registerSW() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {
          // Offline caching unavailable on file:// or non-HTTPS origins; ignore safely
        });
      });
    }
  }

  bindEvents();
  renderAll();
  checkIncomingShortcut();
  registerSW();
})();
