// Fills the toolbar popup's table from the block log kept by background.js.

function friendlyName(reason = "") {
  if (/upsell/i.test(reason)) return "\"Join the most real place\" sign-up popup";
  if (/credential_picker|accounts\.google/i.test(reason)) return "Google sign-in prompt";
  if (/xpromo/i.test(reason)) return "\"Open in app\" promo";
  if (/auth-flow|signup|login/i.test(reason)) return "Reddit login / sign-up popup";
  return "Sign-in overlay";
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function shortPage(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/$/, "");
  } catch {
    return url || "";
  }
}

async function load() {
  const { blockLog = [], total = 0 } = await chrome.storage.local.get(["blockLog", "total"]);
  document.getElementById("total").textContent = total;
  const rows = document.getElementById("rows");
  rows.replaceChildren();
  document.getElementById("empty").hidden = blockLog.length > 0;

  for (const entry of blockLog) {
    const t = new Date(entry.time);
    const time = el("td", { className: "time" },
      t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      el("small", {}, t.toLocaleDateString([], { day: "numeric", month: "short" })));

    const details = el("details", {},
      el("summary", {}, `${entry.items.length} element${entry.items.length === 1 ? "" : "s"} removed`),
      ...entry.items.map((i) => el("code", { title: i.reason }, i.element)));

    const what = el("td", {},
      el("div", { className: "what" }, friendlyName(entry.items[0]?.reason)),
      el("div", { className: "page" }, shortPage(entry.url)),
      details);

    rows.append(el("tr", {}, time, what));
  }
}

document.getElementById("clear").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "clear-log" }).catch(() => {});
  setTimeout(load, 150);
});

// On/off switch. content.js and background.js react to the stored value.
const toggle = document.getElementById("enabled");

async function loadEnabled() {
  const { enabled } = await chrome.storage.local.get({ enabled: true });
  toggle.checked = enabled;
  document.getElementById("off-note").hidden = enabled;
}

toggle.addEventListener("change", () => chrome.storage.local.set({ enabled: toggle.checked }));

// Refresh live if something is blocked while the popup is open.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.blockLog || changes.total)) load();
  if (area === "local" && changes.enabled) loadEnabled();
});

load();
loadEnabled();
