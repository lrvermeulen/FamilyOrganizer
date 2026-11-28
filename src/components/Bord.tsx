"use client";

import { useEffect, useMemo, useState } from "react";
import type { Bereik } from "@/lib/afspraken";
import { betreft, ritRollen, vasteSleutel, voorNamen, weekdagVan, type AgendaItem } from "@/lib/agenda";
import { alleItems, bordDag, brengHaalNodig, groepeer, nogOpen, ritOpen, tegelijkTekst, weekstart, weekVoorWeekstart } from "@/lib/bord";
import { dag, kortLabel, langLabel, maandagVan, plusDagen, vandaag as vandaagDatum, WEEKDAG_KORT, WEEKDAG_LANG } from "@/lib/datum";
import { openVoorvallen, uitvoerderVanKeer, type Voorval } from "@/lib/taken";
import type { Staat, Taak } from "@/lib/types";
import { vakantieOp } from "@/lib/vakanties";
import { GEEN, rolNaam, SAMEN } from "@/lib/rollen";
import { Agenda } from "./Agenda";
import { useGezin } from "./context";
import { TaakFormulier } from "./Formulieren";
import { MaaltijdBlad } from "./Lijsten";
import { AgendaLaden } from "./AgendaLaden";
import { useExtern } from "./useExtern";
import { AanDeSlag } from "./AanDeSlag";
import { ItemRegel, TaakRegel, VoorvalBlad, VraagKnop } from "./Regels";
import { Blad, Bolletje, Keuzes, LedenKeuze, Persoon } from "./ui";

function naam(staat: Staat, id: string | null | undefined) {
  return staat.leden.find((l) => l.id === id)?.naam;
}

/** Het weekraster: een kolom per gezinslid plus eten, een rij per dag. Ook voor de keukenstand (zonder knoppen). */
export function BordRaster({
  staat,
  items,
  maandag,
  vandaag,
  groot,
  klikItem,
  klikEten,
  klikTaak,
}: {
  staat: Staat;
  items: AgendaItem[];
  maandag: string;
  vandaag: string;
  groot?: boolean;
  klikItem?: (i: AgendaItem) => void;
  klikEten?: (datum: string) => void;
  klikTaak?: (v: Voorval) => void;
}) {
  const kolommen = `${groot ? 92 : 62}px repeat(${staat.leden.length}, minmax(${groot ? 130 : 108}px, 1fr)) minmax(${groot ? 130 : 108}px, 1fr)`;
  const dagen = Array.from({ length: 7 }, (_, i) => plusDagen(maandag, i));
  return (
    <div className={`raster-schuif ${groot ? "groot" : ""}`}>
      <div className="raster" style={{ gridTemplateColumns: kolommen }}>
        <div className="raster-kop" />
        {staat.leden.map((l) => (
          <div className="raster-kop" key={l.id} style={{ borderBottomColor: l.kleur }}>
            <span className="bol klein" style={{ background: l.kleur }}>
              {l.naam.slice(0, 1).toUpperCase()}
            </span>{" "}
            {l.naam}
          </div>
        ))}
        <div className="raster-kop">🍽 Eten</div>
        {dagen.map((d, i) => {
          const b = bordDag(staat, items, d, vandaag);
          const isVandaag = d === vandaag;
          return (
            <div key={d} className={`raster-rij ${isVandaag ? "vandaag" : ""} ${d < vandaag ? "voorbij" : ""}`} style={{ display: "contents" }}>
              <div className="raster-dag">
                <b>{WEEKDAG_KORT[i]}</b> {dag(d).day}
                {b.vakantie && <div className="label">{b.vakantie.naam.replace("vakantie", "")}</div>}
              </div>
              {staat.leden.map((l) => (
                <div className="raster-cel" key={l.id}>
                  {b.perLid[l.id].map((it) => {
                    const inhoud = (
                      <>
                        <span className="tijd">{it.heleDag || !it.begin ? "" : it.begin}</span> {it.titel}
                        {brengHaalNodig(it, staat) && (
                          <span className="rit">
                            {ritRollen(it).includes("brengt") && `↗ ${rolNaam(it.brengt, staat.leden) ?? "?"} `}
                            {ritRollen(it).includes("haalt") && `↙ ${rolNaam(it.haalt, staat.leden) ?? "?"}`}
                          </span>
                        )}
                        {b.botsingen.has(it.sleutel) && (
                          <span className="label fout">{tegelijkTekst(b.botsingen.get(it.sleutel)).replace("Valt samen met", "tegelijk met")}</span>
                        )}
                      </>
                    );
                    return klikItem ? (
                      <button key={it.sleutel} className={`raster-item ${it.soort}`} onClick={() => klikItem(it)}>
                        {inhoud}
                      </button>
                    ) : (
                      <div key={it.sleutel} className={`raster-item ${it.soort}`}>
                        {inhoud}
                      </div>
                    );
                  })}
                  {(b.takenPerLid[l.id] ?? []).map((v) =>
                    klikTaak ? (
                      <button key={`${v.taak.id}-${v.datum}`} className="raster-item taak" onClick={() => klikTaak(v)}>
                        ☐ {v.taak.titel}
                      </button>
                    ) : (
                      <div key={`${v.taak.id}-${v.datum}`} className="raster-item taak">
                        ☐ {v.taak.titel}
                      </div>
                    ),
                  )}
                </div>
              ))}
              <div className="raster-cel eten">
                {klikEten ? (
                  <button className="raster-item" onClick={() => klikEten(d)}>
                    {b.maaltijd?.wat || <span className="stil">+</span>}
                    {b.maaltijd?.wat && (
                      <span className="rit">
                        {b.maaltijd.kok ? (
                          <Persoon lid={staat.leden.find((l) => l.id === b.maaltijd!.kok)} />
                        ) : (
                          <Persoon voor="kok " />
                        )}
                      </span>
                    )}
                  </button>
                ) : (
                  b.maaltijd?.wat && (
                    <div className="raster-item">
                      {b.maaltijd.wat}
                      {b.maaltijd.kok && (
                        <span className="rit">
                          <Persoon lid={staat.leden.find((l) => l.id === b.maaltijd!.kok)} />
                        </span>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Kiezen wie brengt en wie haalt. */
/** Wie brengt of haalt, met het pijltje in de kleur van die ouder; "samen" met beide kleuren; "niet nodig" grijs. */
function Rol({ waarde, voor }: { waarde: string | null | undefined; voor: string }) {
  const { staat, lid } = useGezin();
  if (waarde === GEEN) return <span className="persoon stil">{voor} niet nodig</span>;
  if (waarde === SAMEN) {
    const ouders = staat.leden.filter((l) => l.rol === "ouder");
    return (
      <span className="persoon">
        <span className="teken" aria-hidden>
          {ouders.map((o) => (
            <span key={o.id} style={{ color: o.kleur }}>
              {voor}
            </span>
          ))}
        </span>
        samen
      </span>
    );
  }
  return <Persoon lid={lid(waarde)} voor={voor} />;
}

/** Voor welke keren een keuze bij een afspraak uit een gekoppelde agenda geldt. */
type Keren = "deze" | "weekdag" | "altijd";

function KerenKeuze({ item, waarde, kies }: { item: AgendaItem; waarde: Keren; kies: (k: Keren) => void }) {
  const { staat } = useGezin();
  const weekdag = WEEKDAG_LANG[weekdagVan(item.datum) - 1];
  const wie = voorNamen(item, staat.leden).join(" en ") || "jullie";
  return (
    <>
      <div className="veld-label" style={{ marginTop: 12 }}>
        Voor welke keren?
      </div>
      <Keuzes
        label="Welke keren"
        waarde={waarde}
        kies={kies}
        opties={[
          { waarde: "deze" as Keren, label: `Alleen ${kortLabel(item.datum)}` },
          { waarde: "weekdag" as Keren, label: `Altijd op ${weekdag}` },
          { waarde: "altijd" as Keren, label: `Altijd bij ${item.titel}` },
        ]}
      />
      {waarde !== "deze" && (
        <p className="stil klein" style={{ marginTop: 4 }}>
          Geldt voor elke {waarde === "weekdag" ? `${weekdag} ` : "keer "}dat {wie} &quot;{item.titel}&quot; in de agenda heeft, vanaf{" "}
          {kortLabel(item.datum)}.{waarde === "weekdag" ? ` Op de andere dagen blijft het zoals het was.` : ""} Voor één keer iets anders kiezen
          kan altijd nog.
        </p>
      )}
    </>
  );
}

/** Een afspraak uit een gekoppelde agenda (of een rit): brengen en halen regelen, of hem verbergen in de app. */
function ExternBlad({ item, sluit }: { item: AgendaItem & { groep?: AgendaItem[] }; sluit: () => void }) {
  const { staat } = useGezin();
  if (item.soort !== "extern" || brengHaalNodig(item, staat)) return <RitBlad item={item} sluit={sluit} />;
  return <RegelBlad item={item} sluit={sluit} />;
}

/** Wie regelt een afspraak uit een gekoppelde agenda (of gaat erheen)? Voor één keer of altijd. */
function RegelBlad({ item, sluit }: { item: AgendaItem; sluit: () => void }) {
  const { staat, doe, bezig } = useGezin();
  const [regelaar, zetRegelaar] = useState<string | null>(item.regelaar ?? null);
  const [keren, zetKeren] = useState<Keren>(item.vast ?? "deze");
  const opties = [
    ...staat.leden.filter((l) => l.rol === "ouder").map((l) => ({ waarde: l.id as string | null, label: l.naam })),
    { waarde: SAMEN as string | null, label: "Samen" },
    { waarde: GEEN as string | null, label: "Niemand nodig" },
    { waarde: null, label: "Nog niet besproken" },
  ];
  const opslaan = async () => {
    const ok =
      keren !== "deze"
      ? await doe({
          type: "extern.vast",
          sleutel: vasteSleutel(item, staat.leden),
          titel: item.titel,
          vanaf: item.datum,
          weekdag: keren === "weekdag" ? weekdagVan(item.datum) : undefined,
          regelaar,
        })
      : await doe({
          type: "extern.regelen",
          sleutel: item.regelSleutel ?? item.sleutel,
          datum: item.datum,
          titel: item.titel,
          leden: item.leden,
          regelaar,
          vast: vasteSleutel(item, staat.leden),
        });
    if (ok) sluit();
  };
  return (
    <Blad titel={`${item.titel} · ${kortLabel(item.datum)}`} sluit={sluit}>
      <p className="stil klein">
        {item.heleDag || !item.begin ? "Hele dag" : `${item.begin}${item.eind && item.eind !== item.begin ? `–${item.eind}` : ""}`}
        {voorNamen(item, staat.leden).length ? ` · ${voorNamen(item, staat.leden).join(", ")}` : ""}
        {item.bron ? ` · uit ${item.bron}` : ""}
      </p>
      {item.locatie && <p className="klein">{item.locatie}</p>}
      <div className="veld-label" style={{ marginTop: 10 }}>
        Wie regelt het of gaat erheen?
      </div>
      <Keuzes label="Wie regelt het" waarde={regelaar} kies={zetRegelaar} opties={opties} />
      <KerenKeuze item={item} waarde={keren} kies={zetKeren} />
      <p className="stil klein" style={{ marginTop: 4 }}>
        Zolang dit nog niet besproken is, staat de afspraak bij jullie allebei onder &quot;Mijn dag&quot;.
      </p>
      <div className="blad-voet">
        <span />
        <button className="knop hoofd" disabled={bezig} onClick={opslaan}>
          Opslaan
        </button>
      </div>
      <VerbergKnop item={item} klaar={sluit} />
    </Blad>
  );
}

/** Een afspraak uit een gekoppelde agenda niet meer tonen in de app (hij blijft in de agenda zelf staan). */
function VerbergKnop({ item, klaar }: { item: AgendaItem; klaar: () => void }) {
  const { doe, bezig } = useGezin();
  return (
    <div className="stapel" style={{ marginTop: 16 }}>
      <div className="veld-label">Niet nodig in de app?</div>
      <div>
        <button
          className="knop klein"
          disabled={bezig}
          onClick={async () => {
            if (await doe({ type: "extern.verbergen", titel: item.titel, verbergen: true })) klaar();
          }}
        >
          Verberg &quot;{item.titel}&quot; in de app
        </button>
      </div>
      <p className="stil klein">
        Elke afspraak met deze naam uit {item.bron ? `"${item.bron}"` : "een gekoppelde agenda"} (en andere gekoppelde agenda&apos;s) verdwijnt uit
        de app. In de agenda zelf blijft hij gewoon staan. Terugzetten kan bij Gezin.
      </p>
    </div>
  );
}

/** Kiezen wie brengt en wie haalt; bij een reeks voor welke keren, en bij meerdere kinderen voor wie. */
function RitBlad({ item, sluit }: { item: AgendaItem & { groep?: AgendaItem[] }; sluit: () => void }) {
  const { staat, doe, bezig } = useGezin();
  const delen = item.groep ?? [item];
  const [brengt, zetBrengt] = useState<string | null>(item.brengt ?? null);
  const [haalt, zetHaalt] = useState<string | null>(item.haalt ?? null);
  const kinderen = item.leden.filter((l) => staat.leden.find((x) => x.id === l)?.rol === "kind");
  const [voor, zetVoor] = useState<string[]>(kinderen);
  const reeks = delen.some((d) => d.reeks);
  const [bereik, zetBereik] = useState<Bereik>("deze");
  const extern = delen.some((d) => d.soort !== "afspraak");
  // Bij een afspraak uit een gekoppelde agenda: alleen deze keer, of altijd (een vaste regeling).
  const [keren, zetKeren] = useState<Keren>((extern && delen.find((d) => d.vast)?.vast) || "deze");
  const opties = [
    ...staat.leden.filter((l) => l.rol === "ouder").map((l) => ({ waarde: l.id as string | null, label: l.naam })),
    { waarde: SAMEN as string | null, label: "Samen" },
    { waarde: GEEN as string | null, label: "Niet nodig" },
    { waarde: null, label: "Nog niemand / iemand anders" },
  ];
  const opslaan = async () => {
    for (const d of delen) {
      let ok = true;
      if (d.soort === "afspraak") {
        // Geldt de wijziging maar voor een deel van de kinderen van deze afspraak? Dan splitst de app hem.
        // Een rit alleen voor een kind van buiten het gezin ("Veerle") heeft geen kinderen om te splitsen.
        const hier = kinderen.length ? d.leden.filter((l) => voor.includes(l)) : d.leden;
        if (!hier.length) continue;
        const deel = kinderen.length > 0 && hier.length < d.leden.filter((l) => kinderen.includes(l)).length;
        ok = await doe({ type: "afspraak.ritten", id: d.refId, origineel: d.origineel ?? d.datum, bereik, brengt, haalt, voor: deel ? hier : undefined });
      } else if (keren !== "deze") {
        ok = await doe({
          type: "extern.vast",
          sleutel: vasteSleutel(d, staat.leden),
          titel: d.titel,
          vanaf: d.datum,
          weekdag: keren === "weekdag" ? weekdagVan(d.datum) : undefined,
          brengt,
          haalt,
        });
      } else {
        ok = await doe({
          type: "extern.regelen",
          sleutel: d.regelSleutel ?? d.sleutel,
          datum: d.datum,
          titel: d.titel,
          leden: d.leden,
          brengt,
          haalt,
          vast: vasteSleutel(d, staat.leden),
        });
      }
      if (!ok) return;
    }
    sluit();
  };
  const eerste = delen[0];
  return (
    <Blad titel={`${item.titel} · ${kortLabel(item.datum)}`} sluit={sluit}>
      <p className="stil klein">
        {item.begin}
        {item.eind ? `–${item.eind}` : ""} · {voorNamen(item, staat.leden).join(", ")}
        {item.bron ? ` · uit ${item.bron}` : ""}
      </p>
      {kinderen.length > 1 && !extern && (
        <>
          <div className="veld-label" style={{ marginTop: 10 }}>
            Voor wie?
          </div>
          <LedenKeuze
            leden={staat.leden.filter((l) => kinderen.includes(l.id))}
            gekozen={voor}
            wissel={(id) => zetVoor((v) => (v.includes(id) ? (v.length > 1 ? v.filter((x) => x !== id) : v) : [...v, id]))}
          />
          {voor.length < kinderen.length && (
            <p className="stil klein" style={{ marginTop: 4 }}>
              Alleen voor {voor.map((l) => naam(staat, l)).join(" en ")}: die krijgt een eigen regel op het bord.
            </p>
          )}
        </>
      )}
      {ritRollen(item).includes("brengt") && (
        <>
          <div className="veld-label" style={{ marginTop: 10 }}>
            Wie brengt?
          </div>
          <Keuzes
            label="Brengt"
            waarde={brengt}
            kies={(nieuw) => {
              // Wie brengt, haalt ook (als halen bij deze afspraak hoort), tenzij er al iemand anders haalt.
              if (ritRollen(item).includes("haalt") && (!haalt || haalt === brengt)) zetHaalt(nieuw);
              zetBrengt(nieuw);
            }}
            opties={opties}
          />
        </>
      )}
      {ritRollen(item).includes("haalt") && (
        <>
          <div className="veld-label" style={{ marginTop: 12 }}>
            Wie haalt?
          </div>
          <Keuzes label="Haalt" waarde={haalt} kies={zetHaalt} opties={opties} />
        </>
      )}
      {extern && <KerenKeuze item={item} waarde={keren} kies={zetKeren} />}
      {reeks && (
        <>
          <div className="veld-label" style={{ marginTop: 12 }}>
            Voor welke keren?
          </div>
          <Keuzes
            label="Welke keren"
            waarde={bereik}
            kies={zetBereik}
            opties={[
              { waarde: "deze", label: `Alleen ${kortLabel(item.datum)}` },
              { waarde: "volgende", label: "Deze en volgende" },
              { waarde: "reeks", label: "Hele reeks" },
            ]}
          />
        </>
      )}
      <div className="blad-voet">
        <span />
        <button className="knop hoofd" disabled={bezig} onClick={opslaan}>
          Opslaan
        </button>
      </div>
      <div className="stapel" style={{ marginTop: 14 }}>
        <div className="veld-label">Of vraag het de ander (voor {kortLabel(item.datum)})</div>
        <div className="rij">
          {(["brengen", "halen"] as const).filter((rol) => ritRollen(item).includes(rol === "brengen" ? "brengt" : "haalt")).map((rol) => (
            <VraagKnop
              key={rol}
              label={(n) => `Vraag ${n} te ${rol}`}
              klaar={sluit}
              maak={(aan, bericht) => ({
                type: "verzoek.sturen",
                aan,
                soort: rol,
                titel: item.titel,
                datum: item.datum,
                origineel: eerste.origineel,
                tijd: rol === "brengen" ? item.begin : (item.haalVan ?? item.eind ?? item.begin),
                afspraakId: eerste.soort === "afspraak" ? eerste.refId : undefined,
                regelSleutel: eerste.soort === "afspraak" ? undefined : (eerste.regelSleutel ?? eerste.sleutel),
                leden: item.leden,
                bericht,
              })}
            />
          ))}
        </div>
      </div>
      {extern && <VerbergKnop item={eerste} klaar={sluit} />}
    </Blad>
  );
}

function RitRegel({ item, open, openRegel }: { item: AgendaItem; open: () => void; openRegel: () => void }) {
  const { staat } = useGezin();
  if (!brengHaalNodig(item, staat)) {
    // Geen rit, maar nog niet afgesproken wie het regelt (een gesprek, een studiedag).
    if (!nogOpen(item, staat)) return null;
    return (
      <button className="ritregel" onClick={openRegel}>
        <span className="open">Wie regelt het: ?</span>
      </button>
    );
  }
  return (
    <button className="ritregel" onClick={open}>
      {ritRollen(item).includes("brengt") && <span className={item.brengt ? "" : "open"}>Brengt: {rolNaam(item.brengt, staat.leden) ?? "?"}</span>}
      {ritRollen(item).includes("haalt") && <span className={item.haalt ? "" : "open"}>Haalt: {rolNaam(item.haalt, staat.leden) ?? "?"}</span>}
    </button>
  );
}

function DagWeergave({
  datum,
  items,
  openItem,
  openRit,
  openEten,
  openTaak,
  alleenVan,
}: {
  datum: string;
  items: AgendaItem[];
  openItem: (i: AgendaItem) => void;
  openRit: (i: AgendaItem) => void;
  openEten: (d: string) => void;
  openTaak: (v: Voorval) => void;
  /** Alleen wat met deze ouder te maken heeft (plus wat nog niemand doet). */
  alleenVan: string | null;
}) {
  const { staat, lid } = useGezin();
  const vandaag = vandaagDatum();
  const volledig = bordDag(staat, items, datum, vandaag);
  const mijnItem = (i: AgendaItem) =>
    // Mijn dag: wat over mij gaat of wat ik doe, plus wat nog bij niemand is belegd.
    !alleenVan || betreft(i, alleenVan) || nogOpen(i, staat);
  const mijnTaak = (v: Voorval) => !alleenVan || uitvoerderVanKeer(staat, v) === alleenVan || !v.taak.eigenaar;
  const b = {
    ...volledig,
    perLid: Object.fromEntries(Object.entries(volledig.perLid).map(([k, lijst]) => [k, lijst.filter(mijnItem)])),
    taken: volledig.taken.filter(mijnTaak),
  };
  const routines = openVoorvallen(staat, vandaag, datum > vandaag ? datum : vandaag).filter(
    (v) => v.taak.herhaling.soort === "dagelijks" && v.datum === datum && mijnTaak(v),
  );
  // Eén regel per afspraak; gelijke afspraken voor meerdere kinderen samen.
  const regels = groepeer(items.filter((i) => i.datum === datum && i.soort !== "taak" && mijnItem(i)));

  return (
    <>
      {b.vakantie && <div className="uitleg">🏖 {b.vakantie.naam}</div>}

      <button className="kaart eten-kaart" onClick={() => openEten(datum)}>
        <span className="stil klein">🍽 Eten</span>
        <span className="titel">{b.maaltijd?.wat || <span className="stil">Nog niets gepland, tik om te kiezen</span>}</span>
        {b.maaltijd?.wat && (
          <span className="klein">
            {b.maaltijd.kok ? <Persoon lid={lid(b.maaltijd.kok)} /> : <Persoon />} {b.maaltijd.kok ? "kookt" : "wie kookt?"}
          </span>
        )}
      </button>

      <div className="kaart">
        <h3>Wie moet waarheen</h3>
        {regels.length === 0 && <p className="stil">Niets in de agenda.</p>}
        {regels.map((g) => (
          <div key={g.sleutel} style={{ marginTop: 6 }}>
            <ItemRegel item={g} klik={() => openItem(g.groep[0])} zonderRit={brengHaalNodig(g, staat)} />
            <RitRegel item={g} open={() => openRit(g)} openRegel={() => openItem(g.groep[0])} />
            {g.groep.some((i) => b.botsingen.has(i.sleutel)) && (
              <div className="label fout" style={{ margin: "-2px 0 6px" }}>
                {tegelijkTekst(
                  g.groep.flatMap((i) => b.botsingen.get(i.sleutel) ?? []).filter((x) => !g.groep.some((i) => i.sleutel === x.sleutel)),
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="kaart">
        <div className="kaart-kop">
          <h3>Taken</h3>
          <span className="stil klein">{b.taken.length || ""}</span>
        </div>
        {b.taken.length ? (
          <ul className="lijst">
            {b.taken.map((v) => (
              <TaakRegel key={`${v.taak.id}-${v.datum}`} v={v} open={openTaak} />
            ))}
          </ul>
        ) : (
          <p className="stil">Geen taken{routines.length ? " buiten de dagelijkse routines" : ""}.</p>
        )}
        {routines.length > 0 && (
          <details>
            <summary>Dagelijkse routines ({routines.length})</summary>
            <ul className="lijst">
              {routines.map((v) => (
                <TaakRegel key={`${v.taak.id}-${v.datum}`} v={v} open={openTaak} />
              ))}
            </ul>
          </details>
        )}
      </div>
    </>
  );
}

function WeekstartBlad({ sluit, naarTab }: { sluit: () => void; naarTab: (t: string) => void }) {
  const { staat, lid } = useGezin();
  const maandag = weekVoorWeekstart(vandaagDatum());
  const extern = useExtern(maandag, plusDagen(maandag, 6));
  const items = useMemo(() => alleItems(staat, extern.items, maandag, plusDagen(maandag, 6)), [staat, extern.items, maandag]);
  const w = weekstart(staat, items, maandag, vandaagDatum());
  const zonderKok = Array.from({ length: 7 }, (_, i) => plusDagen(maandag, i)).filter((d) => {
    const m = staat.maaltijden.find((x) => x.datum === d);
    return m?.wat && !m.kok;
  }).length;
  const { ouders, doe, bezig } = useGezin();
  useEffect(() => {
    try {
      localStorage.setItem("weekstart-gedaan", "1");
    } catch {}
  }, []);
  const [rit, zetRit] = useState<AgendaItem | null>(null);
  const [eten, zetEten] = useState<string | null>(null);
  const klaar =
    !zonderKok && !w.teDoen.some((v) => !v.taak.eigenaar) && !w.openRitten.length && !w.botsingen.length && !w.dagenZonderEten.length && !w.takenZonderEigenaar && !w.inbox;

  return (
    <Blad titel={`Week ${dag(maandag).weekNumber} doorlopen`} sluit={sluit}>
      <p className="stil klein">
        {kortLabel(maandag)} t/m {kortLabel(plusDagen(maandag, 6))}. Loop samen langs wat er nog open staat, dan weet iedereen waar hij aan
        toe is.
      </p>
      <AgendaLaden extern={extern} />

      {(w.vakanties.length > 0 || w.bijzondereDagen.length > 0 || w.verder.length > 0) && (
        <div className="kaart">
          <h3>Let op deze week</h3>
          <ul className="lijst">
            {w.vakanties.map((v) => (
              <li key={v.naam}>
                🏖 {v.naam} ({kortLabel(v.van)} t/m {kortLabel(v.tot)})
              </li>
            ))}
            {w.bijzondereDagen.map((i) => (
              <li key={i.sleutel}>
                📅 {kortLabel(i.datum)}: {i.titel} ({i.leden.map((l) => lid(l)?.naam).join(", ")}). Opvang of vervoer nodig?
              </li>
            ))}
            {w.verder.map((i) => (
              <li key={i.sleutel}>
                {i.soort === "extern" ? (
                  <button className="regel" onClick={() => zetRit(i)}>
                    🗓 {kortLabel(i.datum)} {i.begin}: {i.titel} ({voorNamen(i, staat.leden).join(", ")}){" "}
                    {nogOpen(i, staat) ? <span className="label let">wie regelt het?</span> : i.regelaar && i.regelaar !== GEEN ? `· ${rolNaam(i.regelaar, staat.leden)}` : ""}
                  </button>
                ) : (
                  <>
                    🗓 {kortLabel(i.datum)} {i.begin}: {i.titel} ({voorNamen(i, staat.leden).join(", ")}){" "}
                    {nogOpen(i, staat) ? <span className="label let">wie regelt het?</span> : i.regelaar && i.regelaar !== GEEN ? `· ${rolNaam(i.regelaar, staat.leden)}` : ""}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="kaart">
        <h3>Brengen en halen {w.openRitten.length ? <span className="label let">{w.openRitten.length} open</span> : "✓"}</h3>
        {w.ritten.length === 0 ? (
          <p className="stil klein">Geen afspraken deze week waarbij iemand moet brengen of halen.</p>
        ) : (
          <>
            <p className="stil klein">Tik op een regel om iets te veranderen, voor één keer of per kind.</p>
            {Array.from({ length: 7 }, (_, n) => plusDagen(maandag, n)).map((d, n) => {
              const regels = groepeer(w.ritten.filter((i) => i.datum === d));
              if (!regels.length) return null;
              return (
                <div key={d} style={{ marginTop: 10 }}>
                  <div className="veld-label" style={{ marginBottom: 2 }}>
                    {WEEKDAG_LANG[n]} {dag(d).day}
                  </div>
                  {regels.map((g) => (
                    <button key={g.sleutel} className="weekrit" onClick={() => zetRit(g)}>
                      <span className="streep" aria-hidden>
                        {g.leden.map((l) => (
                          <i key={l} style={{ background: lid(l)?.kleur ?? "var(--zonder)" }} />
                        ))}
                      </span>
                      <span className="tijd">{g.begin}</span>
                      <span className="hoofdtekst">
                        <span className="titel">{g.titel}</span>
                        <span className="stil klein"> · {voorNamen(g, staat.leden).join(", ")}</span>
                        <span className="rollen klein">
                          {ritRollen(g).includes("brengt") && <Rol waarde={g.brengt} voor="↗" />}
                          {ritRollen(g).includes("haalt") && (
                            <span>
                              <Rol waarde={g.haalt} voor="↙" />
                              <span className="stil"> {g.haalVan ? `${g.haalVan}–${g.eind}` : (g.eind ?? "")}</span>
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="stil" aria-hidden>
                        ›
                      </span>
                    </button>
                  ))}
                </div>
              );
            })}
          </>
        )}
      </div>

      <div className="kaart">
        <h3>Deze week af {w.teDoen.length ? <span className="label let">{w.teDoen.length}</span> : "✓"}</h3>
        {w.teDoen.length === 0 ? (
          <p className="stil klein">Geen losse taken of deadlines deze week, behalve de vaste routine.</p>
        ) : (
          <ul className="lijst">
            {w.teDoen.map((v) => (
              <li key={`${v.taak.id}-${v.origineel}`} style={{ display: "block" }}>
                <div className="titel">
                  <b>{v.taak.titel}</b>
                </div>
                <div className="meta rij" style={{ gap: 8 }}>
                  <span>
                    {v.datum < vandaagDatum() ? `was ${kortLabel(v.datum)}` : `${v.taak.herhaling.soort === "geen" && v.taak.inAgenda ? "uiterlijk " : ""}${kortLabel(v.datum)}`}
                  </span>
                  {v.taak.eigenaar && <Persoon lid={lid(v.taak.eigenaar)} />}
                </div>
                {!v.taak.eigenaar && (
                  <div className="rij" style={{ marginTop: 6 }}>
                    <span className="stil klein">Wie pakt het op?</span>
                    {ouders.map((o) => (
                      <button
                        key={o.id}
                        className="chip"
                        disabled={bezig}
                        onClick={() => doe({ type: "taak.overdragen", taakId: v.taak.id, naar: o.id, heelPakket: true })}
                      >
                        {o.naam}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {w.botsingen.length > 0 && (
        <div className="kaart">
          <h3>
            Tegelijk <span className="label fout">{w.botsingen.length}</span>
          </h3>
          {w.botsingen.map(({ a, b }) => (
            <div key={`${a.sleutel}|${b.sleutel}`} className="klein" style={{ marginTop: 6 }}>
              <b>{kortLabel(a.datum)}</b> {a.begin}–{a.eind} {a.titel} ({voorNamen(a, staat.leden).join(", ")}) valt samen met {b.begin}–{b.eind}{" "}
              {b.titel} ({voorNamen(b, staat.leden).join(", ")})
            </div>
          ))}
        </div>
      )}

      <div className="kaart">
        <h3>
          Eten{" "}
          {w.dagenZonderEten.length ? <span className="label let">{w.dagenZonderEten.length} dagen open</span> : null}{" "}
          {zonderKok ? <span className="label let">{zonderKok} zonder kok</span> : null}
          {!w.dagenZonderEten.length && !zonderKok ? "✓" : null}
        </h3>
        <div className="keuzes" style={{ marginTop: 6 }}>
          {Array.from({ length: 7 }, (_, i) => plusDagen(maandag, i)).map((d, i) => {
            const m = staat.maaltijden.find((x) => x.datum === d);
            const kok = m?.kok ? lid(m.kok) : undefined;
            return (
              <button
                key={d}
                className={`chip eten-chip ${m?.wat ? "" : "leeg"}`}
                onClick={() => zetEten(d)}
                title={kok ? `${kok.naam} kookt` : m?.wat ? "Nog niemand kookt" : "Nog geen eten"}
              >
                {kok && <i className="stip" style={{ background: kok.kleur }} aria-hidden />}
                {WEEKDAG_KORT[i]}: {m?.wat || "?"}
                {m?.wat && !kok && <span className="kok-open">· kok?</span>}
              </button>
            );
          })}
        </div>
        {(zonderKok > 0 || w.dagenZonderEten.length > 0) && (
          <p className="stil klein" style={{ marginTop: 6 }}>
            Het bolletje = wie kookt. Tik op een dag om het eten of de kok te kiezen.
          </p>
        )}
      </div>

      <div className="kaart">
        <h3>Verder</h3>
        <ul className="lijst">
          <li>
            <span className="hoofdtekst">
              {w.takenZonderEigenaar ? `${w.takenZonderEigenaar} taken hebben nog geen eigenaar` : "Alle taken hebben een eigenaar ✓"}
            </span>
            {w.takenZonderEigenaar > 0 && (
              <button className="knop klein" onClick={() => (sluit(), naarTab("lijsten"))}>
                Verdelen
              </button>
            )}
          </li>
          <li>
            <span className="hoofdtekst">{w.inbox ? `${w.inbox} dingen in de inbox` : "De inbox is leeg ✓"}</span>
            {w.inbox > 0 && (
              <button className="knop klein" onClick={() => (sluit(), naarTab("inbox"))}>
                Inbox
              </button>
            )}
          </li>
        </ul>
      </div>
      {klaar && <div className="uitleg">Alles staat klaar voor de week. 🎉</div>}

      {rit && <ExternBlad item={rit} sluit={() => zetRit(null)} />}
      {eten && <MaaltijdBlad datum={eten} sluit={() => zetEten(null)} />}
    </Blad>
  );
}

export function Bord({ naarTab, bewerkAfspraak, nieuweAfspraak }: { naarTab: (t: string) => void; bewerkAfspraak: (id: string, origineel?: string) => void; nieuweAfspraak: (datum: string) => void }) {
  const { staat, ikLid } = useGezin();
  const vandaag = vandaagDatum();
  const [stand, zetStand] = useState<"dag" | "week" | "lijst">("dag");
  const [datum, zetDatum] = useState(vandaag);
  const [maandag, zetMaandag] = useState(maandagVan(vandaag));
  const [rit, zetRit] = useState<AgendaItem | null>(null);
  const [eten, zetEten] = useState<string | null>(null);
  const [voorval, zetVoorval] = useState<Voorval | null>(null);
  const [bewerk, zetBewerk] = useState<Taak | null>(null);
  const [weekstartOpen, zetWeekstart] = useState(false);
  const { ik } = useGezin();
  const [alleenIk, zetAlleenIk] = useState(false);
  useEffect(() => {
    try {
      zetAlleenIk(localStorage.getItem("bord-alleen-ik") === "1");
    } catch {}
  }, []);
  const kiesAlleenIk = (x: boolean) => {
    zetAlleenIk(x);
    try {
      localStorage.setItem("bord-alleen-ik", x ? "1" : "0");
    } catch {}
  };

  useEffect(() => {
    // Op een groot scherm (tablet, laptop) begint het bord met de hele week.
    if (window.matchMedia("(min-width: 900px)").matches) zetStand("week");
  }, []);
  useEffect(() => zetMaandag(maandagVan(datum)), [datum]);

  const zondag = plusDagen(maandag, 6);
  const extern = useExtern(maandag, zondag);
  const items = useMemo(() => alleItems(staat, extern.items, maandag, zondag), [staat, extern.items, maandag, zondag]);
  const weekdag = dag(vandaag).weekday;

  const openItem = (i: AgendaItem) => {
    if (i.soort === "afspraak") bewerkAfspraak(i.refId, i.origineel);
    else if (i.soort === "extern" || brengHaalNodig(i, staat)) zetRit(i);
  };

  return (
    <>
      <div className="kop">
        <div>
          <h1>Hoi {ikLid?.naam}</h1>
          <div className="sub">
            {langLabel(vandaag)}
            {vakantieOp(staat.regio, vandaag) ? ` · ${vakantieOp(staat.regio, vandaag)!.naam}` : ""}
          </div>
        </div>
        <button className={`knop klein ${weekdag >= 5 ? "hoofd" : ""}`} onClick={() => zetWeekstart(true)}>
          Week doorlopen
        </button>
      </div>

      <AanDeSlag naarTab={naarTab} weekstart={() => zetWeekstart(true)} />

      <div className="rij tussen" style={{ marginBottom: 12 }}>
        <Keuzes
          label="Weergave"
          waarde={stand}
          kies={zetStand}
          opties={[
            { waarde: "dag", label: "Dag" },
            { waarde: "week", label: "Week" },
            { waarde: "lijst", label: "Agenda" },
          ]}
        />
      </div>

      <AgendaLaden extern={extern} />
      {extern.fouten.map((f) => (
        <div className="waarschuwing" key={f.agenda}>
          De agenda &quot;{f.agenda}&quot; kon niet worden geladen: {f.fout}.{extern.uitOpslag ? " Je ziet de laatst opgehaalde versie." : ""}
        </div>
      ))}

      {stand === "dag" && (
        <>
          <div className="dagkiezer" role="tablist" aria-label="Dag">
            {Array.from({ length: 7 }, (_, i) => plusDagen(maandag, i)).map((d, i) => (
              <button
                key={d}
                role="tab"
                aria-selected={d === datum}
                className={`${d === datum ? "aan" : ""} ${d === vandaag ? "nu" : ""}`}
                onClick={() => zetDatum(d)}
              >
                <span>{WEEKDAG_KORT[i]}</span>
                <b>{dag(d).day}</b>
              </button>
            ))}
          </div>
          <div className="rij tussen" style={{ margin: "6px 0 12px" }}>
            <button className="knop klein stil" onClick={() => zetDatum(plusDagen(datum, -7))}>
              ‹ vorige week
            </button>
            <b>{datum === vandaag ? "Vandaag" : WEEKDAG_LANG[dag(datum).weekday - 1]}</b>
            <button className="knop klein stil" onClick={() => zetDatum(plusDagen(datum, 7))}>
              volgende week ›
            </button>
          </div>
          <div style={{ marginBottom: 10 }}>
            <Keuzes
              label="Wat laten zien"
              waarde={alleenIk}
              kies={kiesAlleenIk}
              opties={[
                { waarde: false, label: "Hele gezin" },
                { waarde: true, label: "Mijn dag" },
              ]}
            />
          </div>
          <DagWeergave
            datum={datum}
            items={items}
            openItem={openItem}
            openRit={zetRit}
            openEten={zetEten}
            openTaak={zetVoorval}
            alleenVan={alleenIk ? ik : null}
          />
          <button className="knop vol" onClick={() => nieuweAfspraak(datum)}>
            + Afspraak op {kortLabel(datum)}
          </button>
        </>
      )}

      {stand === "week" && (
        <>
          <div className="rij tussen" style={{ marginBottom: 10 }}>
            <b>
              Week {dag(maandag).weekNumber} · {kortLabel(maandag)} t/m {kortLabel(zondag)}
            </b>
            <div className="rij">
              <button className="knop klein" onClick={() => zetDatum(plusDagen(datum, -7))} aria-label="Vorige week">
                ‹
              </button>
              {maandag !== maandagVan(vandaag) && (
                <button className="knop klein" onClick={() => zetDatum(vandaag)}>
                  Nu
                </button>
              )}
              <button className="knop klein" onClick={() => zetDatum(plusDagen(datum, 7))} aria-label="Volgende week">
                ›
              </button>
            </div>
          </div>
          <BordRaster
            staat={staat}
            items={items}
            maandag={maandag}
            vandaag={vandaag}
            klikItem={openItem}
            klikEten={zetEten}
            klikTaak={zetVoorval}
          />
          <p className="stil klein">↗ brengt · ↙ haalt. Dagelijkse routines staan bij Lijsten → Taken.</p>
        </>
      )}

      {stand === "lijst" && <Agenda naarTab={naarTab} nieuweAfspraak={nieuweAfspraak} bewerkAfspraak={bewerkAfspraak} openExtern={zetRit} kop={false} />}

      {rit && <ExternBlad item={rit} sluit={() => zetRit(null)} />}
      {eten && <MaaltijdBlad datum={eten} sluit={() => zetEten(null)} />}
      {voorval && (
        <VoorvalBlad
          v={voorval}
          sluit={() => zetVoorval(null)}
          bewerk={(t) => {
            zetVoorval(null);
            zetBewerk(t);
          }}
        />
      )}
      {bewerk && <TaakFormulier taak={bewerk} sluit={() => zetBewerk(null)} />}
      {weekstartOpen && <WeekstartBlad sluit={() => zetWeekstart(false)} naarTab={naarTab} />}
    </>
  );
}

