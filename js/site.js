(() => {
  const root = document.documentElement;
  const body = document.body;
  const isHome = location.pathname === "/" || location.pathname.endsWith("/index.html") && !location.pathname.includes("/apps/") && !location.pathname.includes("/resume/") && !location.pathname.includes("/sertificates/");
  if (location.pathname.includes("/apps/")) body.classList.add("site-app-page");

  const getMode = () => {
    try { return localStorage.getItem("modenov-theme") || "auto"; } catch { return "auto"; }
  };
  const isNight = () => {
    const hour = new Date().getHours();
    return hour >= 20 || hour < 7;
  };
  const applyTheme = () => {
    const mode = getMode();
    const systemDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    const dark = mode === "dark" || (mode === "auto" && (systemDark || isNight()));
    root.dataset.theme = dark ? "dark" : "light";
    root.classList.toggle("theme-dark", dark);
    body.classList.toggle("dark", dark);
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = dark ? "#101918" : "#ffffff";
  };
  const modeName = () => ({ auto: "авто", light: "светлая", dark: "тёмная" }[getMode()]);
  const existingToggle = document.querySelector("#themeBtn, #theme-toggle, #themeToggle, [data-theme-toggle], button.theme-toggle");
  const toggle = existingToggle || document.createElement("button");
  if (!existingToggle) {
    toggle.className = "site-theme-toggle";
    toggle.type = "button";
    toggle.setAttribute("data-site-theme-toggle", "");
    body.append(toggle);
  }
  const updateToggle = () => {
    toggle.setAttribute("aria-label", `Тема оформления: ${modeName()}. Нажмите, чтобы изменить.`);
    toggle.setAttribute("aria-pressed", String(getMode() !== "auto"));
    if (!existingToggle) toggle.textContent = `◐ Тема: ${modeName()}`;
    else toggle.title = `Тема: ${modeName()}`;
    const themeStatus = document.querySelector("#theme-status");
    if (themeStatus) themeStatus.textContent = `Тема: ${modeName()}`;
  };
  toggle.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    const next = { auto: "light", light: "dark", dark: "auto" }[getMode()];
    try { localStorage.setItem("modenov-theme", next); } catch {}
    applyTheme();
    updateToggle();
  }, true);
  applyTheme();
  updateToggle();
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", applyTheme);
  window.setInterval(applyTheme, 60_000);

  const footer = document.querySelector("footer") || document.createElement("footer");
  footer.classList.add("site-footer");
  footer.innerHTML = `<p>© <span id="year" data-site-year></span> Владимир Моденов. Все права защищены.</p><p>Почта: <a href="mailto:hello@modenov.ru">hello@modenov.ru</a></p>${isHome ? '<p class="site-last-updated">Последнее обновление: <time id="site-last-updated">обновляем…</time></p>' : ""}`;
  if (!footer.isConnected) body.append(footer);
  const year = footer.querySelector("[data-site-year]");
  if (year) year.textContent = String(new Date().getFullYear());

  if (isHome) {
    const updated = footer.querySelector("#site-last-updated");
    let newestDate = new Date(document.lastModified);
    const displayIfNewer = (date) => {
      if (!Number.isFinite(date.getTime()) || date <= newestDate) return;
      newestDate = date;
      updated.dateTime = date.toISOString();
      updated.textContent = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Moscow" }).format(date);
    };
    if (Number.isFinite(newestDate.getTime())) {
      updated.dateTime = newestDate.toISOString();
      updated.textContent = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Moscow" }).format(newestDate);
    }
    const cacheKey = "modenov-latest-commit";
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
      if (cached?.date && Date.now() - cached.checkedAt < 10 * 60_000) displayIfNewer(new Date(cached.date));
    } catch {}
    fetch("https://api.github.com/repos/modenov/modenov.github.io/commits?per_page=1", { headers: { Accept: "application/vnd.github+json" } })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((commits) => {
        const date = commits?.[0]?.commit?.committer?.date || commits?.[0]?.commit?.author?.date;
        if (date) {
          displayIfNewer(new Date(date));
          try { localStorage.setItem(cacheKey, JSON.stringify({ date, checkedAt: Date.now() })); } catch {}
        }
      }).catch(() => {});
  }
})();
