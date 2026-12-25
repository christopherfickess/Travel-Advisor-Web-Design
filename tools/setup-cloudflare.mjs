// Prepares the Cloudflare account before a deploy. Run by .github/workflows/deploy.yml.
//   1. Finds the account that holds the site's domain, for the deploy step.
//   2. Turns on email sending for that domain. Cloudflare adds its DNS records.
//   3. Registers the contact form's inbox. Cloudflare then emails that inbox a
//      link, which its owner has to click once.
// It reads first and only adds what is missing, so running it again is safe.
// A problem with email is reported as a warning and does not stop the deploy.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const API = "https://api.cloudflare.com/client/v4";

function cloudflareClient(token) {
  return async function call(path, body) {
    const response = await fetch(API + path, {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok || answer.success === false) {
      const reasons = (answer.errors || []).map((error) => error.message).join("; ");
      throw new Error(`Cloudflare refused ${path.split("?")[0]} (HTTP ${response.status}) ${reasons}`.trim());
    }
    return answer.result;
  };
}

async function setUpEmailSending(call, zoneId, domain, log) {
  const sendingPath = `/zones/${zoneId}/email/sending/subdomains`;
  const sender = ((await call(sendingPath)) || []).find((candidate) => candidate.name === domain);
  if (sender?.enabled) {
    log(`Email sending is already on for ${domain}.`);
    return;
  }
  await call(sendingPath, { name: domain }); // Cloudflare adds the DNS records itself
  log(`Turned on email sending for ${domain}.`);
}

async function registerInbox(call, accountId, inbox, log, warn) {
  const addressesPath = `/accounts/${accountId}/email/routing/addresses`;
  const registered = (await call(`${addressesPath}?per_page=50`)) || [];
  let address = registered.find((candidate) => candidate.email.toLowerCase() === inbox.toLowerCase());
  if (!address) address = await call(addressesPath, { email: inbox });
  // The address itself is never printed: logs can be read by anyone who can see the repository.
  if (address.verified) log("The contact form's inbox is confirmed.");
  else warn("One click left: open the email Cloudflare sent to your CONTACT_TO inbox and confirm the address. Contact messages can't arrive until you do.");
}

export async function setUpCloudflare({ call, domain, inbox, log, warn }) {
  const [zone] = (await call(`/zones?name=${domain}`)) || [];
  if (!zone) throw new Error(`The API token can't see ${domain}. Check that the token's zone and account settings include it.`);

  try {
    await setUpEmailSending(call, zone.id, domain, log);
  } catch (error) {
    warn(`Email sending is not set up, so the contact form won't work yet. ${error.message}`);
  }
  if (inbox) {
    try {
      await registerInbox(call, zone.account.id, inbox, log, warn);
    } catch (error) {
      warn(`The contact form's inbox is not registered. ${error.message}`);
    }
  } else {
    warn("The CONTACT_TO secret is not set, so the contact form won't work yet.");
  }
  return zone.account.id;
}

async function main() {
  const { CLOUDFLARE_API_TOKEN, CONTACT_TO, GITHUB_ENV } = process.env;
  if (!CLOUDFLARE_API_TOKEN) throw new Error("The CLOUDFLARE_API_TOKEN secret is not set. README.md explains how to create it.");
  const { unstable_readConfig: readConfig } = await import("wrangler");
  const accountId = await setUpCloudflare({
    call: cloudflareClient(CLOUDFLARE_API_TOKEN),
    domain: readConfig({ config: "wrangler.jsonc" }).vars.CONTACT_FROM.split("@")[1],
    inbox: CONTACT_TO?.trim(),
    log: console.log,
    warn: (message) => console.log(`::warning::${message}`),
  });
  // Later steps in the workflow read the account from here.
  if (GITHUB_ENV) appendFileSync(GITHUB_ENV, `CLOUDFLARE_ACCOUNT_ID=${accountId}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((error) => {
    console.log(`::error::${error.message}`);
    process.exit(1);
  });
}
