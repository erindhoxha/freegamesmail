// The signup form on the home page and the buttons on /confirm, /unsubscribe and /rejoin. All talk to worker/index.js.
(function () {
  // Pages in other languages hand over their words (layout.js); English is the default.
  var W = window.FGM_WORDS || {};
  function say(key, english) { return W[key] || english; }
  // The page's language (es in /es/...): the emailed link then opens /es/confirm.
  var LANG = (/^\/(es|pt-br|de|tr|pl|ru|ar|hi|zh|ja)\//.exec(location.pathname) || [])[1];
  async function send(url, data) {
    try {
      var res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      var body = await res.json();
      return { ok: res.ok, status: res.status, message: body.message, stores: body.stores };
    } catch (err) {
      return { ok: false, message: say("unreachable", "We couldn't reach the signup service. Check your connection, or try without your ad blocker.") };
    }
  }

  // Shows a spinner in the button while a request is on its way. Returns a function that ends it.
  function showBusy(button, text) {
    var label = button.textContent;
    var spinner = document.createElement("span");
    spinner.className = "spinner";
    spinner.setAttribute("aria-hidden", "true");
    button.disabled = true;
    button.textContent = text;
    button.insertBefore(spinner, button.firstChild);
    return function () {
      button.disabled = false;
      button.textContent = label;
    };
  }

  var form = document.getElementById("signup-form");
  if (form) {
    var status = form.querySelector("[role=status]");

    // Links to /#email put the cursor in the email box. Most browsers do that themselves; this is for the
    // rest, and for older links to /#subscribe. It waits for the page, which would take the cursor back.
    if (/^#(email|subscribe)(=|$)/.test(location.hash)) {
      var focusEmail = function () { setTimeout(function () { form.querySelector("#email").focus({ preventScroll: true }); }, 0); };
      if (document.readyState === "complete") focusEmail();
      else window.addEventListener("load", focusEmail);
    }
    var button = form.querySelector("button");
    var boxes = Array.from(document.querySelectorAll("[name=store]"));
    // Links in our emails can pick the newsletters (?only=roundup) and fill in the address
    // (#email=...). The address is after the "#", so it never reaches a server or another site.
    var only = new URLSearchParams(location.search).get("only");
    if (only) boxes.forEach(function (box) { box.checked = only.split(",").indexOf(box.value) >= 0; });
    var given = /^#email=(.+)$/.exec(location.hash);
    if (given) form.querySelector("#email").value = decodeURIComponent(given[1]);
    var email = form.querySelector("#email");
    var placeholder = email.placeholder;
    var busy = false;
    // Says which emails you'll get. With no store selected, the form is off until you select one.
    var showPicked = function () {
      var picks = boxes.filter(function (box) { return box.checked; });
      var names = picks.map(function (box) { return box.dataset.name; });
      var picked = document.getElementById("picked");
      email.disabled = !names.length;
      email.placeholder = names.length ? placeholder : say("pickFirst", "Pick a newsletter first");
      button.disabled = busy || !names.length;
      picked.classList.toggle("warn", !names.length);
      if (names.length) {
        picked.textContent = say("youllGet", "You'll get emails for ");
        names.forEach(function (name, i) {
          var store = document.createElement("span"); // style.css adds the logo
          store.dataset.on = name;
          store.textContent = picks[i].dataset.label || name;
          picked.append(i === 0 ? "" : i === names.length - 1 ? say("and", " and ") : ", ", store);
        });
        picked.append(".");
      } else picked.textContent = say("pickOne", "Pick at least one newsletter to sign up.");
      status.textContent = "";
    };
    boxes.forEach(function (box) { box.addEventListener("change", showPicked); });
    showPicked(); // the browser may restore an earlier choice on reload

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var data = new FormData(form);
      var stores = data.getAll("store");
      var turnstile = data.get("cf-turnstile-response");
      if (!stores.length) return void (status.textContent = say("pickAtLeast", "Pick at least one newsletter."));
      if (!turnstile)
        return void (status.textContent = window.turnstile
          ? say("spamRunning", "The spam check is still running. Try again in a few seconds.")
          : say("spamBlocked", "The spam check didn't load, probably because of an ad blocker. Turn it off for this site and reload."));
      var endBusy = showBusy(button, say("signingUp", "Signing up..."));
      busy = true;
      status.textContent = "";
      var result = await send(form.action, { email: data.get("email"), stores: stores, turnstile: turnstile, lang: LANG });
      endBusy();
      busy = false;
      showPicked();
      if (result.ok) {
        var done = document.getElementById("signup-done");
        done.querySelector("strong").textContent = data.get("email");
        boxes.forEach(function (box) { box.disabled = true; });
        form.hidden = true;
        done.hidden = false;
        done.focus();
      } else {
        status.textContent = result.message;
        window.turnstile.reset(); // each check works only once
      }
    });
  }

  // /confirm, /unsubscribe and /rejoin, opened from our emails.
  var link = document.getElementById("link");
  if (link) {
    var linkButton = link.querySelector("button");
    var linkStatus = link.querySelector("[role=status]");
    linkButton.addEventListener("click", async function () {
      var endBusy = showBusy(linkButton, linkButton.dataset.busy);
      linkStatus.textContent = "";
      var result = await send(link.dataset.api, { token: location.hash.slice(1) });
      endBusy();
      if (!result.ok) return void (linkStatus.textContent = result.status === 400 ? say("linkExpired", result.message) : result.message);
      var done = document.getElementById("link-done");
      done.querySelectorAll("li").forEach(function (li) {
        li.hidden = result.stores.indexOf(li.dataset.store) < 0;
      });
      link.hidden = true;
      done.hidden = false;
      done.focus();
    });
  }
})();
