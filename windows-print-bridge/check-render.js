const { prepare } = require("./render");
const { PDFDocument } = require("pdf-lib");
const { createCanvas } = require("@napi-rs/canvas");
const assert = require("node:assert/strict");
const test = require("node:test");
test("PDF page selection is flattened once and blank selections rejected", async () => {
  const d = await PDFDocument.create();
  d.addPage();
  d.addPage().drawText("Printora 0123456789", { x: 80, y: 500 });
  const src = await d.save(),
    file = { mimeType: "application/pdf", pageCount: 2 };
  await assert.rejects(prepare(src, file, { pageRange: "1" }), /Blank/);
  const bytes = await prepare(src, file, { pageRange: "2" });
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1);
  await prepare(bytes, { ...file, pageCount: 1 }, { pageRange: "all" });
});
test("PNG transparency and JPEG converted to printable PDF", async () => {
  const c = createCanvas(320, 200),
    ctx = c.getContext("2d");
  const run = (type) =>
    prepare(
      c.toBuffer(type),
      { mimeType: type, pageCount: 1 },
      { pageRange: "all" },
    );
  await assert.rejects(run("image/png"), /Blank/);
  ctx.fillRect(40, 40, 120, 80);
  for (const type of ["image/png", "image/jpeg"])
    assert.equal((await PDFDocument.load(await run(type))).getPageCount(), 1);
});
