// Emails to the site's owner, at the contact form's inbox (the CONTACT_TO secret).
export async function emailOwner(env, { subject, lines }) {
  await env.CONTACT_EMAIL.send({
    from: { email: env.CONTACT_FROM, name: "Gredin Travel Advisor" },
    to: env.CONTACT_TO,
    subject,
    text: lines.join("\n\n"),
  });
}
