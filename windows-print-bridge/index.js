const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const { print } = require("pdf-to-printer");
const root = __dirname;
const configPath = path.join(root, "config.json");
if (!fs.existsSync(configPath)) {
  console.error(
    "Missing config.json. Copy config.example.json and fill device credentials.",
  );
  process.exit(1);
}
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
if (
  new URL(config.serverUrl).protocol !== "https:" ||
  new URL(config.storageUrl).protocol !== "https:"
)
  throw Error("Pair again using HTTPS");
const uuid = /^[a-f0-9-]{36}$/i;
const run = require("util").promisify(require("child_process").execFile);
async function detected() {
  const { stdout } = await run(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8; ConvertTo-Json -InputObject @(Get-CimInstance Win32_Printer | Select-Object Name,WorkOffline,PrinterStatus,PortName) -Compress",
    ],
    { windowsHide: true, timeout: 15000 },
  );
  return JSON.parse(stdout)
    .filter((p) => !["FILE:", "PORTPROMPT:", "SHRFAX:"].includes(p.PortName))
    .map((p) => ({
      name: p.Name,
      offline: p.WorkOffline || [6, 7].includes(p.PrinterStatus),
    }));
}
const temp = path.resolve(root, config.tempDirectory || "./temp");
let stopping = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = () => ({
  Authorization: `Bearer ${config.deviceToken}`,
  "X-Device-Id": config.deviceId,
  "Content-Type": "application/json",
});
function log(level, message, extra = {}) {
  const line = JSON.stringify({
    time: new Date().toISOString(),
    level,
    message,
    ...extra,
  });
  console.log(line);
  fs.appendFileSync(path.join(root, "bridge.log"), line + "\n");
}
async function api(endpoint, options = {}) {
  const response = await fetch(`${config.serverUrl}${endpoint}`, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: { ...headers(), ...(options.headers || {}) },
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}
async function syncPrinters() {
  const printers = await detected();
  await api("/api/bridge/sync", {
    method: "POST",
    body: JSON.stringify({ version: "3.5.5", printers }),
  });
  log("info", `Synced ${printers.length} printer(s)`);
  return printers;
}
function normalizeOptions(settings, printerName) {
  return {
    printer: printerName,
    copies: Number(settings.copies) || 1,
    paperSize: settings.paperSize,
    orientation: settings.orientation,
    monochrome: settings.mode === "bw",
    side: settings.side === "double" ? "duplexlong" : "simplex",
    scale: settings.scaling === "actual" ? "noscale" : "fit",
    silent: true,
  };
}
async function download(file, jobId, settings) {
  const url = new URL(file.url);
  if (
    !uuid.test(file.id) ||
    url.origin !== new URL(config.storageUrl).origin ||
    !url.pathname.startsWith("/storage/v1/object/sign/print-documents/") ||
    !["image/jpeg", "image/png", "application/pdf"].includes(file.mimeType) ||
    !(file.size > 0 && file.size <= 104857600)
  )
    throw Error("Rejected document");
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) throw new Error(`Download failed: ${file.name}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length !== Number(file.size))
    throw new Error(`Size mismatch: ${file.name}`);
  if (
    !buffer
      .subarray(
        0,
        file.mimeType === "application/pdf"
          ? 5
          : file.mimeType === "image/png"
            ? 8
            : 3,
      )
      .equals(
        file.mimeType === "application/pdf"
          ? Buffer.from("%PDF-")
          : Buffer.from(
              file.mimeType === "image/png" ? "89504e470d0a1a0a" : "ffd8ff",
              "hex",
            ),
      )
  )
    throw Error("Invalid file");
  const output = await require("./render").prepare(buffer, file, settings);
  const target = path.join(temp, `${jobId}-${file.id}.pdf`);
  try {
    await fsp.writeFile(target, output, { flag: "wx" });
  } catch (err) {
    if (err.code !== "EEXIST") await fsp.unlink(target).catch(() => {});
    throw err;
  }
  return target;
}
async function processJob(job) {
  if (!uuid.test(job.id)) throw Error("Invalid ID");
  const files = [];
  let started = false;
  try {
    const s = job.settings;
    if (
      !s ||
      !Number.isInteger(s.copies) ||
      s.copies < 1 ||
      s.copies > 99 ||
      !["A4", "A3", "A5", "Legal", "Letter"].includes(s.paperSize) ||
      !["single", "double"].includes(s.side) ||
      !["bw", "color"].includes(s.mode) ||
      !["portrait", "landscape"].includes(s.orientation) ||
      !/^(all|[0-9,-]+)$/.test(s.pageRange) ||
      !job.files?.length ||
      job.files.length > 10 ||
      !(await detected()).some((p) => p.name === job.printerName && !p.offline)
    )
      throw Error("Check printer and job options");
    await api(`/api/bridge/jobs/${job.id}/result`, {
      method: "POST",
      body: JSON.stringify({ status: "downloading" }),
    });
    for (const file of job.files) files.push(await download(file, job.id, s));
    await api(`/api/bridge/jobs/${job.id}/result`, {
      method: "POST",
      body: JSON.stringify({ status: "spooling" }),
    });
    started = true;
    for (const filePath of files)
      await print(filePath, normalizeOptions(job.settings, job.printerName));
    for (let i = 0; i < 6; i++)
      try {
        await api(`/api/bridge/jobs/${job.id}/result`, {
          method: "POST",
          body: JSON.stringify({
            status: "spooled",
            message:
              "Accepted by Windows print spooler. Physical output requires admin verification.",
          }),
        });
        break;
      } catch (err) {
        if (i === 5) throw err;
        await wait(5000);
      }
    log("info", "Print command returned", {
      jobId: job.id,
      printer: job.printerName,
    });
  } catch (error) {
    log("error", error.message, { jobId: job.id });
    if (started)
      return log(
        "error",
        "Check physical output and spooler before manual reconciliation",
        { jobId: job.id },
      );
    await api(`/api/bridge/jobs/${job.id}/result`, {
      method: "POST",
      body: JSON.stringify({
        status: "failed",
        errorCode: "BRIDGE_PRINT_ERROR",
        message: error.message,
      }),
    }).catch((e) =>
      log("error", "Could not report failure", { error: e.message }),
    );
  } finally {
    for (const filePath of files) await fsp.unlink(filePath).catch(() => {});
  }
}
async function main() {
  if (process.platform !== "win32") {
    console.error("This bridge runs only on Windows.");
    process.exit(1);
  }
  await fsp.mkdir(temp, { recursive: true });
  await syncPrinters().catch((err) => {
    if (process.argv.includes("--check")) throw err;
    log("warn", "Sync pending");
  });
  if (process.argv.includes("--check")) {
    log("info", "Bridge check passed");
    return;
  }
  setInterval(
    () =>
      syncPrinters().catch((e) =>
        log("warn", "Printer sync failed", { error: e.message }),
      ),
    60000,
  );
  while (!stopping) {
    try {
      const data = await api("/api/bridge/jobs/next", {
        method: "POST",
        body: "{}",
      });
      if (data?.job) await processJob(data.job);
      else await wait((config.pollSeconds || 5) * 1000);
    } catch (error) {
      log("warn", "Connection interrupted; retrying", { error: error.message });
      await wait(10000);
    }
  }
}
process.on("SIGINT", () => {
  stopping = true;
});
process.on("uncaughtException", (e) =>
  log("error", "Uncaught error", { error: e.message }),
);
main().catch((e) => {
  log("error", "Bridge stopped", { error: e.message });
  process.exit(1);
});
