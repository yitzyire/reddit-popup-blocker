// Reddit Sign-in Popup Blocker
// Removes sign-in / sign-up nag popups on reddit.com and logs each one it removes,
// so you can see in DevTools (F12 > Console) exactly what was popping up.

(() => {
  const TAG = "%c[PopupBlocker]";
  const STYLE = "color:#ff4500;font-weight:bold";
  const log = (...args) => console.log(TAG, STYLE, ...args);

  // 1) Known offenders: matched by selector and removed outright.
  const KNOWN_SELECTORS = [
    // Google "Sign in with Google" One Tap prompt (top-right corner popup)
    "#credential_picker_container",
    "#credential_picker_iframe",
    'iframe[src*="accounts.google.com/gsi"]',
    // Reddit "open in app" / sign-up bottom sheets and promos
    'shreddit-async-loader[bundlename*="xpromo"]',
    "xpromo-bottom-sheet",
    "#xpromo-bottom-sheet",
    // Reddit "Join the most real place on the internet" upsell
    'rpl-dialog-sheet[id^="desktop-dynamic-upsell"]',
    "desktop-dynamic-upsell-modal",
    // Reddit login / signup modals
    "auth-flow-modal",
    "shreddit-signup-drawer",
  ];

  // 2) Heuristic: a large fixed/sticky overlay whose text asks you to log in.
  const LOGIN_TEXT = /\b(log ?in|sign ?in|sign ?up|continue with google|continue with apple|create (an )?account|already have an account|get started|join the most real place|join reddit)\b/i;

  const removed = new WeakSet();

  // On/off switch in the toolbar popup. Stays false until the saved setting is read,
  // so nothing is removed while the blocker is switched off.
  let enabled = false;

  function describe(el) {
    const attrs = [...el.attributes].map((a) => `${a.name}="${a.value.slice(0, 60)}"`).join(" ");
    return `<${el.tagName.toLowerCase()} ${attrs}>`;
  }

  function zap(el, reason) {
    if (!el || removed.has(el) || !el.isConnected) return;
    if (["HTML", "BODY", "SHREDDIT-APP", "HEAD"].includes(el.tagName)) return; // never remove the page itself
    removed.add(el);
    log(`Removed (${reason}):`, describe(el), el);
    closeDialogs(el);
    el.remove();
    unlockPage();
    restoreScrolling();
    reportBlocked(reason, el);
  }

  // One popup can mean several elements removed together; removals within 1.5 s
  // of each other share a burst id and count as a single blocked popup.
  let lastReport = 0;
  let burstId = null;
  function reportBlocked(reason, el) {
    const now = Date.now();
    if (now - lastReport > 1500) burstId = `${now}-${Math.random().toString(36).slice(2, 8)}`;
    lastReport = now;
    try {
      chrome.runtime
        .sendMessage({
          type: "popup-blocked",
          burstId,
          reason,
          element: describe(el).slice(0, 160),
          url: location.href,
        })
        ?.catch?.(() => {});
    } catch {} // extension was reloaded; old page script can't reach it
  }

  function restoreScrolling() {
    for (const node of [document.documentElement, document.body]) {
      if (!node) continue;
      const cs = getComputedStyle(node);
      if (cs.overflow === "hidden" || cs.overflowY === "hidden") {
        node.style.setProperty("overflow", "auto", "important");
        log("Restored page scrolling on", node.tagName.toLowerCase());
      }
      if (cs.position === "fixed" && node === document.body) {
        node.style.setProperty("position", "static", "important");
      }
    }
  }

  function textOf(el) {
    // Include text inside open shadow roots (Reddit's new UI uses web components).
    let t = el.innerText || "";
    if (el.shadowRoot) t += " " + (el.shadowRoot.textContent || "");
    return t.slice(0, 2000);
  }

  function looksLikeLoginOverlay(el) {
    if (!(el instanceof HTMLElement)) return false;
    const tag = el.tagName.toLowerCase();
    // Never touch the site header / nav, where the normal "Log In" button lives.
    if (tag === "header" || tag === "nav" || el.closest("header, nav, reddit-header-large, reddit-header-small")) return false;

    const cs = getComputedStyle(el);
    const isOverlay = cs.position === "fixed" || tag === "dialog" || el.getAttribute("role") === "dialog" || el.getAttribute("aria-modal") === "true";
    if (!isOverlay || cs.display === "none") return false;

    const r = el.getBoundingClientRect();
    const bigEnough = r.width * r.height > window.innerWidth * window.innerHeight * 0.08;
    return bigEnough && LOGIN_TEXT.test(textOf(el));
  }

  // Walk the document and every nested shadow root (Reddit nests web components deeply).
  function* allRoots(root = document) {
    yield root;
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) yield* allRoots(el.shadowRoot);
    }
  }

  // When we find the dialog, also remove the custom-element "host" wrapping it if that
  // host is itself just a modal container (it often carries the dark backdrop).
  function outermostModal(el) {
    let node = el;
    for (;;) {
      const host = node.getRootNode()?.host;
      if (!host || !/modal|dialog|signup|login|auth|xpromo|blocking/i.test(host.tagName + " " + (host.id || "") + " " + (host.getAttribute("bundlename") || ""))) break;
      node = host;
    }
    return node;
  }

  // Marker elements found INSIDE a popup (e.g. its headline). We climb from the marker
  // up to the outermost dialog / fixed-position container, crossing shadow roots.
  const MARKER_SELECTORS = [
    '[id^="desktop-dynamic-upsell"]', // "Join the most real place on the internet"
    '[id*="dynamic-upsell"]',
  ];

  function parentAcrossShadow(node) {
    return node.parentElement || node.getRootNode()?.host || null;
  }

  // Elements that ARE the page. Never remove or climb past these.
  const PROTECTED = new Set(["HTML", "BODY", "SHREDDIT-APP"]);

  // Reddit's popup is <rpl-dialog-sheet id="desktop-dynamic-upsell" blocking>, a custom
  // element whose native <dialog> is shown in the browser's "top layer" (so its light-DOM
  // wrappers measure 0x0). From any marker, climb to the outermost dialog-sheet / upsell
  // element, stopping before the page itself.
  const POPUP_TAG = /^(RPL-DIALOG-SHEET|DESKTOP-DYNAMIC-UPSELL-MODAL|RPL-MODAL-CARD|DIALOG)$/;

  function popupContainer(marker) {
    let best = null;
    for (let n = marker; n && !PROTECTED.has(n.tagName); n = parentAcrossShadow(n)) {
      if (POPUP_TAG.test(n.tagName) || /dynamic-upsell/i.test(n.id || "")) best = n;
    }
    return best;
  }

  function closeDialogs(el) {
    // Close any open native <dialog> inside it first, so the top layer and the
    // page-wide "inert" lock are released cleanly.
    const dialogs = [el, ...el.querySelectorAll("dialog")];
    if (el.shadowRoot) dialogs.push(...el.shadowRoot.querySelectorAll("dialog"));
    for (const d of dialogs) if (d.tagName === "DIALOG" && d.open) d.close();
  }

  function unlockPage() {
    // Blocking dialogs can make the rest of the page unclickable via "inert".
    document.querySelectorAll("[inert]").forEach((n) => n.removeAttribute("inert"));
  }

  function scan() {
    if (!enabled) return;
    for (const root of allRoots()) {
      for (const sel of MARKER_SELECTORS) {
        root.querySelectorAll(sel).forEach((marker) => {
          const box = popupContainer(marker);
          if (box && !removed.has(box)) {
            closeDialogs(box);
            zap(box, "Reddit 'Join the most real place' upsell");
            unlockPage();
          }
        });
      }
      for (const sel of KNOWN_SELECTORS) {
        root.querySelectorAll(sel).forEach((el) => zap(el, `known selector ${sel}`));
      }
      root.querySelectorAll('dialog, [role="dialog"], [aria-modal="true"], [id*="modal" i], [class*="modal" i], body > *').forEach((el) => {
        if (looksLikeLoginOverlay(el)) {
          const target = outermostModal(el);
          zap(target, root === document ? "login overlay" : "login overlay inside shadow DOM");
        }
      });
    }
  }

  // Log the scripts that load sign-in prompts, so you can see the "offending script".
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (/accounts\.google\.com\/gsi|appleid\.cdn-apple\.com|\/login|\/auth/i.test(e.name)) {
          log("Sign-in related resource loaded:", e.name);
        }
      }
    }).observe({ type: "resource", buffered: true });
  } catch {}

  chrome.storage.local.get({ enabled: true }).then((s) => {
    enabled = s.enabled;
    log(enabled ? "Active on" : "Switched off on", location.hostname);
    scan();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.enabled) return;
    enabled = changes.enabled.newValue !== false;
    log(enabled ? "Switched on" : "Switched off");
    scan();
  });

  let pending = false;
  const schedule = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      scan();
    });
  };

  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style", "class", "open"],
  });

  document.addEventListener("DOMContentLoaded", schedule);
  // The observer above can't see changes inside shadow roots, where Reddit builds
  // this popup, so also re-scan every second.
  setInterval(scan, 1000);
})();
