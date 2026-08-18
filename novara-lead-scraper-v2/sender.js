/**
 * Novara Build Group — Sprint 2: Email Review Dashboard + Gmail Sender
 * - Max 30-50 emails per day
 * - 1-3 minute random delay between sends
 * - Claude rewrites each email slightly before sending for variation
 */

import nodemailer from "nodemailer";
import Anthropic from "@anthropic-ai/sdk";
import fs from "fs";
import http from "http";
import { exec } from "child_process";
import dotenv from "dotenv";
dotenv.config();

const OUTREACH_FILE = "./data/outreach_queue.json";
const SENT_LOG_FILE = "./data/sent_log.json";
const SEND_LIMIT_FILE = "./data/send_limit.json";
const PORT = 3000;
const DAILY_LIMIT = 40; // Max emails per day
const MIN_DELAY_MS = 60 * 1000;  // 1 minute
const MAX_DELAY_MS = 180 * 1000; // 3 minutes

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const transporter = nodemailer.createTransport({
  host: "mail.privateemail.com",
  port: 465,
  secure: true,
  auth: {
    user: process.env.GMAIL_ADDRESS,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

// ─── Daily limit tracker ──────────────────────────────────────────────────────
function getTodayCount() {
  const today = new Date().toISOString().split("T")[0];
  if (!fs.existsSync(SEND_LIMIT_FILE)) return { date: today, count: 0 };
  const data = JSON.parse(fs.readFileSync(SEND_LIMIT_FILE, "utf8"));
  if (data.date !== today) return { date: today, count: 0 };
  return data;
}

function incrementTodayCount() {
  const data = getTodayCount();
  data.count++;
  fs.writeFileSync(SEND_LIMIT_FILE, JSON.stringify(data, null, 2));
  return data.count;
}

// ─── Random delay between sends ──────────────────────────────────────────────
function randomDelay() {
  const ms = Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1)) + MIN_DELAY_MS;
  const secs = Math.round(ms / 1000);
  return { ms, label: secs >= 60 ? `${Math.round(secs/60)}m ${secs%60}s` : `${secs}s` };
}

// ─── Claude rewrites email slightly for variation ─────────────────────────────
async function varyEmail(subject, body) {
  try {
    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 600,
      messages: [{
        role: "user",
        content: `Slightly rewrite this cold email to make it sound natural and avoid spam filters. 
Keep the same structure, key facts (30 properties, $1,050-$1,250 pricing, Jeffery Watson, Novara Build Group LLC, (210) 810-7476, novarabuildgroup@gmail.com), and overall message.
Change some word choices, sentence structure, and phrasing — but keep it short, direct, and professional.
Do NOT change the sign-off details. Do NOT make it longer.

Subject: ${subject}

Body:
${body}

Return ONLY valid JSON:
{"subject": "...", "body": "... with \\n for line breaks"}`
      }]
    });

    const raw = message.content[0].text.trim().replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(raw);
    return { subject: parsed.subject, body: parsed.body };
  } catch (err) {
    // If variation fails, just use original
    return { subject, body };
  }
}

// ─── Send email ───────────────────────────────────────────────────────────────
async function sendEmail(lead) {
  const body = lead.email_body.replace(/\\n/g, "\n");
  const { subject, body: variedBody } = await varyEmail(lead.email_subject, body);

  await transporter.sendMail({
    from: `Daniel Watson | Novara Build Group <${process.env.GMAIL_ADDRESS}>`,
    to: lead.contact_email,
    subject,
    text: variedBody,
  });

  return { subject, body: variedBody };
}

function loadQueue() {
  if (!fs.existsSync(OUTREACH_FILE)) return [];
  return JSON.parse(fs.readFileSync(OUTREACH_FILE, "utf8"));
}

function saveQueue(queue) {
  fs.writeFileSync(OUTREACH_FILE, JSON.stringify(queue, null, 2));
}

function logSent(lead, variedSubject, variedBody) {
  const log = fs.existsSync(SENT_LOG_FILE)
    ? JSON.parse(fs.readFileSync(SENT_LOG_FILE, "utf8"))
    : [];
  log.push({
    ...lead,
    sent_subject: variedSubject,
    sent_body: variedBody,
    sent_at: new Date().toISOString()
  });
  fs.writeFileSync(SENT_LOG_FILE, JSON.stringify(log, null, 2));
}

// ─── Dashboard HTML ───────────────────────────────────────────────────────────
function buildDashboardHTML(queue) {
  const todayData = getTodayCount();
  const remaining = Math.max(0, DAILY_LIMIT - todayData.count);
  const pending = queue.filter(l => l.outreach_status === "ready");
  const skipped = queue.filter(l => l.outreach_status === "skipped");
  const sent = queue.filter(l => l.outreach_status === "sent");

  const limitWarning = remaining === 0
    ? `<div style="background:#cc3333;color:white;padding:10px 16px;border-radius:6px;margin-bottom:16px;font-weight:bold;">Daily limit reached (${DAILY_LIMIT} emails). Come back tomorrow.</div>`
    : remaining <= 10
    ? `<div style="background:#F5A800;color:#2D2D2D;padding:10px 16px;border-radius:6px;margin-bottom:16px;font-weight:bold;">⚠ ${remaining} emails remaining today (limit: ${DAILY_LIMIT})</div>`
    : "";

  const cards = pending.map((lead, idx) => {
    const body = (lead.email_body || "").replace(/\\n/g, "<br>");
    const scoreColor = lead.ai_score === "HIGH" ? "#d4edda" : lead.ai_score === "MEDIUM" ? "#fff3cd" : "#f8d7da";
    const disabled = remaining === 0 ? "disabled" : "";
    return `
    <div class="card" id="card-${idx}" style="background:${scoreColor}">
      <div class="card-header">
        <div>
          <span class="company">${lead.name}</span>
          <span class="badge">${lead.ai_score}</span>
          <span class="market">${lead.market}, TX</span>
        </div>
        <div class="meta">
          <span>${(lead.property_types || []).join(", ")}</span>
          <span>${lead.phone || "no phone"}</span>
          <span>${lead.estimated_portfolio || ""}</span>
        </div>
      </div>
      <div class="email-box">
        <div class="subject">Subject: ${lead.email_subject}</div>
        <div class="body">${body}</div>
      </div>
      <div class="angle">Angle: ${lead.outreach_angle || ""}</div>
      <div class="actions">
        <button class="btn-send" onclick="action(${idx}, 'send')" ${disabled}>Send Email</button>
        <button class="btn-skip" onclick="action(${idx}, 'skip')">Skip</button>
      </div>
    </div>`;
  }).join("");

  return `<!DOCTYPE html>
<html>
<head>
<title>Novara Outreach Dashboard</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, sans-serif; background: #1a1a1a; color: #eee; padding: 20px; }
  h1 { color: #F5A800; margin-bottom: 6px; }
  .stats { color: #aaa; margin-bottom:12px; font-size: 14px; }
  .stats span { margin-right: 20px; }
  .stats .high { color: #4caf50; font-weight: bold; }
  .stats .sent { color: #F5A800; font-weight: bold; }
  .delay-notice { color: #aaa; font-size: 13px; margin-bottom: 16px; font-style: italic; }
  .card { border-radius: 8px; padding: 16px; margin-bottom: 16px; border: 1px solid #ccc; }
  .card-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; }
  .company { font-size: 16px; font-weight: bold; color: #1a1a1a; margin-right: 8px; }
  .badge { background: #2D2D2D; color: #F5A800; padding: 2px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; }
  .market { color: #555; font-size: 13px; margin-left: 8px; }
  .meta { font-size: 12px; color: #555; text-align: right; }
  .meta span { display: block; }
  .email-box { background: white; border-radius: 6px; padding: 12px; margin: 10px 0; color: #333; }
  .subject { font-weight: bold; margin-bottom: 8px; font-size: 13px; color: #1a1a1a; border-bottom: 1px solid #eee; padding-bottom: 6px; }
  .body { font-size: 13px; line-height: 1.6; color: #333; }
  .angle { font-size: 12px; color: #555; font-style: italic; margin-bottom: 10px; }
  .actions { display: flex; gap: 10px; align-items: center; }
  .btn-send { background: #2D2D2D; color: #F5A800; border: none; padding: 10px 24px; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 14px; }
  .btn-send:hover:not(:disabled) { background: #F5A800; color: #2D2D2D; }
  .btn-send:disabled { opacity: 0.4; cursor: not-allowed; }
  .btn-skip { background: #eee; color: #555; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; font-size: 14px; }
  .btn-skip:hover { background: #ddd; }
  .countdown { font-size: 13px; color: #888; margin-left: 8px; }
  .done { text-align: center; color: #F5A800; font-size: 18px; padding: 40px; }
  #toast { position: fixed; top: 20px; right: 20px; background: #2D2D2D; color: #F5A800; padding: 12px 20px; border-radius: 8px; display: none; font-weight: bold; z-index: 999; }
</style>
</head>
<body>
<h1>Novara Build Group — Outreach Dashboard</h1>
<div class="stats">
  <span>Pending: <span class="high">${pending.length}</span></span>
  <span>Sent today: <span class="sent">${todayData.count}</span> / ${DAILY_LIMIT}</span>
  <span>Total sent: ${sent.length}</span>
  <span>Skipped: ${skipped.length}</span>
</div>
<div class="delay-notice">Each send includes a 1–3 minute delay + slight email variation to protect deliverability.</div>
${limitWarning}
<div id="toast"></div>
<div id="cards">
  ${cards.length > 0 ? cards : '<div class="done">All emails reviewed. Check sent_log.json for history.</div>'}
</div>
<script>
let sending = false;

async function action(idx, type) {
  if (sending && type === 'send') return;
  sending = type === 'send';

  const sendBtn = document.querySelector('#card-' + idx + ' .btn-send');
  const skipBtn = document.querySelector('#card-' + idx + ' .btn-skip');

  if (type === 'send') {
    sendBtn.disabled = true;
    sendBtn.textContent = 'Varying email...';
  } else {
    skipBtn.disabled = true;
    skipBtn.textContent = 'Skipping...';
  }

  const res = await fetch('/action', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ idx, type })
  });
  const data = await res.json();

  if (data.success) {
    const card = document.getElementById('card-' + idx);
    card.style.opacity = '0.3';
    card.style.pointerEvents = 'none';

    if (type === 'send' && data.delay) {
      showToast('Sent! Next email available in ' + data.delay);
      // Update daily count in stats
      document.querySelector('.stats').innerHTML = document.querySelector('.stats').innerHTML;
      // Countdown on next card
      startCountdown(data.delayMs);
    } else {
      showToast('Skipped');
      sending = false;
    }
  } else {
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send Email';
    skipBtn.disabled = false;
    skipBtn.textContent = 'Skip';
    showToast('Error: ' + data.error, true);
    sending = false;
  }
}

function startCountdown(ms) {
  const allSendBtns = document.querySelectorAll('.btn-send:not(:disabled)');
  allSendBtns.forEach(btn => btn.disabled = true);

  let remaining = Math.round(ms / 1000);
  const interval = setInterval(() => {
    remaining--;
    allSendBtns.forEach(btn => btn.textContent = 'Wait ' + remaining + 's');
    if (remaining <= 0) {
      clearInterval(interval);
      allSendBtns.forEach(btn => {
        btn.disabled = false;
        btn.textContent = 'Send Email';
      });
      sending = false;
    }
  }, 1000);
}

function showToast(msg, err) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.style.background = err ? '#cc3333' : '#2D2D2D';
  t.style.display = 'block';
  setTimeout(() => t.style.display = 'none', 4000);
}
</script>
</body>
</html>`;
}

// ─── HTTP server ──────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/") {
    const queue = loadQueue();
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(buildDashboardHTML(queue));

  } else if (req.method === "POST" && req.url === "/action") {
    let body = "";
    req.on("data", d => (body += d));
    req.on("end", async () => {
      const { idx, type } = JSON.parse(body);
      const queue = loadQueue();
      const pending = queue.filter(l => l.outreach_status === "ready");
      const lead = pending[idx];

      if (!lead) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ success: false, error: "Lead not found" }));
      }

      if (type === "send") {
        const todayData = getTodayCount();
        if (todayData.count >= DAILY_LIMIT) {
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ success: false, error: `Daily limit of ${DAILY_LIMIT} reached. Come back tomorrow.` }));
        }

        try {
          const { subject: sentSubject, body: sentBody } = await sendEmail(lead);
          lead.outreach_status = "sent";
          lead.sent_at = new Date().toISOString();
          saveQueue(queue);
          logSent(lead, sentSubject, sentBody);
          const count = incrementTodayCount();
          const delay = randomDelay();

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: true, delay: delay.label, delayMs: delay.ms, todayCount: count }));
        } catch (err) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ success: false, error: err.message }));
        }
      } else {
        lead.outreach_status = "skipped";
        saveQueue(queue);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ success: true }));
      }
    });
  } else {
    res.writeHead(404);
    res.end();
  }
});

server.listen(PORT, () => {
  console.log(`\n=== Novara Outreach Dashboard ===`);
  console.log(`Daily limit: ${DAILY_LIMIT} emails`);
  console.log(`Delay between sends: 1–3 minutes`);
  console.log(`Email variation: ON (Claude rewrites each slightly)`);
  console.log(`\nOpening at http://localhost:${PORT}`);
  exec(`open http://localhost:${PORT}`);
});
