// One-shot script for user-invoked metadata capture. Its final value is returned
// by both MV3 scripting.executeScript and MV2 tabs.executeScript.
({
  title: (document.title.trim() || location.href).slice(0, 300),
  url: location.href,
  description: (
    document.querySelector('meta[name="description"]')?.content ||
    document.querySelector('meta[property="og:description"]')?.content
  )
    ?.trim()
    .slice(0, 1000),
  language: document.documentElement.lang.slice(0, 20) || undefined,
});
