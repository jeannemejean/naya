/**
 * Mail de bienvenue de la liste d'attente. Il part de la boîte Gmail de la propriétaire (déjà
 * reliée par Unipile) : les réponses lui arrivent. Jamais hors production (la copie de
 * développement écrit dans la vraie base), et jamais rejoué si l'issue est inconnue.
 */
import { eq } from "drizzle-orm";
import { userPreferences, users } from "@shared/schema";
import { creerLimiteur } from "@shared/validation-client";
import { db } from "../db";
import { storage } from "../storage";
import { echapperHtml } from "./liens/page-smartlink";
import { sendEmailUnipile } from "./unipile-mail";

export type Langue = "fr" | "en";

/** `aDecrit` : la personne a déjà dit ce qu'elle construit, on ne le lui redemande pas. */
export function mailBienvenue(langue: Langue, aDecrit: boolean): { sujet: string; paragraphes: string[]; pied: string } {
  if (langue === "en") return {
    sujet: "You're on the Naya list",
    paragraphes: [
      "Hi,",
      "You're on the waitlist for Naya. Thank you for being here this early.",
      "I'm Jeanne. I'm building Naya, and I use it to run my own projects.",
      "Here's what happens next. I'm opening 50 founder spots: the Solo plan at €19 a month for life, instead of €29. I'm aiming for March for the first ones, and I'll send you a few updates until then. Being on the list doesn't commit you to anything.",
      aDecrit
        ? "I'll read what you told me about your project. If you want to add something, just reply to this email."
        : "One question while you wait: what are you building? Two lines are enough, just reply to this email.",
      "Jeanne",
    ],
    pied: "Don't want updates about the launch? Reply \"stop\" and I'll take you off the list.",
  };
  return {
    sujet: "Tu es sur la liste de Naya",
    paragraphes: [
      "Bonjour,",
      "C'est noté, tu es sur la liste d'attente de Naya. Merci d'être là si tôt.",
      "Je suis Jeanne. Je construis Naya, et je m'en sers pour mener mes propres projets.",
      "Voici la suite. J'ouvre 50 places fondateurs : le plan Solo à 19 € par mois à vie, au lieu de 29 €. Je vise le mois de mars pour les premières, et je t'envoie quelques nouvelles d'ici là. Être sur la liste ne t'engage à rien.",
      aDecrit
        ? "Je vais lire ce que tu m'as dit de ton projet. Si tu veux ajouter quelque chose, réponds simplement à ce mail."
        : "Une question en attendant : tu construis quoi ? Deux lignes suffisent, réponds simplement à ce mail.",
      "Jeanne",
    ],
    pied: "Tu ne veux pas de nouvelles du lancement ? Réponds « stop » et je t'enlève de la liste.",
  };
}

export function corpsBienvenue(langue: Langue, aDecrit: boolean): string {
  const m = mailBienvenue(langue, aDecrit);
  return m.paragraphes.map((p) => `<p style="margin:0 0 14px">${echapperHtml(p)}</p>`).join("")
    + `<p style="margin:22px 0 0;font-size:12px;color:#777">${echapperHtml(m.pied)}</p>`;
}

// N'importe qui peut saisir l'adresse de quelqu'un d'autre : la boîte de Jeanne ne doit pas
// pouvoir servir à inonder des inconnus, même depuis plusieurs adresses réseau.
const MAILS_PAR_HEURE = 60;
const limiteur = creerLimiteur(MAILS_PAR_HEURE, 60 * 60_000);

/** N'échoue jamais : l'inscription est déjà enregistrée. Un mail non parti se signale à Jeanne. */
export async function envoyerBienvenue(o: { id: number; email: string; langue: Langue; aDecrit: boolean }): Promise<void> {
  if (process.env.NODE_ENV !== "production") return;
  let proprietaire: string | null = null;
  let raison = "";
  try {
    const [p] = await db.select({ userId: userPreferences.userId, compte: userPreferences.emailUnipileAccountId })
      .from(userPreferences).innerJoin(users, eq(users.id, userPreferences.userId)).where(eq(users.role, "owner"));
    proprietaire = p?.userId ?? null;
    if (!p?.compte) raison = "aucune boîte mail reliée";
    else if (!limiteur("bienvenue", Date.now())) raison = "trop d'inscriptions en une heure";
    else {
      const r = await sendEmailUnipile({
        accountId: p.compte, to: o.email, toName: "", subject: mailBienvenue(o.langue, o.aDecrit).sujet,
        body: corpsBienvenue(o.langue, o.aDecrit),
      });
      if (r.ok) return;
      raison = r.incertain ? "envoi peut-être parti, à vérifier dans les messages envoyés" : "envoi refusé";
    }
  } catch {
    raison = "erreur pendant l'envoi";
  }
  console.error(`[bienvenue] inscrit ${o.id} : ${raison}`);
  if (!proprietaire) return;
  await (storage as any).createPendingMessage({
    userId: proprietaire, triggerType: "liste_attente", lien: null,
    message: `Le mail de bienvenue n'est pas confirmé pour ${o.email} (${raison}). Écris-lui toi-même : la page promet une réponse sous 72 h.`,
  }).catch(() => console.error(`[bienvenue] inscrit ${o.id} : alerte non enregistrée`));
}
