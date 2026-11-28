import nodemailer from "nodemailer";
import { HttpError } from "./http";
import { MAGIC_LINK_MINUTES } from "./auth-config";

export async function sendSignInMail(to: string, url: string) {
  const host = process.env.SMTP_HOST?.trim();
  const from = process.env.SMTP_FROM?.trim();
  if (!host || !from) throw new HttpError(503, "E-mail sign-in is not configured. Contact the organizer.");
  const rawPort = process.env.SMTP_PORT?.trim();
  const user = process.env.SMTP_USER?.trim();
  const transport = nodemailer.createTransport({
    host,
    port: rawPort ? Number(rawPort) : 587,
    secure: process.env.SMTP_SECURE?.trim() === "true",
    requireTLS: process.env.SMTP_REQUIRE_TLS?.trim() !== "false",
    auth: user ? { user, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transport.sendMail({
      from,
      to,
      subject: "Your sign-in link · Beyond the Agenda",
      text: `Sign in to Beyond the Agenda:\n\n${url}\n\nThis link expires in ${MAGIC_LINK_MINUTES} minutes and works once. Open it and confirm sign-in.\nIf you did not request it, ignore this e-mail.`,
    });
  } catch {
    // SMTP errors can contain credentials or message contents; never log them.
    throw new HttpError(503, "We could not send the sign-in e-mail. Please try again later.");
  } finally {
    transport.close();
  }
}
