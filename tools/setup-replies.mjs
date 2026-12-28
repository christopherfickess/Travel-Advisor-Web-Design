// Lets visitors' answers come back to the site, after a deploy. Run by .github/workflows/deploy.yml.
//   1. Turns on Cloudflare's Email Routing for the domain. Cloudflare adds its DNS records.
//   2. Turns on "+" addresses, because the part after the + says which message an answer is about.
//   3. Sends REPLY_ADDRESS (wrangler.jsonc) to this site's Worker, which has to be deployed by then.
//   4. Tells the Worker that answers can arrive (REPLIES_ON), and the admin page then offers to reply.
// It reads first and only adds what is missing, so running it again is safe. A problem is only a
// warning: the site is deployed already, and the admin page keeps opening your own email program until this works.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { cloudflareClient } from "./setup-cloudflare.mjs";

const PER_PAGE = 50;

async function findRule(call, rulesPath, address) {
  for (let page = 1; ; page++) {
    const rules = (await call(`${rulesPath}?page=${page}&per_page=${PER_PAGE}`)) || [];
    const rule = rules.find(({ matchers }) => matchers?.some(({ type, value }) => type === "literal" && value?.toLowerCase() === address));
    if (rule || rules.length < PER_PAGE) return rule;
  }
}

export async function setUpReplies({ call, address, worker, log }) {
  const domain = address.split("@")[1];
  const [zone] = (await call(`/zones?name=${domain}`)) || [];
  if (!zone) throw new Error(`The API token can't see ${domain}.`);
  const routingPath = `/zones/${zone.id}/email/routing`;

  const settings = await call(routingPath);
  if (!settings?.enabled) {
    await call(`${routingPath}/dns`, {});
    log(`Turned on Email Routing for ${domain}.`);
  }
  if (!settings?.support_subaddress) {
    await call(routingPath, { support_subaddress: true }, "PATCH");
    log('Turned on "+" addresses.');
  }

  const rule = await findRule(call, `${routingPath}/rules`, address);
  if (!rule) {
    await call(`${routingPath}/rules`, { name: `Answers to ${worker}`, enabled: true, matchers: [{ type: "literal", field: "to", value: address }], actions: [{ type: "worker", value: [worker] }] });
    log(`Emails to ${address} now go to the site.`);
  } else if (!rule.enabled || !rule.actions?.some(({ type, value }) => type === "worker" && value?.includes(worker))) {
    throw new Error(`${address} has an Email Routing rule that is off or goes somewhere else. Delete it in the Cloudflare dashboard.`);
  } else {
    log(`Emails to ${address} already go to the site.`);
  }
}

async function main() {
  const { CLOUDFLARE_API_TOKEN, RESEND_API_KEY } = process.env;
  if (!RESEND_API_KEY) return console.log("RESEND_API_KEY is not set, so the admin page can't send replies and there is nothing to set up.");
  const { unstable_readConfig: readConfig } = await import("wrangler");
  const config = readConfig({ config: "wrangler.jsonc" });
  await setUpReplies({ call: cloudflareClient(CLOUDFLARE_API_TOKEN), address: config.vars.REPLY_ADDRESS, worker: config.name, log: console.log });
  const { status } = spawnSync("npx", ["wrangler", "secret", "put", "REPLIES_ON"], { input: "yes", stdio: ["pipe", "inherit", "inherit"] });
  if (status !== 0) throw new Error("The Worker could not be told.");
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((error) => {
    console.log(`::warning::Replying from the admin page is not set up. Give the API token the permissions Zone > Email Routing Rules > Edit and Zone > Zone Settings > Edit at https://dash.cloudflare.com/profile/api-tokens, then run this again. ${error.message}`);
  });
}
