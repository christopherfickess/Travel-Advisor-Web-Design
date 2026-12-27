// The admin page's saved replies, and the menu that puts one in a message.
import { html } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { fillReply } from "../lib/admin-data.js";

// To start from. Nothing is saved until one is added.
const STARTERS = [
  { name: "First answer", text: "Hi {name},\n\nThank you for your request. I'll look at your dates and get back to you with a first idea. Is there anything you already know you want to do, or want to avoid?" },
  { name: "Ask for more details", text: "Hi {name},\n\nBefore I start on your plan, could you tell me your rough dates, who is coming, and what you'd like to spend per person? A guess is fine." },
  { name: "Your draft is ready", text: "Hi {name},\n\nThe first draft of your trip is in your account now. Have a look, and tell me what you'd change. Nothing is booked yet." },
  { name: "Before you leave", text: "Hi {name},\n\nYour trip is coming up. Please check that your passport is valid, and look through the to-do list on your trip page. Write to me here if anything is unclear." },
  { name: "Welcome home", text: "Hi {name},\n\nWelcome back. How was it? I'd love to hear what worked and what didn't, so the next plan is even better." },
];

const fields = ({ name, text }) => html`
  <label class="field"><span>Name</span><input name="name" value="${name}" required maxlength="100" autocomplete="off" placeholder="First answer" /></label>
  <label class="field"><span>Text</span><textarea name="text" rows="6" required maxlength="1000" placeholder="Hi {name}, thanks for your request.">${text}</textarea></label>`;

export function showReplies(page, options) {
  const { replies } = page.data;
  const starters = STARTERS.filter(({ name }) => !replies.some((reply) => reply.name === name));
  page.showTab("replies", html`
    <h2 class="admin-title" tabindex="-1">Saved replies</h2>
    <p class="account-hint">Pick one when you answer a request or write to a client. {name} becomes their first name, and you can change the text before you send it.</p>
    ${replies.length ? html`
      <ul class="admin-list">
        ${replies.map((reply, index) => html`
          <li class="portal-panel admin-card">
            <h3>${reply.name}</h3>
            <p class="admin-quote">${reply.text}</p>
            <button class="btn btn-small btn-ghost" type="button" data-action="copy-${index}">Copy text<span class="visually-hidden"> of ${reply.name}</span></button>
            <details>
              <summary>Change<span class="visually-hidden"> ${reply.name}</span></summary>
              <form data-form="reply-${index}" data-keep>
                ${fields(reply)}
                <div class="account-actions">
                  <button class="btn btn-small" type="submit">Save<span class="visually-hidden"> ${reply.name}</span></button>
                  <button class="btn btn-small btn-ghost" type="button" data-action="delete-reply-${index}">Delete<span class="visually-hidden"> ${reply.name}</span></button>
                </div>
              </form>
            </details>
          </li>`)}
      </ul>` : ""}
    ${starters.length ? html`
      <section class="portal-panel admin-wide" aria-labelledby="starters-title">
        <h2 id="starters-title">Ready-made replies</h2>
        <p>Add the ones you like, and then change the words to sound like you.</p>
        <ul class="admin-starters">${starters.map(({ name, text }, index) => html`<li><div><h3>${name}</h3><p class="admin-quote">${text}</p></div><button class="btn btn-small btn-ghost" type="button" data-action="starter-${index}">Add<span class="visually-hidden"> ${name}</span></button></li>`)}</ul>
      </section>` : ""}
    <section class="portal-panel admin-wide" aria-labelledby="new-reply">
      <h2 id="new-reply">Write your own</h2>
      <form data-form="new-reply" data-keep>
        ${fields({ name: "", text: "" })}
        <button class="btn btn-small" type="submit">Add reply</button>
      </form>
    </section>
  `, options);
  const save = async (reply) => {
    await callAccount("/admin/replies/save", reply);
    await page.go("#replies", "Reply saved.");
  };
  page.onSubmit("new-reply", ({ name, text }) => save({ name: name.value, text: text.value }));
  starters.forEach((starter, index) => page.onClick(`starter-${index}`, () => save(starter)));
  replies.forEach(({ id, text: saved }, index) => {
    page.onSubmit(`reply-${index}`, ({ name, text }) => save({ id, name: name.value, text: text.value }));
    page.onClick(`copy-${index}`, async () => {
      await navigator.clipboard.writeText(saved).catch(() => {
        throw new Error("The text couldn't be copied. Select it and copy it by hand.");
      });
      page.say("Copied.");
    });
    page.onClick(`delete-reply-${index}`, async () => {
      await callAccount("/admin/replies/delete", { id });
      await page.go("#replies", "Reply deleted.");
    });
  });
}

// Shows nothing while there are no saved replies.
export const replyMenu = ({ replies }) =>
  replies.length
    ? html`<label class="field"><span>Start from a saved reply</span>
        <select data-reply><option value="">None</option>${replies.map(({ name }, index) => html`<option value="${index}">${name}</option>`)}</select>
      </label>`
    : "";

// use gets the text with the client's name in it, or "" for none.
export function watchReplyMenu(root, { replies }, clientName, use) {
  const menu = root.querySelector("[data-reply]");
  menu?.addEventListener("change", () => use(menu.value === "" ? "" : fillReply(replies[menu.value].text, clientName)));
}
