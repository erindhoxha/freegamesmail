// The roundup: at most one email a day, when there are new free PC games on stores that have no
// newsletter of their own (itch.io, IndieGala, Stove...), from GamerPower. Epic, Steam and GOG games
// are left out: their own newsletters have them. It makes a Mailjet campaign draft for the
// FreeGamesMail list and emails a test copy; nothing reaches subscribers until the draft is sent by
// hand. The games in each draft go in data/roundup-sent.json, so the next one only has new ones.
// Run daily by .github/workflows/roundup.yml.
//
// Usage (Node 18+):
//   node roundup.js           what the email would have; writes roundup-preview.html, sends nothing
//   node roundup.js --draft   make the draft, email the test copy and note its games as sent
// Env: MJ_APIKEY_PUBLIC, MJ_APIKEY_PRIVATE, TEST_RECIPIENT.
const fs = require("fs");
const path = require("path");
const { API, fromGamerPower, OWN_STORES } = require("./gamerpower");
const { esc } = require("./layout");

const LIST_ID = 10609833; // FreeGamesMail
const FROM = { email: "hello@freegamesmail.com", name: "Free Games Mail" };
const SITE = "https://freegamesmail.com";
const DAY = 24 * 60 * 60 * 1000;
const MIN_LEFT = 12 * 60 * 60 * 1000; // a game ending sooner than this is left out
const MAX_GAMES = 20; // the rest wait for the next one
const SENT_FILE = path.join(__dirname, "data", "roundup-sent.json");
const KEEP_SENT = 90 * DAY; // long enough that a giveaway is never sent twice
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (d) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;

// GamerPower sometimes answers 503 or drops the connection for a moment, like GitHub's raw files.
async function readGiveaways() {
  for (let tries = 1; ; tries++) {
    try {
      const res = await fetch(API);
      if (res.ok) return await res.json();
      if (tries >= 3 || (res.status < 500 && res.status !== 429)) throw new Error(`GamerPower: HTTP ${res.status}`);
    } catch (err) {
      if (tries >= 3) throw err;
    }
    await new Promise((resolve) => setTimeout(resolve, tries * 5000));
  }
}

// The games sent before, by their GamerPower link: [{ url, title, at }].
const readSent = () => (fs.existsSync(SENT_FILE) ? JSON.parse(fs.readFileSync(SENT_FILE, "utf8")) : []);
function noteSent(sent, games, now) {
  const kept = sent.filter((s) => now - Date.parse(s.at) < KEEP_SENT);
  const at = new Date(now).toISOString();
  fs.mkdirSync(path.dirname(SENT_FILE), { recursive: true });
  fs.writeFileSync(SENT_FILE, `${JSON.stringify([...kept, ...games.map((g) => ({ url: g.url, title: g.title, at }))], null, 1)}\n`);
}

// The games not sent before, the most valuable first.
function pick(giveaways, now, sent = []) {
  const done = new Set(sent.map((s) => s.url));
  return fromGamerPower(giveaways, [], now).games
    .filter((g) => !OWN_STORES.includes(g.store) && (!g.until || g.until - now >= MIN_LEFT) && !done.has(g.url))
    .sort((a, b) => (b.worth || 0) - (a.worth || 0))
    .slice(0, MAX_GAMES);
}

const subjectOf = (games) => {
  const names = games.slice(0, 2).map((g) => g.title);
  return games.length === 1 ? `Free now: ${names[0]}` : `${games.length} new free games: ${names.join(", ")}${games.length > 2 ? " and more" : ""}`;
};

// "$29.99 FREE", then the store as a badge with its logo and the deadline. The logos are PNGs on
// the site: email apps don't show SVG. Stores without a logo of their own get a gift.
const ICONS = { "itch.io": "itchio" };
const priceLine = (g) =>
  `${g.worth ? `<s style="color:#8a93a6">$${g.worth.toFixed(2)}</s>&nbsp; ` : ""}<span style="display:inline-block;padding:1px 7px;border-radius:4px;background:#2fd27a;color:#03200e;font-size:11px;font-weight:800;letter-spacing:0.04em;vertical-align:1px">FREE</span>`;
const storeLine = (g) =>
  `<span style="display:inline-block;padding:2px 8px 2px 6px;border-radius:999px;background:#eef1f6;color:#3b4558;font-size:12px;font-weight:600;line-height:18px"><img src="${SITE}/img/email/${ICONS[g.store] || "gift"}.png" width="14" height="14" alt="" style="display:inline-block;width:14px;height:14px;border:0;vertical-align:-3px;margin-right:4px">${esc(g.store)}</span>&nbsp; <span style="color:#5b6579">${g.until ? `Until ${day(g.until)}` : "While it lasts"}</span>`;

// A compact row per game: the picture at its own size on the left, the rest beside it.
const gameRow = (g) => `
          <tr><td style="padding:0 0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            <td width="180" valign="top" style="width:180px;padding-right:14px"><a href="${esc(g.url)}"><img src="${esc(g.image)}" width="180" alt="${esc(g.title)}" style="display:block;width:180px;height:auto;border:0;border-radius:6px"></a></td>
            <td valign="top">
              <p style="margin:0 0 3px;font-size:16px;font-weight:700;line-height:1.3"><a href="${esc(g.url)}" style="color:#1a2233;text-decoration:none">${esc(g.title)}</a></p>
              <p style="margin:0 0 6px;font-size:13px;line-height:1.4;color:#5b6579">${priceLine(g)}</p>
              <p style="margin:0 0 10px;font-size:13px;line-height:1.4">${storeLine(g)}</p>
              <a href="${esc(g.url)}" style="display:inline-block;padding:6px 12px;border-radius:6px;background:#2f6fe0;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none">Get it free</a>
            </td>
          </tr></table></td></tr>`;

function emailOf(games) {
  const subject = subjectOf(games);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f4f8">
  <div style="display:none;max-height:0;overflow:hidden">New free games on itch.io, IndieGala and more. Claim them before they're gone.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f4f8"><tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#1a2233">
      <tr><td style="padding:24px 24px 8px">
        <p style="margin:0 0 16px;font-size:14px;font-weight:700"><a href="${SITE}" style="color:#1a2233;text-decoration:none">Free Games Mail</a></p>
        <h1 style="margin:0 0 8px;font-size:24px;line-height:1.25">${games.length === 1 ? "A new free PC game" : `${games.length} new free PC games`}</h1>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#5b6579">Paid games you can get for free right now on itch.io, IndieGala and other stores. The Epic, Steam and GOG ones come in their own newsletters.</p>
      </td></tr>
      <tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${games.map(gameRow).join("")}
      </table></td></tr>
      <tr><td style="padding:4px 24px 24px">
        <p style="margin:0 0 20px;font-size:15px"><a href="${SITE}/free-games#other-stores" style="color:#2f6fe0;font-weight:600">See every free game on freegamesmail.com</a></p>
        <p style="margin:0 0 4px;font-size:12px;color:#8a93a6;border-top:1px solid #e3e8ef;padding-top:16px">You're getting this because you picked "Any other game" at <a href="${SITE}" style="color:#8a93a6">freegamesmail.com</a>. <a href="[[UNSUB_LINK_EN]]" style="color:#8a93a6">Unsubscribe</a></p>
        <p style="margin:0;font-size:12px;color:#8a93a6">Giveaways listed by <a href="https://www.gamerpower.com" style="color:#8a93a6">GamerPower</a>. Not affiliated with the stores.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>
`;
  const text = [
    games.length === 1 ? "A new free PC game" : `${games.length} new free PC games`, "",
    ...games.flatMap((g) => [`${g.title}: ${g.store}, ${g.worth ? `normally $${g.worth.toFixed(2)}, ` : ""}free ${g.until ? `until ${day(g.until)}` : "while it lasts"}`, g.url, ""]),
    `Every free game: ${SITE}/free-games`, "",
    'You\'re getting this because you picked "Any other game" at freegamesmail.com.',
    "Unsubscribe: [[UNSUB_LINK_EN]]",
    "Giveaways listed by GamerPower (https://www.gamerpower.com).",
  ].join("\n");
  return { subject, html, text };
}

async function mailjet(method, resource, body) {
  const auth = Buffer.from(`${process.env.MJ_APIKEY_PUBLIC}:${process.env.MJ_APIKEY_PRIVATE}`).toString("base64");
  const res = await fetch(`https://api.mailjet.com/${resource}`, {
    method, headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Mailjet ${resource}: HTTP ${res.status} ${await res.text()}`);
  return res.json();
}

// A campaign for the same games made in the last day. Drafts go out on their own, so this stops a
// second send when a run's data/roundup-sent.json didn't get committed (the next run would try again).
const DAY_MS = 24 * 60 * 60 * 1000;
const undated = (title) => String(title).replace(/ \d{4}-\d{2}-\d{2}: /, ": ");
async function madeRecently(title, now = Date.now()) {
  const res = await mailjet("GET", "v3/REST/campaigndraft?Sort=ID+DESC&Limit=50");
  return (res.Data || []).find((d) => now - new Date(d.CreatedAt).getTime() < DAY_MS && undated(d.Title) === undated(title)) || null;
}

// Returns the new draft's ID, or null when a campaign for these games was already made today.
async function makeDraft({ subject, html, text }, games) {
  for (const name of ["MJ_APIKEY_PUBLIC", "MJ_APIKEY_PRIVATE", "TEST_RECIPIENT"])
    if (!process.env[name]) throw new Error(`Missing env var ${name}`);
  const title = `Roundup ${new Date().toISOString().slice(0, 10)}: ${games.map((g) => g.title).join(", ")}`.slice(0, 250);
  const earlier = await madeRecently(title);
  if (earlier) {
    console.log(`Campaign ${earlier.ID} "${title}" was already made in the last day; not making or sending another.`);
    return null;
  }
  const draft = await mailjet("POST", "v3/REST/campaigndraft", {
    Locale: "en_US", Sender: FROM.name, SenderName: FROM.name, SenderEmail: FROM.email, Subject: subject,
    ContactsListID: LIST_ID, Title: title,
  });
  const id = draft.Data[0].ID;
  await mailjet("POST", `v3/REST/campaigndraft/${id}/detailcontent`, { "Html-part": html, "Text-part": text });
  await mailjet("POST", `v3/REST/campaigndraft/${id}/test`, { Recipients: [{ Email: process.env.TEST_RECIPIENT, Name: "Review" }] });
  return id;
}

// A finished draft goes out to the list right after its test copy. The repo variable
// AUTO_SEND=off leaves it as a draft.
const sendNow = (id) => mailjet("POST", `v3/REST/campaigndraft/${id}/send`, {});

async function main() {
  const now = Date.now();
  const sent = readSent();
  const games = pick(await readGiveaways(), now, sent);
  if (!games.length) return console.log("No new free games on other stores since the last roundup, so no draft.");
  const email = emailOf(games);
  console.log(`${email.subject}\n${games.map((g) => `- ${g.title} (${g.store})`).join("\n")}`);
  if (!process.argv.includes("--draft")) {
    fs.writeFileSync(path.join(__dirname, "roundup-preview.html"), email.html);
    return console.log("Wrote roundup-preview.html. Nothing was sent.");
  }
  const id = await makeDraft(email, games);
  noteSent(sent, games, now);
  if (!id) return;
  if ((process.env.AUTO_SEND || "").toLowerCase() === "off")
    return console.log(`Draft ${id} is ready, and a test copy went to TEST_RECIPIENT. Send it from Mailjet > Campaigns > Drafts.`);
  try {
    await sendNow(id);
    console.log(`Campaign ${id} sent to the list, right after a test copy to TEST_RECIPIENT.`);
  } catch (err) {
    console.log(`::warning::Draft ${id} couldn't be sent (${err.message}). Send it from Mailjet > Campaigns > Drafts.`);
  }
}

if (require.main === module)
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });

module.exports = { pick, emailOf };
