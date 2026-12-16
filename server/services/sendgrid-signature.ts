// Signature des événements SendGrid (« Signed Event Webhook » : ECDSA P-256, SHA-256).
import { createPublicKey, verify } from "node:crypto";

/**
 * L'événement vient-il bien de SendGrid ? `cle` est la clé publique affichée par SendGrid (base64).
 * Signature calculée sur l'horodatage suivi du corps BRUT. Clé ou signature illisible : refusé.
 */
export function signatureSendgridValide(
  cle: string, corpsBrut: Buffer | undefined, signature: string | undefined, horodatage: string | undefined,
): boolean {
  if (!corpsBrut || !signature || !horodatage) return false;
  try {
    const publique = createPublicKey({ key: Buffer.from(cle, "base64"), format: "der", type: "spki" });
    return verify("sha256", Buffer.concat([Buffer.from(horodatage), corpsBrut]), publique, Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}
