// L'image d'une story publiée, pour que Naya la regarde. L'adresse vient de Metricool : le serveur ne
// la suit que vers Metricool ou Instagram, en https, sans redirection. Une image illisible est ignorée.
import type { ImageIa } from "../ai/types";

const HOTES = [/^metricool[\w-]*\.s3[.\w-]*\.amazonaws\.com$/, /\.metricool\.com$/, /\.cdninstagram\.com$/, /\.fbcdn\.net$/];
/** L'API refuse une image de plus de 5 Mo encodée en base64 (un tiers de plus que le fichier). */
const POIDS_MAX = 3_500_000;
const ATTENTE_MS = 10_000;

export function hoteAutorise(adresse: string): boolean {
  let u: URL;
  try {
    u = new URL(adresse);
  } catch {
    return false;
  }
  return u.protocol === "https:" && u.port === "" && u.username === "" && HOTES.some((h) => h.test(u.hostname));
}

/** Le type lu dans les octets : l'en-tête d'un stockage dit parfois n'importe quoi. */
function typeDe(b: Buffer): ImageIa["mediaType"] | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (b.toString("latin1", 0, 4) === "GIF8") return "image/gif";
  return null;
}

export async function chargerImage(adresse: string, legende: string, f: typeof fetch = fetch): Promise<ImageIa | null> {
  if (!hoteAutorise(adresse)) return null;
  try {
    const res = await f(adresse, { redirect: "error", signal: AbortSignal.timeout(ATTENTE_MS) });
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > POIDS_MAX) return null;
    const octets = Buffer.from(await res.arrayBuffer());
    const mediaType = octets.length <= POIDS_MAX ? typeDe(octets) : null;
    return mediaType ? { mediaType, base64: octets.toString("base64"), legende } : null;
  } catch {
    return null;
  }
}
