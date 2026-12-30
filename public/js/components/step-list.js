import { Component, html } from "../core.js";

// <gta-steps data-from="steps">
// The booking process, in order. Numbering comes from CSS counters.
// Each step opens with a tap. Phones start with them closed, wider screens with them open.
export class StepList extends Component {
  static tag = "gta-steps";

  render(steps) {
    return html`
      <ol class="steps">
        ${steps.map((step) => html`<li><details><summary><h3>${step.title}</h3></summary><p>${step.text}</p></details></li>`)}
      </ol>
    `;
  }

  afterRender() {
    const wide = window.matchMedia("(min-width: 561px)");
    const openAll = () => this.querySelectorAll("details").forEach((step) => (step.open = wide.matches));
    openAll();
    wide.addEventListener("change", openAll);
  }
}
