import { html } from "../core.js";

// A head and shoulders outline, for anyone without a profile photo.
export const personIcon = html`<svg class="person-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.8" r="4.6" /><path d="M3.6 21.4a8.4 8.4 0 0 1 16.8 0" /></svg>`;

export const profilePhoto = (version) => html`<img class="person-photo" src="/api/account/photo?v=${encodeURIComponent(version)}" width="256" height="256" alt="" />`;
