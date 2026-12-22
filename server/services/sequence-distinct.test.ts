import { describe, it, expect } from "vitest";
import {
  roleEtapeLinkedin, tropProche, normaliserTexte, intentionDitInvitation, texteSignifiant,
  branchesExclusives, nextTropProcheState, lireGarde, etatGardeApercu, MAX_TROP_PROCHE_CONSECUTIFS, RAISON_TROP_PROCHE,
} from "./sequence-distinct";

const li = (condition = "always", intention: string | null = null) => ({ channel: "linkedin", condition, intention });
const em = (condition = "always") => ({ channel: "email", condition, intention: null });

describe("roleEtapeLinkedin", () => {
  it("séquence type : invitation (always) puis message (if_invite_accepted) puis relance", () => {
    const steps = [li("always"), li("if_invite_accepted"), li("always")];
    expect(roleEtapeLinkedin(steps, 0)).toBe("invitation");
    expect(roleEtapeLinkedin(steps, 1)).toBe("message_apres_acceptation");
    expect(roleEtapeLinkedin(steps, 2)).toBe("relance");
  });
  it("email : jamais de rôle LinkedIn", () => {
    expect(roleEtapeLinkedin([em(), li()], 0)).toBeNull();
  });
  it("première étape LinkedIn après des emails = invitation", () => {
    expect(roleEtapeLinkedin([em(), em("if_not_opened"), li("always")], 2)).toBe("invitation");
  });
  it("if_invite_not_accepted en première étape LinkedIn = invitation", () => {
    expect(roleEtapeLinkedin([em(), li("if_invite_not_accepted")], 1)).toBe("invitation");
  });
  it("if_invite_accepted prime sur une intention qui parle d'invitation", () => {
    expect(roleEtapeLinkedin([li("always"), li("if_invite_accepted", "invitation")], 1)).toBe("message_apres_acceptation");
  });
  it("étapes héritées (intention nulle, conditions always) : 1re = invitation, suivantes = relance", () => {
    const steps = [li(), li(), li()];
    expect(roleEtapeLinkedin(steps, 0)).toBe("invitation");
    expect(roleEtapeLinkedin(steps, 1)).toBe("relance");
  });
  it("l'intention ne désigne l'invitation que si aucune invitation n'existe avant", () => {
    // Étape 0 = message (if_invite_accepted), étape 1 « Invitation LinkedIn » → invitation.
    expect(roleEtapeLinkedin([li("if_invite_accepted"), li("always", "Invitation LinkedIn")], 1)).toBe("invitation");
    // Déjà une invitation avant → relance, même si l'intention dit « invitation ».
    expect(roleEtapeLinkedin([li("always"), li("always", "Nouvelle invitation")], 1)).toBe("relance");
  });
  it("index hors bornes → null", () => {
    expect(roleEtapeLinkedin([li()], 5)).toBeNull();
  });
});

describe("intentionDitInvitation", () => {
  it("reconnaît FR/EN, ignore l'après-acceptation", () => {
    expect(intentionDitInvitation("Invitation LinkedIn d'ouverture")).toBe(true);
    expect(intentionDitInvitation("Send connection request")).toBe(true);
    expect(intentionDitInvitation("Demande de connexion")).toBe(true);
    expect(intentionDitInvitation("Message après connexion")).toBe(false);
    expect(intentionDitInvitation("Follow-up after invite accepted")).toBe(false);
    expect(intentionDitInvitation("Email de valeur")).toBe(false);
    expect(intentionDitInvitation(null)).toBe(false);
  });
});

describe("normaliserTexte", () => {
  it("minuscules, sans accents ni ponctuation", () => {
    expect(normaliserTexte("  Élégant, n'est-ce pas ?! ")).toBe("elegant n est ce pas");
  });
});

describe("tropProche", () => {
  const invitation = "Bonjour Fred, le nom Petit Bivouac crée une vraie pause dans un rayon outdoor saturé. J'aimerais suivre ce que vous construisez à Grenoble. Jeanne";
  it("identiques (modulo casse/accents/ponctuation) → true", () => {
    expect(tropProche(invitation, invitation)).toBe(true);
    expect(tropProche("Élégant, vraiment !", "elegant vraiment")).toBe(true);
  });
  it("note d'invitation recopiée dans le message suivant → true", () => {
    expect(tropProche(invitation, `Merci d'avoir accepté ! ${invitation} Qu'en pensez-vous ?`)).toBe(true);
  });
  it("paraphrase (même vocabulaire réordonné) → true", () => {
    const para = "Fred, à Grenoble, Petit Bivouac : ce nom crée une vraie pause dans un rayon outdoor saturé. J'aimerais suivre ce que vous construisez. Jeanne";
    expect(tropProche(invitation, para)).toBe(true);
  });
  it("messages réellement différents → false", () => {
    const suite = "Merci Fred. Votre dernière collection mise sur la réparation plutôt que le neuf, c'est rare chez les marques de bivouac. Comment vos clients l'ont-ils reçue ? Jeanne";
    expect(tropProche(invitation, suite)).toBe(false);
  });
  it("texte vide → false", () => {
    expect(tropProche("", invitation)).toBe(false);
  });
});

describe("tropProche — noms propres et formules neutralisés (fix round 1)", () => {
  const neutres = ["Marie Dupont", "Marie", "Dupont", "Lumen Concept Store", "Lyon", "Jeanne", "Mejean"];
  it("paire du relecteur : deux messages courts qui ne partagent que noms, entreprise, ville et signature → PAS trop proches", () => {
    const a = "Bonjour Marie Dupont, votre boutique Lumen Concept Store Lyon m'intrigue. Jeanne Mejean";
    const b = "Bonjour Marie Dupont, une question sur Lumen Concept Store Lyon : la saison ? Jeanne Mejean";
    expect(tropProche(a, b, { neutres })).toBe(false);
  });
  it("une vraie paraphrase reste signalée malgré les noms retirés", () => {
    const a = "Bonjour Marie, votre façon de mettre en scène les créateurs locaux dans la vitrine de Lumen Concept Store donne envie d'entrer. J'aimerais suivre vos prochaines sélections. Jeanne";
    const b = "Marie, la façon dont Lumen Concept Store met en scène les créateurs locaux dans sa vitrine donne vraiment envie d'entrer. J'aimerais suivre vos sélections. Belle journée, Jeanne";
    expect(tropProche(a, b, { neutres })).toBe(true);
  });
  it("textes courts (< 6 mots porteurs) : seule l'égalité quasi exacte compte", () => {
    expect(tropProche("Bonjour Marie, ravie de vous lire. Jeanne", "Merci Marie, ravie de vous lire ! Jeanne Mejean", { neutres })).toBe(true);
    expect(tropProche("Marie, votre vitrine m'a arrêtée.", "Marie, votre vitrine change souvent ?", { neutres })).toBe(false);
  });
  it("texteSignifiant retire noms (expression et mots), formules de politesse, mais garde le fond", () => {
    expect(texteSignifiant("Bonjour Marie Dupont, votre boutique Lumen Concept Store m'intrigue. Bien à vous, Jeanne", { neutres }))
      .toBe("votre boutique m intrigue");
  });
});

describe("branchesExclusives", () => {
  it("paires opposées", () => {
    expect(branchesExclusives("if_invite_accepted", "if_invite_not_accepted")).toBe(true);
    expect(branchesExclusives("if_not_opened", "if_opened")).toBe(true);
    expect(branchesExclusives("if_clicked", "if_not_opened")).toBe(true);
  });
  it("branches compatibles", () => {
    expect(branchesExclusives("always", "if_invite_accepted")).toBe(false);
    expect(branchesExclusives("if_opened", "if_clicked")).toBe(false);
    expect(branchesExclusives(null, undefined)).toBe(false);
  });
});

describe("nextTropProcheState / lireGarde", () => {
  const now = new Date("2026-10-08T10:00:00Z");
  it("compte les blocages consécutifs et recule tant que le plafond n'est pas atteint", () => {
    const r = nextTropProcheState(0, now, 3_600_000);
    expect(r).toEqual({ abandon: false, consecutifs: 1, nextRunAt: new Date("2026-10-08T11:00:00Z") });
    expect(nextTropProcheState(1, now, 3_600_000).abandon).toBe(false);
  });
  it(`abandonne au ${MAX_TROP_PROCHE_CONSECUTIFS}e blocage consécutif`, () => {
    expect(MAX_TROP_PROCHE_CONSECUTIFS).toBe(3);
    expect(nextTropProcheState(2, now, 3_600_000)).toEqual({ abandon: true, consecutifs: 3, nextRunAt: null });
  });
  it("lireGarde tolère l'absence et les valeurs malformées", () => {
    expect(lireGarde({})).toBeNull();
    expect(lireGarde({ enrichedProfile: { linkedin: {} } })).toBeNull();
    expect(lireGarde({ enrichedProfile: { nayaSequence: { tropProcheConsecutifs: "2", stepId: 7, attention: RAISON_TROP_PROCHE } } }))
      .toEqual({ tropProcheConsecutifs: 2, stepId: 7, attention: RAISON_TROP_PROCHE });
  });
  it("raison visible conforme", () => {
    expect(RAISON_TROP_PROCHE).toBe("Naya n'arrive pas à écrire un message assez différent du précédent — à rédiger à la main.");
  });
});

describe("etatGardeApercu", () => {
  it("expose la raison et l'étape bloquée quand le moteur a renoncé", () => {
    const lead = { enrichedProfile: { nayaSequence: { tropProcheConsecutifs: 3, stepId: 12, attention: RAISON_TROP_PROCHE } } };
    expect(etatGardeApercu(lead, [11, 12, 13])).toEqual({ attention: RAISON_TROP_PROCHE, indexBloque: 1 });
  });
  it("rien à montrer tant que le moteur réessaie (compteur sans raison) ou sans garde", () => {
    expect(etatGardeApercu({ enrichedProfile: { nayaSequence: { tropProcheConsecutifs: 1, stepId: 12, attention: null } } }, [12]))
      .toEqual({ attention: null, indexBloque: -1 });
    expect(etatGardeApercu({}, [12])).toEqual({ attention: null, indexBloque: -1 });
  });
});

describe("tropProche — même accroche reprise (cas Sneha, oct. 2026)", () => {
  const neutres = ["Sneha", "Jeanne"];
  const note = "Sneha, la façon dont votre division fragrance construit une identité sensorielle cohérente m'a frappée. Comment pensez-vous l'équilibre entre héritage et renouveau ? Jeanne";
  it("le message après acceptation qui reprend l'ouverture de la note → trop proche", () => {
    const message = "Sneha, la façon dont votre division fragrance construit une narration sensorielle me fascine vraiment. Comment choisissez-vous l'émotion à ancrer en premier ?";
    expect(tropProche(note, message, { neutres })).toBe(true);
  });
  it("un message qui ne partage que des tournures vides reste distinct", () => {
    const message = "Merci d'avoir accepté. Une idée en passant : vos lancements d'automne gagneraient à montrer la matière avant le flacon. Est-ce que vous testez ce genre d'approche ?";
    expect(tropProche(note, message, { neutres })).toBe(false);
  });
});

// 22 déc. 2026, Hamideh Amiri : le message d'après acceptation doit confirmer le rendez-vous annoncé
// dans l'invitation. « next on saturday 16 january » (cinq mots de suite) le faisait refuser à chaque fois.
describe("tropProche — une date est un fait, pas une tournure", () => {
  const neutres = ["Hamideh Amiri", "Hamideh", "Amiri", "Viva La Gentil", "Jeanne", "Mejean"];
  const invitation = "Dear Hamideh, the name Viva La Gentil already does something interesting in French: it lands as an invitation before anyone has seen the collection. I will be at Who's Next on Saturday 16 January and would like to meet. Jeanne";
  it("le message qui confirme le rendez-vous de l'invitation n'est pas une redite", () => {
    const suite = "Thank you for connecting, Hamideh. I will come by the Viva La Gentil stand at Who's Next on Saturday 16 January. Who should I ask for on the day? Jeanne";
    expect(tropProche(suite, invitation, { neutres })).toBe(false);
  });
  it("de même en français", () => {
    expect(tropProche(
      "Merci pour la connexion. Je passerai bien vous voir à Maison&Objet le vendredi 15 janvier. Qui dois-je demander sur place ?",
      "Je serai à Maison&Objet le vendredi 15 janvier et j'aimerais passer voir votre stand avec une idée de campagne.",
    )).toBe(false);
  });
  it("le même message avec une autre date reste une redite", () => {
    expect(tropProche(invitation, invitation.replace("Saturday 16 January", "Friday 15 January"), { neutres })).toBe(true);
  });
  it("texteSignifiant retire les dates, pas les autres nombres ni « mars » ou « may » seuls", () => {
    expect(texteSignifiant("Rendez-vous le samedi 16 janvier 2027 au stand 12")).toBe("rendez vous le au stand 12");
    expect(texteSignifiant("See you on January 16th, or Friday")).toBe("see you on or");
    expect(texteSignifiant("You may like the Mars collection")).toBe("you may like the mars collection");
  });
});

// 22 déc. 2026 : la doctrine demande « en une ligne qui tu es » dans l'invitation, l'email ET le message
// d'après. Cette ligne se répète forcément : 11 refus sur 12 ce matin-là ne tenaient qu'à elle.
describe("tropProche — se présenter n'est pas se répéter", () => {
  const structure = "Agence JMD";
  const hamideh = { neutres: ["Hamideh Amiri", "Viva La Gentil", "Jeanne", "Mejean"], structure };
  const invitation = "Dear Hamideh, the name Viva La Gentil already does something interesting in French: it lands as an invitation before anyone has seen the collection. I work for the Agence JMD, a creative studio for fashion brands entering new markets. I will be at Who's Next on Saturday 16 January.";
  const suite = "Dear Hamideh,\n\nI run Agence JMD, a creative studio for fashion brands entering new markets.\n\nI will be at Who's Next on Saturday 16 January. Before I come, I would like to send you one idea: how to introduce Viva La Gentil to a French buyer or editor by using the London origin as the angle, not as something to explain away.\n\nWho is the right person to speak to on the stand that day?\n\nJeanne.";

  it("la même phrase de présentation ne suffit pas à refuser un message (vrais textes)", () => {
    expect(tropProche(suite, invitation, hamideh)).toBe(false);
    expect(tropProche(
      "Bonjour Marina,\n\nVotre publication du 20 décembre pose un problème que je connais bien : une fois la direction claire, il faut tenir le rythme.\n\nJe dirige l'Agence JMD, studio éditorial et créatif. Nous travaillons en back-office pour des marques qui ont une stratégie mais pas la capacité de la produire.",
      "Votre post sur le marketing construit par accumulation m'a interpellée : vous nommez exactement le problème que je vois de mon côté. Je dirige l'Agence JMD, studio éditorial et créatif. Jeanne.",
      { neutres: ["Marina Benkirane", "Jeanne", "Mejean"], structure },
    )).toBe(false);
  });
  it("la même accroche ou la même idée reste une redite, présentation ou pas", () => {
    const email = "I run Agence JMD, a creative studio. I have built one idea for this context: how to tell the story to a Parisian buyer. Would it be useful to share it before you arrive?";
    const redite = "I run Agence JMD, a creative studio. I have built one idea for a first appearance on the French market. Who is the right person to speak to on the stand that day?";
    expect(tropProche(redite, email, hamideh)).toBe(true);
  });
  it("un message recopié reste une redite, même s'il tient dans la phrase de présentation", () => {
    const a = "Je dirige l'Agence JMD, studio éditorial et créatif, et je voulais vous proposer une série de portraits d'artisans pour votre collection.";
    expect(tropProche(a, a.replace("je voulais", "j'aimerais"), { neutres: [], structure })).toBe(true);
  });
  it("sans nom de structure connu, rien ne change", () => {
    expect(tropProche(suite, invitation, { neutres: hamideh.neutres })).toBe(true);
    expect(tropProche(suite, invitation, { neutres: hamideh.neutres, structure: "  " })).toBe(true);
  });
});
