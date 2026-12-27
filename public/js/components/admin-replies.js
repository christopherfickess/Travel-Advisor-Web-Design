// The admin page's saved replies, and the menu that puts one in a message.
import { html } from "../core.js";
import { callAccount } from "../lib/account-api.js";
import { fillReply } from "../lib/admin-data.js";

const fields = ({ name, text }) => html`
  <label class="field"><span>Name</span><input name="name" value="${name}" required maxlength="100" autocomplete="off" placeholder="First answer" /></label>
  <label class="field"><span>Text</span><textarea name="text" rows="5" required maxlength="1000" placeholder="Hi {name}, thanks for your request.">${text}</textarea></label>`;

export function showReplies(page, options) {
  const { replies } = page.data;
  page.showTab("replies", html`
    <h2 class="admin-title" tabindex="-1">Saved replies</h2>
    <p class="account-hint">Pick one when you answer a request or write to a client. {name} becomes their first name, and you can change the text before you send it.</p>
    <ul class="admin-list">
      ${replies.map((reply, index) => html`
        <li class="portal-panel admin-card">
          <h3>${reply.name}</h3>
          <form data-form="reply-${index}" data-keep>
            ${fields(reply)}
            <div class="account-actions">
              <button class="btn btn-small" type="submit">Save<span class="visually-hidden"> ${reply.name}</span></button>
              <button class="btn btn-small btn-ghost" type="button" data-action="delete-reply-${index}">Delete<span class="visually-hidden"> ${reply.name}</span></button>
            </div>
          </form>
        </li>`)}
    </ul>
    <section class="portal-panel admin-wide" aria-labelledby="new-reply">
      <h2 id="new-reply">New reply</h2>
      <form data-form="new-reply" data-keep>
        ${fields({ name: "", text: "" })}
        <button class="btn btn-small" type="submit">Add reply</button>
      </form>
    </section>
  `, options);
  const save = async ({ name, text }, id) => {
    await callAccount("/admin/replies/save", { id, name: name.value, text: text.value });
    await page.go("#replies", "Reply saved.");
  };
  page.onSubmit("new-reply", (form) => save(form));
  replies.forEach(({ id }, index) => {
    page.onSubmit(`reply-${index}`, (form) => save(form, id));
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
