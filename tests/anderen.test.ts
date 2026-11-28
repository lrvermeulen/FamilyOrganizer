import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { pasToe, type Context } from "@/lib/acties";
import { appItems, metRegelingen, voorNamen } from "@/lib/agenda";
import { brengHaalNodig, ritOpen } from "@/lib/bord";
import { schrijfFeed } from "@/lib/ics/schrijven";
import { leesIcs } from "@/lib/ics/lezen";
import { leesRegel } from "@/lib/invoer";
import { anderenIn } from "@/lib/leden";
import { legeStaat, type ExterneAgenda, type Lid } from "@/lib/types";

const leden: Lid[] = [
  { id: "l", naam: "Lau", rol: "ouder", kleur: "#000000" },
  { id: "r", naam: "Roos", rol: "ouder", kleur: "#000000" },
  { id: "s", naam: "Stijn", rol: "kind", kleur: "#000000" },
  { id: "t", naam: "Tobias", rol: "kind", kleur: "#000000" },
];
const bekenden = ["Veerle"];
const ics = (titel: string) =>
  `BEGIN:VCALENDAR\nVERSION:2.0\nBEGIN:VEVENT\nDTSTART:20261207T071500Z\nDTEND:20261207T073000Z\nUID:v\nSUMMARY:${titel}\nEND:VEVENT\nEND:VCALENDAR`;
const gezinsagenda: ExterneAgenda = { id: "g", naam: "Gezamenlijk", url: "https://x/g.ics", lid: null, alleenBezet: false };
const vanLau: ExterneAgenda = { id: "p", naam: "Lau", url: "https://x/p.ics", lid: "l", alleenBezet: false };

let n = 0;
const ctx = (door = "l"): Context => ({ door, nu: "2026-11-28T10:00:00Z", nieuwId: () => `id${++n}`, nieuweSleutel: () => "k" });
const gezin = () => {
  const s = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, ctx());
  return pasToe(s, { type: "bekenden.opslaan", namen: ["Veerle", "veerle ", "Noor"] }, ctx());
};

describe("kinderen van buiten het gezin", () => {
  it("alleen namen die het gezin kent", () => {
    expect(anderenIn("Veerle naar school brengen", bekenden)).toEqual({ anderen: ["Veerle"], titel: "Naar school brengen" });
    expect(anderenIn("En Veerle naar school brengen", bekenden)).toEqual({ anderen: ["Veerle"], titel: "Naar school brengen" });
    expect(anderenIn("Ophalen Veerle", bekenden)).toEqual({ anderen: ["Veerle"], titel: "Ophalen" });
    expect(anderenIn("Auto naar de garage brengen", bekenden).anderen).toEqual([]);
    expect(anderenIn("Veerlesstraat ophalen", bekenden).anderen).toEqual([]);
  });

  it("de lijst bewaart elke naam één keer", () => {
    expect(gezin().bekenden).toEqual(["Veerle", "Noor"]);
  });

  it("in de gezinsagenda: een rit waarvan nog niemand weet wie hem rijdt", () => {
    const staat = gezin();
    const [i] = leesIcs(ics("Veerle naar school brengen"), gezinsagenda, "2026-12-07", "2026-12-07", leden, staat.bekenden);
    expect(i).toMatchObject({ titel: "Naar school brengen", rit: "brengen", anderen: ["Veerle"], leden: ["l", "r"], brengt: null });
    expect(brengHaalNodig(i, staat)).toBe(true);
    expect(ritOpen(i, staat)).toBe(true);
    expect(voorNamen(i, staat.leden)).toEqual(["Veerle"]);
    // Roos brengt: dan staat hij alleen bij Roos.
    const na = pasToe(staat, { type: "extern.regelen", sleutel: i.regelSleutel!, datum: i.datum, titel: i.titel, leden: i.leden, brengt: "r", haalt: null }, ctx());
    const [j] = metRegelingen([i], na);
    expect(j).toMatchObject({ leden: ["r"], brengt: "r" });
    expect(ritOpen(j, na)).toBe(false);
  });

  it("zonder bekende naam blijft het een gewone afspraak", () => {
    const [i] = leesIcs(ics("Veerle naar school brengen"), gezinsagenda, "2026-12-07", "2026-12-07", leden, []);
    expect(i.rit).toBeUndefined();
  });

  it("in de agenda van Lau: Lau brengt; samen met eigen kinderen ook", () => {
    const staat = gezin();
    const [i] = leesIcs(ics("Veerle naar school brengen"), vanLau, "2026-12-07", "2026-12-07", leden, staat.bekenden);
    expect(i).toMatchObject({ leden: ["l"], brengt: "l", anderen: ["Veerle"] });
    const [k] = leesIcs(ics("S&T en Veerle naar school brengen"), vanLau, "2026-12-07", "2026-12-07", leden, staat.bekenden);
    expect(k).toMatchObject({ titel: "Naar school brengen", leden: ["s", "t"], brengt: "l", anderen: ["Veerle"] });
    expect(voorNamen(k, staat.leden)).toEqual(["Stijn", "Tobias", "Veerle"]);
  });

  it("de invoerregel", () => {
    const v = leesRegel("Veerle naar school brengen elke ma 8:15 Roos", { vandaag: "2026-11-28", leden, bekenden });
    expect(v).toMatchObject({ soort: "afspraak", rit: "brengen", anderen: ["Veerle"], door: "r", begin: "08:15" });
    expect(v.titel).toMatch(/^Naar school brengen/);
  });

  it("een afspraak in de app: bij wie rijdt, en in diens agenda met de naam erbij", () => {
    let staat = pasToe(legeStaat(), { type: "gezin.instellen", gezinsnaam: "V", leden }, ctx());
    staat = pasToe(
      staat,
      {
        type: "afspraak.opslaan",
        afspraak: {
          titel: "Naar school brengen",
          datum: "2026-12-07",
          begin: "08:15",
          eind: "08:30",
          leden: ["l"],
          brengt: "r",
          anderen: ["Veerle"],
          herhaling: { soort: "wekelijks", interval: 1, dagen: [1] },
        },
      },
      ctx(),
    );
    expect(staat.bekenden).toEqual(["Veerle"]);
    const [i] = appItems(staat, "2026-12-07", "2026-12-07");
    expect(i).toMatchObject({ rit: "brengen", leden: ["r"], anderen: ["Veerle"] });
    const week = { van: "2026-12-07", tot: "2026-12-13", nu: DateTime.fromISO("2026-11-28T10:00:00Z"), domein: "x" };
    expect(schrijfFeed(staat, { ...week, lid: "r" })).toContain("SUMMARY:Naar school brengen (Veerle)");
    expect(schrijfFeed(staat, { ...week, lid: "l" })).not.toContain("Veerle");
    expect(schrijfFeed(staat, week)).toContain("SUMMARY:Naar school brengen (Veerle)");
  });
});
