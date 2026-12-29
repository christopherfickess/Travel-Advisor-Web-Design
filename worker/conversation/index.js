// Answering visitors from the admin page. An admin's reply goes out by email, and its reply address
// holds a key, so what the visitor writes back comes in here (receiveAnswer) and lands under the same message.
// Visitors with an account can also read the replies there and answer them (answerFromAccount).
// site.js holds what is different on each site.
import PostalMime from "postal-mime";
import { deliver, emailIsOn, escapeHtml } from "../account/emails.js";
import { ApiError, FieldError, json, now } from "../account/http.js";
import { requireSession } from "../account/sessions.js";
import { htmlToText } from "./html-text.js";
import { splitQuoted } from "./quoted.js";
import { ACCOUNT_LINK, ACCOUNT_LIST, ADMIN_LINK, FROM_NAME, SENT_WITH, STATUS_AFTER_ANSWER, STATUS_AFTER_REPLY, SUBJECT, TABLE } from "./site.js";

const MOST = 200; // emails in one conversation
const MOST_SHOWN = 2000; // on the whole page
const MOST_REPLY = 5000; // also in the admin page's form
const MOST_FROM_ACCOUNT = 20; // answers a visitor can send in a day, because each one emails the owner
const MOST_ANSWER = 10000;
const MOST_QUOTED = 10000;
const KEY_LETTERS = "abcdefghijklmnopqrstuvwxyz234567"; // no capitals, because some email programs change them

// REPLIES_ON is set by tools/setup-replies.mjs, once answers can reach this site. Before that they would bounce.
export const canReply = (env) => Boolean(env.REPLIES_ON) && emailIsOn(env);

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (byte) => KEY_LETTERS[byte % 32]).join("");
const tidy = (text, most) => String(text ?? "").replace(/\r\n?/g, "\n").trim().slice(0, most);

// Adds the emails to the messages they are about, oldest first.
export async function withConversations(env, messages) {
  const { results } = await env.DB.prepare("SELECT id, parent_id AS parent, from_visitor AS fromVisitor, sender, text, files, created_at AS createdAt FROM conversation ORDER BY id DESC LIMIT ?").bind(MOST_SHOWN).all();
  const { results: inAccounts } = await env.DB.prepare(`SELECT received_id AS id FROM ${ACCOUNT_LIST} WHERE received_id IS NOT NULL`).all();
  const inAccount = new Set(inAccounts.map(({ id }) => id));
  const byParent = Map.groupBy(results.reverse(), ({ parent }) => parent);
  const entry = ({ parent, fromVisitor, text, ...rest }) => ({ ...rest, fromVisitor: Boolean(fromVisitor), ...(fromVisitor ? splitQuoted(text) : { text, quoted: "" }) });
  return messages.map((message) => ({ ...message, waiting: Boolean(message.waiting), inAccount: inAccount.has(message.id), conversation: (byParent.get(message.id) ?? []).map(entry) }));
}

// For the visitor's own download of their data.
export async function exportConversation(env, parentId) {
  const { results } = await env.DB.prepare("SELECT from_visitor AS fromVisitor, text, files, created_at AS createdAt FROM conversation WHERE parent_id = ? ORDER BY id").bind(parentId).all();
  return results.map(({ fromVisitor, text, files, createdAt }) => ({ from: fromVisitor ? "you" : FROM_NAME, text, ...(files && { files }), sent: new Date(createdAt * 1000).toISOString() }));
}

// Everything written before, newest first, the way email programs do it.
function historyOf(message, entries) {
  const parts = [{ fromVisitor: true, text: message.message || "(no message)", createdAt: message.created_at }, ...entries].reverse().map(({ fromVisitor, text, createdAt }) => ({
    who: `On ${new Date(createdAt * 1000).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })}, ${fromVisitor ? message.name : FROM_NAME} wrote:`,
    text: fromVisitor ? splitQuoted(text).text : text,
  }));
  let room = MOST_QUOTED;
  return parts.filter(({ text }) => (room -= text.length) >= 0);
}

function emailOf(text, history, inAccount) {
  const ending = `You can answer by replying to this email${inAccount ? ` or in your account:\n${ACCOUNT_LINK}\n` : ". "}You get it because you wrote to us with ${SENT_WITH}.`;
  const inHtml = (words) => escapeHtml(words).replaceAll("\n", "<br>");
  return {
    text: [text, `-- \n${ending}`, ...history.map(({ who, text: words }) => `${who}\n${words.split("\n").map((line) => `> ${line}`).join("\n")}`)].join("\n\n"),
    html: [`<p>${inHtml(text)}</p>`, `<p><small>${inHtml(ending).replace(ACCOUNT_LINK, `<a href="${ACCOUNT_LINK}">$&</a>`)}</small></p>`, ...history.map(({ who, text: words }) => `<p>${inHtml(who)}</p>\n<blockquote>${inHtml(words)}</blockquote>`)].join("\n"),
  };
}

// body.seen is the newest entry on the admin's page. An answer that came in after it keeps waiting.
export async function sendReply(request, env, body) {
  if (!canReply(env)) throw new ApiError(503, "Replies from this page aren't set up yet. The repository's README says how.");
  const text = String(body.text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) throw new FieldError("text", "Write your reply first.");
  if (text.length > MOST_REPLY) throw new FieldError("text", `Keep a reply to ${MOST_REPLY.toLocaleString("en-US")} characters.`);

  const message = await env.DB.prepare(`UPDATE ${TABLE} SET reply_key = COALESCE(reply_key, ?) WHERE id = ? RETURNING id, name, email, message, created_at, reply_key`).bind(newKey(), Number(body.id) || 0).first();
  if (!message) throw new ApiError(404, "That message isn't there any more.");
  const { results: earlier } = await env.DB.prepare("SELECT from_visitor AS fromVisitor, text, email_id AS emailId, created_at AS createdAt FROM conversation WHERE parent_id = ? ORDER BY id").bind(message.id).all();
  // Saved first, so a reply is never sent without being kept.
  const added = await env.DB.prepare("INSERT INTO conversation (parent_id, from_visitor, text, created_at) SELECT ?1, 0, ?2, ?3 WHERE (SELECT COUNT(*) FROM conversation WHERE parent_id = ?1) < ?4 RETURNING id").bind(message.id, text, now(), MOST).first();
  if (!added) throw new ApiError(400, "This conversation has as many emails as it can hold. Go on in your own email.");

  const inAccount = Boolean(await env.DB.prepare(`SELECT 1 FROM ${ACCOUNT_LIST} WHERE received_id = ?`).bind(message.id).first());
  const latest = earlier.findLast(({ emailId }) => emailId)?.emailId;
  const [mailbox, domain] = env.REPLY_ADDRESS.split("@");
  try {
    await deliver(env, {
      from: FROM_NAME,
      to: message.email,
      replyTo: `${mailbox}+${message.reply_key}@${domain}`,
      // Gmail distrusts a "Re:" on an email that doesn't answer another one.
      subject: `${latest ? "Re: " : ""}${SUBJECT}`,
      ...(latest && { headers: { "In-Reply-To": latest, References: latest } }),
      ...emailOf(text, historyOf(message, earlier), inAccount),
    });
  } catch (error) {
    await env.DB.prepare("DELETE FROM conversation WHERE id = ?").bind(added.id).run();
    throw error;
  }
  await env.DB.batch([
    env.DB.prepare(`UPDATE ${TABLE} SET status = ${STATUS_AFTER_REPLY}, waiting = 0 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM conversation WHERE parent_id = ?1 AND from_visitor = 1 AND id > ?2)`).bind(message.id, Number(body.seen) || 0),
    env.DB.prepare(`UPDATE ${TABLE} SET unread = 1 WHERE id = ?`).bind(message.id),
  ]);
  return json({ ok: true });
}

// Tells the owner that somebody answered. The answer itself is safe by then, so this never throws.
async function tellOwner(env, message, text, files) {
  try {
    await env.CONTACT_EMAIL.send({
      from: { email: env.CONTACT_FROM, name: FROM_NAME },
      to: env.CONTACT_TO,
      replyTo: { email: message.email, name: message.name },
      subject: `${message.name} wrote back`,
      text: [`${message.name} wrote:`, text || "(no text)", ...(files ? [`Attached: ${files}. The original email comes separately.`] : []), `To keep everything in one place, answer on the admin page:\n${ADMIN_LINK}${message.id}`].join("\n\n"),
    });
  } catch (error) {
    console.error("The owner was not told about an answer:", error.message);
  }
}

// Adds our replies, and what was answered, to a visitor's own list. canAnswer is false once the message is deleted.
export async function withReplies(env, userId, sent) {
  const [{ results: received }, { results: entries }] = await env.DB.batch([
    env.DB.prepare(`SELECT ${ACCOUNT_LIST}.id, received_id AS parent, unread FROM ${ACCOUNT_LIST} JOIN ${TABLE} ON ${TABLE}.id = received_id WHERE ${ACCOUNT_LIST}.user_id = ?1 AND ${TABLE}.user_id = ?1`).bind(userId),
    env.DB.prepare(`SELECT conversation.id, parent_id AS parent, from_visitor AS fromVisitor, sender, text, files, conversation.created_at AS createdAt FROM conversation JOIN ${TABLE} ON ${TABLE}.id = parent_id WHERE user_id = ? ORDER BY conversation.id DESC LIMIT ?`).bind(userId, MOST_SHOWN),
  ]);
  const byId = new Map(received.map((row) => [row.id, row]));
  const byParent = Map.groupBy(entries.reverse(), ({ parent }) => parent);
  const entry = ({ parent, fromVisitor, text, ...rest }) => ({ ...rest, fromVisitor: Boolean(fromVisitor), text: fromVisitor ? splitQuoted(text).text : text });
  return sent.map((item) => {
    const row = byId.get(item.id);
    return { ...item, canAnswer: Boolean(row), unread: Boolean(row?.unread), conversation: (byParent.get(row?.parent) ?? []).map(entry) };
  });
}

// body.id is the entry in the visitor's own list, so nobody can write under somebody else's.
const findOwn = (env, userId, id) =>
  env.DB.prepare(`SELECT ${TABLE}.id, name, email FROM ${TABLE} JOIN ${ACCOUNT_LIST} ON received_id = ${TABLE}.id WHERE ${ACCOUNT_LIST}.id = ?1 AND ${ACCOUNT_LIST}.user_id = ?2 AND ${TABLE}.user_id = ?2`).bind(Number(id) || 0, userId).first();

// body.seen is the newest entry on the visitor's page. A reply that came in after it stays unread.
const markRead = (env, id, seen) =>
  env.DB.prepare(`UPDATE ${TABLE} SET unread = 0 WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM conversation WHERE parent_id = ?1 AND from_visitor = 0 AND id > ?2)`).bind(id, Number(seen) || 0);

export async function readFromAccount(request, env, body) {
  const session = await requireSession(request, env);
  const message = await findOwn(env, session.user_id, body.id);
  if (message) await markRead(env, message.id, body.seen).run();
  return json({ ok: true });
}

export async function answerFromAccount(request, env, body) {
  const session = await requireSession(request, env);
  const text = String(body.text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) throw new FieldError("text", "Write your message first.");
  if (text.length > MOST_REPLY) throw new FieldError("text", `Keep a message to ${MOST_REPLY.toLocaleString("en-US")} characters.`);
  const message = await findOwn(env, session.user_id, body.id);
  if (!message) throw new ApiError(404, "This can't be answered here any more. Please use the form on the site.");

  // Counting and saving in one statement means many at once can't slip past the limits.
  const added = await env.DB.prepare(
    `INSERT INTO conversation (parent_id, from_visitor, text, created_at) SELECT ?1, 1, ?2, ?3
     WHERE (SELECT COUNT(*) FROM conversation WHERE parent_id = ?1) < ?4
     AND (SELECT COUNT(*) FROM conversation JOIN ${TABLE} ON ${TABLE}.id = parent_id WHERE user_id = ?5 AND from_visitor = 1 AND conversation.created_at > ?3 - 86400) < ?6`
  ).bind(message.id, text, now(), MOST, session.user_id, MOST_FROM_ACCOUNT).run();
  if (!added.meta.changes) throw new ApiError(429, "You can't send more from here right now. Try again tomorrow, or write to us by email.");
  await env.DB.batch([
    env.DB.prepare(`UPDATE ${TABLE} SET status = ${STATUS_AFTER_ANSWER}, waiting = 1 WHERE id = ?`).bind(message.id),
    markRead(env, message.id, body.seen),
  ]);
  await tellOwner(env, message, text, "");
  return json({ ok: true });
}

// Returns whether the answer was saved, or was there already because it was delivered twice.
async function keepAnswer(env, message, mail) {
  const text = tidy(mail.text ?? htmlToText(mail.html ?? ""), MOST_ANSWER);
  const files = (mail.attachments ?? []).map(({ filename }) => filename || "a file without a name").join(", ").slice(0, 500);
  const emailId = /^<[^<>\s]{1,500}>$/.test(mail.messageId ?? "") ? mail.messageId : "";
  const sender = mail.from?.address?.toLowerCase() ?? "";
  const added = await env.DB.prepare(
    `INSERT INTO conversation (parent_id, from_visitor, sender, text, files, email_id, created_at) SELECT ?1, 1, ?2, ?3, ?4, ?5, ?6
     WHERE (SELECT COUNT(*) FROM conversation WHERE parent_id = ?1) < ?7 AND NOT EXISTS (SELECT 1 FROM conversation WHERE parent_id = ?1 AND email_id = ?5 AND ?5 <> '')`
  ).bind(message.id, sender === message.email.toLowerCase() ? "" : sender.slice(0, 254), text, files, emailId, now(), MOST).run();
  if (!added.meta.changes) return { known: Boolean(emailId && (await env.DB.prepare("SELECT 1 FROM conversation WHERE parent_id = ? AND email_id = ?").bind(message.id, emailId).first())) };
  await env.DB.prepare(`UPDATE ${TABLE} SET status = ${STATUS_AFTER_ANSWER}, waiting = 1 WHERE id = ?`).bind(message.id).run();
  return { added: true, text: splitQuoted(text).text, files };
}

// Cloudflare calls this for every email to REPLY_ADDRESS (see email() in the Worker's main file).
// An answer that can't be kept is passed on to the owner's inbox, so none is lost.
export async function receiveAnswer(email, env) {
  const key = email.to.toLowerCase().match(/\+([a-z2-7]{20})@/)?.[1];
  const refuse = () => email.setReject("This address only takes answers to an email from us. Please use the form on the site.");
  if (!key) return refuse();
  try {
    const message = await env.DB.prepare(`SELECT id, name, email FROM ${TABLE} WHERE reply_key = ?`).bind(key).first();
    if (!message) return refuse();
    const { added, known, text, files } = await keepAnswer(env, message, await PostalMime.parse(email.raw));
    if (known) return;
    if (!added) throw new Error("the conversation is full");
    await tellOwner(env, message, text, files);
    // The site keeps no files, so the owner gets the original email as well.
    if (files) await email.forward(env.CONTACT_TO).catch((error) => console.error("An answer's files were not passed on:", error.message));
  } catch (error) {
    console.error("An answer was passed on instead of kept:", error.message);
    await email.forward(env.CONTACT_TO);
  }
}
