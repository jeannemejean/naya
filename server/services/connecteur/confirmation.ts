// Connecteur : l'accord en deux temps (14 déc. 2026).
//
// Envoyer, valider, inscrire en séquence, ouvrir une salve, supprimer : un premier appel ne fait
// rien et renvoie l'aperçu avec ce code ; Claude le montre à l'utilisatrice et ne rappelle avec
// le code qu'après son « oui ». Le code signe les arguments exacts : un texte retouché entre-temps
// l'invalide. Valable 10 minutes, une seule fois.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const DUREE_ACCORD_MS = 10 * 60_000;

function trie(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(trie);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.keys(v as object).sort()
      .filter((k) => (v as any)[k] !== undefined).map((k) => [k, trie((v as any)[k])]));
  }
  return v;
}

function signature(secret: string, userId: string, action: string, args: unknown, expire: number, alea: string): string {
  return createHmac("sha256", secret).update(`${userId}|${action}|${JSON.stringify(trie(args))}|${expire}|${alea}`).digest("hex").slice(0, 32);
}

export function codeAccord(secret: string, userId: string, action: string, args: unknown, maintenant: Date): string {
  const expire = maintenant.getTime() + DUREE_ACCORD_MS;
  // Un aléa par aperçu : deux aperçus identiques donnent deux codes, chacun à usage unique.
  const alea = randomBytes(4).toString("hex");
  return `${expire}.${alea}.${signature(secret, userId, action, args, expire, alea)}`;
}

const utilises = new Map<string, number>();

export function verifierAccord(
  secret: string, userId: string, action: string, args: unknown, code: string, maintenant: Date,
): "ok" | "invalide" | "expire" | "deja_utilise" {
  const t = maintenant.getTime();
  for (const [c, exp] of utilises) if (exp < t) utilises.delete(c);
  const m = /^(\d{10,16})\.([0-9a-f]{8})\.([0-9a-f]{32})$/.exec(String(code ?? "").trim());
  if (!m) return "invalide";
  const expire = Number(m[1]);
  const attendu = Buffer.from(signature(secret, userId, action, args, expire, m[2]));
  if (!timingSafeEqual(attendu, Buffer.from(m[3]))) return "invalide";
  if (expire < t) return "expire";
  const cle = `${userId}|${m[0]}`;
  if (utilises.has(cle)) return "deja_utilise";
  utilises.set(cle, expire);
  return "ok";
}
