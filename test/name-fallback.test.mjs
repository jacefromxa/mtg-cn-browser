import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const SCRIPT_PATH = fileURLToPath(new URL("../mtg-cn-browser.user.js", import.meta.url));
const SCRIPT = readFileSync(SCRIPT_PATH, "utf8");

function makeElement(tagName = "div") {
  const el = {
    nodeType: 1,
    tagName: tagName.toUpperCase(),
    id: "",
    className: "",
    style: {},
    children: [],
    parentElement: null,
    textContent: "",
    innerHTML: "",
    appendChild(child) {
      child.parentElement = el;
      el.children.push(child);
      return child;
    },
    removeChild(child) {
      const index = el.children.indexOf(child);
      if (index >= 0) el.children.splice(index, 1);
      child.parentElement = null;
      return child;
    },
    addEventListener() {},
    contains(child) { return child === el || el.children.includes(child); },
    getAttribute() { return null; },
    setAttribute() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    matches() { return false; },
    closest() { return null; },
    getBoundingClientRect() {
      return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 };
    },
  };
  return el;
}

function loadHooks() {
  const body = makeElement("body");
  const head = makeElement("head");
  body.contains = child => body.children.includes(child);
  const document = {
    readyState: "loading",
    body,
    head,
    documentElement: makeElement("html"),
    createElement: makeElement,
    getElementById() { return null; },
    addEventListener() {},
  };
  const window = {
    __MTG_CN_BROWSER_TESTING: true,
    innerWidth: 1280,
    innerHeight: 900,
    location: { hostname: "www.mtggoldfish.com" },
    addEventListener() {},
    requestAnimationFrame(fn) { return setTimeout(fn, 0); },
    cancelAnimationFrame(id) { clearTimeout(id); },
  };
  const context = {
    window,
    location: window.location,
    document,
    localStorage: { getItem() { return null; }, setItem() {} },
    console: { log() {}, warn() {} },
    Promise,
    Map,
    Response,
    TextEncoder,
    ArrayBuffer,
    setTimeout,
    clearTimeout,
    GM_addStyle() { return makeElement("style"); },
    GM_registerMenuCommand() {},
    GM_xmlhttpRequest() {},
  };
  vm.runInNewContext(SCRIPT, context, { filename: SCRIPT_PATH });
  return window.__MTG_CN_BROWSER_TEST_HOOKS;
}

test("isTranslatedName distinguishes Chinese translations from English fallbacks", () => {
  const hooks = loadHooks();
  assert.equal(hooks.isTranslatedName("艾瑞德铸丽"), true);
  assert.equal(hooks.isTranslatedName("抉择"), true);
  assert.equal(hooks.isTranslatedName("aerid konstrari"), false);
  assert.equal(hooks.isTranslatedName("Aerid Konstrari"), false);
  assert.equal(hooks.isTranslatedName(""), false);
  assert.equal(hooks.isTranslatedName(null), false);
});

test("an English-fallback name is upgraded even when every other field is present", () => {
  const hooks = loadHooks();
  const card = {
    n: "aerid konstrari", // build fallback — no translation in the DB
    y: "传奇生物～长老／史芬斯",
    t: "飞行\n当它进场时……",
    c: "{1}{R}{G}{G}",
    p: "5",
    q: "4",
    _src: "local",
  };
  // A complete, translated card needs no upgrade…
  assert.equal(hooks.cardNeedsUpgrade({ ...card, n: "艾瑞德铸丽" }), false);
  // …but the English-fallback name alone forces one, so the API can supply it.
  assert.equal(hooks.cardNeedsUpgrade(card), true);
});

test("missing fields still trigger an upgrade", () => {
  const hooks = loadHooks();
  assert.equal(hooks.cardNeedsUpgrade({ n: "抉择" }), true); // no rules text
  assert.equal(hooks.cardNeedsUpgrade(null), false);
});
