import chunks from "./runtime.json";

// Both inputs are single-disk ZIP32 archives with no archive comment.
// Preserve compressed entries, append private files, then rebuild directory offsets.
function directory(bytes: ArrayBuffer, base = 0) {
  const view = new DataView(bytes);
  const end = bytes.byteLength - 22;
  if (
    end < 0 ||
    view.getUint32(end, true) !== 0x06054b50 ||
    view.getUint16(end + 20, true) !== 0
  )
    throw Error("Invalid archive");
  const count = view.getUint16(end + 10, true);
  const offset = view.getUint32(end + 16, true);
  if (count === 65535 || offset + view.getUint32(end + 12, true) !== end)
    throw Error("Unsupported archive");
  let pos = offset;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(pos, true) !== 0x02014b50)
      throw Error("Invalid directory");
    const local = view.getUint32(pos + 42, true);
    if (local >= offset || view.getUint32(local, true) !== 0x04034b50)
      throw Error("Invalid entry");
    view.setUint32(pos + 42, local + base, true);
    pos +=
      46 +
      view.getUint16(pos + 28, true) +
      view.getUint16(pos + 30, true) +
      view.getUint16(pos + 32, true);
  }
  if (pos !== end) throw Error("Directory length mismatch");
  return { count, offset, entries: bytes.slice(offset, end) };
}
export function pairedZip(runtime: ArrayBuffer, personal: ArrayBuffer) {
  const a = directory(runtime),
    b = directory(personal, a.offset);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, a.count + b.count, true);
  end.setUint16(10, a.count + b.count, true);
  end.setUint32(12, a.entries.byteLength + b.entries.byteLength, true);
  end.setUint32(16, a.offset + b.offset, true);
  return new Blob(
    [
      new Uint8Array(runtime, 0, a.offset),
      new Uint8Array(personal, 0, b.offset),
      a.entries,
      b.entries,
      end.buffer,
    ],
    { type: "application/zip" },
  );
}
export async function loadRuntime(progress: (text: string) => void) {
  const pieces: ArrayBuffer[] = [];
  for (const part of chunks) {
    progress(
      "Preparing Windows connector · " +
        (pieces.length + 1) +
        " of " +
        chunks.length,
    );
    const response = await fetch(part.path, { credentials: "omit" });
    if (!response.ok) throw Error("Missing runtime");
    const bytes = await response.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (
      Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("") !==
      part.sha
    )
      throw Error("Incomplete download");
    pieces.push(bytes);
  }
  return new Blob(pieces).arrayBuffer();
}
