/**
 * L'édito : reprise de l'historique de l'ancienne chaîne, et réglages de départ du projet.
 *
 *   npx tsx scripts/edition/importer-memoire.ts --utilisatrice <id> --projet <id> --fichier <json>
 *
 * À blanc par défaut : compte et montre, n'écrit rien. Ajouter --ecrire pour écrire.
 * Peut être relancé : une ligne déjà là (état, jour, campagne) est laissée telle quelle, et des
 * réglages existants ne sont jamais écrasés. La base est celle de DATABASE_URL.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { cleImport, lireMemoireCodex } from "../../server/services/edition/importer";
import { MAGAZINES_DEPART } from "../../server/services/edition/magazines-depart";

const arg = (nom: string): string | undefined => { const i = process.argv.indexOf(`--${nom}`); return i > 0 ? process.argv[i + 1] : undefined; };

async function principal(): Promise<void> {
  const [userId, projet, fichier, ecrire] = [arg("utilisatrice"), Number(arg("projet")), arg("fichier"), process.argv.includes("--ecrire")];
  if (!userId || !Number.isInteger(projet) || projet <= 0 || !fichier) throw new Error("Il faut --utilisatrice, --projet et --fichier.");
  const { sujets, anticipations } = lireMemoireCodex(JSON.parse(readFileSync(fichier, "utf8")));
  console.log(`Lu : ${sujets.length} sujets, ${anticipations.length} anticipations.`);
  const { db, pool } = await import("../../server/db");
  const { editionsReglages, projects, sujetsEdition } = await import("../../shared/schema");
  try {
    const [p] = await db.select({ nom: projects.name }).from(projects).where(and(eq(projects.id, projet), eq(projects.userId, userId)));
    if (!p) throw new Error("Ce projet n'appartient pas à cette utilisatrice.");
    const deja = new Set((await db.select({ etat: sujetsEdition.etat, jour: sujetsEdition.jour, campagne: sujetsEdition.campagne }).from(sujetsEdition)
      .where(and(eq(sujetsEdition.userId, userId), eq(sujetsEdition.projectId, projet)))).map(cleImport));
    const lignes = [...sujets, ...anticipations].filter((l) => !deja.has(cleImport(l)));
    const [reglages] = await db.select({ id: editionsReglages.id }).from(editionsReglages)
      .where(and(eq(editionsReglages.userId, userId), eq(editionsReglages.projectId, projet)));
    console.log(`Projet « ${p.nom} » : ${lignes.length} lignes à ajouter, ${deja.size} déjà là ; réglages ${reglages ? "déjà présents, gardés" : "à créer"}.`);
    if (!ecrire) { console.log("À blanc : rien n'a été écrit. Ajouter --ecrire pour écrire."); return; }
    await db.transaction(async (tx) => {
      if (!reglages) {
        const ligneEditoriale = readFileSync(path.join(__dirname, "ligne-editoriale-jmd.md"), "utf8");
        await tx.insert(editionsReglages).values({ userId, projectId: projet, ligneEditoriale, sources: MAGAZINES_DEPART });
      }
      for (let i = 0; i < lignes.length; i += 100) {
        await tx.insert(sujetsEdition).values(lignes.slice(i, i + 100).map(({ titre, ...l }) => ({ ...l, userId, projectId: projet, ...(titre ? { article: { titre } } : {}) })));
      }
    });
    console.log(`Écrit : ${lignes.length} lignes${reglages ? "" : " et les réglages de départ"}.`);
  } finally {
    await pool.end();
  }
}

principal().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
