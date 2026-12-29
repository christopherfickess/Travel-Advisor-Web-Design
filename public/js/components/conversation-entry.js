// One email or message in a conversation, for the admin page and the visitor's account.
import { html } from "../core.js";

const when = (seconds) => new Date(seconds * 1000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

// who wrote it, and mine when that is the person looking at the page.
export const talkEntry = ({ sender, text, quoted, files, createdAt }, { who, mine, whereFiles }) => html`
  <li class="talk-entry${mine ? " is-mine" : ""}">
    <p class="talk-from">${who} <span>${when(createdAt)}${sender ? `, from ${sender}` : ""}</span></p>
    <p class="talk-text">${text || "(no text)"}</p>
    ${files ? html`<p class="talk-files">Attached: ${files}. ${whereFiles}</p>` : ""}
    ${quoted ? html`<details><summary>Show the quoted text</summary><p class="talk-text">${quoted}</p></details>` : ""}
  </li>`;
