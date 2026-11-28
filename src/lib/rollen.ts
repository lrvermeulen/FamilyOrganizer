import type { Lid } from "./types";

/**
 * Wie brengt of haalt: een ouder (id), of een van deze twee waarden.
 * SAMEN: beide ouders samen. GEEN: brengen of halen is niet nodig.
 * null: nog niemand (staat open).
 */
export const SAMEN = "samen";
export const GEEN = "geen";

export function isSpeciaal(waarde: string | null | undefined): boolean {
  return waarde === SAMEN || waarde === GEEN;
}

/** Doet deze ouder de rit (zelf, of samen met de ander)? */
export function doetRit(waarde: string | null | undefined, lid: string, leden?: Lid[]): boolean {
  if (!waarde || waarde === GEEN) return false;
  if (waarde === SAMEN) return !leden || leden.find((l) => l.id === lid)?.rol === "ouder";
  return waarde === lid;
}

/** Wie de rit doen: één ouder, beide ouders (samen) of niemand. */
export function ritDoeners(waarde: string | null | undefined, leden: Lid[]): string[] {
  if (!waarde || waarde === GEEN) return [];
  if (waarde === SAMEN) return leden.filter((l) => l.rol === "ouder").map((l) => l.id);
  return [waarde];
}

/** Een leesbare naam: "Lau", "samen", "niet nodig", of null als het nog open staat. */
export function rolNaam(waarde: string | null | undefined, leden: Lid[], ik?: string | null): string | null {
  if (!waarde) return null;
  if (waarde === SAMEN) return "samen";
  if (waarde === GEEN) return "niet nodig";
  if (ik && waarde === ik) return "jij";
  return leden.find((l) => l.id === waarde)?.naam ?? null;
}
