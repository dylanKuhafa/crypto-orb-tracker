const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'SOLUSDT'];
const IST_OFFSET_MS = 19800 * 1000;
const topic = process.env.NTFY_TOPIC;

if (!topic) {
  console.error('Missing NTFY_TOPIC');
  process.exit(1);
}

function evaluateKlines(symbol, klines) {
  const nowIst = new Date(Date.now() + IST_OFFSET_MS);
  const startDayUtc = Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - IST_OFFSET_MS;
  const minsNow = nowIst.getUTCHours() * 60 + nowIst.getUTCMinutes();
  const baseDayMs = minsNow < 330 ? startDayUtc - 86400000 : startDayUtc;

  const asiaStart = baseDayMs + 5.5 * 3600000;
  const asiaEnd = baseDayMs + 13.5 * 3600000;
  const lonEnd = baseDayMs + 18.5 * 3600000;
  const orbStart = baseDayMs + 20.0 * 3600000;
  const orbEnd = baseDayMs + 20.25 * 3600000;

  let aH = -Infinity, aL = Infinity, lH = -Infinity, lL = Infinity, oH = -Infinity, oL = Infinity;
  const postOrb = [];

  for (const k of klines) {
    const t = k[0], h = parseFloat(k[2]), l = parseFloat(k[3]), c = parseFloat(k[4]), o = parseFloat(k[1]);
    if (t >= asiaStart && t < asiaEnd) { aH = Math.max(aH, h); aL = Math.min(aL, l); }
    if (t >= asiaEnd && t < lonEnd) { lH = Math.max(lH, h); lL = Math.min(lL, l); }
    if (t >= orbStart && t < orbEnd) { oH = Math.max(oH, h); oL = Math.min(oL, l); }
    if (t >= orbEnd) postOrb.push({ t, o, h, l, c });
  }

  if (!(aH > -Infinity && lH > -Infinity && oH > -Infinity) || postOrb.length < 3) return null;

  const sweptHigh = lH > aH;
  const sweptLow = lL < aL;
  const last = postOrb[postOrb.length - 1];

  if (sweptLow && !sweptHigh && postOrb.some(c => c.c > oH)) {
    return `${symbol} LONG bias | Close ${last.c} > ORB H ${oH}`;
  }
  if (sweptHigh && !sweptLow && postOrb.some(c => c.c < oL)) {
    return `${symbol} SHORT bias | Close ${last.c} < ORB L ${oL}`;
  }
  return null;
}

async function main() {
  for (const sym of SYMBOLS) {
    const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${sym}&interval=5m&limit=288`);
    if (!res.ok) continue;
    const klines = await res.json();
    const alert = evaluateKlines(sym, klines);
    if (alert) {
      await fetch(`https://ntfy.sh/${topic}`, {
        method: 'POST',
        headers: { Title: 'Crypto ORB Alert', Priority: 'high' },
        body: alert
      });
    }
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
