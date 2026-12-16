// Chantier C : logique pure de la revue de la semaine (testable sans JSX).
export type MessageRevue = { canal: "linkedin" | "email"; stepId: number | null; texte: string; aRevoir: boolean };
export type LigneRevue = {
  id: number; nom: string | null; titre: string | null; profilUrl: string | null;
  reseau: string; compte: string; reaction: string; postExtrait: string | null; postForme: string | null;
  raison: string | null; campagneId: number | null; leadId: number; messages: MessageRevue[]; dejaValide: boolean;
};
type T = (k: string, o?: Record<string, unknown>) => string;

/** Personne n'est cochée au départ : c'est l'utilisatrice qui choisit. Une personne déjà validée ailleurs l'est. */
export function etatInitial(lignes: LigneRevue[]): Set<number> {
  return new Set(lignes.filter((l) => l.dejaValide).map((l) => l.id));
}

export function basculer(coches: Set<number>, id: number): Set<number> {
  const s = new Set(coches);
  if (s.has(id)) s.delete(id); else s.add(id);
  return s;
}

export function libelleOrigine(l: Pick<LigneRevue, "reaction" | "compte">, t: T): string {
  return t(`engagement.origine.${l.reaction}.${l.compte}`);
}

export function libelleBouton(n: number, t: T): string {
  return n === 0 ? t("engagement.ecarterTout") : t("engagement.valider", { n });
}

export type BilanRevue = { retenus: number; ecartes: number; aRelire: number; campagnes: { id: number; nom: string }[] };

/** Ce que la validation a fait, sans promettre d'envoi : retenir quelqu'un ne lui écrit pas. */
export function phrasesDuBilan(b: BilanRevue, t: T): string[] {
  const comptes = [
    b.retenus > 0 && t("engagement.retenues", { count: b.retenus }),
    b.ecartes > 0 && t("engagement.ecartees", { count: b.ecartes }),
  ].filter(Boolean).join(", ");
  const phrases = comptes ? [`${comptes}.`] : [];
  if (b.retenus > 0) phrases.push(t("engagement.resteALancer"));
  if (b.aRelire > 0) phrases.push(t("engagement.aRelire", { n: b.aRelire }));
  return phrases.length ? phrases : [t("engagement.rienAFaire")];
}

/** Les personnes que ce clic retiendra : les coches, hors celles déjà validées ailleurs. */
export function nouvellesCoches(coches: Set<number>, lignes: LigneRevue[]): number {
  return lignes.filter((l) => coches.has(l.id) && !l.dejaValide).length;
}

/** Les enregistrements de messages en cours : valider attend qu'ils soient tous arrivés. */
export class RegistreSauvegardes {
  private enCours = new Set<Promise<unknown>>();
  ajouter(p: Promise<unknown>): void {
    const suivi = p.catch(() => {}).finally(() => this.enCours.delete(suivi));
    this.enCours.add(suivi);
  }
  async attendre(): Promise<void> {
    await Promise.all([...this.enCours]);
  }
}
