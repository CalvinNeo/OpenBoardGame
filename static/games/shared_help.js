/* Shared Help & Explain widgets for every game.
 * Contract: designs/task40.md, rollout plan: designs/task185.md
 * Exposes window.obgCreateHelp / window.obgCreateHint / window.obgCreateExplain / window.obgHelpLang.
 */
(function () {
  "use strict";

  const LANG_KEY = "obgHelpLang";
  const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);

  let lang = "zh";
  const gameHelpConfigs = new Map();
  const gameHelpWidgets = new Map();
  const gameHelpSources = new Map();
  try {
    lang = localStorage.getItem(LANG_KEY) === "en" ? "en" : "zh";
  } catch (error) {
    lang = "zh";
  }

  function setLang(next) {
    lang = next === "en" ? "en" : "zh";
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch (error) {
      /* storage unavailable, keep in-memory language */
    }
    document.dispatchEvent(new CustomEvent("obg:help-lang", { detail: { lang } }));
  }

  // Localised lookup: accepts a plain string or a { zh, en } pair.
  function pick(value) {
    if (value == null) return "";
    if (typeof value === "string") return value;
    return value[lang] ?? value.zh ?? value.en ?? "";
  }

  const UI = {
    zh: { help: "帮助", explain: "解释", close: "关闭", basic: "基本规则", win: "靠什么赢", turn: "每回合做什么", key: "重点" },
    en: { help: "Help", explain: "Explain", close: "Close", basic: "Basics", win: "How you win", turn: "Your turn", key: "The key" }
  };
  const ui = () => UI[lang];

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const dialog = event.target.closest?.("dialog.obg-help-dialog[open]");
    if (!dialog || event.target.closest("#roomControlsLayer")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    dialog.close();
  }, true);

  /* ------------------------------------------------------------------ *
   * Help dialog
   * ------------------------------------------------------------------ */

  function obgCreateHelp(config) {
    const gameId = config.gameId;
    if (!gameId) throw new Error("obgCreateHelp requires gameId");

    let dialog = null;
    let activeSection = null;
    let returnFocus = null;

    function htmlSections() {
      const content = typeof config.html === "function" ? config.html() : config.html;
      if (!content) return [];
      const template = document.createElement("template");
      const source = content[lang];
      const value = typeof source === "function" ? source() : source;
      template.innerHTML = value?.outerHTML || value || "";
      const entries = [];
      let section = null;
      function appendNode(node) {
        if (node.nodeType === Node.ELEMENT_NODE && node.matches("div, section, article") && node.querySelector("h2, h3, h4")) {
          Array.from(node.childNodes).forEach(appendNode);
        } else if (node.nodeType === Node.ELEMENT_NODE && node.matches("h2, h3, h4")) {
          section = { label: node.textContent.trim(), html: "" };
          entries.push(section);
        } else if (node.nodeType === Node.ELEMENT_NODE && node.matches("p") && node.firstElementChild?.matches("strong, b") && node.firstChild === node.firstElementChild && node.firstElementChild.textContent.trim().length <= 40) {
          section = { label: node.firstElementChild.textContent.trim().replace(/[.:：。]$/, ""), html: node.outerHTML };
          entries.push(section);
        } else {
          const html = node.nodeType === Node.ELEMENT_NODE ? node.outerHTML : esc(node.textContent);
          if (!html.trim()) return;
          if (!section) {
            section = { label: lang === "zh" ? "规则" : "Rules", html: "" };
            entries.push(section);
          }
          section.html += html;
        }
      }
      Array.from(template.content.childNodes).forEach(appendNode);
      return entries.filter((entry) => entry.html.trim()).map((entry, index) => ({
        id: "rules_" + index,
        label: entry.label,
        html: entry.html
      }));
    }

    function basicSection() {
      const basic = config.basic;
      if (!basic) return null;
      const t = ui();
      const row = (label, value) =>
        '<div class="obg-help-basic-row"><dt>' + esc(label) + "</dt><dd>" + esc(pick(value)) + "</dd></div>";
      return {
        id: "__basic",
        label: { zh: UI.zh.basic, en: UI.en.basic },
        html:
          '<dl class="obg-help-basic">'
          + row(t.win, basic.win)
          + row(t.turn, basic.turn)
          + row(t.key, basic.key)
          + "</dl>"
      };
    }

    function sections() {
      const list = [];
      const basic = basicSection();
      if (basic) list.push(basic);
      (config.sections || []).forEach((section) => list.push(section));
      htmlSections().forEach((section) => list.push(section));
      return list;
    }

    function useTabs() {
      return config.tabs === true || sections().length >= 3;
    }

    // The tab strip is built once and then only patched. Rebuilding it would
    // throw away the horizontal scroll position, which on phones means the
    // strip jumps back to the first tab after every tap.
    function buildTabs(list) {
      return '<div class="obg-help-tabs" role="tablist">'
        + list.map((entry) =>
          '<button type="button" role="tab" class="obg-help-tab" data-obg-help-tab="'
          + esc(entry.id) + '" aria-selected="false">'
          + esc(pick(entry.label)) + "</button>").join("")
        + "</div>";
    }

    function buildBody(list, tabs) {
      const visible = tabs ? list.filter((entry) => entry.id === activeSection) : list;
      return visible.map((entry) =>
        '<section class="obg-help-section" data-obg-help-section="' + esc(entry.id) + '">'
        + (tabs ? "" : "<h3>" + esc(pick(entry.label)) + "</h3>")
        + pick(entry.html)
        + "</section>").join("");
    }

    function syncTabs() {
      if (!dialog) return;
      dialog.querySelectorAll("[data-obg-help-tab]").forEach((button) => {
        const on = button.dataset.obgHelpTab === activeSection;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-selected", String(on));
      });
    }

    // Full render, used on open and on language change.
    function render() {
      if (!dialog) return;
      dialog.querySelector(".obg-help-title").textContent = pick(config.title) || gameId;
      dialog.querySelector(".obg-help-close").textContent = "Close";
      dialog.querySelectorAll("[data-obg-help-lang]").forEach((button) => {
        const on = button.dataset.obgHelpLang === lang;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-pressed", String(on));
      });

      const list = sections();
      const tabs = useTabs();
      if (!activeSection || !list.some((entry) => entry.id === activeSection)) {
        activeSection = list.length ? list[0].id : null;
      }

      const content = dialog.querySelector(".obg-help-content");
      const previousStrip = content.querySelector(".obg-help-tabs");
      // Tabs wrap onto two rows and scroll vertically, so keep both axes.
      const previousTabScroll = {
        left: previousStrip?.scrollLeft || 0,
        top: previousStrip?.scrollTop || 0
      };
      content.innerHTML = (tabs ? buildTabs(list) : "")
        + '<div class="obg-help-body">' + buildBody(list, tabs) + "</div>";
      dialog.querySelector(".obg-help-body").lang = lang === "zh" ? "zh-CN" : "en";

      const strip = content.querySelector(".obg-help-tabs");
      if (strip) {
        strip.scrollLeft = previousTabScroll.left;
        strip.scrollTop = previousTabScroll.top;
      }
      syncTabs();
    }

    // Switching sections only swaps the body, so the tab strip keeps its
    // scroll position and the active tab stays where the player left it.
    function showSection(id) {
      if (!dialog) return;
      const list = sections();
      if (!list.some((entry) => entry.id === id)) return;
      activeSection = id;
      const tabs = useTabs();
      const body = dialog.querySelector(".obg-help-body");
      if (body) {
        body.innerHTML = buildBody(list, tabs);
        body.scrollTop = 0;
      }
      syncTabs();
    }

    function build() {
      dialog = document.createElement("dialog");
      dialog.className = "obg-help-dialog" + (config.compact ? " obg-help-compact" : "");
      dialog.dataset.obgHelpGame = gameId;
      dialog.innerHTML =
        '<div class="obg-help-head">'
        + '<strong class="obg-help-title"></strong>'
        + '<div class="obg-help-lang" role="group" aria-label="Language">'
        + '<button type="button" data-obg-help-lang="zh">中</button>'
        + '<button type="button" data-obg-help-lang="en">英</button>'
        + "</div>"
        + '<button type="button" class="obg-help-close"></button>'
        + "</div>"
        + '<div class="obg-help-content"></div>';

      dialog.addEventListener("click", (event) => {
        if (event.target.closest(".obg-help-close")) {
          dialog.close();
          return;
        }
        const langButton = event.target.closest("[data-obg-help-lang]");
        if (langButton) {
          setLang(langButton.dataset.obgHelpLang);
          render();
          return;
        }
        const tab = event.target.closest("[data-obg-help-tab]");
        if (tab) {
          showSection(tab.dataset.obgHelpTab);
          return;
        }
        if (event.target === dialog) {
          const bounds = dialog.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
        }
      });
      dialog.addEventListener("close", () => {
        config.onClose?.();
        if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      });
      document.body.appendChild(dialog);
    }

    function open() {
      returnFocus = document.activeElement;
      if (!dialog) build();
      activeSection = null;
      render();
      if (!dialog.open) dialog.showModal();
    }

    function close() {
      if (dialog?.open) dialog.close();
    }

    document.addEventListener("obg:help-lang", () => {
      if (dialog?.open) render();
    });

    return { open, close, isOpen: () => !!dialog?.open, element: () => dialog };
  }

  // ---- Hint dialog ----

  // One shared Hint dialog for every game: same chrome as Help (title, 中 / 英
  // switch, Close), language shared with Help, content supplied per game.
  // config: { gameId, button | buttons, title, render(lang) -> html,
  //           onOpen, onClick(event, dialog), onClose, className }
  function obgCreateHint(config) {
    const gameId = config.gameId;
    if (!gameId) throw new Error("obgCreateHint requires gameId");
    if (typeof config.render !== "function") throw new Error("obgCreateHint requires render");

    let dialog = null;
    let returnFocus = null;
    const buttons = () => [].concat(config.button || config.buttons || []).filter(Boolean);

    function syncButtons(open) {
      buttons().forEach((button) => button.setAttribute("aria-expanded", String(open)));
    }

    // keepScroll keeps the reading position and expanded <details> when the
    // hint is refreshed in place (new state, language switch).
    function render(keepScroll) {
      if (!dialog) return;
      const body = dialog.querySelector(".obg-help-body");
      const scrollTop = keepScroll ? body.scrollTop : 0;
      const openDetails = keepScroll
        ? Array.from(body.querySelectorAll("details")).map((node, index) => (node.open ? index : -1)).filter((index) => index >= 0)
        : [];

      dialog.querySelector(".obg-help-title").textContent = pick(config.title) || "Hint";
      dialog.querySelector(".obg-help-close").textContent = "Close";
      dialog.querySelectorAll("[data-obg-help-lang]").forEach((button) => {
        const on = button.dataset.obgHelpLang === lang;
        button.classList.toggle("is-active", on);
        button.setAttribute("aria-pressed", String(on));
      });

      body.innerHTML = config.render(lang) || "";
      body.lang = lang === "zh" ? "zh-CN" : "en";
      body.querySelectorAll("details").forEach((node, index) => {
        if (openDetails.includes(index)) node.open = true;
      });
      body.scrollTop = scrollTop;
    }

    function build() {
      dialog = document.createElement("dialog");
      // obg-help-compact is a no-op unless the game loads compact_help.css.
      dialog.className = "obg-help-dialog obg-help-compact obg-hint-dialog"
        + (config.className ? " " + config.className : "");
      dialog.dataset.obgHintGame = gameId;
      dialog.setAttribute("aria-label", "Hint");
      dialog.innerHTML =
        '<div class="obg-help-head">'
        + '<strong class="obg-help-title"></strong>'
        + '<div class="obg-help-lang" role="group" aria-label="Language">'
        + '<button type="button" data-obg-help-lang="zh">中</button>'
        + '<button type="button" data-obg-help-lang="en">英</button>'
        + "</div>"
        + '<button type="button" class="obg-help-close"></button>'
        + "</div>"
        + '<div class="obg-help-content"><div class="obg-help-body" aria-live="polite"></div></div>';

      dialog.addEventListener("click", (event) => {
        if (event.target.closest(".obg-help-close")) {
          dialog.close();
          return;
        }
        const langButton = event.target.closest("[data-obg-help-lang]");
        if (langButton) {
          // The obg:help-lang listener below repaints this and every other widget.
          setLang(langButton.dataset.obgHelpLang);
          return;
        }
        config.onClick?.(event, dialog);
        if (event.target === dialog) {
          const bounds = dialog.getBoundingClientRect();
          if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
        }
      });
      dialog.addEventListener("close", () => {
        config.onClose?.();
        syncButtons(false);
        if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      });
      document.body.appendChild(dialog);
    }

    function open() {
      returnFocus = document.activeElement;
      config.onOpen?.();
      if (!dialog) build();
      render(false);
      if (!dialog.open) dialog.showModal();
      syncButtons(true);
    }

    function close() {
      if (dialog?.open) dialog.close();
    }

    // Call after the game state changes so an open hint shows current advice.
    function refresh() {
      if (dialog?.open) render(true);
    }

    document.addEventListener("obg:help-lang", () => {
      if (dialog?.open) render(true);
    });

    // A stale hint must never stay open over another game: close it as soon as the
    // game panel it belongs to is hidden.
    const panelId = typeof GAME_ASSETS !== "undefined" ? GAME_ASSETS[gameId]?.panel : null;
    const panel = panelId && document.getElementById(panelId);
    if (panel) {
      new MutationObserver(() => {
        if (dialog?.open && panel.closest(".hidden, [hidden], [aria-hidden='true']")) close();
      }).observe(panel, { attributes: true, attributeFilter: ["class", "hidden", "aria-hidden"] });
    }

    return { open, close, isOpen: () => !!dialog?.open, refresh, element: () => dialog, lang: () => lang };
  }

  function obgRegisterGameHelp(config) {
    gameHelpConfigs.set(config.gameId, config);
  }

  function obgOpenGameHelp(gameId, sources = {}) {
    const config = gameHelpConfigs.get(gameId);
    if (!config) throw new Error("Missing Help content for " + gameId);
    gameHelpSources.set(gameId, sources);
    if (!gameHelpWidgets.has(gameId)) {
      const widget = obgCreateHelp({
        ...config,
        tabs: true,
        html: () => {
          const sources = gameHelpSources.get(gameId) || {};
          const toHTML = (source) => {
            const content = typeof source === "function" ? source() : source;
            return content?.outerHTML || content || "";
          };
          return Object.fromEntries(["zh", "en"].map((language) => [language,
            () => toHTML(sources[language] ?? config.rules?.[language]) + toHTML(sources.references?.[language])
          ]));
        }
      });
      gameHelpWidgets.set(gameId, widget);
      const panelId = typeof GAME_ASSETS !== "undefined" ? GAME_ASSETS[gameId]?.panel : null;
      const panel = panelId && document.getElementById(panelId);
      if (panel) {
        new MutationObserver(() => {
          if (panel.closest(".hidden, [hidden], [aria-hidden='true']")) widget.close();
        }).observe(panel, { attributes: true, attributeFilter: ["class", "hidden", "aria-hidden"] });
      }
    }
    gameHelpWidgets.get(gameId).open();
  }

  /* ------------------------------------------------------------------ *
   * Explain mode
   * ------------------------------------------------------------------ */

  function obgCreateExplain(config) {
    const gameId = config.gameId;
    if (!gameId) throw new Error("obgCreateExplain requires gameId");
    const attribute = config.attribute || "data-" + gameId.replace(/_/g, "-") + "-explain";
    const selector = "[" + attribute + "]";
    const bypass = config.bypass || [];
    const root = () => (typeof config.root === "function" ? config.root() : config.root) || document;
    let active = false;
    let dialog = null;
    // A press that explains a control must not also run it. The click event
    // arrives after pointerup, by which time explain mode is already off, so
    // remember the press and swallow exactly that one click.
    let swallowNextClick = false;

    function described(node) {
      const key = node?.getAttribute?.(attribute);
      if (!key) return null;
      const entry = config.explanations?.[key];
      return entry == null ? null : pick(entry);
    }

    function targets() {
      return Array.from(root().querySelectorAll(selector)).filter((node) => described(node));
    }

    function isBypass(node) {
      return bypass.some((sel) => {
        try {
          return node.closest?.(sel);
        } catch (error) {
          return false;
        }
      });
    }

    function sync() {
      targets().forEach((node) => node.classList.toggle("obg-has-explanation", active));
      document.body.classList.toggle("obg-explaining", active);
      config.button?.setAttribute?.("aria-pressed", String(active));
      if (!active) {
        root().querySelectorAll(".obg-has-explanation").forEach((node) => node.classList.remove("obg-has-explanation"));
      }
    }

    function show(description) {
      if (!dialog) {
        dialog = document.createElement("dialog");
        dialog.className = "obg-help-dialog obg-explain-dialog";
        dialog.innerHTML =
          '<div class="obg-help-head"><strong class="obg-help-title"></strong>'
          + '<button type="button" class="obg-help-close"></button></div>'
          + '<div class="obg-help-content"><p class="obg-explain-text"></p></div>';
        dialog.addEventListener("click", (event) => {
          if (event.target === dialog || event.target.closest(".obg-help-close")) dialog.close();
        });
        document.body.appendChild(dialog);
      }
      dialog.querySelector(".obg-help-title").textContent = ui().explain;
      dialog.querySelector(".obg-help-close").textContent = ui().close;
      dialog.querySelector(".obg-explain-text").textContent = description;
      if (!dialog.open) dialog.showModal();
    }

    // pointerdown + hit test, so disabled controls stay explainable.
    // Hit test by geometry, then keep the deepest match. querySelectorAll
    // returns document order, so an ancestor would otherwise shadow every
    // explained control nested inside it.
    function atPoint(x, y) {
      const hits = targets().filter((node) => {
        const box = node.getBoundingClientRect();
        if (!box.width || !box.height || x < box.left || x > box.right || y < box.top || y > box.bottom) return false;
        if (getComputedStyle(node).visibility !== "visible") return false;
        for (let ancestor = node.parentElement; ancestor; ancestor = ancestor.parentElement) {
          const style = getComputedStyle(ancestor);
          const clip = ancestor.getBoundingClientRect();
          const scaleX = ancestor.offsetWidth ? clip.width / ancestor.offsetWidth : 1;
          const scaleY = ancestor.offsetHeight ? clip.height / ancestor.offsetHeight : 1;
          const left = clip.left + ancestor.clientLeft * scaleX;
          const top = clip.top + ancestor.clientTop * scaleY;
          if (/(auto|scroll|hidden|clip)/.test(style.overflowX)
            && (x < left || x > left + ancestor.clientWidth * scaleX)) return false;
          if (/(auto|scroll|hidden|clip)/.test(style.overflowY)
            && (y < top || y > top + ancestor.clientHeight * scaleY)) return false;
        }
        return true;
      });
      if (!hits.length) return null;
      const deepest = hits.find(
        (node) => !hits.some((other) => other !== node && node.contains(other))
      );
      return deepest || hits[hits.length - 1];
    }

    // A press only counts as an explain request when the finger stays put.
    // Scrolling the page must never open an explanation (DEV_GUIDE).
    const MOVE_TOLERANCE = 10;
    let gesture = null;

    function onPointerDown(event) {
      swallowNextClick = false;
      if (!active) return;
      if (isBypass(event.target)) return;
      if (!event.isPrimary || (event.button !== undefined && event.button !== 0)) return;
      gesture = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        node: atPoint(event.clientX, event.clientY)
      };
      // Block the real handler straight away; the decision happens on release.
      event.stopPropagation();
    }

    function onPointerMove(event) {
      if (!gesture || gesture.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > MOVE_TOLERANCE) {
        gesture.moved = true;
      }
    }

    function onPointerUp(event) {
      if (!active || !gesture || gesture.id !== event.pointerId) return;
      const press = gesture;
      gesture = null;
      if (press.moved || Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE) {
        return;
      }
      const node = press.node || atPoint(event.clientX, event.clientY);
      if (!node) return;
      event.preventDefault();
      event.stopPropagation();
      const description = described(node);
      swallowNextClick = true;
      setActive(false);
      if (description) show(description);
    }

    function onPointerCancel() {
      gesture = null;
    }

    // Capture-phase guard: explain mode must never trigger a real action.
    function onClick(event) {
      if (swallowNextClick) {
        swallowNextClick = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!active) return;
      if (isBypass(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    }

    function onKeyDown(event) {
      swallowNextClick = false;
      if (active && event.key === "Escape") {
        event.preventDefault();
        setActive(false);
      }
    }

    function setActive(next) {
      if (active === next) return;
      active = next;
      sync();
      config.onChange?.(active);
    }

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("pointercancel", onPointerCancel, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("obg:help-lang", () => {
      if (dialog?.open) show(dialog.querySelector(".obg-explain-text").textContent);
    });

    const observer = new MutationObserver(() => {
      if (active) sync();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return {
      enter: () => setActive(true),
      exit: () => setActive(false),
      toggle: () => setActive(!active),
      isActive: () => active,
      refresh: sync
    };
  }

  window.obgCreateHelp = obgCreateHelp;
  window.obgCreateHint = obgCreateHint;
  window.obgRegisterGameHelp = obgRegisterGameHelp;
  window.obgOpenGameHelp = obgOpenGameHelp;
  window.obgCreateExplain = obgCreateExplain;
  window.obgHelpLang = () => lang;
  window.obgHelpSetLang = setLang;
})();
