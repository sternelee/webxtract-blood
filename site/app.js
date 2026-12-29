import { extract, ExtractError } from "./assets/webxtract/browser.js";
import { samples } from "./samples.js";

const $ = (id) => document.getElementById(id);

const source = $("source");
const output = $("output");
const sampleName = $("sample-name");
const sourceMeta = $("source-meta");
const sampleUrl = $("sample-url");
const runDot = $("run-dot");
const runLabel = $("run-label");
const parseMeta = $("parse-meta");
const metaChips = $("meta-chips");
const demoError = $("demo-error");
const copyOutput = $("copy-output");
const copyInstall = $("copy-install");
const installCommand = $("install-command");
const installFeedback = $("install-feedback");

let currentSample = "engineering";
let currentView = "text";
let currentResult = null;
let currentSource = "";
let runToken = 0;
let debounceTimer = 0;

function setRunState(kind, label) {
  runDot.className = `run-dot ${kind}`;
  runLabel.textContent = label;
}

function showError(message) {
  demoError.hidden = false;
  demoError.textContent = message;
}

function clearError() {
  demoError.hidden = true;
  demoError.textContent = "";
}

function updateSourceMeta() {
  const bytes = new TextEncoder().encode(source.value).length;
  const lines = source.value ? source.value.split("\n").length : 0;
  sourceMeta.textContent = `${lines} lines · ${bytes} bytes`;
}

function chip(label, value, hot = false) {
  const el = document.createElement("span");
  el.className = hot ? "chip hot" : "chip";
  const key = document.createElement("span");
  key.textContent = label;
  const val = document.createElement("b");
  val.textContent = value;
  el.append(key, val);
  return el;
}

function renderMeta(result) {
  metaChips.replaceChildren();
  if (!result) return;
  metaChips.append(
    chip(result.isArticle ? "article" : "document", `${Math.round((result.isArticleConfidence ?? 0) * 100)}%`, result.isArticle),
  );
  if (result.title) metaChips.append(chip("title", result.title));
  if (result.authors?.length) metaChips.append(chip("author", result.authors.join(", ")));
  if (result.publishedAt) metaChips.append(chip("date", result.publishedAt));
  if (typeof result.wordCount === "number") metaChips.append(chip("words", String(result.wordCount)));
  if (typeof result.parseTime === "number") metaChips.append(chip("parse", `${result.parseTime} ms`));
  if (result.domain) metaChips.append(chip("domain", result.domain));
}

function viewContent(result, view) {
  if (!result) return "";
  if (view === "json") {
    return JSON.stringify(result, null, 2);
  }
  if (view === "markdown") {
    return result.markdown || "[no markdown output for this page]";
  }
  if (view === "html") {
    return result.html || "[no html output for this page]";
  }
  return result.bodyText || "[no article body — page classified as document]";
}

function renderOutput() {
  if (!currentResult) {
    output.textContent = "Waiting for WebAssembly…";
    return;
  }
  output.textContent = viewContent(currentResult, currentView);
  output.scrollTop = 0;
}

function markView(view) {
  currentView = view;
  for (const tab of document.querySelectorAll(".view-tab")) {
    const active = tab.dataset.view === view;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  }
  renderOutput();
}

async function analyze() {
  const token = ++runToken;
  currentSource = source.value;
  updateSourceMeta();
  if (!currentSource.trim()) {
    setRunState("error", "empty input");
    showError("Error: html is empty");
    currentResult = null;
    renderOutput();
    renderMeta(null);
    return;
  }
  setRunState("busy", "extracting…");
  try {
    const sample = samples[currentSample];
    const started = performance.now();
    const result = await extract(currentSource, {
      url: sample?.url ?? null,
      formats: ["text", "markdown", "html"],
    });
    if (token !== runToken) return;
    currentResult = result;
    clearError();
    renderMeta(result);
    renderOutput();
    parseMeta.textContent = `wasm · ${Math.max(1, Math.round(performance.now() - started))} ms`;
    setRunState("ready", `wasm ready · ${Math.round(result.parseTime ?? 0)} ms engine`);
  } catch (error) {
    if (token !== runToken) return;
    currentResult = null;
    renderOutput();
    renderMeta(null);
    const code = error instanceof ExtractError ? error.code : "error";
    const message = error instanceof Error ? error.message : String(error);
    setRunState("error", "extract failed");
    showError(`Error (${code}): ${message}`);
  }
}

function debounceAnalyze() {
  updateSourceMeta();
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => analyze(), 180);
}

async function loadSample(id) {
  const sample = samples[id];
  if (!sample) return;
  currentSample = id;
  for (const button of document.querySelectorAll(".sample")) {
    button.classList.toggle("active", button.dataset.sample === id);
  }
  sampleName.textContent = sample.name;
  sampleUrl.textContent = sample.url;
  setRunState("busy", "loading sample…");
  try {
    const response = await fetch(sample.file);
    if (!response.ok) throw new Error(`failed to load sample (${response.status})`);
    const html = await response.text();
    source.value = html;
    await analyze();
  } catch (error) {
    setRunState("error", "sample failed");
    showError(error instanceof Error ? error.message : String(error));
  }
}

async function copyText(text, button, labelEl, successText = "copied") {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.append(temp);
    temp.select();
    try {
      document.execCommand("copy");
    } catch {
      // Clipboard may be unavailable in non-secure contexts.
    }
    temp.remove();
  }
  button.dataset.label ||= button.textContent;
  if (labelEl) {
    labelEl.textContent = successText;
    setTimeout(() => (labelEl.textContent = ""), 1400);
  } else {
    button.textContent = successText;
    setTimeout(() => (button.textContent = button.dataset.label), 1400);
  }
}

for (const button of document.querySelectorAll(".sample")) {
  button.addEventListener("click", () => loadSample(button.dataset.sample));
}

for (const tab of document.querySelectorAll(".view-tab")) {
  tab.addEventListener("click", () => markView(tab.dataset.view));
}

source.addEventListener("input", debounceAnalyze);
source.addEventListener("keydown", (event) => {
  if (event.key === "Tab") {
    event.preventDefault();
    const start = source.selectionStart;
    const end = source.selectionEnd;
    source.setRangeText("  ", start, end, "end");
    debounceAnalyze();
  }
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    analyze();
  }
});

copyOutput.addEventListener("click", () => {
  copyText(output.textContent || "", copyOutput, null, "copied");
});

copyInstall.addEventListener("click", () => {
  copyText(installCommand.textContent || "", copyInstall, installFeedback);
});

markView("text");
loadSample("engineering");
