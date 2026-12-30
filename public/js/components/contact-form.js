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
    // The browser can't point at a mistake inside a closed "Add more details".
    form.addEventListener("invalid", (event) => event.target.closest("details")?.setAttribute("open", ""), true);
  }

  static attach(selector = "form.contact-form") {
    const form = document.querySelector(selector);
    return form ? new ContactForm(form) : null;
  }

  // Calls can be asked for from tomorrow on. The time zone goes with the
  // request, so "morning" means the visitor's morning.
  prepareCallTime() {
    const callDay = this.form.elements["call-day"];
    const timeZone = this.form.elements["time-zone"];
    if (callDay) {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const twoDigits = (number) => String(number).padStart(2, "0");
      callDay.min = `${tomorrow.getFullYear()}-${twoDigits(tomorrow.getMonth() + 1)}-${twoDigits(tomorrow.getDate())}`;
    }
    // defaultValue, so that form.reset() keeps it.
    if (timeZone) timeZone.defaultValue = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    return this;
  }

  // Guide pages link to "contact/?to=Paris"; fill "Where to" with it.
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
