// Our replies to a request, on the account page, and the form to answer them there.
import { callAccount } from "../lib/account-api.js";
import { html } from "../core.js";
import { talkEntry } from "./conversation-entry.js";

const MOST = 5000; // also in worker/conversation/index.js
const US = "Gredin Travel Advisor";

// What was typed and which conversations are open, so showing the account again loses neither.
const drafts = new Map();
const open = new Set();

export const isWriting = (view) => [...view.querySelectorAll(".account-talk textarea")].some(({ value }) => value.trim());

// The line at the top of the account when something is waiting to be read.
export function newReplies(list) {
  const count = list.filter(({ unread }) => unread).length;
  return count ? html`<p class="talk-notice"><a href="#replies">${count === 1 ? "You have a new reply" : `You have ${count} new replies`}</a></p>` : "";
}

export const accountTalk = ({ id, canAnswer, unread, conversation }, index) => (canAnswer ? html`
  <details class="account-talk" data-talk="${index}"${open.has(id) ? html` open` : ""}>
    <summary>${conversation.length ? `Conversation (${conversation.length})` : "Add a message"}${unread ? html` <span class="talk-new">New reply</span>` : ""}</summary>
    ${conversation.length ? html`<ol class="talk">${conversation.map((entry) => talkEntry(entry, { who: entry.fromVisitor ? "You" : US, mine: entry.fromVisitor, whereFiles: "Files are only in the email." }))}</ol>` : ""}
    <form data-form="talk-${index}">
      <label class="field"><span>Your message</span><textarea name="text" rows="5" required maxlength="${MOST}">${drafts.get(id) ?? ""}</textarea></label>
      <button class="btn btn-small" type="submit">Send</button>
    </form>
  </details>` : "");

// path is the API's name for the list.
export function watchAccountTalk(page, { id, canAnswer, unread, conversation }, index, path) {
  if (!canAnswer) return;
  const box = page.view.querySelector(`[data-talk="${index}"]`);
  const { text } = box.querySelector("form").elements;
  const seen = conversation.at(-1)?.id;
  let read = !unread;
  const markRead = () => {
    if (read || !box.open) return;
    read = true;
    callAccount(`/${path}/read`, { id, seen }).catch(() => (read = false)); // it is only marked later then
  };
  box.addEventListener("toggle", () => {
    open[box.open ? "add" : "delete"](id);
    markRead();
  });
  markRead();
  text.addEventListener("input", () => (text.value.trim() ? drafts.set(id, text.value) : drafts.delete(id)));
  page.onSubmit(`talk-${index}`, async () => {
    await callAccount(`/${path}/answer`, { id, text: text.value, seen });
    drafts.delete(id);
    await page.load({ focus: false });
    page.view.querySelector(`[data-talk="${index}"] summary`)?.focus();
    page.say("Sent. The answer will show up here, and by email.");
  });
}

// Opens what is new, or else the latest conversation, and goes there.
export function openReplies(page, list) {
  const waiting = list.flatMap(({ canAnswer, unread }, index) => (canAnswer && unread ? [index] : []));
  const latest = list.findIndex(({ canAnswer, conversation }) => canAnswer && conversation.length);
  const boxes = (waiting.length || latest < 0 ? waiting : [latest]).map((index) => page.view.querySelector(`[data-talk="${index}"]`));
  for (const box of boxes) box.open = true;
  boxes[0]?.querySelector("summary").focus();
  boxes[0]?.scrollIntoView({ block: "center" });
}
