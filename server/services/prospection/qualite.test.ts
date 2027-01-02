import { describe, it, expect } from "vitest";
import { controlerMessage, estBloquant, rejuger, resteARevoir, type Defaut } from "./qualite";

const codes = (d: Defaut[]) => d.map((x) => x.code);
const ctx = (over: Partial<Parameters<typeof controlerMessage>[1]> = {}) => ({
  entreprise: "Estée Lauder", liensAutorises: [] as string[], premiereTouche: false, ...over,
});

describe("contrôle qualité, couche 1 : la séquence « Sneha » est rejetée", () => {
  it("l'invitation : question de réflexion, genre, aucune mention de l'entreprise", () => {
    const body = "Sneha, la façon dont votre division fragrance construit une identité sensorielle cohérente m'a frappée. Comment pensez-vous l'équilibre entre héritage et renouveau ? Jeanne";
    const d = codes(controlerMessage({ role: "invitation", canal: "linkedin", body }, ctx({ premiereTouche: true })));
    expect(d).toContain("question_reflexion");
    expect(d).toContain("tic");
    expect(d).toContain("sans_entreprise");
  });

  it("la relance qui avoue le tracking", () => {
    const body = "Bonjour Sneha, Vous avez jeté un œil à mon message précédent, ce qui m'a donné envie de revenir vers vous plus directement. Est-ce qu'il y a un brief en cours ? Jeanne";
    expect(codes(controlerMessage({ role: "relance", canal: "email", body, subject: "Une question" }, ctx()))).toContain("tracking");
  });

  it("l'objet poétique", () => {
    const d = codes(controlerMessage({
      role: "email_ouverture", canal: "email",
      subject: "Parfum et désir : ce que la saison dit avant les mots",
      body: "Bonjour Sneha, ".repeat(30),
    }, ctx()));
    expect(d).toContain("objet");
  });

  it("le tic « résonner avec »", () => {
    const body = "Je serais heureuse d'en parler pour voir si ce que je fais peut résonner avec ce que vous construisez. Jeanne";
    expect(codes(controlerMessage({ role: "relance", canal: "linkedin", body }, ctx()))).toContain("tic");
  });

  it("un lien qui ne vient ni de la preuve ni des consignes", () => {
    const body = "Voici un cas proche : https://exemple.com/cas. Je vous l'envoie ? Jeanne";
    expect(codes(controlerMessage({ role: "relance", canal: "linkedin", body }, ctx()))).toContain("lien_inconnu");
    expect(codes(controlerMessage({ role: "relance", canal: "linkedin", body }, ctx({ liensAutorises: ["https://exemple.com/cas"] })))).not.toContain("lien_inconnu");
  });

  it("un lien sans http (domaine nu) qui ne vient pas d'une preuve est repéré", () => {
    const body = "Tout est sur monsite.fr/offre et calendly.com/jeanne. Je vous l'envoie ? Jeanne";
    expect(codes(controlerMessage({ role: "relance", canal: "linkedin", body }, ctx()))).toContain("lien_inconnu");
    expect(codes(controlerMessage({ role: "relance", canal: "linkedin", body: "Le cas est ici : jmd.fr/cas. Jeanne" }, ctx({ liensAutorises: ["https://jmd.fr/cas"] })))).not.toContain("lien_inconnu");
  });

  it("une abréviation ou une phrase normale n'est pas prise pour un lien", () => {
    const body = "Bonjour Marie, j'ai vu le lancement, p.ex. la gamme 2026. Je vous l'envoie ? Jeanne, jeanne@jmd.fr";
    expect(codes(controlerMessage({ role: "relance", canal: "linkedin", body }, ctx()))).not.toContain("lien_inconnu");
  });

  it("les tournures neutres en tête de phrase ne sont pas des adjectifs de genre", () => {
    for (const body of [
      "Intéressant de voir votre lancement. Jeanne",
      "Heureusement que la gamme sort au printemps. Jeanne",
      "Impressionnant de voir la collection. Jeanne",
      "Touchant de lire votre post. Jeanne",
      "Interessant pour la suite. Jeanne",
    ]) {
      expect(codes(controlerMessage({ role: "relance", canal: "linkedin", body }, ctx())), body).not.toContain("genre");
    }
  });

  it("un placeholder et un tiret long", () => {
    const d = codes(controlerMessage({ role: "relance", canal: "linkedin", body: "Bonjour [prénom] — voici l'idée. Jeanne" }, ctx()));
    expect(d).toContain("placeholder");
    expect(d).toContain("tiret");
  });

  it("une variable non remplacée dans l'objet, ou entre accolades simples", () => {
    const email = (subject: string, body: string) => codes(controlerMessage({ role: "relance", canal: "email", subject, body }, ctx()));
    expect(email("Une idée pour {{company}}", "Bonjour Marie, voici l'idée. Jeanne")).toContain("placeholder");
    expect(email("Une idée pour Maison X", "Bonjour {firstName}, voici l'idée. Jeanne")).toContain("placeholder");
    expect(email("Une idée pour Maison X", "Bonjour Marie, voici l'idée. Jeanne")).not.toContain("placeholder");
  });

  it("un adjectif accordé en tête de phrase (« Ravie d'être connectée »)", () => {
    const body = "Bonjour Marie, je dirige JMD. Ravie d'être connectée. Jeanne";
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body }, ctx({ entreprise: null })))).toContain("genre");
  });

  it("une note LinkedIn trop longue", () => {
    const body = "a".repeat(301);
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body }, ctx()))).toContain("trop_long");
  });

  it("un email d'ouverture trop court ou trop long", () => {
    expect(codes(controlerMessage({ role: "email_ouverture", canal: "email", subject: "Marc Jacobs et JMD", body: "Bonjour, un mot. Jeanne" }, ctx()))).toContain("trop_court");
    expect(codes(controlerMessage({ role: "email_ouverture", canal: "email", subject: "Marc Jacobs et JMD", body: "mot ".repeat(130) }, ctx()))).toContain("trop_long");
  });

  it("chaque défaut porte une raison lisible", () => {
    const d = controlerMessage({ role: "relance", canal: "linkedin", body: "[x]" }, ctx());
    expect(d.every((x) => x.raison.length > 10)).toBe(true);
  });
});

describe("contrôle qualité, couche 1 : un bon message passe", () => {
  it("message court, identité, déclencheur nommé, demande facile", () => {
    const body = "Bonjour Sneha, je dirige JMD, on accompagne des maisons de beauté sur leurs contenus. Le lancement de Daisy Wild chez Marc Jacobs m'a donné une idée de série courte pour vous. Je vous l'envoie ? Jeanne";
    expect(controlerMessage({ role: "premier_message", canal: "linkedin", body }, ctx({ entreprise: "Marc Jacobs", premiereTouche: true }))).toEqual([]);
  });

  it("une entreprise inconnue ne déclenche pas « sans_entreprise »", () => {
    const body = "Bonjour, je dirige JMD. Le lancement de votre gamme m'a donné une idée. Je vous l'envoie ? Jeanne";
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body }, ctx({ entreprise: null, premiereTouche: true })))).not.toContain("sans_entreprise");
  });
});

describe("contrôle qualité : email en paragraphes, sans signature", () => {
  const body = [
    "Bonjour Claire,",
    "Estée Lauder lance une nouvelle ligne de parfums cet automne et la campagne de lancement passe beaucoup par Instagram.",
    "Je dirige une agence de communication digitale à Lyon qui accompagne des marques de beauté sur leurs lancements.",
    "J'ai une idée précise de série courte pour présenter la ligne, pensée pour vos formats actuels et votre ton.",
    "Je vous l'envoie ?",
  ].join("\n\n");
  it("est accepté tel quel (finit sur la question, aucun prénom en signature)", () => {
    expect(controlerMessage({ role: "email_ouverture", canal: "email", body, subject: "Estée Lauder automne" }, ctx({ premiereTouche: true }))).toEqual([]);
  });
  it("repère toujours l'adjectif accordé en tête de paragraphe", () => {
    // Juste après « Bonjour Claire, » + ligne vide : aucune ponctuation forte avant.
    const b = body.replace("Bonjour Claire,\n\nEstée", "Bonjour Claire,\n\nRavie de voir qu'Estée");
    expect(codes(controlerMessage({ role: "email_ouverture", canal: "email", body: b, subject: "Estée Lauder automne" }, ctx()))).toContain("genre");
  });
});

describe("actualité et nom de la structure (30 nov. 2026)", () => {
  const AUJ = new Date("2026-11-30T10:00:00Z");
  const c = (over = {}) => ctx({ entreprise: "L'Oréal", aujourdhui: AUJ, nomStructure: "Agence JMD", ...over });

  it("une saison ou une campagne d'une année passée est signalée", () => {
    for (const body of [
      "Bonjour Lauren, avec les lancements printemps 2025, la cohérence de L'Oréal se joue maintenant.",
      "Bonjour Lauren, votre collection SS25 chez L'Oréal était forte.",
      "Bonjour Lauren, la campagne de juin 2025 de L'Oréal a beaucoup circulé.",
    ]) expect(codes(controlerMessage({ role: "premier_message", canal: "linkedin", body }, c()))).toContain("date_perimee");
  });

  it("l'année en cours, la suivante, ou une année d'histoire (« depuis 2005 ») passent", () => {
    for (const body of [
      "Bonjour Lauren, la collection printemps 2027 de L'Oréal se prépare.",
      "Bonjour Lauren, L'Oréal publie depuis 2005, et la capsule de novembre 2026 change le ton.",
    ]) expect(codes(controlerMessage({ role: "premier_message", canal: "linkedin", body }, c()))).not.toContain("date_perimee");
  });

  it("le nom abrégé ou en minuscules est signalé ; le nom complet passe", () => {
    const abrege = "Lauren, je dirige JMD, studio éditorial. L'Oréal prépare sa saison. Jeanne";
    const minuscules = "Lauren, L'Oréal prépare sa saison. Jeanne, agence JMD.";
    const bon = "Lauren, je travaille pour l'Agence JMD. L'Oréal prépare sa saison. Jeanne";
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body: abrege }, c()))).toContain("nom_abrege");
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body: minuscules }, c()))).toContain("nom_abrege");
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body: bon }, c()))).not.toContain("nom_abrege");
  });

  it("un nom d'un seul mot n'est jamais « abrégé »", () => {
    const body = "Lauren, je travaille pour Lumen. L'Oréal prépare sa saison.";
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body }, c({ nomStructure: "Lumen" })))).not.toContain("nom_abrege");
  });
});

// 21 déc. 2026, campagne 15 réglée en anglais : deux textes réels passés sans défaut.
describe("contrôle qualité : la langue fixée par la campagne", () => {
  const LINKEDIN_FR = "Bonjour Hamideh, vous exposez à Who's Next le 16 janvier et je serai là ce samedi-là. Je dirige l'Agence JMD, studio éditorial pour les marques mode et lifestyle. J'ai une idée pour Viva La Gentil sur ce premier rendez-vous français. Jeanne.";
  const EMAIL_SALUTATION_FR = "Bonjour Hamideh,\n\nYou are showing at Who's Next on 16 January, the moment a French buyer first meets Viva La Gentil.\n\nWould it be useful if I shared my idea before the show?";
  const EMAIL_EN = "Hi Hamideh,\n\nYou are showing at Who's Next on 16 January, the moment a French buyer first meets Viva La Gentil.\n\nWould it be useful if I shared my idea before the show?";
  const c = (langue?: "fr" | "en") => ctx({ entreprise: "Viva La Gentil", ...(langue ? { langue } : {}) });

  it("un message en français dans une campagne en anglais est un défaut « langue »", () => {
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body: LINKEDIN_FR }, c("en")))).toContain("langue");
  });
  it("une salutation française devant un corps anglais aussi", () => {
    expect(codes(controlerMessage({ role: "email_ouverture", canal: "email", body: EMAIL_SALUTATION_FR, subject: "Viva La Gentil at Who's Next" }, c("en")))).toContain("langue");
  });
  it("un message entièrement en anglais passe", () => {
    expect(codes(controlerMessage({ role: "email_ouverture", canal: "email", body: EMAIL_EN, subject: "Viva La Gentil at Who's Next" }, c("en")))).not.toContain("langue");
  });
  it("sans langue fixée par la campagne, rien ne change", () => {
    expect(codes(controlerMessage({ role: "invitation", canal: "linkedin", body: LINKEDIN_FR }, c()))).not.toContain("langue");
  });
});

// 23 déc. 2026 : « Viva La Gentil at Who's Next » refusé, le nom de la marque prenait trois mots sur cinq.
describe("contrôle qualité : la longueur de l'objet", () => {
  const objet = (subject: string, entreprise: string | null) => codes(controlerMessage(
    { role: "email_ouverture", canal: "email", subject, body: "Bonjour Hamideh, une phrase simple. ".repeat(14) }, ctx({ entreprise })));

  it("le nom de l'entreprise compte pour un seul mot, forme juridique ou pas", () => {
    expect(objet("Viva La Gentil at Who's Next", "VIVA LA GENTIL LIMITED")).not.toContain("objet");
    expect(objet("TSL Outdoor, votre poste en communication", "TSL Outdoor")).not.toContain("objet");
  });

  it("un objet trop long le reste, avec ou sans ce nom", () => {
    expect(objet("Viva La Gentil at Who's Next in January 2027", "VIVA LA GENTIL LIMITED")).toContain("objet");
    expect(objet("Une idée pour votre prochaine saison", "TSL Outdoor")).toContain("objet");
    expect(objet("Une idée pour votre prochaine saison", null)).toContain("objet");
  });

  it("le nom seul reste un objet permis, un seul mot non", () => {
    expect(objet("Viva La Gentil", "VIVA LA GENTIL LIMITED")).not.toContain("objet");
    expect(objet("Bonjour", "TSL Outdoor")).toContain("objet");
  });
});

// 23 déc. 2026 : « 1 500 à 2 500 euros » et « quatre à six contenus » par mois, donnés nulle part.
describe("contrôle qualité : les chiffres inventés", () => {
  const body = "Bonjour Marina, un bloc mensuel, c'est quatre à six contenus, pour 1 500 euros. C'est un sujet pour vous ? Jeanne";
  const m = { role: "relance" as const, canal: "linkedin" as const, body };

  it("un prix ou un volume absent des sources est un défaut, cité dans la raison", () => {
    const d = controlerMessage(m, ctx({ sourcesChiffres: "Grille de prix courte d'un bloc mensuel de contenus." })).find((x) => x.code === "chiffre_invente");
    expect(d?.raison).toContain("« 1 500 euros »");
    expect(d?.raison).toContain("« quatre à six contenus »");
  });

  it("le même message passe quand la campagne donne ces chiffres", () => {
    expect(codes(controlerMessage(m, ctx({ sourcesChiffres: "Bloc mensuel : 4 à 6 contenus, 1 500 € HT." })))).not.toContain("chiffre_invente");
  });

  it("l'objet est contrôlé aussi", () => {
    const d = controlerMessage({ ...m, canal: "email", subject: "Bloc à 900 euros", body: "Bonjour Marina, une phrase simple." }, ctx({ sourcesChiffres: "" }));
    expect(codes(d)).toContain("chiffre_invente");
  });

  it("un texte écrit à la main (sources non fournies) n'est jamais jugé là-dessus", () => {
    expect(codes(controlerMessage(m, ctx()))).not.toContain("chiffre_invente");
  });
});

// 28 déc. 2026 : la relecture IA refusait 13 invitations sur 14, et sa réserve de style bloquait la
// validation de Jeanne autant qu'une vraie faute.
describe("resteARevoir : une faute bloque, une réserve de la relecture s'affiche", () => {
  const msg = (codes: string[], p: object = {}) => ({ qualite: "a_revoir", edited: false, defauts: codes.map((code) => ({ code, raison: "r" })), ...p });
  it("une réserve de la relecture seule ne bloque pas", () => {
    expect(resteARevoir(msg(["relecture", "relecture"]))).toBe(false);
  });
  it("une faute relevée par le code bloque, seule ou avec une réserve", () => {
    expect(resteARevoir(msg(["objet"]))).toBe(true);
    expect(resteARevoir(msg(["relecture", "chiffre_invente"]))).toBe(true);
  });
  it("à revoir sans raison connue : bloque", () => {
    expect(resteARevoir(msg([]))).toBe(true);
    expect(resteARevoir(msg([], { defauts: null }))).toBe(true);
  });
  it("un texte écrit à la main, ou jugé bon, ne bloque jamais", () => {
    expect(resteARevoir(msg(["objet"], { edited: true }))).toBe(false);
    expect(resteARevoir(msg(["objet"], { qualite: "ok" }))).toBe(false);
    expect(resteARevoir(null)).toBe(false);
  });
});

// 28 déc. 2026 : l'objet « Viva La Gentil at Who's Next », refusé par la règle du 22 décembre, restait
// « à revoir » alors que la règle corrigée le lendemain l'accepte.
describe("rejuger : un reproche gardé ne vaut que si la règle d'aujourd'hui le fait encore", () => {
  const touche = { role: "email_ouverture" as const, canal: "email" as const, entreprise: "VIVA LA GENTIL LIMITED" };
  const corps = "Dear Hamideh, Viva La Gentil is at Who's Next in three weeks. I run Agence JMD, a creative studio, and I will be at the show on Saturday 16 January with one idea ready for you: how a London origin and a French ambition can become your angle for buyers. Would it be useful if I shared it?";
  const garde = (subject: string, codes: string[]) => ({ body: corps, subject, edited: false, qualite: "a_revoir", defauts: codes.map((code) => ({ code, raison: "r" })) });
  it("un objet que la règle accepte maintenant n'est plus retenu", () => {
    const r = rejuger(garde("Viva La Gentil at Who's Next", ["objet"]), touche);
    expect(r).toMatchObject({ qualite: "ok", defauts: [] });
    expect(resteARevoir(r)).toBe(false);
  });
  it("un objet encore trop long reste retenu", () => {
    const m = garde("One idea for your very first Paris show", ["objet"]);
    expect(rejuger(m, touche)).toEqual(m);
  });
  it("ne lève que le reproche périmé, et garde ce que le texte seul ne permet pas de rejuger", () => {
    const r = rejuger(garde("Viva La Gentil at Who's Next", ["objet", "chiffre_invente"]), touche);
    expect(r).toMatchObject({ qualite: "a_revoir", defauts: [{ code: "chiffre_invente" }] });
  });
  it("n'ajoute jamais un reproche, et laisse passer l'absence de message", () => {
    const bon = { ...garde("One idea for your very first Paris show", []), qualite: "ok" };
    expect(rejuger(bon, touche)).toEqual(bon);
    expect(rejuger(undefined, touche)).toBeUndefined();
  });
});

describe("durée relative : fausse le jour de l'envoi", () => {
  const ctx = { liensAutorises: [], premiereTouche: false };
  const codes = (body: string) => controlerMessage({ role: "invitation", canal: "linkedin", body }, ctx).map((d) => d.code);
  it("signalée à l'écriture, pour que le message donne la date", () => {
    expect(codes("Dear Yvonne, Who's Next is three weeks away. Jeanne")).toContain("duree_relative");
    expect(codes("Dear Yvonne, Who's Next is on 16 January. Jeanne")).not.toContain("duree_relative");
  });
  it("ni elle ni sa correction ne retiennent un message", () => {
    expect(estBloquant({ code: "duree_relative" })).toBe(false);
    expect(estBloquant({ code: "duree_corrigee" })).toBe(false);
    expect(estBloquant({ code: "langue" })).toBe(true);
    expect(estBloquant(null)).toBe(true);
  });
});

