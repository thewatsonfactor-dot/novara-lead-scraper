/**
 * Novara Build Group — SMS Alert System (Updated)
 * ONE daily summary text only — no per-lead spam
 */

import twilio from "twilio";
import dotenv from "dotenv";
dotenv.config();

const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

const JEFFERY_PHONE = process.env.JEFFERY_PHONE;
const TWILIO_FROM   = process.env.TWILIO_PHONE;

async function sendSMS(message) {
  if (!JEFFERY_PHONE || !TWILIO_FROM) {
    console.log("[SMS skipped — JEFFERY_PHONE or TWILIO_PHONE not set]");
    return;
  }
  try {
    await twilioClient.messages.create({
      body: message,
      from: TWILIO_FROM,
      to: JEFFERY_PHONE,
    });
    console.log("  SMS sent");
  } catch (err) {
    console.error(`  SMS failed: ${err.message}`);
  }
}

/**
 * Single daily summary — called once at end of pipeline run
 */
async function alertDailySummary(stats) {
  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const message = [
    `Novara Lead Pipeline — ${today}`,
    `HIGH:   ${stats.high}`,
    `MEDIUM: ${stats.medium}`,
    `Emails ready: ${stats.emailsReady}`,
    `Check your outreach_queue.json to review + send`,
  ].join("\n");

  await sendSMS(message);
}

/**
 * Alert when a prospect replies (call this from Sprint 2 reply handler)
 */
async function alertProspectReply(lead, replyText, intent) {
  const intentEmoji = {
    interested: "INTERESTED",
    needs_info: "NEEDS INFO",
    not_now: "NOT NOW",
    vendor_application: "VENDOR APP",
    price_shopping: "PRICE SHOPPING",
  };

  const message = [
    `Novara Reply — ${intentEmoji[intent] || intent?.toUpperCase()}`,
    `From: ${lead.name} (${lead.market})`,
    `"${replyText?.substring(0, 100)}"`,
    `Follow-up drafted — check dashboard`,
  ].join("\n");

  await sendSMS(message);
}

// Keep alertNewHighLead as a no-op so pipeline.js doesn't break
async function alertNewHighLead(lead) {
  // Suppressed — summary only now
}

export { alertNewHighLead, alertProspectReply, alertDailySummary };
