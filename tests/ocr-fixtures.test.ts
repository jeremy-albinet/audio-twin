// End-to-end OCR on real Wrapped screenshots, using the same enhance + parse
// code as the browser. The screenshots and what they say (fixtures/expected.json)
// are personal and gitignored, so this suite skips itself when they aren't present.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createWorker } from "tesseract.js";
import { describe, expect, it } from "vitest";
import { enhanceForOcr, ocrScale } from "@/lib/ocr/enhance";
import { detectCardKind, parseTwinCardText } from "@/lib/ocr/parse";

const fixtures = ["twin-location.webp", "twin-connection.webp"].map((name) =>
  path.join(__dirname, "fixtures", name),
);
const expectedFile = path.join(__dirname, "fixtures", "expected.json");
const available = [...fixtures, expectedFile].every((file) => existsSync(file));

async function prepare(file: string): Promise<Buffer> {
  const image = sharp(file);
  const { width = 0 } = await image.metadata();
  const { data, info } = await image
    .resize({ width: Math.round(width * ocrScale(width)) })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  enhanceForOcr(data, info.channels);
  return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .png()
    .toBuffer();
}

describe.skipIf(!available)("OCR on real Wrapped screenshots", () => {
  it(
    "reads the full twin card",
    async () => {
      const worker = await createWorker("eng");
      try {
        const texts: string[] = [];
        for (const file of fixtures) {
          const { data } = await worker.recognize(await prepare(file));
          texts.push(data.text);
        }
        expect(texts.map(detectCardKind)).toEqual(["location", "connection"]);
        expect(parseTwinCardText(texts.join("\n"))).toEqual(JSON.parse(readFileSync(expectedFile, "utf8")));
      } finally {
        await worker.terminate();
      }
    },
    120_000,
  );
});
