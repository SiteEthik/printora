import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { zipSync, strToU8 } from "fflate";
export async function bridgePackage(config: {
  deviceId: string;
  deviceToken: string;
  serverUrl: string;
  storageUrl: string;
}) {
  const files: Record<string, Uint8Array> = {
    "config.json": strToU8(JSON.stringify(config)),
  };
  for (const name of [
    "index.js",
    "render.js",
    "Start-Printora.cmd",
    "package.json",
    "package-lock.json",
  ]) {
    const content = await readFile(
      join(process.cwd(), "windows-print-bridge", name),
      "utf8",
    );
    files[name] = strToU8(
      name.endsWith(".cmd") ? content.replace(/\r?\n/g, "\r\n") : content,
    );
  }
  return new Uint8Array(zipSync(files));
}
