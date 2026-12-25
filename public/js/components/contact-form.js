// Enhances the page's static contact form. Not a custom element: it wraps an
// existing <form>, which still works without this script.
export class ContactForm {
  constructor(form) {
    this.form = form;
    this.button = form.querySelector("button[type=submit]");
    this.status = form.querySelector(".form-status");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      this.send();
    });
  }

  static attach(selector = "form.contact-form") {
    const form = document.querySelector(selector);
    return form ? new ContactForm(form) : null;
  }

  // Guide pages link to "?to=Paris#contact"; fill "Where to" with it.
  prefillFromQuery(param = "to", field = "destination") {
    const value = new URLSearchParams(window.location.search).get(param);
    const input = this.form.elements[field];
    if (value && input && !input.value) input.value = value.slice(0, 80);
    return this;
  }

  // Sends the form without leaving the page. After a failure, what was typed
  // stays in the form so it can be sent again.
  async send() {
    this.button.disabled = true;
    this.status.textContent = "Sending…";
    try {
      const response = await fetch(this.form.action, { method: "POST", body: new URLSearchParams(new FormData(this.form)) });
      this.status.textContent = await response.text();
      if (response.ok) this.form.reset();
    } catch {
      this.status.textContent = "Something went wrong. Check your connection and try again.";
    } finally {
      this.button.disabled = false;
    }
  }
}
