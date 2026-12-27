// Other stores' giveaways and free DLC, from GamerPower's API: free, with a link back to them
// (https://www.gamerpower.com/api-read). Used by build.js for the site and roundup.js for the
// weekly roundup email.
const API = "https://www.gamerpower.com/api/giveaways?platform=pc";

// GamerPower's PC giveaways, apart from the ones the Epic, Steam and GOG lists already have.
// Full games and DLC only: no playtests or betas, and nothing that has ended. Newest first, so the
// page only changes when a giveaway starts or ends.
const STORE_NAMES = { "epic games": "Epic", steam: "Steam", gog: "GOG", "itch.io": "itch.io", itchio: "itch.io", indiegala: "IndieGala", stove: "Stove" };
// Only PC stores: a DLC that's also on consoles lists them as well.
const PLATFORM_NAMES = { "Epic Games Store": "Epic", Steam: "Steam", GOG: "GOG", "Itch.io": "itch.io" };
const storeOf = (g) => {
  const named = STORE_NAMES[g.title.match(/\(([^)]+)\)/)?.[1].toLowerCase()];
  const platform = g.platforms.split(", ").find((p) => PLATFORM_NAMES[p]);
  return named || PLATFORM_NAMES[platform] || "PC";
};
// "Dwarven Realms (Steam) Key Giveaway" -> "Dwarven Realms"
const cleanTitle = (title) =>
  title
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+(?:Steam\s+)?(?:Keys?\s+)?Giveaway$/i, "")
    .replace(/\s+(?:Steam\s+)?Keys?$/i, "")
    .trim();
const sameTitle = (a) => a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
// Games to leave out, by title in any spelling. PInlody Midnight Gold and Wondering Heart: small
// games their developer gives away again and again (left out on epicfreegamesmail.com too).
const SKIP = new Set(["PInlody Midnight Gold", "Wondering Heart"].map(sameTitle));
const gamerPowerDate = (text) => (/^\d{4}-\d{2}-\d{2}/.test(text) ? new Date(`${text.replace(" ", "T")}Z`) : null);

function fromGamerPower(giveaways, covered, now) {
  const known = new Set(covered.map((g) => sameTitle(g.title)));
  const items = giveaways
    .filter((g) => ["Game", "DLC"].includes(g.type) && g.status === "Active")
    .map((g) => ({
      kind: g.type === "Game" ? "game" : "loot",
      title: cleanTitle(g.title), store: storeOf(g), url: g.open_giveaway_url, image: g.thumbnail,
      worth: /^\$\d/.test(g.worth) ? Number(g.worth.replace(/[$,]/g, "")) : null,
      until: gamerPowerDate(g.end_date), posted: g.published_date,
    }))
    .filter((g) => (!g.until || g.until > now) && !known.has(sameTitle(g.title)) && !SKIP.has(sameTitle(g.title)))
    .sort((a, b) => b.posted.localeCompare(a.posted));
  return { games: items.filter((g) => g.kind === "game"), loot: items.filter((g) => g.kind === "loot") };
}

// The stores with a newsletter of their own. The roundup leaves their games out.
const OWN_STORES = ["Epic", "Steam", "GOG"];

module.exports = { API, fromGamerPower, OWN_STORES };
