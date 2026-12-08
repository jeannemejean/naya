/**
 * Chantier C, tâche 1 : vérification EN LECTURE SEULE de ce qu'Unipile laisse lire sur le compte
 * LinkedIn de l'utilisatrice. N'affiche que des statuts, des clés et des comptes — jamais de nom,
 * d'identifiant ni de secret. Lancement manuel : railway run -- npx tsx scripts/engagement-verif-unipile.ts
 */
import { eq } from "drizzle-orm";
import { db } from "../server/db";
import { userPreferences } from "@shared/schema";
import { unipileDsn, unipileHeaders } from "../server/services/linkedin";

const USER = process.argv[2] || "qNCa68cbCCGcMAcLWmehk";
const ENTREPRISE = Number(process.argv[3] || 15);
const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

function forme(v: unknown): string {
  if (Array.isArray(v)) return `array(${v.length})`;
  if (v && typeof v === "object") return `{${Object.keys(v).join(",")}}`;
  return typeof v;
}

async function appel(nom: string, chemin: string): Promise<any> {
  await dormir(2000);
  const r = await fetch(`${unipileDsn}${chemin}`, { headers: unipileHeaders({ accept: "application/json" }) as any });
  let corps: any = null;
  try { corps = await r.json(); } catch { /* corps non JSON */ }
  const items = Array.isArray(corps?.items) ? corps.items : null;
  console.log(`\n[${nom}] ${r.status}`);
  console.log("  haut:", corps && typeof corps === "object" ? Object.keys(corps).join(",") : typeof corps);
  if (items) {
    console.log("  items:", items.length, "| paging:", forme(corps.paging), "| cursor:", corps.cursor != null ? "oui" : "non");
    if (items[0]) {
      console.log("  item[0]:", Object.keys(items[0]).join(","));
      for (const k of ["author", "author_details", "network_distance"]) if (items[0][k] !== undefined) console.log(`  item[0].${k}:`, forme(items[0][k]));
      if (items[0].author && typeof items[0].author === "object") console.log("  author.type:", items[0].author.type ?? "-", "| network_distance:", items[0].author.network_distance ?? "-");
    }
  } else if (!r.ok) {
    console.log("  erreur:", String(corps?.type ?? corps?.title ?? "").slice(0, 80));
  }
  return r.ok ? corps : null;
}

async function main() {
  const [p] = await db.select({ acc: userPreferences.linkedinUnipileAccountId }).from(userPreferences).where(eq(userPreferences.userId, USER));
  const acc = p?.acc;
  if (!acc) { console.log("Pas de compte Unipile."); process.exit(0); }
  const q = `account_id=${encodeURIComponent(acc)}`;

  const moi = await appel("1 moi", `/api/v1/users/me?${q}`);
  const providerId = moi?.provider_id;
  console.log("  provider_id présent:", !!providerId, "| clés moi:", moi ? Object.keys(moi).slice(0, 15).join(",") : "-");
  if (!providerId) process.exit(0);

  const posts = await appel("2 mes posts", `/api/v1/users/${encodeURIComponent(providerId)}/posts?${q}&limit=5`);
  const premier = posts?.items?.find((x: any) => (x.reaction_counter ?? 0) > 0 || (x.comment_counter ?? 0) > 0) ?? posts?.items?.[0];
  if (premier) {
    console.log("  post: social_id présent:", !!premier.social_id, "| date:", forme(premier.date ?? premier.parsed_datetime), "| reactions:", premier.reaction_counter, "| comments:", premier.comment_counter);
    const sid = encodeURIComponent(premier.social_id ?? premier.id);
    await appel("3 réactions", `/api/v1/posts/${sid}/reactions?${q}&limit=10`);
    await appel("4 commentaires", `/api/v1/posts/${sid}/comments?${q}&limit=10`);
  }
  await appel("5 abonnés", `/api/v1/users/followers?${q}&limit=10`);

  const { lireConnexionMetricool } = await import("../server/services/metricool/store");
  const { postsPubliesMetricool } = await import("../server/services/relais/metricool");
  const cx = await lireConnexionMetricool(USER);
  const m = cx?.marques.find((x: any) => x.projectId === ENTREPRISE);
  if (!cx || !m) { console.log("\n[6] pas de connexion Metricool pour l'entreprise"); process.exit(0); }
  const maintenant = new Date();
  const agence = await postsPubliesMetricool({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId: m.blogId }, new Date(maintenant.getTime() - 30 * 86400000), maintenant);
  const urn = agence.find((x) => x.linkedinUrn)?.linkedinUrn;
  console.log("\n[6] posts Agence (30 j):", agence.length, "| avec URN:", agence.filter((x) => x.linkedinUrn).length);
  if (!urn) process.exit(0);
  const post = await appel("6a post Agence par URN", `/api/v1/posts/${encodeURIComponent(urn)}?${q}`);
  if (post) {
    console.log("  social_id présent:", !!post.social_id, "| social_id commence par:", String(post.social_id ?? "").slice(0, 16), "| reactions:", post.reaction_counter);
    const sid = encodeURIComponent(post.social_id ?? urn);
    await appel("6b réactions Agence", `/api/v1/posts/${sid}/reactions?${q}&limit=10`);
    await appel("6c commentaires Agence", `/api/v1/posts/${sid}/comments?${q}&limit=10`);
  }
  process.exit(0);
}

main().catch((e) => { console.error("échec:", e?.message); process.exit(1); });
