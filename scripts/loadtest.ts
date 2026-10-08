// Stampede simulator: many distinct "guests" fight for the same seats at once.
//   tsx scripts/loadtest.ts http://localhost:3000 3000 500
// Each request carries its own X-Forwarded-For, so the per-IP limits see thousands of people,
// the way a real launch-day crowd would look behind Render's proxy.
import { upcomingOpenDates, todayLocal, SEATS_PER_SEATING } from '../src/shared/booking.ts';

const [base = 'http://localhost:3000', total = '2000', conc = '400'] = process.argv.slice(2);
const N = Number(total);
const C = Number(conc);
const date = upcomingOpenDates(todayLocal(), 14)[Number(process.env.LOAD_DATE_INDEX ?? 9)];

const lat: number[] = [];
const codes = new Map<number, number>();
let sent = 0;
let netErrors = 0;

async function one(i: number) {
  const t = performance.now();
  try {
    const r = await fetch(`${base}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` },
      body: JSON.stringify({ date, seating: '17:30', party: 1, experience: '11-Course Signature Tasting', name: `Guest ${i}`, email: `load${i}@example.com`, consent: true }),
    });
    codes.set(r.status, (codes.get(r.status) ?? 0) + 1);
    await r.text();
  } catch {
    netErrors++;
  }
  lat.push(performance.now() - t);
}

async function worker() {
  while (sent < N) await one(sent++);
}

// While the storm runs, keep checking that the server still answers a cheap request quickly.
const health: number[] = [];
let stop = false;
const probe = (async () => {
  while (!stop) {
    const t = performance.now();
    try { await (await fetch(`${base}/api/health`)).text(); health.push(performance.now() - t); } catch { health.push(Infinity); }
    await new Promise((r) => setTimeout(r, 50));
  }
})();

const start = performance.now();
await Promise.all(Array.from({ length: C }, worker));
const secs = (performance.now() - start) / 1000;
stop = true;
await probe;

const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const av = (await (await fetch(`${base}/api/availability?date=${date}`)).json()) as { seatings: { seating: string; seatsLeft: number }[] };
const left = av.seatings.find((s) => s.seating === '17:30')!.seatsLeft;
const sold = SEATS_PER_SEATING - left;

console.log(`\n${N} booking attempts, ${C} concurrent, ${secs.toFixed(2)}s  (${Math.round(N / secs)} req/s)`);
console.log('status codes:', Object.fromEntries([...codes].sort()));
console.log(`network errors: ${netErrors}`);
console.log(`latency ms  p50=${pct(lat, 0.5).toFixed(0)}  p95=${pct(lat, 0.95).toFixed(0)}  p99=${pct(lat, 0.99).toFixed(0)}`);
console.log(`health probe during storm: ${health.length} checks, worst ${Math.max(...health).toFixed(0)}ms, p95 ${pct(health, 0.95).toFixed(0)}ms`);
console.log(`seats sold at 17:30: ${sold}/${SEATS_PER_SEATING}   created(201)=${codes.get(201) ?? 0}   OVERSOLD=${sold > SEATS_PER_SEATING || (codes.get(201) ?? 0) > SEATS_PER_SEATING}`);
