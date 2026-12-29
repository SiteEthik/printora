const { createCanvas, loadImage } = require("@napi-rs/canvas");
const { PDFDocument } = require("pdf-lib");
const { PDFiumLibrary } = require("@hyzyla/pdfium");
const { deflateSync } = require("node:zlib");
const { drawImage, degrees } = require("pdf-lib");

function selected(range, n) {
  if (range === "all") return Array.from({ length: n }, (_, i) => i + 1);
  const pages = new Set();
  for (const token of range.split(",")) {
    if (!/^\d+(-\d+)?$/.test(token)) throw Error("Invalid range");
    const [a, b = a] = token.split("-").map(Number);
    if (a < 1 || b < a || b > n) throw Error("Page outside document");
    for (let i = a; i <= b; i++) pages.add(i);
  }
  return [...pages].sort((a, b) => a - b);
}

// Render embedded glyphs, annotations and forms together before Windows spooling.
// Every page is composited onto the selected physical paper size with a safe
// printable margin. This is the actual fit-to-printable-area operation, not UI metadata.
async function prepare(bytes, file, settings) {
  const out = await PDFDocument.create();
  let engine, pdf, photo, visible = false, size = 0;
  const paper = { A4: [595.28, 841.89], A3: [841.89, 1190.55], A5: [419.53, 595.28], Legal: [612, 1008], Letter: [612, 792] };
  let [paperW, paperH] = paper[settings.paperSize] || paper.A4;
  if (settings.orientation === "landscape") [paperW, paperH] = [paperH, paperW];
  const margin = 18;
  const printableW = paperW - margin * 2, printableH = paperH - margin * 2;
  try {
    if (file.mimeType === "application/pdf") {
      engine = await PDFiumLibrary.init();
      pdf = await engine.loadDocument(Uint8Array.from(bytes));
    } else photo = await loadImage(bytes);
    const count = pdf?.getPageCount() ?? 1;
    if (count !== Number(file.pageCount)) throw Error("Page count mismatch");
    for (const number of selected(settings.pageRange, count)) {
      const page = pdf?.getPage(number - 1);
      const { originalWidth: width, originalHeight: height } =
        page ? page.getOriginalSize() : { originalWidth: photo.width, originalHeight: photo.height };
      const scale = Math.min(page ? 300 / 72 : 1, 3700 / Math.max(width, height));
      const w = Math.ceil(width * scale), h = Math.ceil(height * scale);
      if (!(w > 0 && h > 0 && w <= 3701 && h <= 3701))
        throw Error("Invalid page dimensions");
      let pixels;
      if (page) {
        try {
          const bitmap = await page.render({
            width: w, height: h, scale: 1, colorSpace: "RGBA",
            render: "bitmap", renderFormFields: true, transparent: false,
          });
          pixels = bitmap.data;
        } finally { page.close(); }
      } else {
        const canvas = createCanvas(w, h), ctx = canvas.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(photo, 0, 0, w, h);
        pixels = ctx.getImageData(0, 0, w, h).data;
        canvas.width = canvas.height = 1;
      }
      if (pixels.length !== w * h * 4) throw Error("Incomplete raster");
      const rgb = Buffer.allocUnsafe(w * h * 3);
      let ink = 0;
      for (let i = 0, j = 0; i < pixels.length; i += 4) {
        const r = pixels[i], g = pixels[i+1], b = pixels[i+2];
        rgb[j++] = r;
        rgb[j++] = g;
        rgb[j++] = b;
        if (!visible && Math.min(r,g,b) < 248 && ++ink >= 4) visible = true;
      }
      const compressed = deflateSync(rgb);
      size += compressed.length;
      if (size > 180 * 1024 * 1024) throw Error("Document too large. Split the job.");
      const image = out.context.stream(compressed, {
        Type: "XObject", Subtype: "Image", Width: w, Height: h,
        ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "FlateDecode",
      });
      const target = out.addPage([paperW, paperH]);
      const fit = settings.scaling === "actual" ? 1 : Math.min(printableW / width, printableH / height);
      const placedW = width * fit, placedH = height * fit;
      const x = (paperW - placedW) / 2, y = (paperH - placedH) / 2;
      const key = target.node.newXObject("Page", out.context.register(image));
      target.pushOperators(...drawImage(key, {
        x, y, width: placedW, height: placedH,
        rotate: degrees(0), xSkew: degrees(0), ySkew: degrees(0),
      }));
    }
    if (!visible) throw Error("Blank print blocked. Check selected pages.");
    return await out.save();
  } finally {
    try { pdf?.destroy(); } finally { engine?.destroy(); }
  }
}
module.exports = { prepare };
