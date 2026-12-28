// The emails between the admins and a visitor, under the request they are about, and the form to answer.
import { callAccount } from "../lib/account-api.js";
import { html } from "../core.js";
import { fillReply } from "../lib/admin-data.js";

const MOST = 5000; // also in worker/conversation/index.js

const when = (seconds) => new Date(seconds * 1000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

const entryView = (name) => ({ fromVisitor, sender, text, quoted, files, createdAt }) => html`
  <li class="talk-entry${fromVisitor ? "" : " is-mine"}">
    <p class="talk-from">${fromVisitor ? name : "You"} <span>${when(createdAt)}${sender ? `, from ${sender}` : ""}</span></p>
    <p class="talk-text">${text || "(no text)"}</p>
    ${files ? html`<p class="talk-files">Attached: ${files}. Look for the files in your email.</p>` : ""}
    ${quoted ? html`<details><summary>Show the quoted text</summary><p class="talk-text">${quoted}</p></details>` : ""}
  </li>`;

export const conversationView = ({ name, conversation }) => (conversation.length ? html`<ol class="talk" aria-label="Emails with ${name}">${conversation.map(entryView(name))}</ol>` : "");

// What was typed for each request, so opening another view or sending one reply doesn't lose the others.
const drafts = new Map();

export const replyForm = ({ id, name, email }, { replies }, index) => html`
  <details class="talk-reply"${drafts.has(id) ? html` open` : ""}>
    <summary class="btn btn-small">Reply<span class="visually-hidden"> to ${name}</span></summary>
    <form data-form="answer-${index}" data-keep>
      ${replies.length ? html`
        <label class="field"><span>Start from a saved reply</span>
          <select data-reply><option value="">None</option>${replies.map((reply, number) => html`<option value="${number}">${reply.name}</option>`)}</select>
        </label>` : ""}
      <label class="field"><span>Your reply to ${name}</span><textarea name="text" rows="7" required maxlength="${MOST}">${drafts.get(id) ?? ""}</textarea></label>
      <p class="account-hint">Goes to ${email} by email. The answer shows up here, and you get an email about it.</p>
      <button class="btn btn-small" type="submit">Send<span class="visually-hidden"> the reply to ${name}</span></button>
    </form>
  </details>`;

// path is the API's name for the list, and done runs once the reply is sent.
export function watchReplyForm(page, { id, name, conversation }, { replies }, index, { path, done }) {
  const form = page.view.querySelector(`[data-form="answer-${index}"]`);
  const { text } = form.elements;
  const remember = () => (text.value.trim() ? drafts.set(id, text.value) : drafts.delete(id));
  text.addEventListener("input", remember);
  let filled = "";
  form.querySelector("[data-reply]")?.addEventListener("change", ({ target }) => {
    // Only takes the place of another saved reply. Anything typed stays, and the new text goes below it.
    const typed = text.value.trim() === filled.trim() ? "" : `${text.value.trimEnd()}\n\n`;
    filled = target.value && fillReply(replies[target.value].text, name);
    text.value = typed + filled;
    remember();
    text.focus();
  });
  page.onSubmit(`answer-${index}`, async () => {
    await callAccount(`/admin/${path}/reply`, { id, text: text.value, seen: conversation.at(-1)?.id });
    drafts.delete(id);
    await done();
  });
}
