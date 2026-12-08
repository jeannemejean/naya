// Whisper déduit le format de l'extension du fichier : un enregistrement du navigateur (webm)
// nommé « .m4a » n'est pas lu. L'extension suit donc le type MIME envoyé.
const EXTENSIONS: [RegExp, string][] = [
  [/^audio\/webm/i, "webm"], [/^audio\/ogg/i, "ogg"], [/^audio\/(mpeg|mp3)/i, "mp3"],
  [/^audio\/(wav|x-wav|wave)/i, "wav"], [/^audio\/(mp4|m4a|x-m4a|aac)/i, "m4a"],
];

export function nomAudio(mime: string | undefined): string {
  const ext = EXTENSIONS.find(([re]) => re.test(mime ?? ""))?.[1] ?? "m4a";
  return `recording.${ext}`;
}
