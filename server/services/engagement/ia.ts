/**
 * Chantier C : consignes et lectures des trois appels IA du relevé (modèle rapide) :
 * la forme des posts, le premier tri peu coûteux, et « qui est derrière » un compte Instagram.
 * Les prompts sont PURS ; les appels vivent dans les deps du relevé (jour-deps.ts).
 */
import { extraireJson } from "../prospection-qualify-call";

export type Forme = "regard" | "coulisses" | "news" | "lifestyle" | "autre";
const FORMES = new Set<Forme>(["regard", "coulisses", "news", "lifestyle", "autre"]);

const ligne = (s: string | null | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function promptFormes(posts: { cle: string; texte: string }[]): string {
  return `Classe chacun de ces posts publiés selon sa forme :
- regard : un point de vue, une prise de position, une lecture d'une tendance ou d'un sujet ;
- coulisses : le travail montré (comment on fait, un projet en cours, une méthode) ;
- news : une annonce, une actualité de la marque ou de la personne ;
- lifestyle : la vie personnelle, un moment, une humeur ;
- autre : ce qui ne rentre nulle part.

POSTS
${posts.map((p) => `[${p.cle}] ${ligne(p.texte, 600)}`).join("\n")}

Réponds en JSON strict, sans texte autour :
{"posts":[{"cle":"...","forme":"regard | coulisses | news | lifestyle | autre","idee":"l'idée du post en une phrase"}]}`;
}

export function lireFormes(brut: string): Map<string, Forme> {
  return new Map(lireFormesEtIdees(brut).map((x) => [x.cle, x.forme]));
}

export function lireFormesEtIdees(brut: string): { cle: string; forme: Forme; idee: string }[] {
  const j: any = extraireJson(brut);
  const liste: any[] = Array.isArray(j?.posts) ? j.posts : [];
  return liste
    .filter((x) => typeof x?.cle === "string")
    .map((x) => ({ cle: x.cle, forme: FORMES.has(x.forme) ? x.forme : "autre", idee: ligne(x.idee, 240) }));
}

export function promptTri(
  personnes: { cle: string; nom: string; titre: string | null; entreprise?: string | null }[],
  campagnes: { id: number; nom: string; cible: string }[],
): string {
  return `Ces personnes ont réagi à des posts (like, commentaire ou abonnement). Pour chacune, décide
si elle entre dans la cible de l'une des campagnes de prospection ci-dessous, à partir de son nom,
de son titre et de sa marque. C'est un premier tri : une analyse complète suivra pour celles que
tu retiens.

Dans le doute, laisse la personne dehors : une liste courte et juste vaut mieux qu'une liste
longue. Sont toujours dehors : les autres agences et les concurrents, les étudiants et les
personnes en recherche d'emploi, les freelances qui vendent le même service, et ce qui ressemble
à une relation personnelle plutôt qu'à une décisionnaire de marque.

CAMPAGNES
${campagnes.map((c) => `[${c.id}] ${ligne(c.nom, 80)} — cible : ${ligne(c.cible, 500)}`).join("\n")}

PERSONNES
${personnes.map((p) => `[${p.cle}] ${ligne(p.nom, 80)} — ${ligne(p.titre, 200)}${p.entreprise ? ` — ${ligne(p.entreprise, 120)}` : ""}`).join("\n")}

"rang" classe les personnes retenues de la plus prometteuse (1) à la moins prometteuse.
"raison" : une phrase concrète, lue par l'utilisatrice.

Réponds en JSON strict, sans texte autour :
{"personnes":[{"cle":"...","dedans":true,"campagneId":0,"rang":1,"raison":"..."}]}`;
}

export type VerdictTri = { cle: string; dedans: boolean; campagneId: number | null; rang: number; raison: string };

export function lireTri(brut: string, clesValides: Set<string>, campagnesValides: Set<number>): VerdictTri[] {
  const j: any = extraireJson(brut);
  const liste: any[] = Array.isArray(j?.personnes) ? j.personnes : [];
  const out: VerdictTri[] = [];
  for (const x of liste) {
    if (typeof x?.cle !== "string" || !clesValides.has(x.cle)) continue;
    const campagneId = Number.isInteger(x.campagneId) && campagnesValides.has(x.campagneId) ? x.campagneId : null;
    const dedans = x.dedans === true && campagneId !== null;
    out.push({ cle: x.cle, dedans, campagneId: dedans ? campagneId : null, rang: Number.isFinite(x.rang) ? Number(x.rang) : 999, raison: ligne(x.raison, 300) });
  }
  return out;
}

export function promptQuiDerriere(handle: string, bio: string, site: string | null): string {
  return `Un compte Instagram a commenté un post. Trouve qui est derrière : la marque, et la personne
à contacter (fondatrice, fondateur, ou responsable de la marque) si la bio ou le site la nomment.
N'invente aucun nom : si aucune personne n'est nommée, mets null.

COMPTE : @${ligne(handle, 60)}
BIO : ${ligne(bio, 800)}
SITE : ${site ? ligne(site, 3000) : "(aucun)"}

Réponds en JSON strict, sans texte autour :
{"marque":"... ou null","personne":"Prénom Nom ou null","role":"... ou null"}`;
}

export function lireQuiDerriere(brut: string): { marque: string | null; personne: string | null; role: string | null } | null {
  const j: any = extraireJson(brut);
  if (!j || typeof j !== "object") return null;
  const v = (x: unknown) => (typeof x === "string" && x.trim() && x.trim().toLowerCase() !== "null" ? x.trim() : null);
  return { marque: v(j.marque), personne: v(j.personne), role: v(j.role) };
}
