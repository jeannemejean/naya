// Un Reel de L'édito lu dans Metricool n'est ni un post écrit hors de Naya, ni une publication de plus : il
// se reconnaît à sa référence, même sans #ReadingRoom (spec 2027-01-01, § 5).
import { and, eq, gte, isNotNull } from "drizzle-orm";
import { db } from "../../../db";
import { reelsEdito } from "@shared/schema";
import { PREFIXE_UUID_MC } from "@shared/envoi-metricool";
import { editionActivePour } from "../interrupteur";

const RECUL_MS = 120 * 86_400_000;

/** Les références Metricool de ses Reels : `<id>:instagram` et `uuid:<uuid>` (l'id change à chaque modification). */
export async function referencesReels(userId: string): Promise<Set<string>> {
  if (!editionActivePour(userId)) return new Set();
  const l = await db.select({ ref: reelsEdito.metricoolRef, uuid: reelsEdito.providerContainerId }).from(reelsEdito)
    .where(and(eq(reelsEdito.userId, userId), isNotNull(reelsEdito.metricoolRef), gte(reelsEdito.updatedAt, new Date(Date.now() - RECUL_MS))));
  return new Set(l.flatMap((x) => [x.ref!, ...(x.uuid?.startsWith(PREFIXE_UUID_MC) ? [`uuid:${x.uuid.slice(PREFIXE_UUID_MC.length)}`] : [])]));
}
