// End-to-end OCR on real Wrapped screenshots people shared: both layouts
// (in-app story and "Share this story" image), several fonts and phones, and
// Italian and Turkish. They show other people's photos, so examples/ (screenshots plus
// expected.json) is gitignored and this suite skips itself when it isn't there.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createWorker } from "tesseract.js";
import { describe, expect, it } from "vitest";
import { resolveCity } from "@/lib/cities";
import { enhanceForOcr, ocrScale } from "@/lib/ocr/enhance";
import { detectCardKind, parseTwinCardText, type ParsedTwinCard } from "@/lib/ocr/parse";

const dir = path.join(__dirname, "..", "examples");

/**
 * What each pair of screenshots says, read by eye. It describes real people, so
 * it lives next to the screenshots in the gitignored examples/expected.json.
 */
const expectedFile = path.join(dir, "expected.json");
type Expected = Record<string, { lang: string; card: ParsedTwinCard; country: string }>;
const EXPECTED: Expected = existsSync(expectedFile) ? JSON.parse(readFileSync(expectedFile, "utf8")) : {};

const TESSERACT: Record<string, string> = { en: "eng", it: "ita", tr: "tur" };

const files = (id: string) => [1, 2].map((n) => path.join(dir, `${id}${n}.png`));
const available =
  Object.keys(EXPECTED).length > 0 &&
  Object.keys(EXPECTED).every((id) => files(id).every((file) => existsSync(file)));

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

describe.skipIf(!available)("OCR on shared Wrapped screenshots", () => {
  for (const lang of Object.keys(TESSERACT)) {
    const ids = Object.keys(EXPECTED).filter((id) => EXPECTED[id].lang === lang);
    it(
      `reads every ${lang} pair (${ids.join(", ")})`,
      async () => {
        // The Node cache path matches where the existing eng.traineddata lives (gitignored).
        const worker = await createWorker(TESSERACT[lang], 1, { cachePath: path.join(__dirname, "..") });
        try {
          for (const id of ids) {
            const texts: string[] = [];
            for (const file of files(id)) texts.push((await worker.recognize(await prepare(file))).data.text);
            expect(texts.map(detectCardKind), id).toEqual(["location", "connection"]);
            const card = parseTwinCardText(texts.join("\n"), lang);
            expect(card, id).toEqual(EXPECTED[id].card);
            expect(resolveCity(card.locationText!)?.country, id).toBe(EXPECTED[id].country);
          }
        } finally {
          await worker.terminate();
        }
      },
      300_000,
    );
  }
});
