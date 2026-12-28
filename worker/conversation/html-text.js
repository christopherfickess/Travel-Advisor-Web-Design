// For the few emails that come as HTML only: their words, with line breaks. What comes out is
// shown as text and never as HTML, so this doesn't have to make anything safe.
const MOST_HTML = 100000;
const NAMED = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const decode = (text) =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{1,10}));/gi, (entity, decimal, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? entity;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

export const htmlToText = (html) =>
  decode(
    html
      .slice(0, MOST_HTML)
      .replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/\s+/g, " ")
      .replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d|blockquote|hr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, "")
  )
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
