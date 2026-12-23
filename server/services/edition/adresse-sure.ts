// L'édito : télécharger une adresse choisie par quelqu'un d'autre (magazine ajouté, lien lu dans une
// page) sans jamais atteindre le réseau interne du serveur. https seulement, adresse publique, et la
// connexion part vers l'adresse IP VÉRIFIÉE : la redemander au DNS laisserait le temps de la changer.
// Un refus du site (401, 403, 429…) est une réponse : on ne réessaie pas autrement.
import { lookup } from "node:dns/promises";
import https from "node:https";
import { BlockList, isIP } from "node:net";
import type { Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

const RESERVEES = new BlockList();
for (const [ip, n] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) RESERVEES.addSubnet(ip, n, "ipv4");
// Hors 2000::/3, rien n'est public en IPv6 ; dedans, 6to4, Teredo et la documentation peuvent cacher une adresse interne.
const PUBLIQUES_V6 = new BlockList();
PUBLIQUES_V6.addSubnet("2000::", 3, "ipv6");
for (const [ip, n] of [["2001::", 32], ["2001:db8::", 32], ["2002::", 16]] as const) RESERVEES.addSubnet(ip, n, "ipv6");

export function adressePublique(ip: string): boolean {
  const famille = isIP(ip);
  if (famille === 4) return !RESERVEES.check(ip, "ipv4");
  return famille === 6 && PUBLIQUES_V6.check(ip, "ipv6") && !RESERVEES.check(ip, "ipv6");
}

export interface ReponseBrute { statut: number; entetes: Record<string, string | string[] | undefined>; corps: Readable }
export interface DepsTelechargement {
  resoudre(hote: string): Promise<string[]>;
  demander(url: URL, ip: string, signal: AbortSignal): Promise<ReponseBrute>;
}

const reelles: DepsTelechargement = {
  resoudre: async (hote) => (await lookup(hote, { all: true })).map((a) => a.address),
  demander: (url, ip, signal) => new Promise((ok, non) => {
    const famille = isIP(ip);
    const requete = https.get(url, {
      signal, agent: false,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; RSS reader)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/html;q=0.9, */*;q=0.5", "Accept-Language": "fr,en;q=0.8", "Accept-Encoding": "gzip, deflate, br" },
      lookup: (_h, o: any, suite: any) => (o?.all ? suite(null, [{ address: ip, family: famille }]) : suite(null, ip, famille)),
    }, (r) => ok({ statut: r.statusCode ?? 0, entetes: r.headers, corps: r }));
    requete.on("error", non);
  }),
};

export class AdresseRefusee extends Error {}
/** Le site a répondu, mais pas la page. */
export class ReponseSansPage extends Error {
  constructor(readonly statut: number) { super(`réponse ${statut}`); }
  /** Il ne veut pas de lecture automatique (interdit, trop d'appels, ou épreuve anti-robot). */
  get refus(): boolean { return [202, 401, 403, 429, 451, 503].includes(this.statut); }
}
const OCTETS_MAX = 4_000_000;
const DELAI_MS = 15_000;
const REDIRECTIONS_MAX = 4;

async function verifier(url: URL, d: DepsTelechargement): Promise<string> {
  if (url.protocol !== "https:") throw new AdresseRefusee("adresse non sécurisée (https attendu)");
  if (url.username || url.password || (url.port && url.port !== "443")) throw new AdresseRefusee("adresse non autorisée");
  const hote = url.hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(hote) ? [hote] : await d.resoudre(hote);
  if (!ips.length || !ips.every(adressePublique)) throw new AdresseRefusee("adresse non publique");
  return ips[0];
}

export interface Telecharge { url: string; type: string; octets: Buffer }

/** Le contenu d'une adresse publique, redirections comprises (chacune vérifiée). Lève sinon. */
export async function telecharger(adresse: string, d: DepsTelechargement = reelles, max = OCTETS_MAX): Promise<Telecharge> {
  const signal = AbortSignal.timeout(DELAI_MS);
  let url = new URL(adresse);
  for (let n = 0; n <= REDIRECTIONS_MAX; n++) {
    const ip = await verifier(url, d);
    const r = await d.demander(url, ip, signal);
    const vers = r.statut >= 300 && r.statut < 400 ? r.entetes.location : undefined;
    if (vers) {
      r.corps.destroy();
      url = new URL(String(vers), url);
      continue;
    }
    if (r.statut !== 200) { r.corps.destroy(); throw new ReponseSansPage(r.statut); }
    return { url: url.toString(), type: String(r.entetes["content-type"] ?? ""), octets: await lireCorps(r, max, signal) };
  }
  throw new Error("trop de redirections");
}

async function lireCorps(r: ReponseBrute, max: number, signal: AbortSignal): Promise<Buffer> {
  const code = String(r.entetes["content-encoding"] ?? "").toLowerCase();
  const filtre = code === "gzip" ? createGunzip() : code === "br" ? createBrotliDecompress() : code === "deflate" ? createInflate() : null;
  if (filtre) r.corps.on("error", (e) => filtre.destroy(e));
  const flux: Readable = filtre ? r.corps.pipe(filtre) : r.corps;
  const morceaux: Buffer[] = [];
  let taille = 0;
  try {
    // La taille se compte après décompression : un petit fichier peut en cacher un énorme.
    for await (const m of flux) {
      signal.throwIfAborted();
      taille += m.length;
      if (taille > max) throw new Error("contenu trop lourd");
      morceaux.push(Buffer.from(m));
    }
  } finally {
    flux.destroy();
    r.corps.destroy();
  }
  return Buffer.concat(morceaux);
}

/** Le texte d'une adresse, dans son encodage annoncé (en-tête, prologue XML ou meta), sinon UTF-8. */
export async function telechargerTexte(adresse: string, d: DepsTelechargement = reelles): Promise<string> {
  const { type, octets } = await telecharger(adresse, d);
  const debut = octets.subarray(0, 1024).toString("latin1");
  const charset = type.match(/charset=["']?([\w-]+)/i)?.[1] ?? debut.match(/<\?xml[^>]*encoding=["']([\w-]+)["']/i)?.[1] ?? debut.match(/<meta[^>]*charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
  try { return new TextDecoder(charset).decode(octets); } catch { return new TextDecoder().decode(octets); }
}
