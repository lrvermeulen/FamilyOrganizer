"use client";

import { useGezin } from "./context";
import type { useExtern } from "./useExtern";

/** Laat zien dat de gekoppelde agenda's nog laden, zodat niemand denkt dat er niets in staat. */
export function AgendaLaden({ extern }: { extern: ReturnType<typeof useExtern> }) {
  const { staat } = useGezin();
  if (!extern.laden || !staat.agendas.length) return null;
  const namen = staat.agendas.map((a) => a.naam);
  const lijst = namen.length > 1 ? `${namen.slice(0, -1).join(", ")} en ${namen.at(-1)}` : namen[0];
  return (
    <div className={`agenda-laden ${extern.uitOpslag ? "stil" : ""}`} role="status" aria-live="polite">
      <span className="draaier" aria-hidden />
      {extern.uitOpslag ? `Bijwerken: ${lijst}…` : `${lijst} ${namen.length > 1 ? "worden" : "wordt"} geladen…`}
    </div>
  );
}
