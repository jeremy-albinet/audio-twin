// Builds src/data/city-aliases.json: other names for the cities we search
// ("Wien", "Londres", "Estocolmo"), because Wrapped prints the place in the
// app's language and the city dataset has one name per city.
//
// Source: GeoNames cities15000 (CC BY 4.0, https://www.geonames.org/).
//   1. Download https://download.geonames.org/export/dump/cities15000.zip and unzip it.
//   2. node scripts/build-city-aliases.mjs path/to/cities15000.txt
import { readFileSync, writeFileSync } from "node:fs";
import allTheCities from "all-the-cities";

const source = process.argv[2];
if (!source) {
  console.error("Usage: node scripts/build-city-aliases.mjs path/to/cities15000.txt");
  process.exit(1);
}

// Same as normalizeText in src/lib/text.ts.
const FOLD = { ı: "i", ł: "l", ø: "o", đ: "d", ß: "ss", æ: "ae", œ: "oe" };
const normalize = (value) =>
  value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[ıłøđßæœ]/g, (c) => FOLD[c])
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Latin-script names only: the OCR models we ship read Latin text. GeoNames
// also lists machine transliterations ("lai sai si ka er de"), which are all
// lowercase, so a name must start with a capital.
const LATIN = /^[\p{Script=Latin}' .-]+$/u;

const known = new Map(allTheCities.map((c) => [c.cityId, c.name]));
// An alias never takes over another real city's own name: GeoNames lists
// "Bienne" for Vienna, but Bienne is Biel/Bienne. Bilingual names count by part.
const taken = new Set();
for (const c of allTheCities) {
  if (c.population < 15000) continue;
  const bare = c.name.replace(/\s*\([^)]*\)/g, "");
  for (const part of [c.name, bare, ...bare.split("/")]) taken.add(normalize(part));
}
const aliases = {};
let total = 0;

for (const line of readFileSync(source, "utf8").split("\n")) {
  const fields = line.split("\t");
  const id = Number(fields[0]);
  if (!known.has(id)) continue;
  const own = new Set([known.get(id), fields[1], fields[2]].map(normalize));
  const names = new Set();
  for (const raw of (fields[3] ?? "").split(",")) {
    const alt = raw.trim();
    if (alt.length < 4 || alt[0] !== alt[0].toUpperCase() || alt[0] === alt[0].toLowerCase()) continue;
    if (!LATIN.test(alt)) continue;
    if (alt === alt.toUpperCase() && alt.length <= 4) continue; // airport and other codes
    const name = normalize(alt);
    // Under 4 letters an alias is mostly noise ("Ber" for Véroia would beat Berlin).
    if (name.length >= 4 && name.length <= 40 && !own.has(name) && !taken.has(name)) names.add(name);
  }
  if (names.size > 0) {
    aliases[id] = [...names].sort();
    total += names.size;
  }
}

writeFileSync(new URL("../src/data/city-aliases.json", import.meta.url), JSON.stringify(aliases));
console.log(`${Object.keys(aliases).length} cities, ${total} aliases`);
