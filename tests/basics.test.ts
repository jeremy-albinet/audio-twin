import { describe, expect, it } from "vitest";
import { getCityById, nameVariants, resolveCity, searchCities } from "@/lib/cities";
import { countryCodeFromName } from "@/lib/country";
import { contactUrl, normalizeHandle } from "@/lib/contacts";
import { cityLabel } from "@/lib/text";
import { ageAt, parseBirthDate, signFromDate } from "@/lib/zodiac";

describe("zodiac", () => {
  it("handles sign boundaries", () => {
    expect(signFromDate(7, 22)).toBe("cancer");
    expect(signFromDate(7, 23)).toBe("leo");
    expect(signFromDate(12, 31)).toBe("capricorn");
    expect(signFromDate(1, 19)).toBe("capricorn");
    expect(signFromDate(1, 20)).toBe("aquarius");
    expect(signFromDate(3, 21)).toBe("aries");
  });

  it("computes age at the reference date", () => {
    const ref = new Date(Date.UTC(2026, 11, 1));
    expect(ageAt({ year: 2002, month: 8, day: 10 }, ref)).toBe(24);
    expect(ageAt({ year: 2002, month: 12, day: 2 }, ref)).toBe(23);
    expect(ageAt({ year: 2002, month: 12, day: 1 }, ref)).toBe(24);
  });

  it("rejects impossible dates", () => {
    expect(parseBirthDate("2002-02-30")).toBeNull();
    expect(parseBirthDate("02-02-2002")).toBeNull();
    expect(parseBirthDate("2000-02-29")).toEqual({ year: 2000, month: 2, day: 29 });
  });
});

describe("contacts", () => {
  it("unwraps profile URLs and @handles", () => {
    expect(normalizeHandle("instagram", "https://www.instagram.com/some.one/?hl=en")).toBe("some.one");
    expect(normalizeHandle("instagram", "@some.one")).toBe("some.one");
    expect(normalizeHandle("tiktok", "https://www.tiktok.com/@dancer_1")).toBe("dancer_1");
    expect(normalizeHandle("x", "twitter.com/jack")).toBe("jack");
    expect(normalizeHandle("spotify", "https://open.spotify.com/user/abc123?si=x")).toBe("abc123");
    expect(normalizeHandle("snapchat", "snapchat.com/add/snappy")).toBe("snappy");
    expect(normalizeHandle("whatsapp", "+32 470 12-34-56")).toBe("+32470123456");
  });

  it("rejects invalid handles", () => {
    expect(normalizeHandle("x", "this_handle_is_way_too_long")).toBeNull();
    expect(normalizeHandle("instagram", "has space")).toBeNull();
    expect(normalizeHandle("telegram", "abc")).toBeNull();
    expect(normalizeHandle("other", "<script>")).toBeNull();
  });

  it("builds profile links", () => {
    expect(contactUrl({ platform: "tiktok", handle: "dancer_1" })).toBe("https://www.tiktok.com/@dancer_1");
    expect(contactUrl({ platform: "whatsapp", handle: "+32470123456" })).toBe("https://wa.me/32470123456");
    expect(contactUrl({ platform: "discord", handle: "someone" })).toBeNull();
  });
});

describe("cities", () => {
  it("resolves a Wrapped location string", () => {
    const city = resolveCity("Brussels, Belgium");
    expect(city).toMatchObject({ name: "Brussels", country: "BE", countryName: "Belgium" });
    expect(getCityById(city!.id)?.name).toBe("Brussels");
  });

  it("autocompletes by prefix, biggest first", () => {
    expect(searchCities("Bruss")[0].name).toBe("Brussels");
    expect(searchCities("Istanbul")[0].country).toBe("TR");
    expect(searchCities("Istanbul, Turkey")[0].country).toBe("TR");
    expect(searchCities("b")).toEqual([]);
  });

  it("names the state when same-named towns would look identical", () => {
    const lisbons = searchCities("Lisbon");
    expect(cityLabel(lisbons[0])).toBe("Lisbon, Portugal");
    const american = lisbons.filter((c) => c.country === "US");
    expect(american.length).toBeGreaterThan(1);
    expect(american.every((c) => /^[A-Z]{2}$/.test(c.region ?? ""))).toBe(true);
    expect(cityLabel(american[0])).toMatch(/^Lisbon, [A-Z]{2}, United States$/);
    // Numeric region codes mean nothing to people, so they're left out.
    expect(searchCities("Berlin")[0].region).toBeUndefined();
  });
});

describe("localized places", () => {
  it("recognises the country in the card's language", () => {
    expect(resolveCity("Lucerna, Svizzera")).toMatchObject({ name: "Luzern", country: "CH" });
    expect(resolveCity("Lucerne, Switzerland")).toMatchObject({ name: "Luzern", country: "CH" });
    expect(resolveCity("Milano, Italia")).toMatchObject({ name: "Milan", country: "IT" });
    expect(resolveCity("Oxford, England")).toMatchObject({ name: "Oxford", country: "GB" });
    expect(resolveCity("Victorville, USA")).toMatchObject({ country: "US" });
  });

  it("lets the user pick instead of guessing when the country is unknown", () => {
    expect(resolveCity("Lucerna, Qwertyland")).toBeNull();
    // Autocomplete still offers something to choose from.
    expect(searchCities("Lucerna, Qwertyland").length).toBeGreaterThan(0);
  });

  it("reads Germany as DE, not the retired East German code", () => {
    expect(countryCodeFromName("Germany")).toBe("DE");
    expect(countryCodeFromName("Almanya")).toBe("DE");
    expect(countryCodeFromName("Myanmar")).toBe("MM");
    expect(resolveCity("Mainz, Germany")).toMatchObject({ name: "Mainz", country: "DE" });
    expect(searchCities("Stuttgart, Germany")[0]).toMatchObject({ name: "Stuttgart", country: "DE" });
  });

  it("finds bilingual cities by either name, in either order", () => {
    for (const query of ["Vitoria", "Gasteiz", "Vitoria-Gasteiz", "Vitoria-Gasteiz, Spain"]) {
      expect(searchCities(query).map((c) => c.id)).toContain(3104499);
    }
    expect(resolveCity("Vitoria-Gasteiz, Spain")).toMatchObject({ id: 3104499 });
    expect(resolveCity("San Sebastián, España")).toMatchObject({ country: "ES", name: "Donostia / San Sebastián" });
    expect(nameVariants("Frankfurt (Oder)")).toContain("frankfurt");
  });

  it("reads place names OCR split or cut short at a line break", () => {
    expect(resolveCity("Kuwait, City, Kuwait")).toMatchObject({ name: "Kuwait City", country: "KW" });
    expect(resolveCity("San Pedro, Sula, Honduras")).toMatchObject({ name: "San Pedro Sula", country: "HN" });
    expect(resolveCity("Auckland, New")).toMatchObject({ name: "Auckland", country: "NZ" });
    expect(resolveCity("Seoul, South")).toMatchObject({ name: "Seoul", country: "KR" });
    expect(resolveCity("Ho Chi Minh City, Viet")).toMatchObject({ country: "VN" });
    expect(resolveCity("Barcelona, Spain T P")).toMatchObject({ name: "Barcelona", country: "ES" });
    expect(resolveCity("Amsterdam, Netheriands")).toMatchObject({ name: "Amsterdam", country: "NL" });
    expect(resolveCity("Dubai, UAE")).toMatchObject({ name: "Dubai", country: "AE" });
    expect(resolveCity("Santiago de los, Caballeros")).toMatchObject({ country: "DO" });
  });

  it("knows cities by their names in other languages", () => {
    expect(resolveCity("Wien, Österreich")).toMatchObject({ name: "Vienna", country: "AT" });
    expect(resolveCity("Londres, Inglaterra")).toMatchObject({ name: "London", country: "GB" });
    expect(resolveCity("Parigi, Francia")).toMatchObject({ name: "Paris", country: "FR" });
    expect(resolveCity("Esmirna, Turquía")).toMatchObject({ name: "İzmir", country: "TR" });
    expect(resolveCity("Hull, Inghilterra")).toMatchObject({ name: "Kingston upon Hull" });
    expect(searchCities("Estocolmo")[0]).toMatchObject({ name: "Stockholm" });
  });

  it("never lets another language's name beat a city's own", () => {
    // GeoNames lists "Bienne" for Vienna too.
    expect(searchCities("Bienne")[0]).toMatchObject({ name: "Biel/Bienne", country: "CH" });
    expect(searchCities("Ber")[0]).toMatchObject({ name: "Berlin" });
    expect(searchCities("Lo")[0]).toMatchObject({ name: "London" });
  });

  it("prefers a whole-word start to a loose spelling, but never guesses twice", () => {
    expect(resolveCity("New York, USA")).toMatchObject({ name: "New York City" });
    // A guessed country only takes an exact city name.
    expect(resolveCity("Cayenne, Frans")).toMatchObject({ name: "Cayenne", country: "GF" });
  });
});
