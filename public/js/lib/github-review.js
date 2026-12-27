// What the admin page says about changes that wait for a review (tools/review-pr.mjs).
import { html } from "../core.js";

const REPOSITORY = "https://github.com/christopherfickess/Travel-Advisor-Web-Design";

export const REVIEW_STEPS = "GitHub looks for them every 15 minutes, but it can be hours late. To go faster, press Start the review, and then Run workflow. They go live about five minutes after the pull request is merged.";
export const reviewLinks = () => html`
  <a class="btn btn-small" href="${REPOSITORY}/actions/workflows/settings.yml" target="_blank" rel="noopener">Start the review</a>
  <a class="btn btn-small btn-ghost" href="${REPOSITORY}/pulls" target="_blank" rel="noopener">See pull requests</a>`;
