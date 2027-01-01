// Checks the built guides, about and privacy pages in other languages (docs/<prefix>/...).
// Run with: npm test, after node build.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { LANGS, CODES } = require("./i18n");

const PAGES = ["when-are-games-free", "how-to-claim-free-games", "free-to-keep-vs-free-weekend", "epic-vs-steam-vs-gog", "epic-free-games-statistics", "about", "privacy-policy"];
const read = (file) => fs.readFileSync(path.join(__dirname, "docs", file), "utf8");

test("every guide, about and privacy page is in every language, linking to its own language", () => {
  for (const code of CODES.filter((c) => c !== "en")) {
    const { prefix, hreflang } = LANGS[code];
    for (const page of PAGES) {
      const html = read(`${prefix.slice(1)}/${page}.html`);
      assert.match(html, new RegExp(`<html lang="${hreflang}"`), `${code} ${page}`);
      assert.match(html, new RegExp(`<link rel="canonical" href="https://freegamesmail.com${prefix}/${page}" />`), `${code} ${page}`);
      assert.match(html, new RegExp(`href="${prefix}/privacy-policy"`), `${code} ${page}`);
      // Only the language menu and the hreflang links point to the English page.
      const english = [...html.matchAll(/<a href="(\/(?!\/)[^"]*)"[^>]*>/g)].filter((m) => !m[1].startsWith(`${prefix}/`) && !/ lang="/.test(m[0])).map((m) => m[0]);
      assert.deepEqual(english, [], `${code} ${page}`);
    }
  }
});

test("the dictionary has every text in every language", () => {
  const dict = JSON.parse(read("../pages-i18n.json"));
  for (const [key, langs] of Object.entries(dict)) for (const code of CODES.filter((c) => c !== "en")) assert.ok(langs[code], `${code}: ${key.slice(0, 60)}`);
});
