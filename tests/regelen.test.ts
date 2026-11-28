import { describe, expect, it } from "vitest";
import { pasToe, type Context } from "@/lib/acties";
import { betreft, vasteSleutel } from "@/lib/agenda";
import { alleItems, nogOpen } from "@/lib/bord";
import { leesIcs } from "@/lib/ics/lezen";
import { berekenInzicht } from "@/lib/inzicht";
import { GEEN, SAMEN } from "@/lib/rollen";
import { legeStaat, type ExterneAgenda, type Lid, type Staat } from "@/lib/types";

const leden: Lid[] = [
  { id: "l", naam: "Lau", rol: "ouder", kleur: "#000000" },
  { id: "r", naam: "Roos", rol: "ouder", kleur: "#000000" },
  { id: "s", naam: "Stijn", rol: "kind", kleur: "#000000" },
  { id: "t", naam: "Tobias", rol: "kind", kleur: "#000000" },
];
const ctx: Context = { door: "l", nu: "2026-11-28T10:00:00Z", nieuwId: () => "x", nieuweSleutel: () => "k" };
const gezinsagenda: ExterneAgenda = { id: "g", naam: "Gezamenlijk", url: "https://x/g.ics", lid: null, alleenBezet: false };
const ev = (uid: string, titel: string, start: string, eind: string, extra = "") =>
  `BEGIN:VEVENT\nDTSTART${start}\nDTEND${eind}\nUID:${uid}\nSUMMARY:${titel}\n${extra}END:VEVENT\n`;
const ics =
  "BEGIN:VCALENDAR\nVERSION:2.0\n" +
  ev("sg", "T signaalgesprek", ":20261130T143000Z", ":20261130T143000Z") +
  ev("judo", "S judo", ":20261130T160000Z", ":20261130T170000Z") +
  ev("gym", "S gymkleren mee", ":20261130T070000Z", ":20261130T070000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,TH\n") +
  ev("werk", "Overleg", ":20261130T090000Z", ":20261130T100000Z") +
  "END:VCALENDAR";
const extern = leesIcs(ics, gezinsagenda, "2026-11-30", "2026-12-06", leden);
const start = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, ctx);
const op = (staat: Staat, titel: string, datum = "2026-11-30") => alleItems(staat, extern, datum, datum).find((i) => i.titel === titel)!;
/** Zoals "Mijn dag" voor Lau filtert. */
const mijnDag = (staat: Staat, datum = "2026-11-30") =>
  alleItems(staat, extern, datum, datum)
    .filter((i) => betreft(i, "l") || nogOpen(i, staat))
    .map((i) => i.titel);

describe("Mijn dag: wat nog bij niemand is belegd", () => {
  it("een gesprek, een herinnering en een open rit staan bij allebei; overleg van de ouders niet", () => {
    expect(mijnDag(start)).toEqual(["Gymkleren mee", "Overleg", "Signaalgesprek", "Judo"]);
    expect(nogOpen(op(start, "Overleg"), start)).toBe(false); // voor de ouders zelf
    expect(nogOpen(op(start, "Signaalgesprek"), start)).toBe(true);
  });

  it("Roos regelt het gesprek: dan staat het niet meer bij Lau", () => {
    const sg = op(start, "Signaalgesprek");
    const s = pasToe(start, { type: "extern.regelen", sleutel: sg.regelSleutel!, datum: sg.datum, titel: sg.titel, leden: sg.leden, regelaar: "r" }, ctx);
    expect(op(s, "Signaalgesprek").regelaar).toBe("r");
    expect(mijnDag(s)).not.toContain("Signaalgesprek");
    // Samen: bij allebei; niemand nodig: bij niemand.
    const samen = pasToe(start, { type: "extern.regelen", sleutel: sg.regelSleutel!, datum: sg.datum, titel: sg.titel, leden: sg.leden, regelaar: SAMEN }, ctx);
    expect(mijnDag(samen)).toContain("Signaalgesprek");
    expect(nogOpen(op(samen, "Signaalgesprek"), samen)).toBe(false);
    const geen = pasToe(start, { type: "extern.regelen", sleutel: sg.regelSleutel!, datum: sg.datum, titel: sg.titel, leden: sg.leden, regelaar: GEEN }, ctx);
    expect(mijnDag(geen)).not.toContain("Signaalgesprek");
  });

  it("gymkleren: altijd Roos, ook donderdag", () => {
    const gym = op(start, "Gymkleren mee");
    const s = pasToe(start, { type: "extern.vast", sleutel: vasteSleutel(gym, leden), titel: gym.titel, vanaf: gym.datum, regelaar: "r" }, ctx);
    expect(op(s, "Gymkleren mee", "2026-12-03").regelaar).toBe("r");
    expect(mijnDag(s, "2026-12-03")).toEqual([]);
  });

  it("de regelaar zetten laat brengen en halen staan, en andersom", () => {
    const judo = op(start, "Judo");
    let s = pasToe(start, { type: "extern.regelen", sleutel: judo.regelSleutel!, datum: judo.datum, titel: judo.titel, leden: judo.leden, brengt: "l", haalt: "l" }, ctx);
    s = pasToe(s, { type: "extern.regelen", sleutel: judo.regelSleutel!, datum: judo.datum, titel: judo.titel, leden: judo.leden, regelaar: "r" }, ctx);
    expect(op(s, "Judo")).toMatchObject({ brengt: "l", haalt: "l", regelaar: "r" });
    s = pasToe(s, { type: "extern.vast", sleutel: vasteSleutel(judo, leden), titel: judo.titel, vanaf: judo.datum, brengt: "r", haalt: "r" }, ctx);
    s = pasToe(s, { type: "extern.vast", sleutel: vasteSleutel(judo, leden), titel: judo.titel, vanaf: judo.datum, regelaar: "l" }, ctx);
    expect(s.vasteRegelingen).toMatchObject([{ brengt: "r", haalt: "r", regelaar: "l" }]);
  });

  it("wie het regelt, krijgt er denkwerk voor in het inzicht", () => {
    const sg = op(start, "Signaalgesprek");
    const s = pasToe(start, { type: "extern.regelen", sleutel: sg.regelSleutel!, datum: sg.datum, titel: sg.titel, leden: sg.leden, regelaar: "r" }, ctx);
    const inzicht = berekenInzicht(s, "2026-11-30", "2026-11-30", "2026-11-30", alleItems(s, extern, "2026-11-30", "2026-11-30"));
    expect(inzicht.ouders.find((o) => o.lid.id === "r")!.denkwerk).toBeGreaterThan(inzicht.ouders.find((o) => o.lid.id === "l")!.denkwerk);
  });
});
