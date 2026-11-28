import { keren } from "./afspraken";
import { dag, minutenTussen } from "./datum";
import { ritIn } from "./leden";
import { doetRit, ritDoeners } from "./rollen";
import { voorvallen } from "./herhaling";
import { voorvallenInPeriode } from "./taken";
import type { Lid, Staat, VasteRegeling } from "./types";
import { vakantieOp } from "./vakanties";

/** Eén regel in de agenda, uit de app zelf of uit een agenda van buiten. */
export interface AgendaItem {
  sleutel: string;
  soort: "afspraak" | "taak" | "extern";
  titel: string;
  datum: string;
  heleDag: boolean;
  begin?: string;
  eind?: string;
  /** Voor wie (gezinsleden). */
  leden: string[];
  /** Wie het regelt (bij afspraken) of eigenaar/uitvoerder (bij taken). */
  regelaar?: string | null;
  locatie?: string;
  notitie?: string;
  /** Id van de afspraak of taak in de app, of van de externe agenda. */
  refId: string;
  gedaan?: boolean;
  bron?: string;
  /** Wie brengt en wie haalt (bij afspraken, ook uit gekoppelde agenda's). */
  brengt?: string | null;
  haalt?: string | null;
  /** Bij een afspraak uit een gekoppelde agenda: agenda-id|uid|datum, om brengen en halen aan te koppelen. */
  regelSleutel?: string;
  /** Bij een afspraak uit een gekoppelde agenda: er geldt een vaste regeling, elke keer of alleen op deze weekdag. */
  vast?: "altijd" | "weekdag";
  /** Bij een rit: wie er van buiten het gezin meegaat ("Veerle naar school brengen"). */
  anderen?: string[];
  /** De afspraak is zelf een rit ("S&T naar school brengen"): alleen die rol telt. */
  rit?: "brengen" | "halen" | "beide";
  /** School of opvang: vervalt in vakanties en op studiedagen. */
  school?: boolean;
  /** Ophalen kan vanaf deze tijd tot het einde (BSO). */
  haalVan?: string;
  /** Bij een afspraak in de app: de oorspronkelijke dag van deze keer, en of hij bij een reeks hoort. */
  origineel?: string;
  reeks?: boolean;
}

/** Een hele-dag-afspraak die betekent dat er geen school is. */
const GEEN_SCHOOL_RE = /\b(studiedag|studiemiddag|margedag|vrije dag|(kinderen|leerlingen|iedereen|alle groepen|school)\s+(zijn|is)\s+vrij|vrij)\b/i;

/**
 * Is er op deze dag geen school voor deze kinderen? Bij een schoolvakantie (regio) of een studiedag
 * (een hele-dag-afspraak met "studiedag" of "vrij", voor deze kinderen of voor niemand in het bijzonder).
 */
export function geenSchool(staat: Staat, datum: string, leden: string[], anderen: AgendaItem[] = []): boolean {
  if (vakantieOp(staat.regio, datum)) return true;
  const kandidaten: { titel: string; leden: string[]; heleDag: boolean }[] = [
    ...staat.afspraken.filter((a) => !a.school).flatMap((a) => keren(a, datum, datum).map((k) => k.velden)),
    ...anderen.filter((i) => i.datum === datum && !i.school),
  ];
  const ouders = new Set(staat.leden.filter((l) => l.rol === "ouder").map((l) => l.id));
  return kandidaten.some(
    (k) =>
      k.heleDag &&
      GEEN_SCHOOL_RE.test(k.titel) &&
      // voor deze kinderen, of algemeen (geen leden, of alleen ouders: dan staat het in een gezinsagenda)
      (k.leden.length === 0 || k.leden.every((l) => ouders.has(l)) || k.leden.some((l) => leden.includes(l))),
  );
}

/** Welke rollen er bij een afspraak horen: allebei, of alleen de rit waar de afspraak over gaat. */
export function ritRollen(item: AgendaItem): ("brengt" | "haalt")[] {
  if (item.rit === "brengen") return ["brengt"];
  if (item.rit === "halen") return ["haalt"];
  return ["brengt", "haalt"];
}

/** Afspraken en (ingeplande) taken van de app binnen [van, tot]. */
export function appItems(staat: Staat, van: string, tot: string): AgendaItem[] {
  const uit: AgendaItem[] = [];
  for (const a of staat.afspraken) {
    for (const k of keren(a, van, tot)) {
      const v = k.velden;
      if (a.school && geenSchool(staat, k.datum, v.leden)) continue;
      uit.push({
        sleutel: `a-${a.id}-${k.origineel}`,
        soort: "afspraak",
        titel: v.titel,
        datum: k.datum,
        origineel: k.origineel,
        heleDag: v.heleDag,
        begin: v.heleDag ? undefined : v.begin,
        eind: v.heleDag ? undefined : v.eind,
        leden: v.leden,
        regelaar: v.regelaar,
        brengt: v.brengt,
        haalt: v.haalt,
        rit:
          !a.school && (v.leden.some((l) => staat.leden.find((x) => x.id === l)?.rol === "kind") || v.anderen?.length)
            ? (ritIn(v.titel) ?? undefined)
            : undefined,
        anderen: v.anderen?.length ? v.anderen : undefined,
        school: a.school || undefined,
        haalVan: v.haalVan,
        locatie: v.locatie || undefined,
        notitie: v.notitie || undefined,
        refId: a.id,
        reeks: a.herhaling.soort !== "geen" || undefined,
      });
      const item = uit[uit.length - 1];
      if (alleenAnderen(item, staat.leden)) item.leden = ritLeden(item, staat);
    }
  }
  for (const v of voorvallenInPeriode(staat, van, tot)) {
    const t = v.taak;
    if (!t.inAgenda && !t.tijd) continue;
    const begin = t.tijd;
    uit.push({
      sleutel: `t-${t.id}-${v.datum}`,
      soort: "taak",
      titel: t.titel,
      datum: v.datum,
      heleDag: !begin,
      begin,
      eind: begin ? eindNa(begin, Math.max(15, t.duurMin)) : undefined,
      leden: [...new Set([t.uitvoerder ?? t.eigenaar, ...t.voor].filter((x): x is string => !!x))],
      regelaar: t.uitvoerder ?? t.eigenaar,
      notitie: t.notitie || undefined,
      refId: t.id,
      gedaan: v.voltooiing?.status === "gedaan",
    });
  }
  return sorteer(uit);
}

export function eindNa(begin: string, min: number): string {
  const [u, m] = begin.split(":").map(Number);
  const tot = Math.min(23 * 60 + 59, u * 60 + m + min);
  return `${String(Math.floor(tot / 60)).padStart(2, "0")}:${String(tot % 60).padStart(2, "0")}`;
}

export function sorteer(items: AgendaItem[]): AgendaItem[] {
  return items.sort(
    (a, b) =>
      a.datum.localeCompare(b.datum) ||
      Number(b.heleDag) - Number(a.heleDag) ||
      (a.begin ?? "").localeCompare(b.begin ?? "") ||
      a.titel.localeCompare(b.titel),
  );
}

/** Gaat het item over dit gezinslid? */
export function betreft(item: AgendaItem, lid: string): boolean {
  return item.leden.includes(lid) || doetRit(item.regelaar, lid) || doetRit(item.brengt, lid) || doetRit(item.haalt, lid);
}

/** Zet brengen en halen bij afspraken uit gekoppelde agenda's (die bewaart de app apart). */
export function metRegelingen(items: AgendaItem[], staat: Staat): AgendaItem[] {
  const r = new Map(staat.externRegelingen.map((x) => [x.sleutel, x]));
  return items.map((i) => {
    const x = i.regelSleutel ? r.get(i.regelSleutel) : undefined;
    const v = i.soort === "extern" ? vasteRegelingOp(staat, vasteSleutel(i, staat.leden), i.datum) : undefined;
    // Voor deze ene keer gaat voor, dan de vaste regeling, dan wat de agenda zelf zegt.
    const met =
      x || v
        ? {
            ...i,
            brengt: x?.brengt ?? v?.brengt ?? i.brengt ?? null,
            haalt: x?.haalt ?? v?.haalt ?? i.haalt ?? null,
            regelaar: x?.regelaar ?? v?.regelaar ?? i.regelaar ?? null,
            vast: v ? ((v.weekdag ? "weekdag" : "altijd") as AgendaItem["vast"]) : undefined,
          }
        : i;
    return alleenAnderen(met, staat.leden) ? { ...met, leden: ritLeden(met, staat) } : met;
  });
}

function isKind(leden: Lid[], id: string) {
  return leden.find((l) => l.id === id)?.rol === "kind";
}

/** Een rit alleen voor iemand van buiten het gezin ("Veerle naar school brengen"), zonder eigen kinderen. */
export function alleenAnderen(item: AgendaItem, leden: Lid[]): boolean {
  return !!item.rit && !!item.anderen?.length && !item.leden.some((l) => isKind(leden, l));
}

/**
 * Bij een rit voor iemand van buiten het gezin staat hij op het bord bij wie brengt of haalt.
 * Is dat nog niet bekend (of niet nodig), dan blijft hij staan waar de agenda hem zette.
 */
function ritLeden(item: AgendaItem, staat: Staat): string[] {
  const doen = [...new Set(ritRollen(item).flatMap((r) => ritDoeners(item[r], staat.leden)))];
  return doen.length ? doen : item.leden;
}

/**
 * Waaraan je dezelfde afspraak elke week herkent: de titel en voor wie (de kinderen en wie er meerijdt).
 * "S judo" in de gezinsagenda: "judo|s".
 */
export function vasteSleutel(item: Pick<AgendaItem, "titel" | "leden" | "anderen">, leden: Lid[]): string {
  const kinderen = item.leden.filter((l) => isKind(leden, l)).sort();
  const anderen = (item.anderen ?? []).map((n) => n.toLowerCase()).sort();
  return [item.titel.trim().toLowerCase().replace(/\s+/g, " "), kinderen.join(","), anderen.join(",")].join("|");
}

/** De weekdag van een datum: 1 = maandag … 7 = zondag. */
export function weekdagVan(datum: string): number {
  return dag(datum).weekday;
}

/**
 * De vaste regeling die op die dag geldt. Per rij (elke dag, of één weekdag) de laatste die toen al begonnen was;
 * een regeling voor de weekdag gaat voor op die voor elke dag. Een lege regeling (niemand) betekent: hier niet meer.
 */
export function vasteRegelingOp(staat: Staat, sleutel: string, datum: string): VasteRegeling | undefined {
  const laatste = (weekdag: number | undefined) =>
    staat.vasteRegelingen
      .filter((x) => x.sleutel === sleutel && x.weekdag === weekdag && (!x.vanaf || x.vanaf <= datum))
      .sort((a, b) => (a.vanaf ?? "").localeCompare(b.vanaf ?? ""))
      .at(-1);
  const gevuld = (x: VasteRegeling | undefined) => (x && (x.brengt || x.haalt || x.regelaar) ? x : undefined);
  return gevuld(laatste(weekdagVan(datum))) ?? gevuld(laatste(undefined));
}

/** Hoe een titel in de lijst met verborgen afspraken staat: "BSO" en "bso " zijn hetzelfde. */
export function verbergSleutel(titel: string): string {
  return titel.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Hoort deze afspraak uit een gekoppelde agenda verborgen te blijven in de app? */
export function isVerborgen(item: AgendaItem, staat: Staat): boolean {
  const sleutel = verbergSleutel(item.titel);
  return item.soort === "extern" && staat.verborgen.some((t) => verbergSleutel(t) === sleutel);
}

/** Voor wie is het, in namen? Gezinsleden en wie er van buiten het gezin meegaat ("Stijn, Tobias, Veerle"). */
export function voorNamen(item: AgendaItem, leden: Lid[]): string[] {
  const eigen = alleenAnderen(item, leden) ? [] : item.leden.map((l) => leden.find((x) => x.id === l)?.naam).filter((n): n is string => !!n);
  return [...eigen, ...(item.anderen ?? [])];
}

/** Twee items van dezelfde persoon die elkaar in de tijd overlappen. */
export function overlapt(a: AgendaItem, b: AgendaItem): boolean {
  if (a.datum !== b.datum || a.heleDag || b.heleDag || !a.begin || !b.begin) return false;
  const ae = a.eind ?? eindNa(a.begin, 60);
  const be = b.eind ?? eindNa(b.begin, 60);
  return a.begin < be && b.begin < ae && minutenTussen(a.begin, ae) > 0;
}
