// Où en est la relation avec une personne : les dix étapes, à choisir dans sa fiche.
export const STAGES = [
  { key: 'identified', label: 'Identifié' },
  { key: 'messages_ready', label: 'Messages prêts' },
  { key: 'connection_sent', label: 'Contacté' },
  { key: 'connected', label: 'Connecté' },
  { key: 'followup1_sent', label: 'Suivi 1 envoyé' },
  { key: 'followup2_sent', label: 'Suivi 2 envoyé' },
  { key: 'in_discussion', label: 'En discussion' },
  { key: 'proposal_sent', label: 'Proposition' },
  { key: 'signed', label: 'Signé ✓' },
  { key: 'no_follow', label: 'Sans suite' },
] as const;
