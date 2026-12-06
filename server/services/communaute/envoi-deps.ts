// Communauté (chantier 4) : dépendances réelles de l'envoi (Drizzle + API Instagram).
import { and, eq, inArray, lte } from "drizzle-orm";
import { messagesCommunaute } from "@shared/schema";
import { db } from "../../db";
import * as ig from "./instagram";
import { prolongerRodage } from "./pur";
import type { DepsEnvoi } from "./envoi";
import { comptesInstagram, majMessage, majReglage, reglageDe } from "./releve-deps";

export const depsEnvoi: DepsEnvoi = {
  enAttente: (userId, maintenant) => db.select().from(messagesCommunaute).where(and(
    eq(messagesCommunaute.userId, userId), eq(messagesCommunaute.statut, "reponse_en_attente"), lte(messagesCommunaute.envoyerApres, maintenant),
  )),
  privesATraiter: (userId) => db.select().from(messagesCommunaute).where(and(
    eq(messagesCommunaute.userId, userId), eq(messagesCommunaute.type, "message_prive"), eq(messagesCommunaute.statut, "a_toi"),
  )),
  async message(userId, id) {
    const [m] = await db.select().from(messagesCommunaute).where(and(eq(messagesCommunaute.id, id), eq(messagesCommunaute.userId, userId)));
    return m ?? null;
  },
  async compte(userId, socialAccountId) {
    return (await comptesInstagram(userId)).find((c) => c.id === socialAccountId) ?? null;
  },
  async majSiStatut(id, attendus, patch) {
    const l = await db.update(messagesCommunaute).set({ ...patch, updatedAt: new Date() })
      .where(and(eq(messagesCommunaute.id, id), inArray(messagesCommunaute.statut, attendus))).returning({ id: messagesCommunaute.id });
    return l.length > 0;
  },
  majMessage,
  repondreCommentaire: (id, texte, token) => ig.repondreCommentaire(id, texte, token),
  envoyerMessagePrive: (compteIgId, dest, texte, token) => ig.envoyerMessagePrive(compteIgId, dest, texte, token),
  supprimerCommentaire: (id, token) => ig.supprimerCommentaire(id, token),
  masquerCommentaire: (id, masquer, token) => ig.masquerCommentaire(id, masquer, token),
  async prolongerRodage(compteId, maintenant) {
    const [m] = await db.select({ userId: messagesCommunaute.userId }).from(messagesCommunaute).where(eq(messagesCommunaute.socialAccountId, compteId)).limit(1);
    if (!m) return;
    const r = await reglageDe({ id: compteId, userId: m.userId, projectId: null });
    await majReglage(compteId, { rodageJusqua: prolongerRodage(r.rodageJusqua, maintenant) });
  },
  now: () => new Date(),
};
