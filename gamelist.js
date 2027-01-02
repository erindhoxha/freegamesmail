// The list of every giveaway: /free-games (what's free now and the latest months) and a page per
// year (/free-games-2025). Platform, free weekends and search are in docs/games.js.
const { esc } = require("./layout");
const i18n = require("./i18n");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const STORES = ["Epic", "Steam", "GOG"];
const LATEST_MONTHS = 3; // on /free-games
const OPEN_MONTHS = 3; // the rest of a year starts closed
const TAB_YEARS = 4; // years with their own tab; the older ones are in a menu
const MIN_INDEXED = 3; // a year with fewer games has a page, but search engines are told to skip it

const yearPath = (year) => `/free-games-${year}`;
const monthOf = (g) => g.from.slice(0, 7);
const yearOf = (g) => g.from.slice(0, 4);
const yearsOf = (games) => [...new Set(games.map(yearOf))].sort().reverse();
const plural = (n, lang = "en") => i18n.LANGS[lang].games(n);
const sorted = (games) =>
  [...games].sort((a, b) => b.from.slice(0, 10).localeCompare(a.from.slice(0, 10)) || a.title.localeCompare(b.title));

// Small pictures: Epic's are up to 2560px wide and GOG's about 2 MB, but both can serve small ones.
const thumb = (url) => {
  if (!url) return "";
  if (/^https:\/\/cdn1\.epicgames\.com\/[^?]+$/.test(url)) return `${url}?h=135&w=240&resize=1`;
  return url.replace(/^(https:\/\/images\.gog-statics\.com\/[0-9a-f]{64})(?:_product_card_v2_mobile_slider_639)?\.(?:png|jpe?g|webp)$/, "$1_product_tile_256.webp");
};

// "Dec 5, 2026", "Dec 14 – 17, 2026", "Nov 26 – Dec 3, 2026" or "Dec 31, 2025 – Jan 1, 2026"
function dates(g) {
  const [a, b] = [g.from, g.to].map((d) => ({ y: d.slice(0, 4), m: MONTHS[Number(d.slice(5, 7)) - 1].slice(0, 3), d: Number(d.slice(8, 10)) }));
  if (g.from.slice(0, 10) === g.to.slice(0, 10)) return `${a.m} ${a.d}, ${a.y}`;
  if (a.y !== b.y) return `${a.m} ${a.d}, ${a.y} – ${b.m} ${b.d}, ${b.y}`;
  return `${a.m} ${a.d} – ${a.m === b.m ? "" : `${b.m} `}${b.d}, ${b.y}`;
}
const info = (g, lang = "en") => {
  const t = i18n.LANGS[lang];
  const when = lang === "en" ? dates(g) : i18n.datesIn(lang, g.from, g.to);
  const price = lang === "en" ? `$${g.price?.toFixed(2)}` : g.price && i18n.moneyIn(lang, g.price);
  return [when, g.weekend ? t.freeWeekend : "", !g.weekend && g.price ? t.normally(price) : ""].filter(Boolean).join(" · ");
};

// Behind the picture, for games that have none.
const initial = (title) => `<b aria-hidden="true">${esc((title.match(/[A-Za-z0-9]/) || ["?"])[0].toUpperCase())}</b>`;

// docs/games.js makes the same row for search results.
const row = (g, lang = "en") => {
  const t = i18n.LANGS[lang];
  const title = t.dir === "rtl" ? `<bdi>${esc(g.title)}</bdi>` : esc(g.title);
  const inner = `<span class="thumb">${g.image ? `<img src="${esc(thumb(g.image))}" alt="${esc(g.title)}" aria-hidden="true" loading="lazy" onerror="this.remove()" />` : ""}${initial(g.title)}</span><span class="about"><strong>${title}${g.live ? ` <em class="now">${esc(t.free)}</em>` : ""}</strong><small>${esc(info(g, lang))}</small></span><span class="on" data-on="${g.store}">${g.store}</span>`;
  // A past giveaway of a game with its own page (gamepages.js) links there; the rest go to the store.
  const link = g.page ? `<a href="${t.prefix}${g.page}">${inner}</a>` : g.url ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${inner}</a>` : `<div>${inner}</div>`;
  return `
              <li data-store="${g.store}"${g.weekend ? " data-weekend" : ""}>${link}</li>`;
};

function months(games, lang = "en") {
  const groups = new Map();
  for (const g of games) groups.set(monthOf(g), [...(groups.get(monthOf(g)) || []), g]);
  return [...groups].map(([key, list], i) => `
          <details class="month"${i < OPEN_MONTHS ? " open" : ""}>
            <summary><h3>${lang === "en" ? `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}` : esc(i18n.monthName(lang, key))}</h3><span class="count">${esc(plural(list.length, lang))}</span></summary>
            <ul>${[...list].sort((a, b) => b.live - a.live).map((g) => row(g, lang)).join("")}
            </ul>
          </details>`).join("");
}

function yearTabs(years, current, lang = "en") {
  const t = i18n.LANGS[lang];
  const link = (href, label, on) => `<a href="${t.prefix}${href}"${on ? ' aria-current="page"' : ""}>${label}</a>`;
  const older = years.slice(TAB_YEARS);
  const inMenu = older.includes(current);
  return `<nav class="years" aria-label="${esc(t.byYear)}">
          ${[link("/free-games", esc(t.latest), !current), ...years.slice(0, TAB_YEARS).map((y) => link(yearPath(y), y, y === current))].join("\n          ")}${older.length ? `
          <details><summary${inMenu ? ' class="current"' : ""}>${inMenu ? current : esc(t.older)}</summary><div>${older.map((y) => link(yearPath(y), y, y === current)).join("")}</div></details>` : ""}
        </nav>`;
}

// The platform buttons, years, search and months. Without JavaScript only the years and months show.
function browser(all, year, lang = "en") {
  const t = i18n.LANGS[lang];
  const games = sorted(all);
  const latest = [...new Set(games.map(monthOf))].slice(0, LATEST_MONTHS);
  const shown = games.filter((g) => (year ? yearOf(g) === year : latest.includes(monthOf(g))));
  const n = (store) => all.filter((g) => g.store === store).length;
  return `<div class="browse">
        <div class="filters" hidden>
          <div class="platforms" role="group" aria-label="${esc(t.platform)}">
            <button type="button" data-store="" aria-pressed="true">${esc(t.all)} <span>${all.length.toLocaleString(t.locale)}</span></button>${STORES.map((s) => `
            <button type="button" data-store="${s}" aria-pressed="false">${s} <span>${n(s)}</span></button>`).join("")}
          </div>
          <label class="weekends">${esc(t.weekends)} <input type="checkbox" class="switch" role="switch" checked /></label>
        </div>
        ${yearTabs(yearsOf(games), year, lang)}
        <div class="find" hidden><input type="search" placeholder="${esc(t.search(all.length.toLocaleString(t.locale)))}" aria-label="${esc(t.searchLabel)}" /></div>
        <p class="none" role="status" hidden></p>
        <div class="month results" hidden><ul></ul></div>
        <div class="months">${months(shown, lang)}
        </div>
      </div>`;
}

const SCRIPT = `
    <script src="/games.js" defer></script>`;

function yearPage(all, year, lang = "en") {
  const t = i18n.LANGS[lang];
  const games = all.filter((g) => yearOf(g) === year);
  const soFar = year === yearsOf(all)[0];
  const by = STORES.map((s) => [games.filter((g) => g.store === s).length, s]).filter(([n]) => n).map(([n, s]) => t.onStore(lang === "en" ? String(n) : n.toLocaleString(t.locale), s));
  const split = i18n.and(by, t.and);
  const n = plural(games.length, lang);
  const path = yearPath(year);
  return {
    slug: `${t.prefix.slice(1)}${t.prefix ? "/" : ""}${path.slice(1)}`, path, lang, name: t.yearName(year), year, noindex: games.length < MIN_INDEXED, script: SCRIPT,
    title: t.yearTitle(year),
    description: t.yearDesc(n, year, soFar, split),
    body: `<div class="intro">
        <h1>${esc(t.yearName(year))}</h1>
        <p>${esc(t.yearLead(n, soFar, split))}</p>
      </div>
      ${browser(all, year, lang)}`,
  };
}

const yearPages = ({ all }, lang = "en") => yearsOf(all).map((year) => yearPage(all, year, lang));

// What search looks through: title, link, picture, store, details and whether it was a free weekend.
// f, e and c (from, to, normal price) let docs/games.js write the details in other languages.
const searchIndex = (all) =>
  `${JSON.stringify(sorted(all).map((g) => ({ t: g.title, u: g.url || "", p: thumb(g.image), s: g.store, i: info(g), f: g.from.slice(0, 10), e: g.to.slice(0, 10), ...(!g.weekend && g.price && { c: g.price }), ...(g.weekend && { w: 1 }) })))}\n`;

module.exports = { browser, yearPages, searchIndex, thumb, info, SCRIPT };
