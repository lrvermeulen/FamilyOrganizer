"use client";

import { useEffect, useState } from "react";
import type { AgendaItem } from "@/lib/agenda";
import { useGezin } from "./context";

type Fout = { agenda: string; fout: string };
interface Opgehaald {
  items: AgendaItem[];
  fouten: Fout[];
  /** Wanneer (ms sinds 1970). */
  op: number;
}

/** Hoe lang opgehaalde afspraken vers genoeg zijn om niet opnieuw op te halen. */
const VERS_MS = 2 * 60_000;
/** Hoe lang ze in de telefoon bewaard blijven om meteen iets te tonen (daarna toch opnieuw ophalen). */
const BEWAAR_MS = 3 * 24 * 3600_000;
const OPSLAG = "extern-v1";

/** Wat al is opgehaald, per periode en set agenda's: ook tussen schermen (Bord, Agenda, Week doorlopen). */
const geheugen = new Map<string, Opgehaald>();
/** Verzoeken die al onderweg zijn: twee schermen tegelijk vragen het maar één keer. */
const onderweg = new Map<string, Promise<Opgehaald>>();

function leesOpslag(): Record<string, Opgehaald> {
  try {
    return JSON.parse(localStorage.getItem(OPSLAG) ?? "{}") as Record<string, Opgehaald>;
  } catch {
    return {};
  }
}

function bewaar(sleutel: string, data: Opgehaald) {
  geheugen.set(sleutel, data);
  try {
    // Alleen in deze telefoon of tablet, om bij het openen meteen iets te tonen. De laatste paar periodes.
    const alles = { ...leesOpslag(), [sleutel]: data };
    const recent = Object.entries(alles)
      .filter(([, d]) => Date.now() - d.op < BEWAAR_MS)
      .sort((a, b) => b[1].op - a[1].op)
      .slice(0, 6);
    localStorage.setItem(OPSLAG, JSON.stringify(Object.fromEntries(recent)));
  } catch {
    // Vol of niet beschikbaar: dan alleen in het geheugen.
  }
}

function bekend(sleutel: string): Opgehaald | undefined {
  const g = geheugen.get(sleutel);
  if (g) return g;
  const o = leesOpslag()[sleutel];
  if (o && Date.now() - o.op < BEWAAR_MS) {
    geheugen.set(sleutel, o);
    return o;
  }
  return undefined;
}

function haal(sleutel: string, van: string, tot: string): Promise<Opgehaald> {
  const al = onderweg.get(sleutel);
  if (al) return al;
  const p = fetch(`/api/extern?van=${van}&tot=${tot}`)
    .then((r) => r.json())
    .then((d: { items?: AgendaItem[]; fouten?: Fout[] }) => {
      const data = { items: d.items ?? [], fouten: d.fouten ?? [], op: Date.now() };
      // Bij fouten de vorige versie van die agenda niet weggooien: liever wat er was dan niets.
      if (!data.fouten.length) bewaar(sleutel, data);
      return data;
    })
    .finally(() => onderweg.delete(sleutel));
  onderweg.set(sleutel, p);
  return p;
}

/**
 * Haalt de afspraken uit de gekoppelde agenda's (Google, Apple) op voor [van, tot].
 * Wat eerder is opgehaald, staat er meteen; intussen haalt de app de nieuwste versie op (`laden`).
 */
export function useExtern(van: string, tot: string) {
  const { staat } = useGezin();
  // Opnieuw laden als de lijst met agenda's verandert.
  const agendaSleutel = staat.agendas.map((a) => `${a.id}:${a.alleenBezet}:${a.lid}`).join(",");
  const sleutel = `${agendaSleutel}|${van}|${tot}`;
  const [data, zet] = useState<{ items: AgendaItem[]; fouten: Fout[]; laden: boolean; uitOpslag: boolean }>(() => {
    const b = agendaSleutel ? bekend(sleutel) : undefined;
    return { items: b?.items ?? [], fouten: [], laden: !!agendaSleutel, uitOpslag: !!b };
  });

  useEffect(() => {
    if (!agendaSleutel) {
      zet({ items: [], fouten: [], laden: false, uitOpslag: false });
      return;
    }
    let weg = false;
    const b = bekend(sleutel);
    if (b && Date.now() - b.op < VERS_MS) {
      zet({ items: b.items, fouten: [], laden: false, uitOpslag: false });
      return;
    }
    zet({ items: b?.items ?? [], fouten: [], laden: true, uitOpslag: !!b });
    haal(sleutel, van, tot)
      .then((d) => {
        if (weg) return;
        // Mislukt een agenda, dan blijft de vorige versie staan (met een waarschuwing).
        const items = d.fouten.length && b ? b.items : d.items;
        zet({ items, fouten: d.fouten, laden: false, uitOpslag: !!(d.fouten.length && b) });
      })
      .catch(() => !weg && zet({ items: b?.items ?? [], fouten: [{ agenda: "alle", fout: "Niet bereikbaar" }], laden: false, uitOpslag: !!b }));
    return () => {
      weg = true;
    };
  }, [sleutel, van, tot, agendaSleutel]);

  return data;
}
