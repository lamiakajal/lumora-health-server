import { getEnv } from "../config/env.js";
import { createLogger } from "../lib/logger.js";

const log = createLogger();

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

export type SendResult = { sent: boolean; reason?: string };

/**
 * Sends one email through Resend's HTTP API. It never throws: a failed email must
 * not break a booking. Without RESEND_API_KEY it only logs, which is handy in development.
 */
export async function sendEmail(message: EmailMessage): Promise<SendResult> {
  const { RESEND_API_KEY: apiKey, EMAIL_FROM: from } = getEnv();
  if (!apiKey) {
    log.info(
      { to: message.to, subject: message.subject },
      "Email skipped: RESEND_API_KEY is not set",
    );
    return { sent: false, reason: "not-configured" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });

    if (!response.ok) {
      log.error({ status: response.status, body: await response.text() }, "Email failed");
      return { sent: false, reason: `http-${response.status}` };
    }
    return { sent: true };
  } catch (error) {
    log.error({ err: error }, "Email failed");
    return { sent: false, reason: "network" };
  }
}
