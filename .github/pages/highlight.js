// Resaltado de sintaxis mínimo para JSON y TypeScript/JavaScript, sin dependencias.
// Recorre el texto de un <code> y lo reemplaza por <span class="tok-…">.

const KEYWORDS = new Set([
  "import", "export", "from", "const", "let", "var", "function", "return", "if", "else",
  "for", "of", "in", "new", "await", "async", "type", "interface", "as", "default", "throw",
  "try", "catch", "typeof", "instanceof", "class", "extends", "this",
]);
const LITERALS = new Set(["true", "false", "null", "undefined"]);

const TOKEN = new RegExp(
  [
    "(?<comment>//[^\\n]*|/\\*[\\s\\S]*?\\*/)",
    "(?<string>\"(?:[^\"\\\\\\n]|\\\\.)*\"|'(?:[^'\\\\\\n]|\\\\.)*'|`(?:[^`\\\\]|\\\\.)*`)",
    "(?<number>-?\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b)",
    "(?<word>[A-Za-z_$][\\w$]*)",
  ].join("|"),
  "g",
);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const span = (cls, s) => `<span class="tok-${cls}">${esc(s)}</span>`;

export function highlightCode(text) {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    out += esc(text.slice(last, m.index));
    last = m.index + m[0].length;
    const g = m.groups;
    if (g.comment) out += span("comment", g.comment);
    else if (g.string) {
      // Una cadena seguida de ":" es la clave de un objeto.
      const isKey = /^\s*:/.test(text.slice(last));
      out += span(isKey ? "key" : "string", g.string);
    } else if (g.number) out += span("number", g.number);
    else if (KEYWORDS.has(g.word)) out += span("keyword", g.word);
    else if (LITERALS.has(g.word)) out += span("literal", g.word);
    else if (/^\s*\(/.test(text.slice(last))) out += span("fn", g.word);
    else out += esc(g.word);
  }
  return out + esc(text.slice(last));
}

// Resalta el contenido de un <code>. Se omiten los comandos de shell.
export function highlight(code) {
  const text = code.textContent;
  if (/^(npm|bun|pnpm|yarn|npx)\s/.test(text)) return;
  code.innerHTML = highlightCode(text);
}

export function highlightAll(root = document) {
  root.querySelectorAll("pre > code").forEach(highlight);
}
