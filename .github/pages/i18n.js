// Idioma de la página: lo fija <html lang> (es/ o en/). t(es, en) elige el texto.
export const lang = document.documentElement.lang === "en" ? "en" : "es";
export const locale = lang === "en" ? "en-US" : "es-CL";
export const t = (es, en) => (lang === "en" ? en : es);
