// Un refus attendu d'un geste sur une stratégie. L'écran écrit sa phrase d'après `code` ; `message` sert
// aux journaux et à qui ne connaît pas le code.
export type RefusGeste = { ok: false; status: number; code: string; message: string };
export const refus = (status: number, code: string, message: string): RefusGeste => ({ ok: false, status, code, message });
