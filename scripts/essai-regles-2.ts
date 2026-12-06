// Essai 2 sur la COPIE : reprise resserrée (aperçu seul, rien n'est proposé) et réécriture avec marqueur.
const userId = process.argv[2];
if (!process.env.DATABASE_URL?.includes("ep-silent-king")) throw new Error("REFUS : la base n'est pas la copie d'essai.");
const { proposerRepriseSiPremiere } = await import("../server/services/regles/reprise");
const { depsReprise } = await import("../server/services/regles/reprise-deps");
const { refairePost } = await import("../server/services/atelier/redaction");
const { depsRedaction } = await import("../server/services/atelier/deps");
const { db } = await import("../server/db");
const { content } = await import("@shared/schema");
const { eq } = await import("drizzle-orm");
await proposerRepriseSiPremiere(userId, {
  ...depsReprise, dejaProposee: async () => false,
  proposer: async (_u, a) => { a.regles.forEach((r, i) => console.log(`  ${i}. [${r.projetId ?? "toutes"}] ${r.texte} (${r.sens})`)); return { erreur: "apercu" }; },
});
console.log(await refairePost(depsRedaction, userId, 198, "plus court"));
const [apres] = await db.select({ r: content.reglesAppliquees, body: content.body }).from(content).where(eq(content.id, 198));
console.log("regles_appliquees :", apres?.r, "| marqueur dans le texte :", /REGLES/i.test(apres?.body ?? ""));
process.exit(0);
