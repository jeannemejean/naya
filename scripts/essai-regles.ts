// Essai « Naya t'écoute » sur une COPIE Neon (jamais la prod) : reprise, validation, proposition
// depuis une note, réécriture d'un post avec règles appliquées. Aucun appel vers l'extérieur
// hors l'IA ; aucune file globale.
// Usage : DATABASE_URL=<copie> FIL_CONDUCTEUR_USERS=<id> REGLES_CONTENU_USERS=<id> NAYA_SANS_TACHES_DE_FOND=1 npx tsx scripts/essai-regles.ts <userId>
const userId = process.argv[2];
if (!userId) throw new Error("userId requis");
if (!process.env.DATABASE_URL?.includes("ep-silent-king")) throw new Error("REFUS : la base n'est pas la copie d'essai.");

const { proposerRepriseSiPremiere } = await import("../server/services/regles/reprise");
const { depot } = await import("../server/services/agent/depot");
const { validerProposition } = await import("../server/services/agent/propositions");
const { sectionReglesPour } = await import("../server/services/regles/contexte");
const { depsFormuler, proposerRegleDepuis } = await import("../server/services/regles/formuler");
const { refairePost } = await import("../server/services/atelier/redaction");
const { depsRedaction } = await import("../server/services/atelier/deps");
const { db } = await import("../server/db");
const { content } = await import("@shared/schema");
const { and, eq, gt, isNull } = await import("drizzle-orm");

console.log("\n(a) Reprise unique");
console.log("proposée :", await proposerRepriseSiPremiere(userId));
const [reprise] = await depot.propositionsEnAttente(userId, ["reprendre_regles"], new Date());
for (const [i, c] of ((reprise?.changements as any[]) ?? []).entries()) console.log(`  ${i}. [${c.libelle}] ${c.apres}`);
console.log("seconde fois :", await proposerRepriseSiPremiere(userId));

console.log("\n(b) Valider les deux premières");
if (reprise) console.log(await validerProposition(userId, reprise.id, new Date(), { lignes: [0, 1] }));
console.log(await sectionReglesPour(userId, 16));

console.log("\n(c) Propositions depuis une note");
const p1 = await proposerRegleDepuis(depsFormuler, userId, 16, "trop scolaire, je parle plus directement", "note", "essai");
console.log("durable :", p1 ? JSON.stringify(p1.changements) : null);
const p2 = await proposerRegleDepuis(depsFormuler, userId, 16, "ce post est déjà programmé ailleurs", "note", "essai");
console.log("ponctuelle :", p2 ? JSON.stringify(p2.changements) : null);
if (p1) console.log("validée :", await validerProposition(userId, p1.id, new Date()));

console.log("\n(d) Réécriture d'un post à venir du projet 16");
const [post] = await db.select().from(content).where(and(
  eq(content.userId, userId), eq(content.projectId, 16), gt(content.scheduledFor, new Date()),
  isNull(content.publishedAt), eq(content.autoPost, false),
)).limit(1);
if (post) {
  console.log("post", post.id, post.title);
  console.log(await refairePost(depsRedaction, userId, post.id, ""));
  const [apres] = await db.select({ r: content.reglesAppliquees, body: content.body }).from(content).where(eq(content.id, post.id));
  console.log("regles_appliquees :", apres?.r, "\n---\n", apres?.body?.slice(0, 600));
}
process.exit(0);
