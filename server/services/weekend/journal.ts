/** Ce qui peut aller au journal : une erreur de base porte les valeurs écrites après « params: ». */
export const avantParams = (e: unknown) => String((e as Error)?.message ?? e).split(/\bparams:/)[0].trim().slice(0, 200);
