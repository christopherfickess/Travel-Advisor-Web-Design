import { Component, html, link } from "../core.js";
import { accountHint } from "../lib/account-hint.js";
import { watchSignOut } from "../lib/sign-out.js";
import { personIcon, profilePhoto } from "./person-icon.js";

// <gta-header data-from="site">
// Brand, main navigation, and the primary call to action. On narrow
// screens the nav collapses behind a Menu button.
export class SiteHeader extends Component {
  static tag = "gta-header";

  render(site) {
    return html`
      <header class="site-head">
        <a class="wordmark" href="${link("")}" aria-label="${site.name}, home">
          <svg class="wordmark-mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" /><path d="M9 21c4-1 6-10 14-10" /><circle class="wordmark-dot" cx="23" cy="11" r="3" /></svg>
          <span class="wordmark-name">${site.brand}</span>
          <span class="wordmark-tag">${site.tagline}</span>
        </a>
        <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-nav"><span class="menu-label-open">Menu</span><span class="menu-label-close">Close</span><span class="menu-icon" aria-hidden="true"><i></i><i></i></span></button>
        <nav class="site-nav" id="site-nav" aria-label="Main">
          <ul>
            ${site.nav.map((item) => html`<li><a href="${link(item.href)}"${this.isCurrent(item.href) ? html` aria-current="page"` : ""}>${item.label}</a></li>`)}
          </ul>
          <a class="btn btn-small" href="${link(site.cta.href)}">${site.cta.label}</a>
          <p class="nav-account-links">${this.accountLinks(site.account)}</p>
        </nav>
        <a class="account-link" href="${link(site.account.href)}" aria-label="${site.account.label}"${this.isCurrent(site.account.href) ? html` aria-current="page"` : ""}>${this.accountPicture()}</a>
      </header>
    `;
  }

  // accountHint() is always empty in the build, so afterRender() updates this.
  accountPicture() {
    const photo = accountHint()?.photo;
    return photo ? profilePhoto(photo) : personIcon;
  }

  // Shown in the phone menu. On wider screens the icon is enough.
  accountLinks({ href, label, signIn, signUp, signOut }) {
    if (accountHint()) return html`<a href="${link(href)}">${label}</a><button type="button" data-sign-out>${signOut}</button><span role="alert"></span>`;
    return html`<a href="${link(`${href}#sign-in`)}">${signIn}</a><a href="${link(`${href}#sign-up`)}">${signUp}</a>`;
  }

  // After signing in or out, or changing the photo.
  updateAccount() {
    this.querySelector(".account-link").innerHTML = String(this.accountPicture());
    this.querySelector(".nav-account-links").innerHTML = String(this.accountLinks(this.data.account));
    this.watchPhoto();
  }

  // A photo that is gone (signed out elsewhere) falls back to the outline.
  watchPhoto() {
    this.querySelector(".person-photo")?.addEventListener("error", () => {
      this.querySelector(".account-link").innerHTML = String(personIcon);
    });
  }

  // A nav link is "current" when this page is that section (hash links
  // point into the home page, so they're never current elsewhere).
  isCurrent(href) {
    if (href.startsWith("#")) return false;
    return window.location.pathname.startsWith(link(href));
  }

  afterRender() {
    this.toggleButton = this.querySelector(".menu-toggle");
    this.toggleButton.addEventListener("click", () => this.toggle());
    document.addEventListener("account-hint", () => this.updateAccount());
    if (accountHint()) this.updateAccount();
    watchSignOut(this.querySelector(".nav-account-links"), () => this.close());
    // Picking a link or pressing Escape closes the menu again.
    this.querySelector(".site-nav").addEventListener("click", (e) => {
      if (e.target.closest("a")) this.close();
    });
    // Turning a tablet can bring back the full menu bar, which has nothing to close.
    window.addEventListener("resize", () => {
      if (this.isOpen && !this.toggleButton.offsetWidth) this.close();
    });
    this.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.isOpen) {
        this.close();
        this.toggleButton.focus();
      }
    });
  }

  get isOpen() {
    return this.classList.contains("is-open");
  }

  // The phone menu covers the screen, so the page behind it shouldn't scroll.
  open() {
    // The menu starts right under the header, whatever its height and with the demo bar above it or not.
    this.style.setProperty("--head-h", `${this.getBoundingClientRect().bottom}px`);
    this.classList.add("is-open");
    document.body.classList.add("menu-open");
    this.coverPage(true);
    this.toggleButton.setAttribute("aria-expanded", "true");
  }

  close() {
    this.classList.remove("is-open");
    document.body.classList.remove("menu-open");
    this.coverPage(false);
    this.toggleButton.setAttribute("aria-expanded", "false");
  }

  // Keeps the keyboard and screen readers out of the page behind the open menu.
  coverPage(covered) {
    document.querySelectorAll("main, gta-footer").forEach((part) => (part.inert = covered));
  }

  toggle() {
    this.isOpen ? this.close() : this.open();
  }
}
