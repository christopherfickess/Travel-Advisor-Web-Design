// Prepares the Cloudflare account before a deploy. Run by .github/workflows/deploy.yml.
//   1. Finds the account that holds the site's domain, for the deploy step.
//   2. Creates the free database for customer accounts.
//   3. Turns on email sending for that domain. Cloudflare adds its DNS records.
//   4. Registers the contact form's inbox. Cloudflare then emails that inbox a
//      link, which its owner has to click once.
//   5. Creates the free bot check for sign-up, and hands its keys to the deploy step.
// It reads first and only adds what is missing, so running it again is safe.
// A problem with email or the bot check is reported as a warning and does not stop the deploy.
// A problem with the database does, and the site stays as it was.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const API = "https://api.cloudflare.com/client/v4";

// A call with a body creates something, unless method says otherwise.
export function cloudflareClient(token) {
  return async function call(path, body, method = body ? "POST" : "GET") {
    const response = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok || answer.success === false) {
      const reasons = (answer.errors || []).map((error) => error.message).join("; ");
      throw Object.assign(new Error(`Cloudflare refused ${path.split("?")[0]} (HTTP ${response.status}) ${reasons}`.trim()), { status: response.status });
    }
    return answer.result;
  };
}

async function setUpDatabase(call, accountId, name, log) {
  const databasesPath = `/accounts/${accountId}/d1/database`;
  try {
    const databases = (await call(`${databasesPath}?name=${name}`)) || [];
    if (databases.some((candidate) => candidate.name === name)) {
      log(`The ${name} database is there.`);
      return;
    }
    await call(databasesPath, { name });
    log(`Created the ${name} database.`);
  } catch (error) {
    throw new Error(`The database for customer accounts can't be set up, so nothing was deployed. Add the permission Account > D1 > Edit to the API token at https://dash.cloudflare.com/profile/api-tokens, then run this again. ${error.message}`);
  }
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

// Returns the keys of the bot check. The secret is never printed.
async function setUpBotCheck(call, accountId, name, host, log) {
  const widgetsPath = `/accounts/${accountId}/challenges/widgets`;
  const existing = ((await call(`${widgetsPath}?per_page=50`)) || []).find((candidate) => candidate.name === name);
  const { sitekey, secret } = existing ? await call(`${widgetsPath}/${existing.sitekey}`) : await call(widgetsPath, { name, domains: [host], mode: "managed" });
  log(existing ? "The bot check is there." : `Created the bot check for ${host}.`);
  return { sitekey, secret };
}

// Returns the account's id and, if it could be set up, the bot check's keys.
export async function setUpCloudflare({ call, domain, host, database, inbox, log, warn }) {
  const [zone] = (await call(`/zones?name=${domain}`)) || [];
  if (!zone) throw new Error(`The API token can't see ${domain}. Check that the token's zone and account settings include it.`);

  await setUpDatabase(call, zone.account.id, database, log);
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
  let botCheck;
  try {
    botCheck = await setUpBotCheck(call, zone.account.id, `${database} sign-up`, host, log);
  } catch (error) {
    warn(`Sign-up has no bot check from this run. Add the permission Account > Turnstile > Edit to the API token at https://dash.cloudflare.com/profile/api-tokens, then run this again. ${error.message}`);
  }
  return { accountId: zone.account.id, botCheck };
}

async function main() {
  const { CLOUDFLARE_API_TOKEN, CONTACT_TO, GITHUB_ENV } = process.env;
  if (!CLOUDFLARE_API_TOKEN) throw new Error("The CLOUDFLARE_API_TOKEN secret is not set. README.md explains how to create it.");
  const { unstable_readConfig: readConfig } = await import("wrangler");
  const config = readConfig({ config: "wrangler.jsonc" });
  const { accountId, botCheck } = await setUpCloudflare({
    call: cloudflareClient(CLOUDFLARE_API_TOKEN),
    domain: config.vars.CONTACT_FROM.split("@")[1],
    host: config.routes[0].pattern,
    database: config.d1_databases[0].database_name,
    inbox: CONTACT_TO?.trim(),
    log: console.log,
    warn: (message) => console.log(`::warning::${message}`),
  });
  // Later steps in the workflow read the account from here.
  if (!GITHUB_ENV) return;
  appendFileSync(GITHUB_ENV, `CLOUDFLARE_ACCOUNT_ID=${accountId}\n`);
  if (botCheck?.secret) {
    console.log(`::add-mask::${botCheck.secret}`); // GitHub hides it from the log from here on
    appendFileSync(GITHUB_ENV, `TURNSTILE_SITE_KEY=${botCheck.sitekey}\nTURNSTILE_SECRET=${botCheck.secret}\n`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((error) => {
    console.log(`::error::${error.message}`);
    process.exit(1);
  });
}
