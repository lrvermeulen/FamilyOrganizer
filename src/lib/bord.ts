import { ritDoeners } from "./rollen";
import { appItems, betreft, geenSchool, isVerborgen, metRegelingen, overlapt, ritRollen, sorteer, type AgendaItem } from "./agenda";
import { maandagVan, minutenTussen, plusDagen } from "./datum";
import { openVoorvallen, uitvoerderVanKeer, type Voorval } from "./taken";
import type { Maaltijd, Staat } from "./types";
import { vakantieOp, type Vakantie } from "./vakanties";

/** Alles voor [van, tot] bij elkaar: afspraken uit de app, gekoppelde agenda's en ingeplande taken. */
export function alleItems(staat: Staat, extern: AgendaItem[], van: string, tot: string): AgendaItem[] {
  // Wat jullie in de app verborgen hebben (zoals BSO), blijft in de eigen agenda maar komt hier niet.
  const ext = metRegelingen(
    extern.filter((i) => !isVerborgen(i, staat)),
    staat,
  );
  // Studiedagen uit gekoppelde agenda's (bijvoorbeeld Social Schools) laten school ook vervallen.
  const app = appItems(staat, van, tot).filter((i) => !i.school || !geenSchool(staat, i.datum, i.leden, ext));
  return sorteer([...app, ...ext].filter((i) => i.datum >= van && i.datum <= tot));
}

/** Staat er bij een afspraak nog een rol open (brengen of halen) die ertoe doet? */
export function ritOpen(item: AgendaItem, staat: Staat): boolean {
  return brengHaalNodig(item, staat) && ritRollen(item).some((r) => !item[r]);
}

/**
 * Moet er nog iemand iets mee? Een rit waarbij nog niemand brengt of haalt, of iets voor de kinderen
 * (een gesprek, een herinnering, een studiedag) waarvan nog niet is afgesproken wie het regelt.
 * Zulke afspraken staan ook bij "Mijn dag", tot het is belegd.
 */
export function nogOpen(item: AgendaItem, staat: Staat): boolean {
  if (item.soort === "taak") return false;
  if (brengHaalNodig(item, staat)) return ritOpen(item, staat);
  const rol = (id: string) => staat.leden.find((l) => l.id === id)?.rol;
  const kinderen = item.leden.some((l) => rol(l) === "kind") || !!item.anderen?.length;
  // Iets van het hele gezin (iedereen erbij) hoeft niemand te regelen.
  const ouders = staat.leden.filter((l) => l.rol === "ouder");
  const heleGezin = ouders.length > 0 && ouders.every((o) => item.leden.includes(o.id));
  return kinderen && !heleGezin && !item.regelaar;
}

/** Een herinnering in de agenda ("S gymkleren mee", "niet vergeten"), geen afspraak waar je heen moet. */
const HERINNERING_RE = /\b(mee|meenemen|meegeven|niet vergeten|vergeet|herinnering|denk aan)\b/i;
/** Iets voor de ouders over een kind ("Signaalgesprek Tobias", "10-minutengesprek", "ouderavond"): het kind gaat niet mee. */
const OUDERS_RE = /(gesprek|ouderavond|informatieavond|inloopavond|ouderbijeenkomst|kijkmiddag ouders)/i;

/** Moet er iemand brengen en halen? Bij een afspraak met tijd voor een kind. */
export function brengHaalNodig(item: AgendaItem, staat: Staat): boolean {
  if (item.soort === "taak" || item.heleDag || !item.begin) return false;
  // Herinneringen en afspraken van nul minuten: niemand hoeft te brengen of halen.
  if (!item.rit && (HERINNERING_RE.test(item.titel) || OUDERS_RE.test(item.titel) || (item.eind !== undefined && item.eind <= item.begin))) {
    return false;
  }
  // Ook een rit voor een kind van buiten het gezin ("Veerle naar school brengen").
  return item.leden.some((l) => staat.leden.find((x) => x.id === l)?.rol === "kind") || (!!item.rit && !!item.anderen?.length);
}

/**
 * Taken voor op het bord: wat niet elke dag terugkomt (dagelijkse routines staan alleen in de takenlijst).
 * Op vandaag ook wat is blijven liggen.
 */
export function bordTaken(staat: Staat, datum: string, vandaag: string): Voorval[] {
  const lijst = openVoorvallen(staat, vandaag, datum > vandaag ? datum : vandaag);
  return lijst.filter(
    (v) => v.taak.herhaling.soort !== "dagelijks" && (v.datum === datum || (datum === vandaag && v.datum < vandaag)),
  );
}

export interface BordDag {
  datum: string;
  vakantie?: Vakantie;
  maaltijd?: Maaltijd;
  /** Afspraken per gezinslid; een afspraak voor meerdere leden staat bij ieder van hen. */
  perLid: Record<string, AgendaItem[]>;
  taken: Voorval[];
  /** Taken per gezinslid (wie het uitvoert); "" = nog niet verdeeld. */
  takenPerLid: Record<string, Voorval[]>;
  /** Afspraken waar nog niemand brengt of haalt. */
  openRitten: AgendaItem[];
  /** Per afspraak: waar hij mee samenvalt. */
  botsingen: Botsingen;
}

export function bordDag(staat: Staat, items: AgendaItem[], datum: string, vandaag: string): BordDag {
  const vanDag = items.filter((i) => i.datum === datum && i.soort !== "taak");
  const perLid: Record<string, AgendaItem[]> = Object.fromEntries(staat.leden.map((l) => [l.id, []]));
  for (const i of vanDag) for (const l of staat.leden) if (i.leden.includes(l.id)) perLid[l.id].push(i);
  const taken = bordTaken(staat, datum, vandaag);
  const takenPerLid: Record<string, Voorval[]> = { "": [], ...Object.fromEntries(staat.leden.map((l) => [l.id, []])) };
  for (const v of taken) (takenPerLid[uitvoerderVanKeer(staat, v) ?? ""] ?? takenPerLid[""]).push(v);
  return {
    datum,
    vakantie: vakantieOp(staat.regio, datum),
    maaltijd: staat.maaltijden.find((m) => m.datum === datum),
    perLid,
    taken,
    takenPerLid,
    openRitten: vanDag.filter((i) => ritOpen(i, staat)),
    botsingen: botsingen(vanDag),
  };
}

/** Per afspraak (sleutel): de afspraken waarmee hij samenvalt. */
export type Botsingen = Map<string, AgendaItem[]>;

/** Uren vanaf wanneer een afspraak als "de hele dag" telt (werk, logeren): die botst niet met de rest. */
const ACHTERGROND_MIN = 8 * 60;

/**
 * Duurt het (bijna) de hele dag? Een hele-dag-afspraak, een stuk van een afspraak over meerdere dagen
 * (vanaf 0:00 of tot 23:59), of minstens 8 uur. Die zou anders met alles van die dag samenvallen.
 */
export function heleDagAchtig(i: AgendaItem): boolean {
  if (i.heleDag || !i.begin) return true;
  if (i.begin === "00:00" || i.eind === "23:59") return true;
  return !!i.eind && minutenTussen(i.begin, i.eind) >= ACHTERGROND_MIN;
}

/**
 * Twee dingen tegelijk voor hetzelfde gezinslid: een kind, of de ouder die brengt, haalt of regelt.
 * Wat de hele dag duurt telt niet mee. Twee ritten op precies hetzelfde moment (Stijn en Tobias tegelijk
 * naar school) zijn geen botsing voor wie rijdt.
 */
export function botsingen(items: AgendaItem[]): Botsingen {
  const uit: Botsingen = new Map();
  const voeg = (x: AgendaItem, y: AgendaItem) => uit.set(x.sleutel, [...(uit.get(x.sleutel) ?? []), y]);
  const vast = (i: AgendaItem) => new Set([...i.leden, ...ritDoeners(i.regelaar, [])]);
  const rijders = (i: AgendaItem) => new Set([...ritDoeners(i.brengt, []), ...ritDoeners(i.haalt, [])]);
  const kandidaten = items.filter((i) => !heleDagAchtig(i));
  for (let a = 0; a < kandidaten.length; a++) {
    for (let b = a + 1; b < kandidaten.length; b++) {
      const x = kandidaten[a];
      const y = kandidaten[b];
      if (x.datum !== y.datum || !overlapt(x, y)) continue;
      const vx = vast(x);
      const vy = vast(y);
      const zelfdeMoment = x.begin === y.begin && x.eind === y.eind;
      const rx = rijders(x);
      const ry = rijders(y);
      const samen =
        [...vy].some((l) => vx.has(l)) ||
        [...ry].some((l) => vx.has(l)) ||
        [...rx].some((l) => vy.has(l)) ||
        (!zelfdeMoment && [...ry].some((l) => rx.has(l)));
      if (samen) {
        voeg(x, y);
        voeg(y, x);
      }
    }
  }
  return uit;
}

/** "Valt samen met Judo en Zwemles" */
export function tegelijkTekst(andere: AgendaItem[] | undefined): string {
  const titels = [...new Set((andere ?? []).map((i) => i.titel))];
  if (!titels.length) return "Valt samen met iets anders";
  return `Valt samen met ${titels.length > 1 ? `${titels.slice(0, -1).join(", ")} en ${titels.at(-1)}` : titels[0]}`;
}

/** De week die je bij de weekstart doorloopt: vanaf vrijdag de volgende week, anders deze. */
export function weekVoorWeekstart(vandaag: string): string {
  const m = maandagVan(vandaag);
  const dagInWeek = Math.round((Date.parse(vandaag) - Date.parse(m)) / 86_400_000);
  return dagInWeek >= 4 ? plusDagen(m, 7) : m;
}

export interface Weekstart {
  maandag: string;
  /** Wat deze week af moet en geen routine is: losse taken, deadlines en taken die zelden terugkomen. */
  teDoen: Voorval[];
  /** Alle afspraken van de week waarbij iemand moet brengen of halen (ook als dat al geregeld is). */
  ritten: AgendaItem[];
  openRitten: AgendaItem[];
  /** Afspraken met tijd voor de kinderen waar niemand hoeft te brengen of halen (een gesprek, een herinnering). */
  verder: AgendaItem[];
  /** Wat samenvalt, als paar (elk paar één keer). */
  botsingen: { a: AgendaItem; b: AgendaItem }[];
  dagenZonderEten: string[];
  takenZonderEigenaar: number;
  inbox: number;
  vakanties: Vakantie[];
  /** Hele-dag-afspraken voor kinderen (studiedag, feest): opvang nodig? */
  bijzondereDagen: AgendaItem[];
}

/** Komt een taak zo vaak terug dat hij vanzelf loopt (elke dag of elke week)? */
export function isRoutine(v: Voorval): boolean {
  const h = v.taak.herhaling;
  return h.soort === "dagelijks" || (h.soort === "wekelijks" && h.interval === 1);
}

export function weekstart(staat: Staat, items: AgendaItem[], maandag: string, vandaag: string = maandag): Weekstart {
  const dagen = Array.from({ length: 7 }, (_, i) => plusDagen(maandag, i));
  const teDoen = openVoorvallen(staat, vandaag < maandag ? vandaag : maandag, dagen[6]).filter(
    (v) => !isRoutine(v) && v.datum <= dagen[6] && (v.datum >= maandag || v.taak.herhaling.soort === "geen" || v.datum >= vandaag),
  );
  const week = items.filter((i) => i.datum >= maandag && i.datum <= dagen[6] && i.soort !== "taak");
  const bots = botsingen(week);
  const kind = (id: string) => staat.leden.find((l) => l.id === id)?.rol === "kind";
  const vak = new Map<string, Vakantie>();
  for (const d of dagen) {
    const v = vakantieOp(staat.regio, d);
    if (v) vak.set(`${v.naam}-${v.van}`, v);
  }
  return {
    maandag,
    teDoen,
    openRitten: week.filter((i) => ritOpen(i, staat)),
    ritten: week.filter((i) => brengHaalNodig(i, staat)),
    botsingen: week.flatMap((a, n) => (bots.get(a.sleutel) ?? []).filter((b) => week.indexOf(b) > n).map((b) => ({ a, b }))),
    dagenZonderEten: dagen.filter((d) => !staat.maaltijden.some((m) => m.datum === d && m.wat)),
    takenZonderEigenaar: staat.taken.filter((t) => !t.gearchiveerd && !t.eigenaar).length,
    inbox: staat.opgemerkt.filter((o) => !o.afgehandeld).length,
    vakanties: [...vak.values()],
    bijzondereDagen: week.filter((i) => i.heleDag && i.leden.some(kind)),
    // Al het andere voor de kinderen (gesprekken, herinneringen): zo valt er niets weg uit het overzicht.
    verder: week.filter((i) => !i.heleDag && (i.leden.some(kind) || !!i.anderen?.length) && !brengHaalNodig(i, staat)),
  };
}

/** Wie er die dag iets heeft: voor de briefing. */
export function vanLid(items: AgendaItem[], lid: string): AgendaItem[] {
  return items.filter((i) => betreft(i, lid));
}

/** Een regel op het bord: één afspraak, of gelijke afspraken voor meerdere kinderen samen. */
export type Groep = AgendaItem & { groep: AgendaItem[] };

/**
 * Afspraken die helemaal gelijk zijn (zelfde dag, tijden, titel, brenger en haler) als één regel,
 * met alle kinderen erbij. Wat per kind verschilt, blijft apart staan.
 */
export function groepeer(items: AgendaItem[]): Groep[] {
  const groepen = new Map<string, Groep>();
  for (const i of items) {
    const k = [i.soort, i.datum, i.heleDag, i.begin, i.eind, i.titel, i.brengt ?? "", i.haalt ?? "", i.rit ?? "", i.bron ?? "", (i.anderen ?? []).join(",")].join("|");
    const g = groepen.get(k);
    if (g) {
      if (!g.groep.some((x) => x.sleutel === i.sleutel)) g.groep.push(i);
      g.leden = [...new Set([...g.leden, ...i.leden])];
    } else groepen.set(k, { ...i, groep: [i] });
  }
  return [...groepen.values()];
}
