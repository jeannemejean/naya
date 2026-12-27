// Rangement des réponses : lectures et écritures réelles. Tout porte le userId.
import { and, eq, isNull, ne } from "drizzle-orm";
import { db } from "../../db";
import { memoryEntries } from "@shared/schema";
import { storage } from "../../storage";
import { rangerSouvenir } from "../memory/ranger";
import { objectifPorte } from "../strategie/garde";
import type { DepsReponses } from "./reponses";

export const depsReponses: DepsReponses = {
  async projet(userId, id) {
    const [p, tous] = await Promise.all([storage.getProject(id, userId), storage.getProjects(userId, 200)]);
    if (!p) return null;
    return { id: p.id, nom: p.name, note: p.statusNote ?? null, principal: p.isPrimary === true || tous.length === 1 };
  },
  async objectif(userId, id) {
    const g = await storage.getProjectGoal(id);
    // L'objectif se lit sans compte : il n'est à elle que si son projet l'est.
    if (!g || !(await storage.getProject(g.projectId, userId))) return null;
    return { id: g.id, projetId: g.projectId, titre: g.title, cible: g.targetValue ?? null, actuel: g.currentValue ?? null, echeance: g.dueDate ?? null, strategie: await objectifPorte(userId, g) };
  },
  async adn(userId, projetId) {
    const propre = await storage.getBrandDnaForProject(userId, projetId);
    if (propre) return { propre: true, champs: propre as any };
    const global = await storage.getBrandDna(userId);
    return global ? { propre: false, champs: global as any } : null;
  },
  async majAdn(userId, projetId, champs) {
    if (projetId != null) await storage.upsertBrandDnaForProject(userId, projetId, champs as any);
    else await storage.upsertBrandDna({ userId, ...champs } as any);
  },
  async majObjectif(id, champs) { await storage.updateProjectGoal(id, champs as any); },
  async majNote(userId, projetId, note) { await storage.updateProject(projetId, userId, { statusNote: note }); },
  async creerPreuve(userId, projetId, texte) {
    // Proposée, jamais citable d'office : elle la valide et nomme le client dans les preuves du projet.
    return (await storage.createProjectProof({
      userId, projectId: projetId, clientLabel: "À préciser", citable: false, whatWasDone: texte, result: null, status: "proposed", source: "manual",
    } as any)).id;
  },
  async retenir(userId, projetId, contenu, fil, type) {
    const { id } = await rangerSouvenir(userId, projetId, contenu, fil, type);
    await db.update(memoryEntries).set({ supersededAt: new Date() }).where(and(
      eq(memoryEntries.userId, userId), eq(memoryEntries.projectId, projetId), eq(memoryEntries.entryType, type),
      isNull(memoryEntries.supersededAt), ne(memoryEntries.id, id),
    ));
    return id;
  },
};
