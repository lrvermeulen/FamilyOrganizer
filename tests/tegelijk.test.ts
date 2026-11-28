import { describe, expect, it } from "vitest";
import { pasToe, type Context } from "@/lib/acties";
import type { AgendaItem } from "@/lib/agenda";
import { alleItems, botsingen, heleDagAchtig, tegelijkTekst, weekstart } from "@/lib/bord";
import { leesIcs } from "@/lib/ics/lezen";
import { legeStaat, type ExterneAgenda, type Lid } from "@/lib/types";

const leden: Lid[] = [
  { id: "l", naam: "Lau", rol: "ouder", kleur: "#000000" },
  { id: "r", naam: "Roos", rol: "ouder", kleur: "#000000" },
  { id: "s", naam: "Stijn", rol: "kind", kleur: "#000000" },
  { id: "t", naam: "Tobias", rol: "kind", kleur: "#000000" },
];
const item = (titel: string, begin: string | undefined, eind: string | undefined, x: Partial<AgendaItem> = {}): AgendaItem => ({
  sleutel: titel,
  soort: "extern",
  titel,
  datum: "2026-11-30",
  heleDag: !begin,
  begin,
  eind,
  leden: ["s"],
  refId: "g",
  ...x,
});

describe("wat samenvalt", () => {
  it("met de naam van de andere afspraak", () => {
    const judo = item("Judo", "17:00", "18:00");
    const zwem = item("Zwemles", "17:30", "18:15");
    const b = botsingen([judo, zwem]);
    expect(b.get("Judo")?.map((i) => i.titel)).toEqual(["Zwemles"]);
    expect(tegelijkTekst(b.get("Judo"))).toBe("Valt samen met Zwemles");
    expect(tegelijkTekst([zwem, item("Tandarts", "17:00", "17:30")])).toBe("Valt samen met Zwemles en Tandarts");
  });

  it("wat de hele dag duurt, telt niet mee", () => {
    const heleDag = item("Schoolreisje", undefined, undefined);
    const logeren = item("Logeren bij oma", "16:00", "23:59");
    const werk = item("Studiedag", "08:00", "16:30");
    const judo = item("Judo", "17:00", "18:00");
    const tandarts = item("Tandarts", "10:00", "10:30");
    expect([heleDag, logeren, werk, judo].map(heleDagAchtig)).toEqual([true, true, true, false]);
    expect(botsingen([heleDag, logeren, werk, judo, tandarts]).size).toBe(0);
  });

  it("twee ritten op hetzelfde moment door dezelfde ouder botsen niet; op een ander moment wel", () => {
    const s = item("School S", "08:30", "15:00", { leden: ["s"], brengt: "r", haalt: "r" });
    const t = item("School T", "08:30", "15:00", { leden: ["t"], brengt: "r", haalt: "r" });
    expect(botsingen([s, t]).size).toBe(0);
    const judo = item("Judo T", "14:00", "15:30", { leden: ["t"], brengt: "r" });
    expect(botsingen([s, judo]).get("School S")?.map((i) => i.titel)).toEqual(["Judo T"]);
  });

  it("week doorlopen: elk paar één keer", () => {
    const staat = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, { door: "l", nu: "2026-11-28T10:00:00Z", nieuwId: () => "x", nieuweSleutel: () => "k" });
    const w = weekstart(staat, [item("Judo", "17:00", "18:00"), item("Zwemles", "17:30", "18:15")], "2026-11-30", "2026-11-28");
    expect(w.botsingen.map(({ a, b }) => `${a.titel}+${b.titel}`)).toEqual(["Judo+Zwemles"]);
  });
});

describe("verbergen in de app", () => {
  let n = 0;
  const ctx: Context = { door: "l", nu: "2026-11-28T10:00:00Z", nieuwId: () => `id${++n}`, nieuweSleutel: () => "k" };
  const gezinsagenda: ExterneAgenda = { id: "g", naam: "Gezamenlijk", url: "https://x/g.ics", lid: null, alleenBezet: false };
  const ics = `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nDTSTART:20261201T140000Z\nDTEND:20261201T163000Z\nUID:bso\nSUMMARY:S&T BSO\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20261201T160000Z\nDTEND:20261201T170000Z\nUID:judo\nSUMMARY:S judo\nEND:VEVENT\nEND:VCALENDAR`;
  const extern = leesIcs(ics, gezinsagenda, "2026-11-30", "2026-12-06", leden);

  it("BSO verdwijnt uit de app, ongeacht hoofdletters; terugzetten kan", () => {
    let s = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, ctx);
    expect(alleItems(s, extern, "2026-11-30", "2026-12-06").map((i) => i.titel)).toEqual(["BSO", "Judo"]);
    s = pasToe(s, { type: "extern.verbergen", titel: "BSO ", verbergen: true }, ctx);
    expect(s.verborgen).toEqual(["BSO"]);
    s = pasToe(s, { type: "extern.verbergen", titel: "bso", verbergen: true }, ctx);
    expect(s.verborgen).toEqual(["bso"]);
    const zonder = alleItems(s, extern, "2026-11-30", "2026-12-06");
    expect(zonder.map((i) => i.titel)).toEqual(["Judo"]);
    // Ook geen botsing meer met judo.
    expect(botsingen(zonder).size).toBe(0);
    s = pasToe(s, { type: "extern.verbergen", titel: "BSO", verbergen: false }, ctx);
    expect(s.verborgen).toEqual([]);
  });
});

describe("agenda's met lange herhalingen", () => {
  const agenda: ExterneAgenda = { id: "g", naam: "G", url: "https://x/g.ics", lid: null, alleenBezet: false };
  it("een wekelijkse afspraak sinds 2016 en een dagelijkse sinds 2005 komen nog steeds door", () => {
    const ics = `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nDTSTART:20160104T160000Z\nDTEND:20160104T170000Z\nRRULE:FREQ=WEEKLY\nUID:w\nSUMMARY:S judo\nEND:VEVENT\nBEGIN:VEVENT\nDTSTART:20050101T060000Z\nDTEND:20050101T061500Z\nRRULE:FREQ=DAILY\nUID:d\nSUMMARY:Ontbijt\nEND:VEVENT\nEND:VCALENDAR`;
    const items = leesIcs(ics, agenda, "2026-11-30", "2026-12-06", leden);
    expect(items.filter((i) => i.titel === "Judo").map((i) => i.datum)).toEqual(["2026-11-30"]);
    expect(items.filter((i) => i.titel === "Ontbijt")).toHaveLength(7);
  });
});

describe("week doorlopen laat niets weg", () => {
  const staat = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, { door: "l", nu: "2026-11-28T10:00:00Z", nieuwId: () => "x", nieuweSleutel: () => "k" });
  it("een gesprek over Tobias en een herinnering staan bij 'Let op', zonder vraag wie brengt", () => {
    const gesprek = item("Signaalgesprek", "15:30", "16:00", { leden: ["t"] });
    const moment = item("Signaalgesprek van Tobias", "15:30", "15:30", { leden: ["t"] });
    const gym = item("Gymkleren mee", "08:00", "08:00", { leden: ["s"] });
    const judo = item("Judo", "17:00", "18:00", { leden: ["s"] });
    const w = weekstart(staat, [gym, gesprek, moment, judo], "2026-11-30", "2026-11-28");
    expect(w.verder.map((i) => i.titel)).toEqual(["Gymkleren mee", "Signaalgesprek", "Signaalgesprek van Tobias"]);
    expect(w.ritten.map((i) => i.titel)).toEqual(["Judo"]);
  });
});
