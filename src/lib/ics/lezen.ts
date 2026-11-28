import ICAL from "ical.js";
import { DateTime } from "luxon";
import type { AgendaItem } from "../agenda";
import { alsDatum, TIJDZONE } from "../datum";
import { anderenIn, herkenLeden, ritIn, type Rit } from "../leden";
import type { ExterneAgenda, Lid } from "../types";

const MAX_VOORVALLEN = 2000;
/** Hoeveel keren van één herhaling de app hooguit doorloopt (dagelijks sinds 1990 past erin). */
const MAX_STAPPEN = 20_000;
const MAX_DAGEN_PER_ITEM = 31;

interface Moment {
  datum: string;
  klok?: string;
}

function naarMoment(t: ICAL.Time): DateTime {
  // Zonder tijdzone ("floating") geldt de tijdzone van het gezin.
  if (t.isDate || t.zone === ICAL.Timezone.localTimezone) {
    return DateTime.fromObject(
      { year: t.year, month: t.month, day: t.day, hour: t.hour, minute: t.minute },
      { zone: TIJDZONE },
    );
  }
  return DateTime.fromJSDate(t.toJSDate()).setZone(TIJDZONE);
}

function moment(t: ICAL.Time): Moment {
  const d = naarMoment(t);
  return t.isDate ? { datum: alsDatum(d) } : { datum: alsDatum(d), klok: d.toFormat("HH:mm") };
}

interface Ontleed {
  events: { ev: ICAL.Event; uid: string }[];
  /** Gewijzigde losse keren van een herhaalde afspraak (RECURRENCE-ID). */
  uitzonderingen: Set<string>;
}

/** Ontlede agenda's, op tekst: dezelfde agenda voor een andere week of een ander scherm hoeft niet opnieuw. */
const ontleedCache = new Map<string, Ontleed>();

function ontleed(tekst: string): Ontleed {
  const bekend = ontleedCache.get(tekst);
  if (bekend) return bekend;
  const kalender = new ICAL.Component(ICAL.parse(tekst));
  for (const tz of kalender.getAllSubcomponents("vtimezone")) {
    try {
      ICAL.TimezoneService.register(tz);
    } catch {
      // Een kapotte tijdzone: dan maar via UTC.
    }
  }
  const vevents = kalender.getAllSubcomponents("vevent");
  const uitzonderingen = new Set<string>();
  for (const v of vevents) {
    if (v.hasProperty("recurrence-id")) {
      uitzonderingen.add(`${v.getFirstPropertyValue("uid")}|${String(v.getFirstPropertyValue("recurrence-id"))}`);
    }
  }
  const events: Ontleed["events"] = [];
  for (const v of vevents) {
    if (v.getFirstPropertyValue("status") === "CANCELLED") continue;
    const ev = new ICAL.Event(v);
    if (!ev.startDate) continue;
    events.push({ ev, uid: ev.uid || Math.random().toString(36).slice(2) });
  }
  const uit = { events, uitzonderingen };
  ontleedCache.set(tekst, uit);
  // Alleen de laatste paar agenda's bewaren.
  while (ontleedCache.size > 6) ontleedCache.delete(ontleedCache.keys().next().value!);
  return uit;
}

/**
 * Leest een iCal-bestand (bijvoorbeeld het geheime iCal-adres van Google Agenda of een gedeelde
 * iCloud-agenda) en geeft de items binnen [van, tot], met herhalingen uitgeschreven.
 */
export function leesIcs(
  tekst: string,
  agenda: ExterneAgenda,
  van: string,
  tot: string,
  leden: Lid[] = [],
  bekenden: string[] = [],
): AgendaItem[] {
  const ouders = leden.filter((l) => l.rol === "ouder").map((l) => l.id);
  /**
   * Voor wie is een afspraak? Namen of letters in de titel ("S judo") gaan voor.
   * Anders: de eigenaar van de agenda, of bij een gezinsagenda de ouders.
   */
  const kind = (id: string) => leden.find((l) => l.id === id)?.rol === "kind";
  const voorWie = (
    titel: string,
  ): { leden: string[]; titel: string; rit?: Rit; anderen?: string[]; brengt?: string | null; haalt?: string | null } => {
    if (agenda.alleenBezet) return { leden: agenda.lid ? [agenda.lid] : ouders, titel: "Bezet" };
    const h = herkenLeden(titel, leden);
    const kinderen = h.leden.filter(kind);
    const rit = ritIn(h.titel);
    // "Veerle naar school brengen", "S&T en Veerle naar school brengen": ook kinderen van buiten het gezin.
    const ander = rit ? anderenIn(h.titel, bekenden) : { anderen: [], titel: h.titel };
    if (rit && (kinderen.length || ander.anderen.length)) {
      // "S&T naar school brengen" in de agenda van Lau: Lau brengt Stijn en Tobias.
      // "L brengt S" in een gezinsagenda: de genoemde ouder brengt.
      const door = h.leden.find((l) => !kind(l)) ?? (agenda.lid && !kind(agenda.lid) ? agenda.lid : null);
      return {
        // Alleen voor iemand van buiten het gezin: bij wie brengt, of (nog onbekend) bij de ouders.
        leden: kinderen.length ? kinderen : door ? [door] : ouders,
        titel: ander.titel || h.titel || titel,
        rit,
        anderen: ander.anderen.length ? ander.anderen : undefined,
        brengt: rit !== "halen" ? door : null,
        haalt: rit !== "brengen" ? door : null,
      };
    }
    return { leden: h.leden.length ? h.leden : agenda.lid ? [agenda.lid] : ouders, titel: h.titel || titel };
  };
  const { events, uitzonderingen } = ontleed(tekst);
  const vanaf = DateTime.fromISO(van, { zone: TIJDZONE }).startOf("day");
  const totEnMet = DateTime.fromISO(tot, { zone: TIJDZONE }).endOf("day");
  const vanafSec = vanaf.toSeconds();
  const totSec = totEnMet.toSeconds() + 86_400; // een dag speling voor zwevende tijden
  const uit: AgendaItem[] = [];
  const voegToe = (ev: ICAL.Event, start: ICAL.Time, eind: ICAL.Time | null, uid: string) => {
    const s = naarMoment(start);
    const e = eind ? naarMoment(eind) : s;
    if (e < vanaf || s > totEnMet) return;
    const heleDag = start.isDate;
    const begin = moment(start);
    const wie = voorWie(ev.summary || "(zonder titel)");
    const titel = wie.titel;
    // Een afspraak over meerdere dagen komt op elke dag (een hele dag: tot de einddatum, exclusief).
    const laatsteDag = heleDag ? e.minus({ days: 1 }) : e.minus({ milliseconds: 1 });
    let dagen = Math.max(0, Math.floor(laatsteDag.startOf("day").diff(s.startOf("day"), "days").days));
    dagen = Math.min(dagen, MAX_DAGEN_PER_ITEM);
    for (let i = 0; i <= dagen; i++) {
      const d = s.startOf("day").plus({ days: i });
      if (d < vanaf.startOf("day") || d > totEnMet) continue;
      const datum = alsDatum(d);
      const eersteDag = i === 0;
      const laatste = i === dagen;
      const meerdaags = dagen > 0;
      uit.push({
        sleutel: `x-${agenda.id}-${uid}-${start.toString()}-${i}`,
        soort: "extern",
        titel,
        datum,
        heleDag: heleDag || (meerdaags && !eersteDag && !laatste),
        begin: heleDag ? undefined : eersteDag ? begin.klok : meerdaags && !laatste ? undefined : "00:00",
        eind: heleDag ? undefined : laatste ? e.toFormat("HH:mm") : "23:59",
        leden: wie.leden,
        locatie: agenda.alleenBezet ? undefined : ev.location || undefined,
        refId: agenda.id,
        bron: agenda.naam,
        regelSleutel: `${agenda.id}|${uid}|${datum}`,
        ...(wie.rit ? { rit: wie.rit, anderen: wie.anderen, brengt: wie.brengt ?? null, haalt: wie.haalt ?? null } : {}),
      });
    }
  };

  for (const { ev, uid } of events) {
    if (!ev.isRecurring()) {
      // Ver buiten het venster: niet verder uitwerken.
      const eind = (ev.endDate ?? ev.startDate).toUnixTime();
      if (eind < vanafSec - 86_400 || ev.startDate.toUnixTime() > totSec) continue;
      voegToe(ev, ev.startDate, ev.endDate, uid);
      continue;
    }
    const it = ev.iterator();
    // Snel vooruit: keren die ruim vóór het venster beginnen, overslaan zonder ze uit te werken
    // (een wekelijkse afspraak die al jaren loopt, heeft honderden keren in het verleden).
    let gevonden = 0;
    for (let i = 0, t = it.next(); t && i < MAX_STAPPEN && gevonden < MAX_VOORVALLEN; i++, t = it.next()) {
      const sec = t.toUnixTime();
      if (sec > totSec) break;
      if (sec < vanafSec - MAX_DAGEN_PER_ITEM * 86_400) continue;
      if (uitzonderingen.has(`${uid}|${t.toString()}`)) continue;
      const details = ev.getOccurrenceDetails(t);
      if (naarMoment(details.endDate) < vanaf) continue;
      gevonden++;
      voegToe(details.item, details.startDate, details.endDate, uid);
    }
  }
  return uit;
}

const cache = new Map<string, { tot: number; tekst: string }>();
const CACHE_MS = 10 * 60_000;

/** Haal een iCal-adres op, met een korte cache. Alleen https, geen adressen binnen het eigen netwerk. */
export async function haalIcs(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  const nu = Date.now();
  const c = cache.get(url);
  if (c && c.tot > nu) return c.tekst;
  const adres = new URL(url.replace(/^webcal:\/\//i, "https://"));
  if (adres.protocol !== "https:") throw new Error("Alleen https-adressen");
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$|0\.)/i.test(adres.hostname)) {
    throw new Error("Dit adres is niet toegestaan");
  }
  const res = await fetcher(adres.toString(), {
    headers: { Accept: "text/calendar" },
    redirect: "follow",
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`De agenda gaf fout ${res.status}`);
  const tekst = await res.text();
  if (tekst.length > 5_000_000) throw new Error("De agenda is te groot");
  if (!tekst.includes("BEGIN:VCALENDAR")) throw new Error("Dit is geen iCal-agenda");
  cache.set(url, { tot: nu + CACHE_MS, tekst });
  return tekst;
}

export function wisCache() {
  cache.clear();
}
