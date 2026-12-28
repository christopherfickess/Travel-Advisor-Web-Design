// Email programs put the earlier emails under an answer. This finds where they start, so the
// admin page can fold them away.
const isQuote = (line) => line.startsWith(">");

// "On Mon, Dec 28, 2026 at 9:15 AM Pat Lee <pat@example.com> wrote:", which can run over three lines.
const isAttribution = (lines) => [1, 2, 3].some((count) => /^On (?=.*\d).{6,300} wrote:$/.test(lines.slice(0, count).join(" ").trim()));
// Outlook starts with "From:", "Sent:" and so on instead.
const isHeader = ([first, ...next]) => /^\*?From:/.test(first) && next.slice(0, 4).some((line) => /^\*?(Sent|Date|To|Subject):/.test(line));

function startsQuote(lines) {
  const [line, next = ""] = [lines[0], lines.slice(1).find((other) => other.trim())];
  if (isQuote(line) || /^-{2,} ?Original Message ?-{2,}$/i.test(line.trim())) return true;
  if (/^_{20,}$/.test(line.trim()) && /^\*?From:/.test(next)) return true;
  // In other languages, the line above the quote still ends like this.
  return isAttribution(lines) || isHeader(lines) || (/:\s*$/.test(line) && isQuote(next));
}

// Shows everything when in doubt: when nothing is above the quote, or when they wrote between the quoted lines.
export function splitQuoted(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((line, index) => startsQuote(lines.slice(index, index + 8)));
  const fresh = lines.slice(0, Math.max(start, 0)).join("\n").trim();
  const rest = lines.slice(start);
  const firstQuote = rest.findIndex(isQuote);
  const wroteBetween = firstQuote >= 0 && rest.slice(firstQuote).some((line) => line.trim() && !isQuote(line));
  return start < 0 || !fresh || wroteBetween ? { text, quoted: "" } : { text: fresh, quoted: rest.join("\n").trim() };
}
