import { z } from "zod";

/** Datum als JJJJ-MM-DD (in de tijdzone van het gezin). */
export const Datum = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum moet JJJJ-MM-DD zijn");
/** Kloktijd als UU:MM. */
export const Klok = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Tijd moet UU:MM zijn");
export const Id = z.string().min(1).max(64);

export const KLEUREN = ["#2563eb", "#db2777", "#16a34a", "#ea580c", "#7c3aed", "#0891b2", "#ca8a04", "#64748b"];

export const LidSchema = z.object({
  id: Id,
  naam: z.string().trim().min(1).max(40),
  rol: z.enum(["ouder", "kind"]),
  kleur: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  geboortejaar: z.number().int().min(1900).max(2100).optional(),
  /** Groep op school, zoals "4" of "1/2", zodat "groep 4" in een schoolbrief bij dit kind komt. */
  groep: z.string().trim().max(10).optional(),
  /** Letter(s) in de agenda, zoals "S" in "S judo". Leeg = de eerste letter van de naam. */
  code: z
    .string()
    .trim()
    .max(3)
    .regex(/^[A-ZÀ-Ý]*$/, "Gebruik hoofdletters")
    .optional(),
});
export type Lid = z.infer<typeof LidSchema>;

export const CATEGORIEEN = {
  huishouden: "Huishouden",
  eten: "Eten en boodschappen",
  kinderen: "Kinderen en zorg",
  school: "School en opvang",
  gezondheid: "Gezondheid",
  financien: "Geld en administratie",
  sociaal: "Familie en sociaal",
  onderhoud: "Huis, auto en tuin",
  overig: "Overig",
} as const;
export type Categorie = keyof typeof CATEGORIEEN;
export const CategorieSchema = z.enum(Object.keys(CATEGORIEEN) as [Categorie, ...Categorie[]]);

export const HerhalingSchema = z.object({
  /** "doorlopend": een verantwoordelijkheid zonder vaste momenten (interval = ongeveer zo vaak per week). */
  soort: z.enum(["geen", "dagelijks", "wekelijks", "maandelijks", "jaarlijks", "doorlopend"]),
  /** Elke N dagen, weken, maanden of jaren. Bij doorlopend: ongeveer N keer per week. */
  interval: z.number().int().min(1).max(52).default(1),
  /** Bij wekelijks: ISO-weekdagen (1 = maandag ... 7 = zondag). Leeg = de weekdag van de startdatum. */
  dagen: z.array(z.number().int().min(1).max(7)).max(7).default([]),
  /** Laatste datum (inclusief), optioneel. */
  tot: Datum.optional(),
});
export type Herhaling = z.infer<typeof HerhalingSchema>;
export const GEEN_HERHALING: Herhaling = { soort: "geen", interval: 1, dagen: [] };

/**
 * Denkwerk: hoeveel er in je hoofd zit om een taak goed te laten gaan
 * (eraan denken, plannen, afstemmen, controleren), los van de tijd die het uitvoeren kost.
 */
export const DENKWERK = {
  1: { naam: "Licht", uitleg: "Gaat bijna vanzelf, weinig om aan te denken" },
  2: { naam: "Gemiddeld", uitleg: "Je moet het op tijd voorzien of iets afstemmen" },
  3: { naam: "Zwaar", uitleg: "Vooruitdenken, keuzes maken, afstemmen met anderen en bewaken" },
} as const;
export const DenkwerkSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

/**
 * Soort onzichtbaar werk. Denkwerk: bedenken, plannen, onthouden, bewaken.
 * Emotioneel werk: aandacht en zorg, merken hoe het met iemand gaat, troosten, contact onderhouden.
 */
export const WERKSOORTEN = {
  denkwerk: "Denkwerk",
  emotioneel: "Emotioneel werk",
} as const;
export const WerksoortSchema = z.enum(["denkwerk", "emotioneel"]);
export type Werksoort = z.infer<typeof WerksoortSchema>;
export type Denkwerk = z.infer<typeof DenkwerkSchema>;

export const TaakSchema = z.object({
  id: Id,
  titel: z.string().trim().min(1).max(120),
  categorie: CategorieSchema,
  notitie: z.string().max(2000).default(""),
  /** Eerste keer dat de taak moet gebeuren. */
  start: Datum,
  /** Optioneel tijdstip; dan staat de taak als afspraak in de agenda-feed. */
  tijd: Klok.optional(),
  herhaling: HerhalingSchema,
  /** Geschatte tijd om de taak uit te voeren, in minuten. */
  duurMin: z.number().int().min(0).max(24 * 60),
  denkwerk: DenkwerkSchema,
  /** Is het onzichtbare deel vooral denkwerk of emotioneel werk? */
  werksoort: WerksoortSchema.default("denkwerk"),
  /** Wie houdt het in het hoofd: eraan denken, plannen, bewaken. null = nog niet verdeeld. */
  eigenaar: Id.nullable(),
  /** Wie voert het meestal uit. null = de eigenaar. */
  uitvoerder: Id.nullable().default(null),
  /** Voor welke gezinsleden de taak is (bijvoorbeeld een kind). */
  voor: z.array(Id).default([]),
  /** Ook tonen in de agenda-feed (Google/Apple). */
  inAgenda: z.boolean().default(false),
  aangemaaktDoor: Id,
  aangemaaktOp: z.string(),
  gearchiveerd: z.boolean().default(false),
});
export type Taak = z.infer<typeof TaakSchema>;

export const VoltooiingSchema = z.object({
  id: Id,
  taakId: Id,
  /** De datum van het voorval (niet per se de dag waarop het gedaan is). */
  datum: Datum,
  status: z.enum(["gedaan", "overgeslagen"]),
  gedaanDoor: Id.nullable(),
  /** Momentopname: wie op dat moment eigenaar was, en hoe zwaar en lang de taak was. */
  eigenaar: Id.nullable(),
  denkwerk: DenkwerkSchema,
  duurMin: z.number().int().min(0).max(24 * 60),
  op: z.string(),
});
export type Voltooiing = z.infer<typeof VoltooiingSchema>;

/** De velden van een afspraak die per keer kunnen afwijken. */
export const AfspraakVeldenSchema = z.object({
  titel: z.string().trim().min(1).max(120),
  heleDag: z.boolean(),
  begin: Klok.optional(),
  eind: Klok.optional(),
  leden: z.array(Id).min(1),
  regelaar: Id.nullable(),
  brengt: Id.nullable(),
  haalt: Id.nullable(),
  haalVan: Klok.optional(),
  anderen: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  locatie: z.string().max(200),
  notitie: z.string().max(2000),
});
export type AfspraakVelden = z.infer<typeof AfspraakVeldenSchema>;

/** Eén keer van een herhalende afspraak die anders is: verzet, aangepast of vervallen. */
export const AfwijkingSchema = z.object({
  /** De oorspronkelijke dag van deze keer. */
  datum: Datum,
  /** Deze keer vervalt. */
  vervalt: z.boolean().default(false),
  /** Verzet naar een andere dag. */
  naar: Datum.optional(),
  /** Hoe deze keer eruitziet (alle velden, zodat latere wijzigingen aan de reeks deze keer niet raken). */
  velden: AfspraakVeldenSchema.optional(),
});
export type Afwijking = z.infer<typeof AfwijkingSchema>;

export const AfspraakSchema = z.object({
  id: Id,
  titel: z.string().trim().min(1).max(120),
  datum: Datum,
  heleDag: z.boolean().default(false),
  begin: Klok.optional(),
  eind: Klok.optional(),
  /** Voor wie de afspraak is. */
  leden: z.array(Id).min(1),
  /** Welke ouder het regelt (eraan denken, afstemmen; zonder brengen/halen ook: erbij zijn). */
  regelaar: Id.nullable().default(null),
  /** Wie brengt en wie haalt (een ouder, of bijvoorbeeld opa of oma buiten de app: null). */
  brengt: Id.nullable().default(null),
  haalt: Id.nullable().default(null),
  /** Ophalen kan vanaf deze tijd tot het einde (bijvoorbeeld BSO: tussen 15:00 en 17:30). */
  haalVan: Klok.optional(),
  /** Bij een rit: wie er van buiten het gezin meegaat ("Veerle"). */
  anderen: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  /** School (of opvang): vervalt in schoolvakanties en op studiedagen. */
  school: z.boolean().default(false),
  locatie: z.string().max(200).default(""),
  notitie: z.string().max(2000).default(""),
  herhaling: HerhalingSchema,
  /** Keren die afwijken van de reeks. */
  afwijkingen: z.array(AfwijkingSchema).default([]),
  aangemaaktDoor: Id,
  aangemaaktOp: z.string(),
});
export type Afspraak = z.infer<typeof AfspraakSchema>;

/** Een agenda van buiten (Google of Apple) die de app inleest via een iCal-adres. */
export const ExterneAgendaSchema = z.object({
  id: Id,
  naam: z.string().trim().min(1).max(60),
  url: z.string().url().max(2000),
  /** Van wie de agenda is; null = het hele gezin (namen en letters in de titel worden herkend). */
  lid: Id.nullable(),
  /** Alleen "Bezet" tonen, zonder titels. */
  alleenBezet: z.boolean().default(false),
});
export type ExterneAgenda = z.infer<typeof ExterneAgendaSchema>;

/** Iets wat iemand opmerkt en vastlegt ("de winterjassen zijn te klein"). Telt als denkwerk. */
export const OpgemerktSchema = z.object({
  id: Id,
  tekst: z.string().trim().min(1).max(500),
  door: Id,
  op: z.string(),
  afgehandeld: z.boolean().default(false),
  taakId: Id.optional(),
  /** Hoe het binnenkwam: zelf getypt, geplakt bericht, screenshot of gedeeld vanaf de telefoon. */
  bron: z.enum(["zelf", "plakken", "foto", "delen"]).default("zelf"),
});
export type Opgemerkt = z.infer<typeof OpgemerktSchema>;

/** Hoe groot iemand zijn eigen aandeel inschat (0 tot 100), vóór het gesprek. */
export const InschattingSchema = z.object({
  door: Id,
  ronde: z.number().int().min(1),
  denkwerk: z.number().int().min(0).max(100),
  uitvoeren: z.number().int().min(0).max(100),
  emotioneel: z.number().int().min(0).max(100).optional(),
  op: z.string(),
});
export type Inschatting = z.infer<typeof InschattingSchema>;

/** Een gesprek over de verdeling, met de afspraken die jullie maakten. */
export const GesprekSchema = z.object({
  id: Id,
  ronde: z.number().int().min(1),
  datum: Datum,
  afspraken: z.string().max(4000),
  op: z.string(),
});
export type Gesprek = z.infer<typeof GesprekSchema>;

/** Wie het volgens een ouder in het hoofd heeft, per taak (kaartjesronde). */
export const ANTWOORDEN = { ik: "Ik", ander: "De ander", samen: "Samen", weetniet: "Weet niet", nvt: "Niet relevant" } as const;
export const PerceptieSchema = z.object({
  door: Id,
  ronde: z.number().int().min(1),
  taakId: Id,
  antwoord: z.enum(["ik", "ander", "samen", "weetniet", "nvt"]),
});
export type Perceptie = z.infer<typeof PerceptieSchema>;
export type Antwoord = Perceptie["antwoord"];

/** Wie brengt en haalt bij een afspraak uit een gekoppelde agenda (die zelf niet te wijzigen is). */
export const ExternRegelingSchema = z.object({
  /** agenda-id|uid|datum */
  sleutel: z.string().max(600),
  datum: Datum,
  titel: z.string().max(200),
  leden: z.array(Id).default([]),
  brengt: Id.nullable().default(null),
  haalt: Id.nullable().default(null),
  /** Wie het regelt of erheen gaat (een ouder, `SAMEN` of `GEEN`), bij een afspraak zonder brengen en halen. */
  regelaar: Id.nullable().default(null),
  /** De `vasteSleutel` van de afspraak, om losse keren op te ruimen als er een vaste regeling komt. */
  vast: z.string().max(600).optional(),
});
export type ExternRegeling = z.infer<typeof ExternRegelingSchema>;

/**
 * Een vaste regeling voor een afspraak uit een gekoppelde agenda: "bij Judo van Stijn brengt en haalt Lau altijd".
 * Geldt voor elke keer met dezelfde titel en dezelfde kinderen (`vasteSleutel`), tenzij er voor één keer iets anders is gekozen.
 */
export const VasteRegelingSchema = z.object({
  sleutel: z.string().max(600),
  titel: z.string().max(200),
  /** Vanaf welke dag hij geldt (eerdere keren blijven zoals ze waren). */
  vanaf: Datum.optional(),
  /** Alleen op deze weekdag (1 = maandag … 7 = zondag); zonder: elke dag. Een regeling voor de weekdag gaat voor. */
  weekdag: z.number().int().min(1).max(7).optional(),
  brengt: Id.nullable().default(null),
  haalt: Id.nullable().default(null),
  regelaar: Id.nullable().default(null),
});
export type VasteRegeling = z.infer<typeof VasteRegelingSchema>;

/** Het avondeten van één dag. */
export const MaaltijdSchema = z.object({
  datum: Datum,
  wat: z.string().trim().max(120),
  kok: Id.nullable().default(null),
  ingredienten: z.array(z.string().trim().min(1).max(80)).max(40).default([]),
});
export type Maaltijd = z.infer<typeof MaaltijdSchema>;

export const BoodschapSchema = z.object({
  id: Id,
  naam: z.string().trim().min(1).max(80),
  afdeling: z.string().max(40),
  gekocht: z.boolean().default(false),
  door: Id,
  op: z.string(),
  /** Voor welke maaltijd (datum), als hij van het menu komt. */
  voor: Datum.optional(),
});
export type Boodschap = z.infer<typeof BoodschapSchema>;

export const MeldingInstellingSchema = z.object({
  lid: Id,
  briefing: z.boolean().default(true),
  briefingTijd: Klok.default("07:00"),
  /** Zoveel minuten voor een afspraak (die je regelt, brengt of haalt) een herinnering. null = uit. */
  herinneringMin: z.number().int().min(5).max(24 * 60).nullable().default(30),
  /** 's Avonds een herinnering voor eigen taken die vandaag nog openstaan. */
  takenAvond: z.boolean().default(true),
  takenAvondTijd: Klok.default("19:30"),
  /** Een melding als de ander iets afvinkt. */
  afgevinkt: z.boolean().default(false),
});
export type MeldingInstelling = z.infer<typeof MeldingInstellingSchema>;

/** Eén keer van een herhalende taak naar een andere dag. */
export const VerzettingSchema = z.object({
  taakId: Id,
  /** De oorspronkelijke dag (daarop blijft het afvinken staan). */
  origineel: Datum,
  naar: Datum,
});
export type Verzetting = z.infer<typeof VerzettingSchema>;

/** Wie één bepaalde keer van een taak uitvoert (na een verzoek "kun jij dit deze keer doen?"). */
export const ToewijzingSchema = z.object({
  taakId: Id,
  origineel: Datum,
  lid: Id,
});
export type Toewijzing = z.infer<typeof ToewijzingSchema>;

/** Een vraag aan de andere ouder: "Kun jij Stijn halen?", "Kun jij dit deze keer doen?" */
export const VerzoekSchema = z.object({
  id: Id,
  van: Id,
  aan: Id,
  soort: z.enum(["brengen", "halen", "taak"]),
  titel: z.string().max(200),
  datum: Datum,
  tijd: Klok.optional(),
  /** Bij brengen/halen: de afspraak in de app (afspraakId) of uit een gekoppelde agenda (regelSleutel). */
  afspraakId: Id.optional(),
  regelSleutel: z.string().max(600).optional(),
  leden: z.array(Id).default([]),
  /** Bij een taak: welke taak en welke keer, en of het voortaan is (de hele taak overnemen). */
  taakId: Id.optional(),
  origineel: Datum.optional(),
  voortaan: z.boolean().default(false),
  bericht: z.string().max(300).default(""),
  status: z.enum(["open", "ja", "nee", "ingetrokken"]),
  op: z.string(),
  antwoordOp: z.string().optional(),
});
export type Verzoek = z.infer<typeof VerzoekSchema>;

export const REGIOS = { noord: "Noord", midden: "Midden", zuid: "Zuid" } as const;
export type Regio = keyof typeof REGIOS;

export const StaatSchema = z.object({
  versie: z.number().int().min(0),
  gezinsnaam: z.string().max(60).default(""),
  leden: z.array(LidSchema).default([]),
  taken: z.array(TaakSchema).default([]),
  voltooiingen: z.array(VoltooiingSchema).default([]),
  afspraken: z.array(AfspraakSchema).default([]),
  agendas: z.array(ExterneAgendaSchema).default([]),
  opgemerkt: z.array(OpgemerktSchema).default([]),
  inschattingen: z.array(InschattingSchema).default([]),
  gesprekken: z.array(GesprekSchema).default([]),
  /** Huidige ronde van inschattingen; na een gesprek begint een nieuwe ronde. */
  ronde: z.number().int().min(1).default(1),
  /** Geheim stukje van de adressen van de agenda-feeds. */
  feedSleutel: z.string().default(""),
  /** Geheim stukje van het adres van de keukenstand. */
  keukenSleutel: z.string().default(""),
  /** Geheime code om vanaf de telefoon iets naar de inbox te sturen (Opdracht op de iPhone). */
  inboxSleutel: z.string().default(""),
  percepties: z.array(PerceptieSchema).default([]),
  externRegelingen: z.array(ExternRegelingSchema).default([]),
  vasteRegelingen: z.array(VasteRegelingSchema).default([]),
  maaltijden: z.array(MaaltijdSchema).default([]),
  boodschappen: z.array(BoodschapSchema).default([]),
  meldingen: z.array(MeldingInstellingSchema).default([]),
  verzettingen: z.array(VerzettingSchema).default([]),
  toewijzingen: z.array(ToewijzingSchema).default([]),
  verzoeken: z.array(VerzoekSchema).default([]),
  /** Titels van afspraken uit gekoppelde agenda's die de app niet toont (zoals "BSO"); hoofdletters tellen niet. */
  verborgen: z.array(z.string().max(200)).max(200).default([]),
  /** Kinderen van buiten het gezin die vaak meerijden ("Veerle"): herkend in ritten uit de agenda. */
  bekenden: z.array(z.string().trim().min(1).max(40)).max(50).default([]),
  /** Regio voor de schoolvakanties; null = niet tonen. */
  regio: z.enum(["noord", "midden", "zuid"]).nullable().default(null),
});
export type Staat = z.infer<typeof StaatSchema>;

export function legeStaat(): Staat {
  return StaatSchema.parse({ versie: 0 });
}
