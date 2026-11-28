import { describe, expect, it } from "vitest";
import { pasToe, type Context } from "@/lib/acties";
import { vasteSleutel } from "@/lib/agenda";
import { alleItems, ritOpen } from "@/lib/bord";
import { leesIcs } from "@/lib/ics/lezen";
import { berekenInzicht } from "@/lib/inzicht";
import { GEEN } from "@/lib/rollen";
import { legeStaat, type ExterneAgenda, type Lid, type Staat } from "@/lib/types";

const leden: Lid[] = [
  { id: "l", naam: "Lau", rol: "ouder", kleur: "#000000" },
  { id: "r", naam: "Roos", rol: "ouder", kleur: "#000000" },
  { id: "s", naam: "Stijn", rol: "kind", kleur: "#000000" },
  { id: "t", naam: "Tobias", rol: "kind", kleur: "#000000" },
];
// Elke maandag S judo, 17:00-18:00 (in de winter UTC+1), vanaf 30 november.
const ics = `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nDTSTART:20261130T160000Z\nDTEND:20261130T170000Z\nRRULE:FREQ=WEEKLY\nUID:judo\nSUMMARY:S judo\nEND:VEVENT\nEND:VCALENDAR`;
const gezinsagenda: ExterneAgenda = { id: "g", naam: "Gezamenlijk", url: "https://x/g.ics", lid: null, alleenBezet: false };
const extern = leesIcs(ics, gezinsagenda, "2026-11-30", "2026-12-20", leden);

let n = 0;
const ctx = (door = "l"): Context => ({ door, nu: "2026-11-28T10:00:00Z", nieuwId: () => `id${++n}`, nieuweSleutel: () => "k" });
const wie = (staat: Staat) => alleItems(staat, extern, "2026-11-30", "2026-12-20").map((i) => [i.datum, i.brengt ?? "-", i.haalt ?? "-", !!i.vast]);
const sleutel = vasteSleutel(extern[0], leden);
const vast = (staat: Staat, vanaf: string, brengt: string | null, haalt: string | null) =>
  pasToe(staat, { type: "extern.vast", sleutel, titel: "Judo", vanaf, brengt, haalt }, ctx());

describe("vaste regeling voor een afspraak uit de agenda", () => {
  const start = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, ctx());

  it("de sleutel: titel en kinderen", () => {
    expect(extern).toHaveLength(3);
    expect(sleutel).toBe("judo|s|");
  });

  it("eenmalig instellen: elke keer vanaf die dag, eerdere keren niet", () => {
    const s = vast(start, "2026-12-07", "l", "l");
    expect(wie(s)).toEqual([
      ["2026-11-30", "-", "-", false],
      ["2026-12-07", "l", "l", true],
      ["2026-12-14", "l", "l", true],
    ]);
    expect(alleItems(s, extern, "2026-12-14", "2026-12-14").some((i) => ritOpen(i, s))).toBe(false);
  });

  it("voor één keer iets anders gaat voor; opnieuw vast zetten ruimt dat vanaf die dag op", () => {
    let s = vast(start, "2026-11-30", "l", "l");
    const keer = alleItems(s, extern, "2026-12-14", "2026-12-14")[0];
    s = pasToe(s, { type: "extern.regelen", sleutel: keer.regelSleutel!, datum: keer.datum, titel: keer.titel, leden: keer.leden, brengt: "r", haalt: "r", vast: sleutel }, ctx());
    expect(wie(s)[2]).toEqual(["2026-12-14", "r", "r", true]);
    s = vast(s, "2026-12-07", "l", "l");
    expect(wie(s)[2]).toEqual(["2026-12-14", "l", "l", true]);
  });

  it("wijzigen of stoppen vanaf een dag laat eerdere keren staan", () => {
    let s = vast(start, "2026-11-30", "l", "l");
    s = vast(s, "2026-12-07", "r", "l");
    s = vast(s, "2026-12-14", null, null);
    expect(wie(s)).toEqual([
      ["2026-11-30", "l", "l", true],
      ["2026-12-07", "r", "l", true],
      ["2026-12-14", "-", "-", false],
    ]);
    // Helemaal weg vanaf het begin: niets meer bewaard.
    expect(vast(start, "2026-11-30", null, null).vasteRegelingen).toEqual([]);
  });

  it("de ritten tellen mee in het inzicht", () => {
    const s = vast(start, "2026-11-30", "l", "l");
    const items = alleItems(s, extern, "2026-11-30", "2026-12-20");
    const inzicht = berekenInzicht(s, "2026-11-30", "2026-12-20", "2026-12-20", items);
    expect(inzicht.ouders.map((o) => [o.lid.id, o.ritten])).toEqual([
      ["l", 6],
      ["r", 0],
    ]);
  });
});

describe("vaste regeling per weekdag", () => {
  // BSO op dinsdag en donderdag, vanaf 1 december.
  const bso = `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nDTSTART:20261201T140000Z\nDTEND:20261201T163000Z\nRRULE:FREQ=WEEKLY;BYDAY=TU,TH\nUID:bso\nSUMMARY:S&T BSO\nEND:VEVENT\nEND:VCALENDAR`;
  const items = leesIcs(bso, gezinsagenda, "2026-12-01", "2026-12-17", leden);
  const sl = vasteSleutel(items[0], leden);
  const start = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, ctx());
  const zet = (s: Staat, vanaf: string, x: { weekdag?: number; brengt?: string | null; haalt?: string | null }) =>
    pasToe(s, { type: "extern.vast", sleutel: sl, titel: "BSO", vanaf, ...x }, ctx());
  const rij = (s: Staat) => alleItems(s, items, "2026-12-01", "2026-12-17").map((i) => `${i.datum} ${i.haalt ?? "-"} ${i.vast ?? ""}`.trim());

  it("alleen op dinsdag: donderdag blijft zoals het was", () => {
    const s = zet(start, "2026-12-01", { weekdag: 2, brengt: GEEN, haalt: "l" });
    expect(rij(s)).toEqual(["2026-12-01 l weekdag", "2026-12-03 -", "2026-12-08 l weekdag", "2026-12-10 -", "2026-12-15 l weekdag", "2026-12-17 -"]);
  });

  it("de weekdag gaat voor op elke dag; elke dag daarna zetten geldt weer overal", () => {
    let s = zet(start, "2026-12-01", { brengt: GEEN, haalt: "r" });
    s = zet(s, "2026-12-01", { weekdag: 2, haalt: "l" });
    expect(rij(s).slice(0, 2)).toEqual(["2026-12-01 l weekdag", "2026-12-03 r altijd"]);
    // Wat de actie niet noemt (brengt), komt van wat er gold.
    expect(alleItems(s, items, "2026-12-01", "2026-12-01")[0].brengt).toBe(GEEN);
    s = zet(s, "2026-12-08", { haalt: "r" });
    expect(rij(s)).toEqual(["2026-12-01 l weekdag", "2026-12-03 r altijd", "2026-12-08 r altijd", "2026-12-10 r altijd", "2026-12-15 r altijd", "2026-12-17 r altijd"]);
  });

  it("per keer gaat nog steeds voor; vast op dinsdag ruimt alleen de dinsdagen op", () => {
    let s = start;
    for (const i of alleItems(s, items, "2026-12-08", "2026-12-10")) {
      s = pasToe(s, { type: "extern.regelen", sleutel: i.regelSleutel!, datum: i.datum, titel: i.titel, leden: i.leden, haalt: "r", vast: sl }, ctx());
    }
    s = zet(s, "2026-12-01", { weekdag: 2, haalt: "l" });
    expect(rij(s).slice(2, 4)).toEqual(["2026-12-08 l weekdag", "2026-12-10 r"]);
  });
});
