import { useState, useEffect, useRef, useCallback } from "react";

const C = {
  bg: "#050a0e", panel: "#0a1520", border: "#0e2235",
  accent: "#00d4ff", gold: "#f0b429", green: "#00e5a0",
  red: "#ff4d6d", purple: "#a78bfa", text: "#c8dde8",
  muted: "#3a6070", white: "#e8f4f8",
};

const fmt = (n, d = 2) => n != null ? Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—";
const pct = (n) => n != null ? `${n >= 0 ? "+" : ""}${n.toFixed(2)}%` : "—";

// ─── Calculation Engines ──────────────────────────────────────────────────────
function calcPivotPoints(candles) {
  if (!candles || candles.length < 2) return null;
  const prev = candles[candles.length - 2];
  const H = parseFloat(prev[2]), L = parseFloat(prev[3]), Cl = parseFloat(prev[4]);
  const P = (H + L + Cl) / 3;
  return {
    P,
    R1: 2 * P - L, R2: P + (H - L), R3: H + 2 * (P - L),
    S1: 2 * P - H, S2: P - (H - L), S3: L - 2 * (H - P),
  };
}

function calcRSI(candles, period = 14) {
  if (!candles || candles.length < period + 1) return null;
  const closes = candles.map(c => parseFloat(c[4]));
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff; else losses -= diff;
  }
  let avgGain = gains / period, avgLoss = losses / period;
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(diff, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0)) / period;
  }
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

function calcRSISeries(candles, period = 14) {
  if (!candles || candles.length < period + 1) return [];
  const closes = candles.map(c => parseFloat(c[4]));
  const rsiVals = new Array(period).fill(null);
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff > 0) gains += diff; else losses -= diff;
  }
  let avgGain = gains / period, avgLoss = losses / period;
  rsiVals.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));
  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(diff, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-diff, 0)) / period;
    rsiVals.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));
  }
  return rsiVals;
}

function analyzeWyckoff(candles) {
  if (!candles || candles.length < 30) return null;
  const recent = candles.slice(-30);
  const closes = recent.map(c => parseFloat(c[4]));
  const volumes = recent.map(c => parseFloat(c[5]));
  const highs = recent.map(c => parseFloat(c[2]));
  const lows = recent.map(c => parseFloat(c[3]));
  const avgVol = volumes.reduce((a, b) => a + b, 0) / volumes.length;
  const volRatio = volumes[volumes.length - 1] / avgVol;
  const priceRange = Math.max(...highs) - Math.min(...lows);
  const lastBody = Math.abs(closes[closes.length - 1] - closes[closes.length - 2]);
  const spread = priceRange > 0 ? lastBody / priceRange : 0;
  const firstAvg = closes.slice(0, 15).reduce((a, b) => a + b) / 15;
  const secondAvg = closes.slice(15).reduce((a, b) => a + b) / 15;
  const trendDir = secondAvg > firstAvg ? "up" : "down";
  const trendStrength = Math.abs((secondAvg - firstAvg) / firstAvg) * 100;
  const recentClose = closes[closes.length - 1];
  const range30High = Math.max(...highs), range30Low = Math.min(...lows);
  const rangePos = range30High > range30Low ? (recentClose - range30Low) / (range30High - range30Low) : 0.5;
  const recentLow = Math.min(...lows.slice(-5)), recentHigh = Math.max(...highs.slice(-5));
  const springDetected = recentLow < range30Low * 1.002 && recentClose > range30Low * 1.01;
  const upthrustDetected = recentHigh > range30High * 0.998 && recentClose < range30High * 0.99;
  const effortResult = volRatio > 1.2 && spread < 0.008 ? "DIVERGE" : "CONFIRM";
  let phase = "TRANSITION", phaseDesc = "过渡期：趋势转换，方向待定", phaseColor = C.gold;
  if (volRatio > 1.8 && spread > 0.015 && trendDir === "up") { phase = "MARKUP"; phaseDesc = "主升段：放量上涨，强势突破"; phaseColor = C.green; }
  else if (volRatio > 1.8 && spread > 0.015 && trendDir === "down") { phase = "MARKDOWN"; phaseDesc = "下跌段：放量下跌，恐慌抛售"; phaseColor = C.red; }
  else if (volRatio < 0.7 && rangePos > 0.6 && trendDir === "up") { phase = "DISTRIBUTION"; phaseDesc = "派发区：缩量高位，主力出货"; phaseColor = "#ff9500"; }
  else if (volRatio < 0.7 && rangePos < 0.4 && trendDir === "down") { phase = "ACCUMULATION"; phaseDesc = "吸筹区：缩量低位，主力建仓"; phaseColor = C.accent; }
  else if (trendStrength < 0.5 && volRatio < 1.1) { phase = "REACCUMULATION"; phaseDesc = "再吸筹：横盘整理，蓄势待发"; phaseColor = C.purple; }
  return { phase, phaseDesc, phaseColor, volRatio, spread, trendDir, trendStrength, effortResult, springDetected, upthrustDetected, rangePos };
}

function generateSignal(pivot, rsi, wyckoff, currentPrice) {
  if (!pivot || rsi == null || !wyckoff || !currentPrice) return null;
  let bullScore = 0, bearScore = 0;
  const reasons = [];
  if (currentPrice > pivot.P) { bullScore += 1; reasons.push({ side: "bull", text: `价格站上轴心点 P ($${fmt(pivot.P)})` }); }
  else { bearScore += 1; reasons.push({ side: "bear", text: `价格跌破轴心点 P ($${fmt(pivot.P)})` }); }
  const distToS1 = (currentPrice - pivot.S1) / currentPrice * 100;
  const distToR1 = (pivot.R1 - currentPrice) / currentPrice * 100;
  if (distToS1 > -0.3 && distToS1 < 0.5) { bullScore += 2; reasons.push({ side: "bull", text: `测试支撑 S1 ($${fmt(pivot.S1)})，可能反弹` }); }
  if (distToR1 > -0.3 && distToR1 < 0.5) { bearScore += 2; reasons.push({ side: "bear", text: `触及阻力 R1 ($${fmt(pivot.R1)})，注意压力` }); }
  if (rsi < 30) { bullScore += 3; reasons.push({ side: "bull", text: `RSI 超卖 (${rsi.toFixed(1)})，反弹信号` }); }
  else if (rsi > 70) { bearScore += 3; reasons.push({ side: "bear", text: `RSI 超买 (${rsi.toFixed(1)})，回调风险` }); }
  else if (rsi > 50) { bullScore += 1; reasons.push({ side: "bull", text: `RSI 强势区间 (${rsi.toFixed(1)})` }); }
  else { bearScore += 1; reasons.push({ side: "bear", text: `RSI 弱势区间 (${rsi.toFixed(1)})` }); }
  if (wyckoff.phase === "ACCUMULATION" || wyckoff.phase === "REACCUMULATION") { bullScore += 2; reasons.push({ side: "bull", text: `威科夫：${wyckoff.phaseDesc}` }); }
  if (wyckoff.phase === "MARKUP") { bullScore += 3; reasons.push({ side: "bull", text: `威科夫：${wyckoff.phaseDesc}` }); }
  if (wyckoff.phase === "DISTRIBUTION") { bearScore += 2; reasons.push({ side: "bear", text: `威科夫：${wyckoff.phaseDesc}` }); }
  if (wyckoff.phase === "MARKDOWN") { bearScore += 3; reasons.push({ side: "bear", text: `威科夫：${wyckoff.phaseDesc}` }); }
  if (wyckoff.springDetected) { bullScore += 2; reasons.push({ side: "bull", text: `检测到弹簧效应 (Spring)，假跌破后强势反弹` }); }
  if (wyckoff.upthrustDetected) { bearScore += 2; reasons.push({ side: "bear", text: `检测到上冲回落 (Upthrust)，假突破后看空` }); }
  if (wyckoff.effortResult === "DIVERGE") { reasons.push({ side: "neutral", text: `量价背离：高成交量未能推动价格，警惕反转` }); }
  const total = bullScore + bearScore;
  const bullPct = total > 0 ? (bullScore / total) * 100 : 50;
  let signal = "NEUTRAL", signalColor = C.gold;
  if (bullPct >= 70) { signal = "STRONG BUY"; signalColor = C.green; }
  else if (bullPct >= 55) { signal = "BUY"; signalColor = "#80ffcc"; }
  else if (bullPct <= 30) { signal = "STRONG SELL"; signalColor = C.red; }
  else if (bullPct <= 45) { signal = "SELL"; signalColor = "#ff8fa3"; }
  const targetBull = signal.includes("BUY") ? (currentPrice > pivot.P ? pivot.R1 : pivot.P) : null;
  const targetBear = signal.includes("SELL") ? (currentPrice < pivot.P ? pivot.S1 : pivot.P) : null;
  const stopLoss = signal.includes("BUY") ? pivot.S1 * 0.998 : signal.includes("SELL") ? pivot.R1 * 1.002 : null;
  return { signal, signalColor, bullScore, bearScore, bullPct, reasons, targetBull, targetBear, stopLoss };
}

// ─── Canvas Charts ────────────────────────────────────────────────────────────
function MiniChart({ candles, pivots, currentPrice }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [size, setSize] = useState({ w: 600, h: 200 });
  useEffect(() => {
    const obs = new ResizeObserver(entries => {
      for (let e of entries) setSize({ w: e.contentRect.width, h: 200 });
    });
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    if (!canvasRef.current || !candles || candles.length < 2) return;
    const { w, h } = size;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    const N = Math.min(candles.length, 60);
    const slice = candles.slice(-N);
    const highs = slice.map(c => parseFloat(c[2]));
    const lows = slice.map(c => parseFloat(c[3]));
    const min = Math.min(...lows) * 0.9995, max = Math.max(...highs) * 1.0005;
    const sy = v => h * 0.9 - ((v - min) / (max - min)) * (h * 0.82);
    const sx = i => (i / (N - 1)) * (w - 24) + 12;
    ctx.strokeStyle = "#0e2235"; ctx.lineWidth = 0.5;
    for (let g = 0; g <= 4; g++) { const y = h * 0.05 + g * (h * 0.82 / 4); ctx.beginPath(); ctx.moveTo(12, y); ctx.lineTo(w - 12, y); ctx.stroke(); }
    if (pivots) {
      const pl = (val, color, label) => {
        if (val < min || val > max) return;
        const y = sy(val);
        ctx.setLineDash([4, 4]); ctx.strokeStyle = color; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(12, y); ctx.lineTo(w - 32, y); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = color; ctx.font = "bold 9px monospace";
        ctx.fillText(label, w - 30, y + 3);
      };
      pl(pivots.R3, C.red + "44", "R3"); pl(pivots.R2, C.red + "88", "R2"); pl(pivots.R1, C.red, "R1");
      pl(pivots.P, C.gold, "P");
      pl(pivots.S1, C.green, "S1"); pl(pivots.S2, C.green + "88", "S2"); pl(pivots.S3, C.green + "44", "S3");
    }
    const cw = Math.max(2, (w - 24) / N - 1);
    slice.forEach((c, i) => {
      const o = parseFloat(c[1]), h2 = parseFloat(c[2]), l = parseFloat(c[3]), cl = parseFloat(c[4]);
      const x = sx(i), color = cl >= o ? C.green : C.red;
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x, sy(h2)); ctx.lineTo(x, sy(l)); ctx.stroke();
      ctx.fillRect(x - cw / 2, Math.min(sy(o), sy(cl)), cw, Math.max(1, Math.abs(sy(o) - sy(cl))));
    });
    if (currentPrice && currentPrice >= min && currentPrice <= max) {
      const y = sy(currentPrice);
      ctx.strokeStyle = C.accent; ctx.setLineDash([2, 2]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(12, y); ctx.lineTo(w - 12, y); ctx.stroke();
      ctx.setLineDash([]);
    }
  }, [candles, pivots, currentPrice, size]);
  return <div ref={containerRef} style={{ width: "100%" }}><canvas ref={canvasRef} style={{ display: "block", borderRadius: 6, background: "#06111a", width: "100%" }} /></div>;
}

function RSIChart({ rsiSeries }) {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const [w, setW] = useState(600);
  const h = 80;
  useEffect(() => {
    const obs = new ResizeObserver(e => setW(e[0].contentRect.width));
    if (containerRef.current) obs.observe(containerRef.current);
    return () => obs.disconnect();
  }, []);
  useEffect(() => {
    if (!canvasRef.current || !rsiSeries || rsiSeries.length < 2) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = w + "px"; canvas.style.height = h + "px";
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    const vals = rsiSeries.filter(v => v != null).slice(-60);
    const N = vals.length; if (N < 2) return;
    const sy = v => h - 4 - (v / 100) * (h - 8);
    const sx = i => (i / (N - 1)) * (w - 20) + 10;
    ctx.fillStyle = "#ff4d6d18"; ctx.fillRect(10, sy(100), w - 20, sy(70) - sy(100));
    ctx.fillStyle = "#00e5a018"; ctx.fillRect(10, sy(30), w - 20, sy(0) - sy(30));
    [70, 50, 30].forEach(lv => {
      ctx.strokeStyle = lv === 50 ? C.gold + "55" : lv === 70 ? C.red + "55" : C.green + "55";
      ctx.setLineDash([3, 3]); ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(10, sy(lv)); ctx.lineTo(w - 10, sy(lv)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = lv === 50 ? C.gold : lv === 70 ? C.red : C.green;
      ctx.font = "9px monospace"; ctx.fillText(lv, 1, sy(lv) + 3);
    });
    ctx.strokeStyle = C.purple; ctx.lineWidth = 1.5;
    ctx.beginPath();
    vals.forEach((v, i) => i === 0 ? ctx.moveTo(sx(i), sy(v)) : ctx.lineTo(sx(i), sy(v)));
    ctx.stroke();
    const last = vals[N - 1];
    ctx.fillStyle = C.purple; ctx.font = "bold 10px monospace";
    ctx.fillText(last.toFixed(1), w - 36, sy(last) - 4);
  }, [rsiSeries, w]);
  return <div ref={containerRef} style={{ width: "100%" }}><canvas ref={canvasRef} style={{ display: "block", borderRadius: 4, background: "#06111a", width: "100%" }} /></div>;
}

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [candles, setCandles] = useState(null);
  const [ticker, setTicker] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [ivl, setIvl] = useState("1h");
  const [lastUpdate, setLastUpdate] = useState(null);
  const [rsiSeries, setRsiSeries] = useState([]);

  // Use Netlify Functions as proxy — no CORS issues
  const fetchData = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [kRes, tRes] = await Promise.all([
        fetch(`/.netlify/functions/binance-klines?symbol=BTCUSDT&interval=${ivl}&limit=100`),
        fetch(`/.netlify/functions/binance-ticker?symbol=BTCUSDT`)
      ]);
      if (!kRes.ok || !tRes.ok) throw new Error("代理请求失败");
      const [kData, tData] = await Promise.all([kRes.json(), tRes.json()]);
      if (kData.code || tData.code) throw new Error(kData.msg || tData.msg || "API 错误");
      setCandles(kData); setTicker(tData);
      setRsiSeries(calcRSISeries(kData));
      setLastUpdate(new Date());
    } catch (e) {
      setError(`请求失败：${e.message}`);
    } finally { setLoading(false); }
  }, [ivl]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { const t = setInterval(fetchData, 30000); return () => clearInterval(t); }, [fetchData]);

  const currentPrice = ticker ? parseFloat(ticker.lastPrice) : null;
  const pivot = calcPivotPoints(candles);
  const rsi = calcRSI(candles);
  const wyckoff = analyzeWyckoff(candles);
  const signal = generateSignal(pivot, rsi, wyckoff, currentPrice);
  const priceChange = ticker ? parseFloat(ticker.priceChangePercent) : null;

  const s = {
    app: { background: C.bg, minHeight: "100vh", fontFamily: "'Share Tech Mono','Courier New',monospace", color: C.text, padding: "20px 16px", maxWidth: 780, margin: "0 auto" },
    panel: { background: C.panel, border: `1px solid ${C.border}`, borderRadius: 8, padding: "14px 16px", marginBottom: 12 },
    pt: { fontSize: 10, letterSpacing: 2, color: C.muted, marginBottom: 10, textTransform: "uppercase" },
    row: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0", borderBottom: `1px solid ${C.border}` },
    btn: (active) => ({ background: active ? C.accent + "22" : "transparent", border: `1px solid ${active ? C.accent : C.border}`, borderRadius: 4, color: active ? C.accent : C.muted, padding: "5px 14px", cursor: "pointer", fontSize: 11, letterSpacing: 1 }),
    tag: { fontSize: 9, padding: "2px 7px", borderRadius: 3, letterSpacing: 1, fontWeight: 700, display: "inline-block" },
  };

  return (
    <div style={s.app}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Share+Tech+Mono&display=swap');
        *{box-sizing:border-box} body{margin:0;background:#050a0e}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:0.3}}`}
      </style>

      {/* Header */}
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 4 }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: loading ? C.gold : error ? C.red : C.green, boxShadow: `0 0 8px ${loading ? C.gold : error ? C.red : C.green}`, animation: loading ? "pulse 1s infinite" : "none" }} />
          <span style={{ fontSize: 20, fontWeight: 700, color: C.white, letterSpacing: 3 }}>BTC / USDT 预测模型</span>
        </div>
        <div style={{ fontSize: 10, color: C.muted, letterSpacing: 2 }}>PIVOT POINT · RSI · 威科夫量价分析 · 币安实时数据</div>
        {lastUpdate && <div style={{ fontSize: 10, color: C.muted + "77", marginTop: 3 }}>最后更新：{lastUpdate.toLocaleTimeString("zh-CN")} · 每30秒自动刷新</div>}
      </div>

      {/* Controls */}
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginBottom: 16, flexWrap: "wrap" }}>
        {[["15m","15分钟"],["1h","1小时"],["4h","4小时"],["1d","日线"]].map(([v, l]) => (
          <button key={v} style={s.btn(ivl === v)} onClick={() => setIvl(v)}>{l}</button>
        ))}
        <button style={{ ...s.btn(false), borderColor: C.accent, color: C.accent }} onClick={fetchData} disabled={loading}>
          {loading ? "加载中..." : "↻ 刷新"}
        </button>
      </div>

      {error && <div style={{ textAlign: "center", color: C.red, fontSize: 12, marginBottom: 12, padding: 10, background: "#ff4d6d15", borderRadius: 6, border: "1px solid #ff4d6d44" }}>{error}</div>}

      {/* Price Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 10, marginBottom: 12 }}>
        <div style={s.panel}>
          <div style={s.pt}>当前价格</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: C.white }}>${currentPrice ? fmt(currentPrice) : "—"}</div>
          <div style={{ fontSize: 13, color: priceChange != null ? (priceChange >= 0 ? C.green : C.red) : C.muted, marginTop: 4 }}>{priceChange != null ? pct(priceChange) : "—"} 24h</div>
        </div>
        <div style={s.panel}>
          <div style={s.pt}>24h 高/低</div>
          <div style={{ fontSize: 13, color: C.red }}>{ticker ? `$${fmt(parseFloat(ticker.highPrice))}` : "—"}</div>
          <div style={{ fontSize: 13, color: C.green, marginTop: 4 }}>{ticker ? `$${fmt(parseFloat(ticker.lowPrice))}` : "—"}</div>
        </div>
        <div style={s.panel}>
          <div style={s.pt}>成交量</div>
          <div style={{ fontSize: 12, color: C.white }}>{ticker ? `${(parseFloat(ticker.volume)).toLocaleString("en", { maximumFractionDigits: 0 })} BTC` : "—"}</div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{ticker ? `$${(parseFloat(ticker.quoteVolume) / 1e9).toFixed(2)}B` : "—"}</div>
        </div>
      </div>

      {/* Signal */}
      {signal && (
        <div style={{ ...s.panel, textAlign: "center", borderColor: signal.signalColor + "55" }}>
          <div style={s.pt}>综合信号</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: signal.signalColor, letterSpacing: 4, textShadow: `0 0 20px ${signal.signalColor}88` }}>{signal.signal}</div>
          <div style={{ height: 8, borderRadius: 4, background: C.border, margin: "12px 0 4px", overflow: "hidden" }}>
            <div style={{ width: `${signal.bullPct}%`, height: "100%", background: `linear-gradient(90deg,${C.green},${C.accent})`, borderRadius: 4, transition: "width 0.5s" }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10 }}>
            <span style={{ color: C.green }}>多方 {signal.bullScore}分</span>
            <span style={{ color: C.muted }}>{signal.bullPct.toFixed(0)}% 多 / {(100 - signal.bullPct).toFixed(0)}% 空</span>
            <span style={{ color: C.red }}>空方 {signal.bearScore}分</span>
          </div>
          {(signal.targetBull || signal.targetBear || signal.stopLoss) && (
            <div style={{ display: "flex", gap: 16, justifyContent: "center", marginTop: 12, flexWrap: "wrap" }}>
              {signal.targetBull && <span style={{ fontSize: 11, color: C.green }}>🎯 目标 ${fmt(signal.targetBull)}</span>}
              {signal.stopLoss && <span style={{ fontSize: 11, color: C.red }}>🛑 止损 ${fmt(signal.stopLoss)}</span>}
              {signal.targetBear && <span style={{ fontSize: 11, color: C.red }}>🎯 目标 ${fmt(signal.targetBear)}</span>}
            </div>
          )}
        </div>
      )}

      {/* Chart */}
      <div style={s.panel}>
        <div style={s.pt}>K线图 · 轴心点位</div>
        <MiniChart candles={candles} pivots={pivot} currentPrice={currentPrice} />
        <div style={{ marginTop: 10 }}>
          <div style={s.pt}>RSI (14)</div>
          <RSIChart rsiSeries={rsiSeries} />
        </div>
      </div>

      {/* Pivot + Indicators */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div style={s.panel}>
          <div style={s.pt}>轴心点位</div>
          {pivot ? [["R3",pivot.R3,C.red+"55"],["R2",pivot.R2,C.red+"88"],["R1",pivot.R1,C.red],["P",pivot.P,C.gold],["S1",pivot.S1,C.green],["S2",pivot.S2,C.green+"88"],["S3",pivot.S3,C.green+"55"]].map(([l, v, col]) => {
            const near = currentPrice && Math.abs(currentPrice - v) / currentPrice < 0.003;
            return (
              <div key={l} style={{ ...s.row, background: near ? col + "22" : "transparent" }}>
                <span style={{ color: col, fontWeight: 700, fontSize: 11 }}>{l}</span>
                <span style={{ fontSize: 12, color: near ? C.white : C.text }}>${fmt(v)}</span>
                {currentPrice && <span style={{ fontSize: 9, color: col }}>{((v - currentPrice) / currentPrice * 100).toFixed(2)}%</span>}
              </div>
            );
          }) : <div style={{ color: C.muted, fontSize: 12 }}>加载中...</div>}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={s.panel}>
            <div style={s.pt}>RSI 指标</div>
            {rsi != null ? <>
              <div style={{ fontSize: 26, fontWeight: 700, color: rsi > 70 ? C.red : rsi < 30 ? C.green : C.purple }}>{rsi.toFixed(2)}</div>
              <div style={{ fontSize: 11, color: rsi > 70 ? C.red : rsi < 30 ? C.green : C.muted, marginTop: 2 }}>
                {rsi > 70 ? "⚠ 超买，注意回调" : rsi < 30 ? "✓ 超卖，关注反弹" : rsi > 50 ? "强势区间" : "弱势区间"}
              </div>
              <div style={{ height: 5, borderRadius: 3, background: C.border, marginTop: 8, overflow: "hidden" }}>
                <div style={{ width: `${rsi}%`, height: "100%", background: rsi > 70 ? C.red : rsi < 30 ? C.green : C.purple, borderRadius: 3 }} />
              </div>
            </> : <div style={{ color: C.muted }}>计算中...</div>}
          </div>

          <div style={s.panel}>
            <div style={s.pt}>威科夫分析</div>
            {wyckoff ? <>
              <div style={{ fontSize: 13, fontWeight: 700, color: wyckoff.phaseColor, letterSpacing: 2 }}>{wyckoff.phase}</div>
              <div style={{ fontSize: 11, color: C.text, marginTop: 4, lineHeight: 1.5 }}>{wyckoff.phaseDesc}</div>
              <div style={{ height: 5, borderRadius: 3, background: C.border, marginTop: 8, overflow: "hidden" }}>
                <div style={{ width: `${wyckoff.rangePos * 100}%`, height: "100%", background: wyckoff.phaseColor, borderRadius: 3 }} />
              </div>
              <div style={{ fontSize: 10, color: C.muted, marginTop: 4 }}>区间位置 {(wyckoff.rangePos * 100).toFixed(0)}%</div>
              <div style={{ marginTop: 8, display: "flex", gap: 5, flexWrap: "wrap" }}>
                <span style={{ ...s.tag, background: C.accent + "22", color: C.accent }}>量比 {wyckoff.volRatio.toFixed(2)}x</span>
                <span style={{ ...s.tag, background: wyckoff.effortResult === "DIVERGE" ? C.red + "22" : C.green + "22", color: wyckoff.effortResult === "DIVERGE" ? C.red : C.green }}>
                  {wyckoff.effortResult === "DIVERGE" ? "量价背离" : "量价配合"}
                </span>
                {wyckoff.springDetected && <span style={{ ...s.tag, background: C.green + "22", color: C.green }}>弹簧</span>}
                {wyckoff.upthrustDetected && <span style={{ ...s.tag, background: C.red + "22", color: C.red }}>上冲</span>}
              </div>
            </> : <div style={{ color: C.muted }}>分析中...</div>}
          </div>
        </div>
      </div>

      {/* Reasons */}
      {signal && signal.reasons.length > 0 && (
        <div style={s.panel}>
          <div style={s.pt}>信号依据 · 三重验证</div>
          {signal.reasons.map((r, i) => (
            <div key={i} style={{ display: "flex", gap: 8, padding: "5px 0", borderBottom: `1px solid ${C.border}` }}>
              <span style={{ color: r.side === "bull" ? C.green : r.side === "bear" ? C.red : C.gold, minWidth: 14 }}>
                {r.side === "bull" ? "▲" : r.side === "bear" ? "▼" : "●"}
              </span>
              <span style={{ fontSize: 11, color: C.text, lineHeight: 1.4 }}>{r.text}</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ textAlign: "center", fontSize: 10, color: C.muted, lineHeight: 1.8, marginTop: 8 }}>
        ⚠ 本模型仅供学习研究，不构成投资建议<br />
        数据来源：Binance API · {ivl} 周期 · Netlify Functions 代理
      </div>
    </div>
  );
}
