// Historique du companion : on signale à l'agent les actions que l'utilisatrice a annulées
// depuis (sinon il croit qu'une tâche annulée existe encore). Le client n'envoie que du texte :
// on retrouve les messages sauvegardés par leur contenu, puis UNE requête pour tous les ids.
export interface Tour { role: "user" | "assistant"; content: string }
interface Sauvegarde { role: string; content: string; actions?: unknown }

export interface SourcesHistorique {
  sauvegardes: (userId: string) => Promise<Sauvegarde[]>;
  annulees: (userId: string, ids: number[]) => Promise<{ id: number; resume: string }[]>;
}

function idsDesActions(actions: unknown): number[] {
  const faites = (actions as any)?.faites;
  if (!Array.isArray(faites)) return [];
  return faites.map((f: any) => f?.actionId).filter((n: unknown): n is number => Number.isInteger(n));
}

export async function annoterHistorique(userId: string, historique: Tour[], src: SourcesHistorique): Promise<Tour[]> {
  if (!historique.some((t) => t.role === "assistant")) return historique;
  const sauvegardes = (await src.sauvegardes(userId)).filter((m) => m.role === "assistant" && idsDesActions(m.actions).length > 0);
  if (sauvegardes.length === 0) return historique;

  // Chaque tour assistant du client prend la sauvegarde la plus récente de même contenu non encore utilisée.
  const restantes = [...sauvegardes];
  const idsParTour = new Map<number, number[]>();
  for (let i = historique.length - 1; i >= 0; i--) {
    if (historique[i].role !== "assistant") continue;
    const k = restantes.map((m) => m.content.trim()).lastIndexOf(historique[i].content.trim());
    if (k >= 0) idsParTour.set(i, idsDesActions(restantes.splice(k, 1)[0].actions));
  }
  const tous = Array.from(new Set(Array.from(idsParTour.values()).flat()));
  if (tous.length === 0) return historique;
  const annulees = new Map((await src.annulees(userId, tous)).map((a) => [a.id, a.resume]));
  if (annulees.size === 0) return historique;

  return historique.map((t, i) => {
    const notes = (idsParTour.get(i) ?? []).filter((id) => annulees.has(id))
      .map((id) => noteAnnulation(annulees.get(id)!));
    return notes.length ? { ...t, content: `${t.content}\n${notes.join("\n")}` } : t;
  });
}

export const noteAnnulation = (resume: string) => `(Annulé ensuite par l'utilisatrice : ${resume})`;

// Pour des messages sauvegardés : ids d'actions annulées -> notes, par position. Une seule requête.
export async function notesPourMessages(
  userId: string,
  messages: { actions?: unknown }[],
  annulees: SourcesHistorique["annulees"],
): Promise<string[][]> {
  const idsParMessage = messages.map((m) => idsDesActions(m.actions));
  const tous = Array.from(new Set(idsParMessage.flat()));
  if (tous.length === 0) return messages.map(() => []);
  const resumes = new Map((await annulees(userId, tous)).map((a) => [a.id, a.resume]));
  return idsParMessage.map((ids) => ids.filter((id) => resumes.has(id)).map((id) => noteAnnulation(resumes.get(id)!)));
}

// Ce qu'est devenue une proposition (bouton « Valider » / « Annuler », ou l'heure passée).
export interface EtatProposition { id: number; statut: string; expireA: Date | string; echecs: number }
export interface SuiviPropositions {
  etats: (userId: string, ids: number[]) => Promise<EtatProposition[]>;
  maintenant: Date;
}

function noteProposition(e: EtatProposition, resume: string, maintenant: Date): string {
  const sort = e.statut === "validee"
    ? (e.echecs > 0 ? `Validée ensuite par l'utilisatrice, appliquée en partie seulement, ${e.echecs} échec(s)` : "Validée ensuite par l'utilisatrice, c'est appliqué")
    : e.statut === "annulee" ? "Écartée ensuite par l'utilisatrice, rien n'est appliqué"
    : e.statut === "expiree" || new Date(e.expireA).getTime() <= maintenant.getTime() ? "Expirée sans validation, rien n'est appliqué"
    : "Attend toujours sa validation, rien n'est appliqué";
  return `(${sort} : ${resume})`;
}

// Le modèle n'est pas prévenu d'un clic : sans ces notes, il refaisait une proposition déjà
// appliquée. Une seule requête ; en panne, l'historique part sans notes.
async function notesPropositions(userId: string, messages: { actions?: unknown }[], suivi: SuiviPropositions): Promise<string[][]> {
  const parMessage = messages.map((m) => {
    const p = (m.actions as any)?.propositions;
    return (Array.isArray(p) ? p : []).filter((x: any) => Number.isInteger(x?.id) && x.id > 0) as { id: number; resume?: string }[];
  });
  const ids = Array.from(new Set(parMessage.flat().map((p) => p.id)));
  if (ids.length === 0) return messages.map(() => []);
  const etats = new Map((await suivi.etats(userId, ids).catch(() => [] as EtatProposition[])).map((e) => [e.id, e]));
  return parMessage.map((ps) => ps.filter((p) => etats.has(p.id)).map((p) => noteProposition(etats.get(p.id)!, p.resume ?? "", suivi.maintenant)));
}

// Historique du modèle construit depuis les messages SAUVEGARDÉS (pas depuis le texte du client :
// il est vide après un rechargement), chaque tour assistant annoté des actions annulées depuis et
// du sort de ses propositions.
export async function historiqueSauvegarde(
  userId: string,
  sauvegardes: (Sauvegarde & { role: string; content: string })[],
  annulees: SourcesHistorique["annulees"],
  suivi?: SuiviPropositions,
): Promise<Tour[]> {
  const tours = sauvegardes.filter((m) => (m.role === "user" || m.role === "assistant") && m.content?.trim());
  const [annulations, sorts] = await Promise.all([
    notesPourMessages(userId, tours, annulees),
    suivi ? notesPropositions(userId, tours, suivi) : tours.map(() => [] as string[]),
  ]);
  return tours.map((m, i) => ({
    role: m.role as Tour["role"],
    content: [m.content, ...annulations[i], ...sorts[i]].join("\n"),
  }));
}
