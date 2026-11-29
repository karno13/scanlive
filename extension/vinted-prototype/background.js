// BookFlip extension background worker. Requests stay on the user's local machine.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "BOOKFLIP_VALUATION") return false;
  (async () => {
    try {
      const response = await fetch("http://127.0.0.1:4317/api/extension/valuation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: String(message.title || "").slice(0, 300) })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "BOOKFLIP_API_ERROR");
      sendResponse({ ok: true, data });
    } catch (error) {
      sendResponse({ ok: false, error: error.message || "BOOKFLIP_UNAVAILABLE" });
    }
  })();
  return true;
});
