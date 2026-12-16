// Un seul passage effectif, y compris entre deux serveurs.
//
// Le 14 déc. 2026, deux reprises de fin de journée ont tourné à 13 secondes d'écart : la première
// a reprogrammé un Reel au vendredi, la seconde lui a retiré sa date. Les gardes existantes
// (`isAutoplannerRunning`, `faites`) vivent dans la mémoire d'UN processus : pendant un déploiement
// l'ancien et le nouveau serveur tournent ensemble, et chaque redémarrage du soir relançait tout.
//
// La réservation est une ligne de `etat_taches_fond` (nom = le passage et l'utilisatrice), prise
// par un seul INSERT … ON CONFLICT DO UPDATE … WHERE : Postgres n'en laisse passer qu'un. Un
// passage tué (déploiement) ne bloque rien : au bout du bail, un autre serveur peut reprendre.
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "../db";
import { etatTachesFond } from "@shared/schema";

export const BAIL_MS = 15 * 60_000;

export type Refus = "deja_fait" | "en_cours";
export interface DepsPassage {
  /** Null : réservé. Sinon pourquoi il ne l'est pas. */
  reserver(nom: string, moment: Date | null, maintenant: Date, bailMs: number): Promise<Refus | null>;
  reussir(nom: string, maintenant: Date): Promise<void>;
  echouer(nom: string, maintenant: Date, e: unknown): Promise<void>;
}

/**
 * Quand une réservation existante peut être reprise : le passage de ce moment n'a pas déjà réussi,
 * et aucun n'est en cours (terminé, en erreur, ou tué : bail écoulé).
 */
export function conditionReprise(moment: Date | null, maintenant: Date, bailMs: number) {
  const t = etatTachesFond;
  const pasDejaFait = moment ? or(isNull(t.dernierSucces), lt(t.dernierSucces, moment)) : undefined;
  const pasEnCours = or(
    isNull(t.dernierDebut),
    lt(t.dernierDebut, new Date(maintenant.getTime() - bailMs)),
    sql`${t.dernierSucces} >= ${t.dernierDebut}`,
    sql`${t.derniereErreurAt} >= ${t.dernierDebut}`,
  );
  return and(pasDejaFait, pasEnCours);
}

export const depsPassage: DepsPassage = {
  async reserver(nom, moment, maintenant, bailMs) {
    const [prise] = await db.insert(etatTachesFond).values({ nom, dernierDebut: maintenant })
      .onConflictDoUpdate({
        target: etatTachesFond.nom, set: { dernierDebut: maintenant },
        setWhere: conditionReprise(moment, maintenant, bailMs),
      })
      .returning({ nom: etatTachesFond.nom });
    if (prise) return null;
    const [l] = await db.select({ succes: etatTachesFond.dernierSucces }).from(etatTachesFond).where(eq(etatTachesFond.nom, nom));
    return moment && l?.succes && l.succes >= moment ? "deja_fait" : "en_cours";
  },
  async reussir(nom, maintenant) {
    await db.update(etatTachesFond).set({ dernierSucces: maintenant }).where(eq(etatTachesFond.nom, nom));
  },
  async echouer(nom, maintenant, e) {
    await db.update(etatTachesFond).set({ derniereErreur: String((e as any)?.message ?? e).slice(0, 500), derniereErreurAt: maintenant })
      .where(eq(etatTachesFond.nom, nom));
  },
};

// Sous vitest, pas de base (même règle que etat-taches-fond.ts) : le passage a toujours lieu.
const sansBase: DepsPassage = { reserver: async () => null, reussir: async () => {}, echouer: async () => {} };
const depsParDefaut = () => (process.env.VITEST ? sansBase : depsPassage);

interface OptionsPassage { bailMs?: number; deps?: DepsPassage; horloge?: () => Date }
export type PassageOuvert =
  | { refus: Refus }
  | { refus: null; reussir(): Promise<void>; echouer(e: unknown): Promise<void> };

/**
 * Réserve le passage. `moment` : l'instant où il était prévu (un succès depuis cet instant suffit) ;
 * null : seulement « pas deux à la fois ». Noter l'issue ne fait jamais échouer l'appelant.
 */
export async function ouvrirPassage(nom: string, moment: Date | null, o: OptionsPassage = {}): Promise<PassageOuvert> {
  const deps = o.deps ?? depsParDefaut();
  const horloge = o.horloge ?? (() => new Date());
  const refus = await deps.reserver(nom, moment, horloge(), o.bailMs ?? BAIL_MS);
  if (refus) return { refus };
  const sansLever = (p: Promise<void>) => p.catch((x: any) => console.error(`[passage] ${nom} : issue non notée :`, x?.message ?? x));
  return {
    refus: null,
    reussir: () => sansLever(deps.reussir(nom, horloge())),
    echouer: (e) => sansLever(deps.echouer(nom, horloge(), e)),
  };
}

export type ResultatPassage<T> = { etat: "fait"; valeur: T } | { etat: Refus };

/** Exécute `fn` dans un passage réservé ; son erreur est notée puis relancée. */
export async function passageUnique<T>(nom: string, moment: Date | null, fn: () => Promise<T>, o: OptionsPassage = {}): Promise<ResultatPassage<T>> {
  const p = await ouvrirPassage(nom, moment, o);
  if (p.refus) return { etat: p.refus };
  try {
    const valeur = await fn();
    await p.reussir();
    return { etat: "fait", valeur };
  } catch (e) {
    await p.echouer(e);
    throw e;
  }
}

/** Le dernier instant où il était `heureUtc` h (UTC), au plus tard `maintenant`. */
export function dernierMoment(heureUtc: number, maintenant: Date): Date {
  const d = new Date(maintenant);
  d.setUTCHours(heureUtc, 0, 0, 0);
  if (d > maintenant) d.setUTCDate(d.getUTCDate() - 1);
  return d;
}
