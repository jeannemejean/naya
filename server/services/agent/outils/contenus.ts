// Outil « à valider » de l'agent : ajouter des contenus de tous formats à l'atelier d'un projet
// (21 déc. 2026). L'aperçu n'écrit rien ; validée (en tout ou ligne par ligne), la proposition crée
// les cartes, jamais programmées ni publiées avant « Valider » dans l'atelier.
import { storage } from "../../../storage";
import { creerCarteContenu } from "../../contenus/ajout-deps";
import { AIDE_OPTIONS, CONTENUS_MAX, FORMATS_PAR_RESEAU, LISTE_RESEAUX, etiquette, verifierContenus } from "../../contenus/ajout";
import { FORMATS_POST } from "../../atelier/validation";
import { outilAValider, type BilanExecution } from "../propositions";
import { heureCourte, jourCourt } from "./directs";

type Contenu = { reseau?: string; format: string; jour: string; heure?: string; titre: string; texte?: string; script?: string };
type Args = { projetId: number; contenus: Contenu[]; lignesRetenues?: number[] };

export const OUTIL_AJOUTER_CONTENUS = outilAValider<Args>({
  nom: "ajouter_contenus",
  description:
    `Propose d'ajouter des contenus de tous formats (au plus ${CONTENUS_MAX}) dans l'atelier d'un projet, chacun à son jour et ` +
    `à son heure, avec son texte s'il est déjà écrit. Formats publiables par réseau : ${FORMATS_PAR_RESEAU}. Rien n'est ` +
    "programmé ni publié avant qu'elle les valide dans l'atelier, où elle ajoute les visuels. Rien n'est créé avant qu'elle valide la proposition.",
  selectionnable: true,
  schema: {
    type: "object",
    properties: {
      projetId: { type: "integer", description: "Id du projet (donné dans la session)." },
      contenus: {
        type: "array",
        items: {
          type: "object",
          properties: {
            reseau: { type: "string", description: `${LISTE_RESEAUX} (un article va sur substack).` },
            format: { type: "string", enum: [...FORMATS_POST] },
            jour: { type: "string", description: "Jour de publication, YYYY-MM-DD, pas dans le passé." },
            heure: { type: "string", description: "Heure de Paris, HH:MM (défaut 10:00)." },
            titre: { type: "string", description: "Le titre de la carte, en une ligne." },
            texte: { type: "string", description: "Le texte déjà écrit, tel quel. Sans texte, la carte est à écrire." },
            script: { type: "string", description: "Vidéo seulement : un script qu'elle a déjà validé." },
            options: { type: "object", description: AIDE_OPTIONS },
          },
          required: ["format", "jour", "titre"],
        },
      },
    },
    required: ["projetId", "contenus"],
  },
  async apercu(ctx, args) {
    const projet = await storage.getProject(args.projetId, ctx.userId);
    if (!projet) return { erreur: "projet introuvable" };
    const v = verifierContenus(args.contenus, ctx.maintenant);
    if ("erreur" in v) return { erreur: v.erreur };
    const n = v.contenus.length;
    return {
      resume: `Ajouter ${n} contenu${n > 1 ? "s" : ""} à l'atelier de « ${projet.name} »`,
      changements: v.contenus.map((c) => ({
        libelle: `${etiquette(c)} « ${c.titre} »`, avant: null,
        apres: `${jourCourt(c.jour)} à ${heureCourte(c.heure)}, ${c.texte ? "texte en place" : "à écrire"}`,
      })),
      // Aucune ligne existante n'est touchée : empreinte vide.
      empreinte: [],
    };
  },
  async executer(ctx, args) {
    const bilan: BilanExecution = { reussis: [], echecs: [] };
    const projet = await storage.getProject(args.projetId, ctx.userId);
    if (!projet) { bilan.echecs.push("Projet introuvable : aucun contenu ajouté"); return bilan; }
    // Seules les lignes retenues sont revérifiées : une ligne écartée (passée depuis) ne bloque rien.
    const retenus = args.lignesRetenues ? (args.contenus ?? []).filter((_, i) => args.lignesRetenues!.includes(i)) : args.contenus;
    const v = verifierContenus(retenus, ctx.maintenant);
    if ("erreur" in v) { bilan.echecs.push(`${v.erreur} Aucun contenu ajouté`); return bilan; }
    for (const c of v.contenus) {
      try {
        await creerCarteContenu(ctx.userId, projet.id, c, "agent");
        bilan.reussis.push(`${etiquette(c)} « ${c.titre} » ajouté au ${jourCourt(c.jour)}`);
      } catch (e: any) {
        console.error("[agent] ajout d'un contenu :", e?.message ?? e);
        bilan.echecs.push(`${etiquette(c)} « ${c.titre} » : ajout impossible`);
      }
    }
    return bilan;
  },
});
