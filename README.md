# free_games_mail

One page for the three newsletters: what's free now on Epic, Steam and GOG, and one signup form for all of them. For freegamesmail.com, served by GitHub Pages from `/docs` on `master`.

- `pages.js` holds the content of every page and `layout.js` the shared metadata, nav and footer. `build.js` writes them to `docs/`, with `sitemap.xml` and `llms.txt`. Don't edit the HTML in `docs/`.
- The games come from the data files in `epicfreegamesmail`, `steamfreegamesmail` and `gogfreegamesmail`. The free games page also lists other stores' giveaways and free DLC from [GamerPower's API](https://www.gamerpower.com/api-read), which is free as long as the page links back to GamerPower. If it can't be read, the page is built without them. The workflow rebuilds twice an hour. Those repos must stay public and keep those file paths.
- Pages here cover all three stores. Anything about a single store belongs on that store's own site, so the sites don't compete in search.

```bash
npm run build      # rebuild the site
npm run site:dev   # serve docs/ at http://localhost:8766
npm run signup:dev # in a second terminal: a test signup service, so the form works locally. Sends no email.
```

## Websites

- [Epic Free Games Mail](https://epicfreegamesmail.com): the free Epic Games Store games this week and next, with an email every Thursday. Also [every free Epic game since 2018](https://epicfreegamesmail.com/free-games) and the [Epic mystery games](https://epicfreegamesmail.com/epic-mystery-games).
- [Steam Free Games Mail](https://steamfreegamesmail.com): free Steam games right now, with an email when a paid game goes free. Also the [free Steam games list and history](https://steamfreegamesmail.com/free-games).
- [GOG Free Games Mail](https://gogfreegamesmail.com): free GOG games right now, with an email when a paid game goes free. Also the [free GOG games list and history](https://gogfreegamesmail.com/free-games).
- [Free Games Mail](https://freegamesmail.com): Epic, Steam and GOG in one place. See the [free PC games right now](https://freegamesmail.com/free-games) and [when each store gives games away](https://freegamesmail.com/when-are-games-free).

## Signup

The form posts to `worker/index.js`, a Cloudflare Worker. It emails a link to `/confirm`, and only using that link adds the address to the Mailjet list of each selected store (double opt-in). Someone already on every list gets no email. There's no database: the links carry the address and stores, signed, so changing `SIGNING_SECRET` breaks links already sent. The Mailjet list IDs are at the top of the worker. `/unsubscribe` and `/rejoin` are for the links in welcome emails sent until December 2026, when signups were added straight away.

The Epic, Steam and GOG sites use a Mailjet form, and fall back to this worker when that form is blocked (`signup.js` in their repos). It works the same way there, with a link to that site's own `/confirm` page. There's no Turnstile check on those, so they rely on a hidden field and the rate limits. Every address gets at most 3 confirmation emails a day. `STORE_SITES` in `wrangler.toml` lists the sites.

To set it up (Wrangler needs Node 22):

1. Verify `freegamesmail.com` as a sending domain in Mailjet and add its SPF and DKIM records.
2. In the Cloudflare dashboard, create a Turnstile widget for `freegamesmail.com`. It gives you a site key and a secret key.
3. From `worker/`, run `npx wrangler login`, then `npx wrangler deploy`. Run that deploy again after every change to the worker: pushing only updates the site.
4. Add the secrets with `npx wrangler secret put <NAME>`: `MJ_APIKEY_PUBLIC`, `MJ_APIKEY_PRIVATE`, `TURNSTILE_SECRET` and `SIGNING_SECRET` (any long random string, e.g. from `openssl rand -hex 32`).
5. Put the worker's URL and the Turnstile site key in `config.js` and run `npm run build`.

`npm test` checks the worker with Mailjet and Turnstile faked.

## Any other game

A fourth newsletter, picked at signup on freegamesmail.com only ("Any other game"): at most one email a day, when there are new free PC games on stores without a newsletter of their own, like itch.io and IndieGala, from GamerPower (`gamerpower.js`). Epic, Steam and GOG games are left out, since their own newsletters have them. It goes to the FreeGamesMail list in Mailjet (10609833) from hello@freegamesmail.com.

`.github/workflows/roundup.yml` runs `roundup.js --draft` daily at 15:17 UTC. If there are games it hasn't drafted before, it makes a Mailjet campaign draft and emails a test copy to `TEST_RECIPIENT` (a repository variable), then notes them in `data/roundup-sent.json` (committed). The draft is scheduled to go out 30 minutes after the test copy; to stop it, cancel the scheduled campaign in Mailjet > Campaigns before then. Set the repository variable `AUTO_SEND` to `off` to leave drafts for you to send. `node roundup.js` alone writes `roundup-preview.html` and sends nothing. The workflow needs the secrets `MJ_APIKEY_PUBLIC` and `MJ_APIKEY_PRIVATE`.
