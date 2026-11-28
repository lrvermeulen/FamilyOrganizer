import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { pasToe, type Context } from "@/lib/acties";
import { appItems, type AgendaItem } from "@/lib/agenda";
import { brengHaalNodig, ritOpen } from "@/lib/bord";
import { schrijfFeed } from "@/lib/ics/schrijven";
import { leesTekst } from "@/lib/invoer";
import { berekenInzicht } from "@/lib/inzicht";
import { teVersturen } from "@/lib/meldingen";
import { doetRit, GEEN, ritDoeners, rolNaam, SAMEN } from "@/lib/rollen";
import { legeStaat, type Lid, type Staat } from "@/lib/types";

const leden: Lid[] = [
  { id: "l", naam: "Lau", rol: "ouder", kleur: "#000000" },
  { id: "r", naam: "Roos", rol: "ouder", kleur: "#000000" },
  { id: "s", naam: "Stijn", rol: "kind", kleur: "#000000" },
  { id: "t", naam: "Tobias", rol: "kind", kleur: "#000000" },
];

let n = 0;
const ctx = (door = "l"): Context => ({ door, nu: "2026-11-28T10:00:00Z", nieuwId: () => `id${++n}`, nieuweSleutel: () => "k" });

function gezin(brengt: string | null, haalt: string | null): Staat {
  let staat = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, ctx());
  staat = pasToe(
    staat,
    {
      type: "afspraak.opslaan",
      afspraak: { titel: "Zwemles", datum: "2026-11-30", begin: "16:00", eind: "17:00", leden: ["s"], brengt, haalt, herhaling: { soort: "geen", interval: 1, dagen: [] } },
    },
    ctx(),
  );
  return staat;
}

describe("samen en niet nodig", () => {
  it("wie doet de rit", () => {
    expect(doetRit(SAMEN, "l", leden)).toBe(true);
    expect(doetRit(SAMEN, "s", leden)).toBe(false);
    expect(doetRit(GEEN, "l", leden)).toBe(false);
    expect(doetRit("r", "l", leden)).toBe(false);
    expect(ritDoeners(SAMEN, leden)).toEqual(["l", "r"]);
    expect(ritDoeners(GEEN, leden)).toEqual([]);
    expect(rolNaam(SAMEN, leden)).toBe("samen");
    expect(rolNaam(GEEN, leden)).toBe("niet nodig");
    expect(rolNaam("l", leden, "l")).toBe("jij");
    expect(rolNaam(null, leden)).toBeNull();
  });

  it("de actie accepteert samen en niet nodig, maar geen onbekend lid", () => {
    const s = gezin(SAMEN, GEEN);
    expect(s.afspraken[0].brengt).toBe(SAMEN);
    expect(s.afspraken[0].haalt).toBe(GEEN);
    expect(() => gezin("onbekend", null)).toThrow();
  });

  it("niet nodig is geen open rol", () => {
    const s = gezin(SAMEN, GEEN);
    const [item] = appItems(s, "2026-11-30", "2026-11-30");
    expect(ritOpen(item, s)).toBe(false);
    expect(ritOpen(appItems(gezin(SAMEN, null), "2026-11-30", "2026-11-30")[0], s)).toBe(true);
  });

  it("samen telt in het inzicht voor allebei, niet nodig voor niemand", () => {
    const inzicht = berekenInzicht(gezin(SAMEN, GEEN), "2026-11-30", "2026-12-06", "2026-12-06");
    expect(inzicht.ouders.map((o) => [o.lid.id, o.ritten])).toEqual([
      ["l", 1],
      ["r", 1],
    ]);
  });

  it("in de agenda van allebei een brengmoment, geen haalmoment", () => {
    const s = gezin(SAMEN, GEEN);
    const week = { van: "2026-11-30", tot: "2026-12-06", nu: DateTime.fromISO("2026-11-28T10:00:00Z"), domein: "x" };
    for (const lid of ["l", "r"]) {
      const feed = schrijfFeed(s, { ...week, lid });
      expect(feed).toContain("SUMMARY:Stijn brengen (Zwemles\\, samen)");
      expect(feed).not.toContain("halen");
    }
  });

  it("herinneringen: jullie brengen samen", () => {
    const s = gezin(SAMEN, SAMEN);
    s.meldingen = [{ lid: "l", herinneringMin: 30 } as never];
    const items = appItems(s, "2026-11-30", "2026-11-30");
    const m = teVersturen(s, items, "2026-11-30", "15:45", new Set(), new Set(["l", "r"]));
    expect(m.find((x) => x.lid === "l" && x.sleutel.endsWith("brengen"))?.tekst).toBe("Jullie brengen samen.");
    const h = teVersturen(s, items, "2026-11-30", "16:45", new Set(), new Set(["l"]));
    expect(h[0]?.tekst).toBe("Jullie halen samen, om 17:00.");
  });

  it("de invoerregel: brengt samen", () => {
    const [v] = leesTekst("S zwemles ma 16:00-17:00 brengt samen", { vandaag: "2026-11-28", leden });
    expect(v.brengt).toBe(SAMEN);
    expect(v.haalt).toBe(SAMEN);
  });
});

describe("herinneringen in de agenda", () => {
  const s = gezin(null, null);
  const item = (titel: string, begin = "08:00", eind?: string): AgendaItem => ({
    sleutel: titel,
    soort: "extern",
    titel,
    datum: "2026-11-30",
    heleDag: false,
    begin,
    eind,
    leden: ["s"],
    refId: "x",
  });
  it("'S gymkleren mee' vraagt niet om brengen en halen", () => {
    expect(brengHaalNodig(item("Gymkleren mee", "08:00", "08:30"), s)).toBe(false);
    expect(brengHaalNodig(item("Niet vergeten: bibliotheekboek", "08:00", "08:30"), s)).toBe(false);
  });
  it("een afspraak van nul minuten ook niet", () => {
    expect(brengHaalNodig(item("Gym", "08:00", "08:00"), s)).toBe(false);
  });
  it("een gewone afspraak wel", () => {
    expect(brengHaalNodig(item("Judo", "17:00", "18:00"), s)).toBe(true);
    expect(brengHaalNodig(item("Meester Ruud ontmoeten", "17:00", "18:00"), s)).toBe(true);
  });
});
