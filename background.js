// Counts blocked popups, shows the number on the toolbar icon, and keeps a log
// of each block (time, page, what was removed) for the toolbar popup's table.
// Everything lives in chrome.storage because MV3 service workers are shut down when idle.

const MAX_LOG = 200;

chrome.action.setBadgeTextColor?.({ color: "#FFFFFF" });

async function getState() {
  const { tabCounts = {} } = await chrome.storage.session.get("tabCounts");
  const { total = 0, blockLog = [], enabled = true } = await chrome.storage.local.get(["total", "blockLog", "enabled"]);
  return { tabCounts, total, blockLog, enabled };
}

async function render(tabId, count, total, enabled) {
  const countText = count ? (count > 999 ? "999+" : String(count)) : "";
  await chrome.action.setBadgeText({ tabId, text: enabled ? countText : "OFF" });
  await chrome.action.setTitle({
    tabId,
    title: `Reddit Popup Blocker${enabled ? "" : " (off)"}\nBlocked on this page: ${count}\nBlocked all time: ${total}\nClick for the block list`,
  });
}

async function renderAll() {
  const s = await getState();
  await chrome.action.setBadgeBackgroundColor({ color: s.enabled ? "#DC141E" : "#666666" });
  for (const t of await chrome.tabs.query({})) {
    await render(t.id, s.tabCounts[t.id] || 0, s.total, s.enabled).catch(() => {}); // tab may have closed
  }
}

let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn).catch((e) => console.error(e)));

serial(renderAll);

// On/off switch in the popup.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.enabled) serial(renderAll);
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== "popup-blocked" || !sender.tab) return;
  const tabId = sender.tab.id;
  serial(async () => {
    const s = await getState();
    const item = { reason: msg.reason, element: msg.element };
    const existing = s.blockLog.find((e) => e.burstId === msg.burstId);

    if (existing) {
      // Same popup, another piece of it removed: add detail, don't recount.
      existing.items.push(item);
    } else {
      s.blockLog.unshift({ burstId: msg.burstId, time: Date.now(), url: msg.url, items: [item] });
      s.blockLog.length = Math.min(s.blockLog.length, MAX_LOG);
      s.tabCounts[tabId] = (s.tabCounts[tabId] || 0) + 1;
      s.total += 1;
    }

    await chrome.storage.session.set({ tabCounts: s.tabCounts });
    await chrome.storage.local.set({ total: s.total, blockLog: s.blockLog });
    await render(tabId, s.tabCounts[tabId] || 0, s.total, s.enabled);
  });
});

// New page load in a tab: reset that tab's count.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status !== "loading") return;
  serial(async () => {
    const s = await getState();
    delete s.tabCounts[tabId];
    await chrome.storage.session.set({ tabCounts: s.tabCounts });
    await render(tabId, 0, s.total, s.enabled);
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  serial(async () => {
    const s = await getState();
    delete s.tabCounts[tabId];
    await chrome.storage.session.set({ tabCounts: s.tabCounts });
  });
});

// "Clear" button in the popup.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== "clear-log") return;
  serial(async () => {
    await chrome.storage.local.set({ blockLog: [], total: 0 });
    await chrome.storage.session.set({ tabCounts: {} });
    await renderAll();
  });
});
