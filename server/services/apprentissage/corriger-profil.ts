/**
 * `corriger_profil` (lot e) : Naya propose de ranger une nature de travail à un autre moment,
 * d'après les heures réelles (moments-reels.ts). Rien ne change sans validation ; à la
 * validation, seule cette nature change dans le profil relu à ce moment-là.
 */
import { NATURES, type Nature, type ProfilJournee } from "@shared/profil-journee";
import { storage } from "../../storage";
import { outilAValider, type BilanExecution, type OutilPropose } from "../agent/propositions";
import { planReboursActifPour } from "../fil/interrupteur";

type Args = { nature: Nature; moment: "matin" | "apres_midi"; n: number; total: number };

const erreur = (code: string) => ({ erreur: code });
const NOM: Record<Nature, string> = { prospection: "Prospection", creation: "Création", reflexion: "Réflexion", admin: "Administratif" };
const ARTICLE: Record<Nature, string> = { prospection: "la prospection", creation: "la création", reflexion: "la réflexion", admin: "l'administratif" };
const MOMENT: Record<string, string> = { matin: "le matin", apres_midi: "l'après-midi", indifferent: "peu importe" };
const SEPT_JOURS = 7 * 24 * 3600_000;

async function profilDe(userId: string): Promise<ProfilJournee> {
  const p: any = await storage.getUserPreferences(userId);
  const v = p?.profilJournee;
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

export const OUTIL_CORRIGER_PROFIL: OutilPropose = outilAValider<Args>({
  nom: "corriger_profil",
  description: "Propose de ranger une nature de travail le matin ou l'après-midi, d'après les heures où l'utilisatrice la fait vraiment.",
  schema: {
    type: "object",
    properties: {
      nature: { type: "string", enum: [...NATURES] },
      moment: { type: "string", enum: ["matin", "apres_midi"] },
      n: { type: "integer", description: "Cochages au moment proposé." },
      total: { type: "integer", description: "Cochages observés." },
    },
    required: ["nature", "moment", "n", "total"],
  },
  dureeMs: SEPT_JOURS,
  async apercu(ctx, args) {
    if (!planReboursActifPour(ctx.userId)) return erreur("fil_inactif");
    if (!(NATURES as readonly string[]).includes(args.nature)) return erreur("nature_invalide");
    if (args.moment !== "matin" && args.moment !== "apres_midi") return erreur("moment_invalide");
    const actuel = (await profilDe(ctx.userId))[args.nature] ?? "indifferent";
    if (actuel === args.moment) return erreur("deja_applique");
    return {
      resume: `Ranger ${ARTICLE[args.nature]} ${MOMENT[args.moment]} : tu la coches à ce moment ${args.n} fois sur ${args.total}`,
      changements: [{ libelle: NOM[args.nature], avant: MOMENT[actuel], apres: MOMENT[args.moment] }],
      empreinte: [],
    };
  },
  async executer(ctx, args) {
    const bilan: BilanExecution = { reussis: [], echecs: [] };
    const profil = await profilDe(ctx.userId);
    await storage.upsertUserPreferences(ctx.userId, { profilJournee: { ...profil, [args.nature]: args.moment } } as any);
    bilan.reussis.push(`Profil de journée : ${ARTICLE[args.nature]} ${MOMENT[args.moment]}`);
    return bilan;
  },
});
