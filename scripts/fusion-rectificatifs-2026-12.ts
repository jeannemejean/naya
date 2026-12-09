// Une fois (spec 2026-12-09) : avant le suivi des rectificatifs, un rectificatif eForms était
// inséré comme un nouvel avis. Ce script relit au BOAMP les avis BOAMP d'une utilisatrice, remplit
// leur dossier eForms, et fusionne chaque rectificatif dans sa ligne d'origine (historique, date
// limite). La ligne rectificative est supprimée si elle n'a été ni travaillée (statut « repéré »)
// ni dotée d'un premier jet ; sinon elle est gardée et seulement rattachée.
//
// À blanc par défaut (lecture seule). Écriture : --appliquer. N'affiche que des n° d'avis publics.
//   USER_ID=... npx tsx scripts/fusion-rectificatifs-2026-12.ts [--appliquer]
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../server/db";
import { appelsOffres } from "../shared/schema";
import { BOAMP_URL } from "../server/services/veille-ao/sources";
import { miseAJourModification, modificationDepuisBoamp, type ModificationBoamp } from "../server/services/veille-ao/modifications";

const appliquer = process.argv.includes("--appliquer");
// Supprimable : jamais travaillée (repérée, sans premier jet) et notes telles que la veille les a
// écrites (« résumé\n\nAdéquation : … », rien d'ajouté ensuite). Sinon gardée, seulement rattachée.
const NOTES_VEILLE = /^[^]*\n\nAdéquation : [^\n]*$/;
const supprimable = (l: { statut: string; premierJet: string | null; notes: string | null }) =>
  l.statut === "repere" && !l.premierJet && (!l.notes?.trim() || NOTES_VEILLE.test(l.notes));
const userId = process.env.USER_ID;
if (!userId) throw new Error("USER_ID requis");

async function relire(ids: string[]): Promise<Map<string, ModificationBoamp>> {
  const out = new Map<string, ModificationBoamp>();
  for (let i = 0; i < ids.length; i += 40) {
    const paquet = ids.slice(i, i + 40).filter((x) => /^[0-9]{2}-[0-9]{4,7}$/.test(x));
    if (!paquet.length) continue;
    const p = new URLSearchParams({ where: `idweb in (${paquet.map((x) => `"${x}"`).join(",")})`, limit: "100" });
    const r = await fetch(`${BOAMP_URL}?${p.toString()}`, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(`BOAMP ${r.status}`);
    for (const rec of (await r.json()).results ?? []) {
      const m = modificationDepuisBoamp(rec);
      if (m) out.set(m.avisId, m);
    }
  }
  return out;
}

const lignes = await db.select().from(appelsOffres).where(and(eq(appelsOffres.userId, userId), eq(appelsOffres.source, "boamp")));
const recs = await relire(lignes.map((l) => l.sourceId!).filter(Boolean));
console.log(`${lignes.length} lignes BOAMP, ${recs.size} relues au BOAMP`);

// Dossiers eForms manquants.
const sansDossier = lignes.filter((l) => !l.dossier && recs.get(l.sourceId!)?.dossier);
console.log(`dossier à remplir : ${sansDossier.length}`);

// Rectificatif R → origine O : R cite O (annonce_lie), ou même dossier et O publié avant R.
const fusions: Array<{ r: typeof lignes[number]; o: typeof lignes[number]; m: ModificationBoamp }> = [];
for (const r of lignes) {
  const m = recs.get(r.sourceId!);
  if (!m) continue;
  const autres = lignes.filter((o) => o.id !== r.id);
  // Par lien seulement si l'avis est publié comme modification (comme le suivi quotidien).
  const o = (m.signal ? autres.find((x) => m.liees.includes(x.sourceId!)) : undefined)
    ?? (m.dossier ? autres.find((x) => recs.get(x.sourceId!)?.dossier === m.dossier && (recs.get(x.sourceId!)?.publieLe ?? "") < (m.publieLe ?? "")) : undefined);
  if (o) fusions.push({ r, o, m });
}
// Une origine qui est elle-même un rectificatif fusionné : remonter à la première.
const origine = (id: number): number => { const f = fusions.find((x) => x.r.id === id); return f ? origine(f.o.id) : id; };
for (const f of fusions) {
  const racine = lignes.find((l) => l.id === origine(f.o.id))!;
  console.log(`${f.m.avisId} → ${racine.sourceId} (${supprimable(f.r) ? "fusion + suppression" : "rattaché, gardé"})`);
  f.o = racine;
}

if (!appliquer) {
  console.log("À blanc : rien n'est écrit. Relancer avec --appliquer.");
  process.exit(0);
}

await db.transaction(async (tx) => {
  for (const l of sansDossier) {
    await tx.update(appelsOffres).set({ dossier: recs.get(l.sourceId!)!.dossier }).where(and(eq(appelsOffres.id, l.id), eq(appelsOffres.userId, userId)));
  }
  // Du plus ancien rectificatif au plus récent : la date limite finale est la dernière publiée.
  const ordre = [...fusions].sort((a, b) => (a.m.publieLe ?? "").localeCompare(b.m.publieLe ?? ""));
  const aSupprimer: number[] = [];
  for (const f of ordre) {
    const [o] = await tx.select().from(appelsOffres).where(and(eq(appelsOffres.id, f.o.id), eq(appelsOffres.userId, userId))).for("update");
    const maj = o && miseAJourModification(o, f.m);
    if (maj) {
      await tx.update(appelsOffres).set({
        avisLies: maj.avisLies, modifications: maj.modifications, dateLimite: maj.dateLimite, dossier: maj.dossier, updatedAt: new Date(),
      }).where(and(eq(appelsOffres.id, o.id), eq(appelsOffres.userId, userId)));
    }
    if (supprimable(f.r)) aSupprimer.push(f.r.id);
  }
  if (aSupprimer.length) await tx.delete(appelsOffres).where(and(eq(appelsOffres.userId, userId), inArray(appelsOffres.id, aSupprimer)));
  console.log(`écrit : ${sansDossier.length} dossiers, ${ordre.length} fusions, ${aSupprimer.length} lignes supprimées`);
});
process.exit(0);
