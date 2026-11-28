// Local smoke-test helper: read the latest sign-in message for this exact recipient.
// Mailpit is a development inbox; never point this at a public unauthenticated mailbox.
const recipient = process.argv[2];
const after = process.argv[3] === undefined ? Date.now() - 60_000 : Number(process.argv[3]);
if (!Number.isFinite(after)) throw new Error("Invalid message freshness timestamp");
const base = (process.env.MAILPIT_URL ?? "http://localhost:8025").replace(/\/$/, "");
for (let attempt = 0; attempt < 60; attempt++) {
  const res = await fetch(`${base}/api/v1/messages`);
  if (!res.ok) throw new Error(`Mailpit returned ${res.status}`);
  const { messages } = await res.json();
  const message = messages.find((m) => Date.parse(m.Created) >= after &&
    m.To?.some((to) => to.Address.toLowerCase() === recipient.toLowerCase()));
  if (message) {
    const detail = await (await fetch(`${base}/api/v1/message/${message.ID}`)).json();
    const token = detail.Text?.match(/#token=([a-f0-9]{64})/)?.[1];
    if (token) { process.stdout.write(JSON.stringify({ token })); process.exit(0); }
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
}
throw new Error("No fresh sign-in e-mail found in Mailpit");
