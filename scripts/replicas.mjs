// Bounded loopback-only test of two running Next servers. Never sends production traffic.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
const ports = [3311, 3312];
const servers = ports.map((port) =>
  spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(port),
    ],
    { stdio: "inherit" },
  ),
);
const url = (i) => "http://127.0.0.1:" + ports[i];
async function probe(i) {
  for (let j = 0; j < 50; j++) {
    if (servers[i].exitCode !== null) throw Error("Server failed to start");
    try {
      const r = await fetch(url(i));
      if (r.ok && (await r.text()).includes("Printora")) return;
    } catch {}
    await sleep(200);
  }
  throw Error("App not ready");
}
async function batch(n, available) {
  const durations = [],
    counts = [0, 0];
  const start = performance.now();
  let next = 0;
  await Promise.all(
    Array.from({ length: 50 }, async () => {
      while (next < n) {
        const id = next++;
        const index = available[id % available.length];
        const before = performance.now();
        const res = await fetch(url(index));
        assert.equal(res.status, 200);
        assert.match(await res.text(), /SiteEthik Infotech/);
        durations.push(performance.now() - before);
        counts[index]++;
      }
    }),
  );
  durations.sort((a, b) => a - b);
  console.log({
    requests: n,
    counts,
    concurrency: 50,
    p95ms: Math.round(durations[Math.ceil(n * 0.95) - 1]),
    seconds: ((performance.now() - start) / 1000).toFixed(2),
  });
}
try {
  await Promise.all([probe(0), probe(1)]);
  await batch(1000, [0, 1]);
  const stopped = once(servers[0], "exit");
  servers[0].kill();
  await stopped;
  await batch(250, [1]);
} finally {
  servers.forEach((s) => {
    if (s.exitCode === null && !s.killed) s.kill();
  });
}
