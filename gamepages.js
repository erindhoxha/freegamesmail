// A page for each game that was free more than once on Epic, Steam or GOG (free weekends count),
// at /game/<slug>, for people searching "is <game> free". It answers that first, for every store,
// then lists every time the game was free and links to the game's page on the store's own site.
// What the game is comes from the three newsletter repos (their game-info.json files). A game
// none of them has a page for (free once on Epic and once on Steam, say) is looked up on Steam
// here, once, and saved in data/game-info.json. A game free only once would be a thin page with
// nothing on it the lists don't show, so it has none.
const fs = require("fs");
const path = require("path");
const { esc } = require("./layout");
const i18n = require("./i18n");

const OWN_INFO = path.join(__dirname, "data", "game-info.json");

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const STORES = ["Epic", "Steam", "GOG"];
const STORE_SITE = { Epic: "https://epicfreegamesmail.com", Steam: "https://steamfreegamesmail.com", GOG: "https://gogfreegamesmail.com" };
const OTHERS = 6; // fills the grid on phones (2 across) and wider screens (3 across)

// The same rule as the newsletter repos, so a game's page has the same address on every site.
const slugify = (title) =>
  title
    .replace(/[®™]/g, "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/(\d),(\d)/g, "$1$2")
    .replace(/&/g, " and ")
    .replace(/\+/g, " plus ")
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const simple = (title) => title.replace(/[®™]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const clean = (title) => title.replace(/[®™]/g, "").replace(/\s+/g, " ").trim();
const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const and = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] || "");
const monthYear = (iso, lang = "en") =>
  lang === "en" ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString(i18n.LANGS[lang].locale, { month: "short", year: "numeric", timeZone: "UTC" });
const { GF } = require("./game-i18n");
const datesIn = (g, lang) => (lang === "en" ? dates(g) : i18n.datesIn(lang, g.from, g.to));

// "Dec 5, 2026", "Dec 14 – 17, 2026" or "Dec 31, 2025 – Jan 1, 2026" (as in gamelist.js)
function dates(g) {
  const [a, b] = [g.from, g.to].map((d) => ({ y: d.slice(0, 4), m: MONTHS[Number(d.slice(5, 7)) - 1], d: Number(d.slice(8, 10)) }));
  if (g.from.slice(0, 10) === g.to.slice(0, 10)) return `${a.m} ${a.d}, ${a.y}`;
  if (a.y !== b.y) return `${a.m} ${a.d}, ${a.y} – ${b.m} ${b.d}, ${b.y}`;
  return `${a.m} ${a.d} – ${a.m === b.m ? "" : `${b.m} `}${b.d}, ${b.y}`;
}

// Bigger pictures than the lists' thumbnails, for the top of the page and the cards.
const picture = (url = "") => {
  if (/^https:\/\/cdn1\.epicgames\.com\/[^?]+$/.test(url)) return `${url}?h=300&w=640&resize=1`;
  return url.replace(/^(https:\/\/images\.gog-statics\.com\/[0-9a-f]{64})(?:_[a-z0-9_]+)?\.(?:png|jpe?g|webp)$/, "$1_product_card_v2_mobile_slider_639.webp");
};

// Map of game key -> { slug, path, title, giveaways (newest first) } for games free more than once.
function gamePages(all) {
  const byGame = new Map();
  for (const g of all) {
    if (!byGame.has(simple(g.title))) byGame.set(simple(g.title), []);
    byGame.get(simple(g.title)).push(g);
  }
  const pages = new Map();
  const slugs = new Set();
  for (const [key, list] of byGame) {
    if (list.length < 2) continue;
    const giveaways = [...list].sort((a, b) => b.from.localeCompare(a.from));
    let slug = slugify(giveaways[0].title) || key;
    if (slugs.has(slug)) slug = `${slug}-${pages.size}`;
    slugs.add(slug);
    pages.set(key, { key, slug, path: `/game/${slug}`, title: giveaways[0].title, giveaways });
  }
  return pages;
}
const pageFor = (pages, g) => pages.get(simple(g.title));

// What the game is, from whichever store's site has looked it up: Epic's are saved by page
// address, Steam's by app id and GOG's by product id (or title, for old entries).
// text: the description in the page's language where that store has one (entry.t), else English.
function aboutGame(page, info, lang = "en") {
  const src = GF[lang].src;
  const inLang = (entry) => ({ text: (lang !== "en" && entry.t?.[lang]) || entry.description, english: lang !== "en" && !entry.t?.[lang] });
  for (const g of page.giveaways) {
    const entry =
      g.store === "Epic" ? info.Epic?.[slugify(g.title)] :
      g.store === "Steam" ? info.Steam?.[g.id] :
      info.GOG?.[g.id || `title:${g.title.toLowerCase().replace(/[^a-z0-9]/g, "")}`];
    if (entry?.description) return { ...entry, ...inLang(entry), from: g.store === "Epic" ? (entry.source === "steam" ? src.steam : src.epic) : src[g.store.toLowerCase()] };
  }
  const own = info.own?.[page.slug];
  return own?.description ? { ...own, ...inLang(own), from: src.steam } : null;
}

const tidy = (s = "") =>
  s.replace(/<[^>]*>/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

// Looks up on Steam, by app id, the games whose page has no description from the store sites,
// and saves them in data/game-info.json by page address. Each game is looked up once; one
// Steam doesn't have is tried again a month later. Never fails the build.
async function fillInfo(all, info, now = Date.now()) {
  const own = fs.existsSync(OWN_INFO) ? JSON.parse(fs.readFileSync(OWN_INFO, "utf8")) : {};
  info.own = own;
  let changed = false;
  for (const page of all.values()) {
    if (aboutGame(page, info)) continue;
    const saved = own[page.slug];
    if (saved && now - new Date(saved.checked).getTime() < 30 * DAY_MS) continue;
    const appId = page.giveaways.find((g) => g.store === "Steam" && g.id)?.id;
    if (!appId) continue;
    let found = null;
    try {
      const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&cc=us&l=en`);
      const data = res.ok ? (await res.json())[appId]?.data : null;
      if (data?.short_description)
        found = { description: tidy(data.short_description), developer: tidy((data.developers || []).join(", ")), publisher: tidy((data.publishers || []).join(", ")) };
    } catch {
      found = null;
    }
    own[page.slug] = found || { checked: new Date(now).toISOString().slice(0, 10) };
    changed = true;
  }
  if (changed) {
    const sorted = Object.fromEntries(Object.entries(own).sort(([a], [b]) => a.localeCompare(b)));
    fs.mkdirSync(path.dirname(OWN_INFO), { recursive: true });
    fs.writeFileSync(OWN_INFO, `${JSON.stringify(sorted, null, 2)}\n`);
  }
}

// "4 giveaways on Epic and 2 on GOG", "1 giveaway and 8 free weekends on Steam", or with both,
// "2 giveaways on Epic, plus 1 giveaway and 5 free weekends on Steam"
function tally(list, lang = "en") {
  const t = i18n.LANGS[lang];
  const parts = [];
  for (const store of STORES) {
    const keep = list.filter((g) => g.store === store && !g.weekend).length;
    const weekends = list.filter((g) => g.store === store && g.weekend).length;
    const what = [keep && t.keeps(keep), weekends && t.weekendsN(weekends)].filter(Boolean);
    if (what.length) parts.push(t.onStore(i18n.and(what, t.and), store));
  }
  if (parts.length > 1 && parts.some((p) => p.includes(` ${t.and} `))) return `${parts.slice(0, -1).join(", ")}, ${t.plus} ${parts[parts.length - 1]}`;
  return i18n.and(parts, t.and);
}

const kind = (g, lang = "en") => (g.weekend ? GF[lang].kindWeekend : GF[lang].kindGiveaway(g.store));

function answer(page, name, lang = "en") {
  const w = GF[lang];
  const t = i18n.LANGS[lang];
  const live = page.giveaways.filter((g) => g.live);
  const notNow = w.notNow(name, tally(page.giveaways, lang), kind(page.giveaways[0], lang), esc(datesIn(page.giveaways[0], lang)));
  if (!live.length) return `<p class="gp-answer">${notNow}</p>`;
  const what = live.map((g) => (g.weekend ? w.weekendNow : w.keepOn(g.store)));
  const until = live.find((g) => g.until)?.until;
  const then = live.every((g) => g.weekend) ? w.thenWeekend : w.thenKeep;
  return `<p class="gp-answer"${until ? ` data-until="${new Date(until).toISOString()}"` : ""}>${w.yes(i18n.and(what, t.and))} ${then}</p>${until ? `
      <p class="gp-answer" data-after hidden>${notNow}</p>` : ""}`;
}

function longestGap(list, lang = "en") {
  let longest = 0;
  for (let i = 1; i < list.length; i++) longest = Math.max(longest, new Date(list[i - 1].from) - new Date(list[i].to));
  const months = Math.floor(longest / (30.44 * DAY_MS));
  if (months >= 24) return GF[lang].years(Math.floor(months / 12));
  return months >= 1 ? GF[lang].months(months) : "";
}

const badge = (store) => `<span class="on" data-on="${store}">${store}</span>`;

function dateRow(g, lang = "en") {
  const t = i18n.LANGS[lang];
  const price = g.price && (lang === "en" ? `$${g.price.toFixed(2)}` : i18n.moneyIn(lang, g.price));
  const what = [g.weekend ? t.freeWeekend : GF[lang].freeToKeep, !g.weekend && g.price && t.normally(price)].filter(Boolean).join(" · ");
  return `
          <li><span><strong>${esc(datesIn(g, lang))}</strong><small>${esc(what)}</small></span>${badge(g.store)}</li>`;
}

function card(p, info, lang = "en") {
  const t = i18n.LANGS[lang];
  const name = clean(p.title);
  const image = p.giveaways.find((g) => g.image)?.image;
  const about = aboutGame(p, info, lang);
  const stores = STORES.filter((s) => p.giveaways.some((g) => g.store === s));
  return `
          <a class="gp-card" href="${t.prefix}${p.path}">
            <span class="gp-pic" aria-hidden="true">${esc((name.match(/[A-Za-z0-9]/) || ["?"])[0].toUpperCase())}${image ? `<img src="${esc(picture(image))}" alt="${esc(name)}" aria-hidden="true" loading="lazy" decoding="async" onerror="this.remove()">` : ""}</span>
            <span class="gp-body">
              <strong>${esc(name)}</strong>${about ? `
              <span class="gp-blurb"${about.english ? ' lang="en"' : ""}>${esc(about.text)}</span>` : ""}
              <small>${esc(GF[lang].cardWhen(p.giveaways.length, i18n.and(stores, t.and), monthYear(p.giveaways[0].from, lang)))}</small>
            </span>
          </a>`;
}

const HEAD = `<style>
      .gp { max-width: 640px; }
      .gp-answer { margin: 0 0 12px; color: #d5dce6; font-size: 18px; }
      .gp-answer strong { color: #fff; }
      .gp-hero { display: block; width: 100%; aspect-ratio: 460 / 215; margin: 20px 0 12px; border-radius: 10px; background: #131b2e; object-fit: cover; }
      .gp-by { margin: 6px 0 0; font-size: 14px; color: #8593ab; }
      .gp h2 { margin: 36px 0 12px; font-size: 20px; }
      .gp p + p { margin-top: 8px; }
      .gp-dates { list-style: none; overflow: hidden; border: 1px solid #1f2a44; border-radius: 12px; background: #131b2e; }
      .gp-dates li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 16px; }
      .gp-dates li + li { border-top: 1px solid rgba(255, 255, 255, 0.06); }
      .gp-dates strong, .gp-dates small { display: block; }
      .gp-dates small { font-size: 14px; }
      .gp-stores { list-style: none; }
      .gp-stores li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; padding: 6px 0; }
      .gp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
      .gp-card { display: flex; flex-direction: column; overflow: hidden; border: 1px solid #1f2a44; border-radius: 10px; background: #131b2e; color: inherit; text-decoration: none; transition: border-color 0.15s, background-color 0.15s; }
      .gp-card:hover { border-color: #6ea8ff; background: #17223a; }
      .gp-pic { position: relative; display: flex; align-items: center; justify-content: center; aspect-ratio: 460 / 215; background: #17223a; color: #8593ab; font-size: 24px; font-weight: 700; }
      .gp-pic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
      .gp-body { display: flex; flex: 1; flex-direction: column; gap: 4px; padding: 12px 14px 14px; }
      .gp-body strong { line-height: 1.3; }
      .gp-card:hover strong { color: #6ea8ff; }
      .gp-blurb { display: -webkit-box; overflow: hidden; font-size: 14px; line-height: 1.45; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
      .gp-body small { margin-top: auto; padding-top: 6px; font-size: 13px; color: #8593ab; }
    </style>`;

// When a "yes" is past its end, show the "not right now" answer instead: the site is rebuilt
// every 30 minutes, not the moment an offer ends.
const SCRIPT = `
    <script>
      var yes = document.querySelector("[data-until]");
      var after = document.querySelector("[data-after]");
      if (yes && after && new Date(yes.dataset.until) <= new Date()) { yes.hidden = true; after.hidden = false; }
      // The signup under the answer: on to the home page's form with the address filled in and this
      // game's stores picked (signup.js reads ?only= and #email=), where the spam check runs.
      var signup = document.querySelector(".gp-signup");
      if (signup) signup.addEventListener("submit", function (event) {
        event.preventDefault();
        location.href = signup.getAttribute("action") + "?only=" + signup.dataset.only + "#email=" + encodeURIComponent(signup.querySelector("input").value.trim());
      });
    </script>`;

// data.gamePages (from build.js), data.info (the three repos' game-info.json) and
// data.storePages (the game page addresses each store's site lists in its sitemap).
// In English or another language (game-i18n.js), at /<prefix>/game/<slug>.
function pages({ gamePages: all, info, storePages }, lang = "en") {
  const t = i18n.LANGS[lang];
  const w = GF[lang];
  const byNewest = [...all.values()].sort((a, b) => b.giveaways[0].from.localeCompare(a.giveaways[0].from) || a.slug.localeCompare(b.slug));
  return byNewest.map((page, at) => {
    const name = clean(page.title);
    const n = page.giveaways.length;
    const stores = STORES.filter((s) => page.giveaways.some((g) => g.store === s));
    const about = aboutGame(page, info, lang);
    const image = page.giveaways.find((g) => g.image)?.image;
    const gap = longestGap(page.giveaways, lang);
    const others = [...byNewest.slice(at + 1), ...byNewest.slice(0, at)].slice(0, OTHERS);
    const by = about ? w.by(about.developer, about.publisher !== about.developer && about.publisher) : "";
    // Per store: its page for the game on that store's own newsletter site if there is one, and the store.
    const links = stores.map((store) => {
      const latest = page.giveaways.find((g) => g.store === store);
      // The store site's page in this language: it has one wherever it has the English one.
      const own = [...new Set(page.giveaways.filter((g) => g.store === store).map((g) => `${STORE_SITE[store]}/game/${slugify(g.title)}`))].find((u) => storePages.has(u));
      const ownHere = own && own.replace("/game/", `${t.prefix}/game/`);
      return `
          <li>${badge(store)} ${own ? `<a href="${ownHere}">${esc(w.everyTimeOn(name, store))}</a>` : ""}${own && latest.url ? " · " : ""}${latest.url ? `<a href="${esc(latest.url)}" target="_blank" rel="noopener">${esc(w.storePage(store))}</a>` : ""}</li>`;
    });
    return {
      slug: `${t.prefix.slice(1)}${t.prefix ? "/" : ""}${page.path.slice(1)}`,
      path: page.path,
      lang,
      name: name,
      game: true,
      modified: page.giveaways[0].from.slice(0, 10),
      title: w.title(name, i18n.and(stores, t.and)),
      description: w.description(name, tally(page.giveaways, lang), page.giveaways.slice(0, 3).map((g) => datesIn(g, lang)).join("; "), n > 3),
      about: { "@type": "VideoGame", name, ...(about?.text && { description: about.text }), ...(about?.developer && { author: { "@type": "Organization", name: about.developer } }), ...(about?.publisher && { publisher: { "@type": "Organization", name: about.publisher } }) },
      head: HEAD,
      script: SCRIPT,
      body: `<div class="gp">
        <h1>${esc(w.h1(name))}</h1>
        ${answer(page, esc(name), lang)}
        <form class="gp-signup" action="${t.prefix}/" data-only="${stores.map((s) => s.toLowerCase()).join(",")}">
          <p><strong>${esc(t.noteTitle)}</strong></p>
          <label class="visually-hidden" for="gp-email">${esc(t.email)}</label>
          <div class="field">
            <input id="gp-email" type="email" autocomplete="email" maxlength="254" placeholder="john@doe.com" required />
            <button class="button">${esc(t.signUp)}</button>
          </div>
          <p class="small">${esc(t.noteText)}</p>
        </form>
        ${image ? `<img class="gp-hero" src="${esc(picture(image))}" alt="${esc(name)}" decoding="async" onerror="this.remove()">` : ""}
        ${about ? `<p${about.english ? ' lang="en"' : ""}>${esc(about.text)}</p>
        <p class="gp-by">${by ? `${esc(by.replace(/\.$/, ""))}. ` : ""}${esc(w.from(about.from))}</p>` : ""}

        <h2>${esc(w.everyTime(name))}</h2>
        <ul class="gp-dates">${page.giveaways.map((g) => dateRow(g, lang)).join("")}
        </ul>

        <h2>${esc(w.onEachStore)}</h2>
        <ul class="gp-stores">${links.join("")}
        </ul>

        <h2>${esc(w.againTitle)}</h2>
        <p>${esc(w.again(name, n, gap, page.giveaways.some((g) => g.weekend)))}</p>

        <h2>${esc(w.othersTitle)}</h2>
        <div class="gp-grid">${others.map((p) => card(p, info, lang)).join("")}
        </div>
        <p style="margin-top: 16px"><a href="${t.prefix}/free-games">${esc(w.seeEvery)}</a></p>
      </div>`,
    };
  });
}

// ---- The home and free games pages -------------------------------------------------------

// "Free right now: PAYDAY 3 on Epic and Anna's Quest on GOG." Games to keep only (free weekends
// aren't yours to keep), at most three, or "" when nothing is free.
function liveSummary(live, lang = "en") {
  const t = i18n.LANGS[lang];
  const keep = [...live.epic, ...live.steam, ...live.gog].filter((g) => !g.weekend);
  if (!keep.length) return "";
  const named = keep.slice(0, 3).map((g) => t.onStore(clean(g.title), g.store));
  return t.liveNow(i18n.and(named, t.and), keep.length > 3 ? keep.length - 3 : 0);
}

// Structured data for the games free to keep right now: each a $0 offer, with when it ends.
function liveItemList(live, lang = "en") {
  const keep = [...live.epic, ...live.steam, ...live.gog].filter((g) => !g.weekend && g.url);
  if (!keep.length) return null;
  return {
    "@type": "ItemList",
    name: i18n.LANGS[lang].listName,
    numberOfItems: keep.length,
    itemListElement: keep.map((g, i) => ({
      "@type": "ListItem",
      position: i + 1,
      item: {
        "@type": "VideoGame",
        name: clean(g.title),
        url: g.url,
        ...(g.image && { image: picture(g.image) }),
        gamePlatform: "PC",
        offers: {
          "@type": "Offer",
          price: "0.00",
          priceCurrency: "USD",
          url: g.url,
          availability: "https://schema.org/InStock",
          validFrom: new Date(g.from).toISOString(),
          ...(g.until && { validThrough: new Date(g.until).toISOString() }),
        },
      },
    })),
  };
}

// On the home page: links to the pages of the games free most often, so search engines reach them.
function topLinks(all, n = 8, lang = "en") {
  const t = i18n.LANGS[lang];
  const top = [...all.values()]
    .sort((a, b) => b.giveaways.length - a.giveaways.length || b.giveaways[0].from.localeCompare(a.giveaways[0].from))
    .slice(0, n);
  return `<section class="text">
        <h2>${esc(t.topTitle)}</h2>
        <p>${esc(t.topText)}</p>
        <ul>${top.map((p) => `
          <li><a href="${t.prefix}${p.path}">${t.dir === "rtl" ? `<bdi>${esc(clean(p.title))}</bdi>` : esc(clean(p.title))}</a>: ${esc(tally(p.giveaways, lang))}</li>`).join("")}
        </ul>
      </section>`;
}

module.exports = { gamePages, pageFor, pages, fillInfo, slugify, liveSummary, liveItemList, topLinks };
