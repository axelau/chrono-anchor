"use strict";

// Region names are locked in the content brief. index.json lists codes only;
// if a later manifest adds { code, label }, that label wins.
const REGION_LABELS = {
  HK: "香港",
  JP: "日本",
  US: "美國",
  UK: "英國",
  EU: "歐洲",
  Global: "全球",
};

const STORE_KEY = "chronoanchor.review.v1";

const statusEl = document.getElementById("status");
const coverageEl = document.getElementById("coverage");
const rangeLabel = document.getElementById("range-label");
const yearNav = document.getElementById("year-nav");
const yearPanel = document.getElementById("year-panel");
const yearHeading = document.getElementById("year-heading");
const yearKicker = document.getElementById("year-kicker");
const emptyNote = document.getElementById("empty-note");
const eventList = document.getElementById("event-list");
const filtersForm = document.getElementById("filters");
const regionSelect = document.getElementById("filter-region");
const categorySelect = document.getElementById("filter-category");
const filterClear = document.getElementById("filter-clear");
const quizSection = document.getElementById("quiz");
const quizScore = document.getElementById("quiz-score");
const quizClue = document.getElementById("quiz-clue");
const quizForm = document.getElementById("quiz-form");
const quizAnswer = document.getElementById("quiz-answer");
const quizCheck = document.getElementById("quiz-check");
const quizReveal = document.getElementById("quiz-reveal");
const quizNext = document.getElementById("quiz-next");
const quizFeedback = document.getElementById("quiz-feedback");
const quizReset = document.getElementById("quiz-reset");

const cache = new Map();
const yearButtons = new Map();

let index = null;
let yearList = [];
let metaByYear = new Map();
let selectedYear = null;
let loadedEvents = [];
let loadToken = 0;
let quizEvent = null;
let quizPhase = "idle";
let progress = loadProgress();
let historyReady = false;

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

filtersForm.addEventListener("submit", function (event) {
  event.preventDefault();
});

regionSelect.addEventListener("change", onFilterChange);
categorySelect.addEventListener("change", onFilterChange);
filterClear.addEventListener("click", function () {
  regionSelect.value = "";
  categorySelect.value = "";
  onFilterChange();
});

quizForm.addEventListener("submit", function (event) {
  event.preventDefault();
  checkAnswer();
});
quizReveal.addEventListener("click", revealAnswer);
quizNext.addEventListener("click", drawQuestion);
quizReset.addEventListener("click", function () {
  progress = { attempted: 0, correct: 0, events: {} };
  saveProgress(progress);
  renderQuiz();
});

window.addEventListener("hashchange", onHistoryNav);
window.addEventListener("popstate", onHistoryNav);

function onHistoryNav() {
  const year = yearFromHash();
  if (year == null || year === selectedYear) return;
  selectYear(year, true);
}

init();

async function init() {
  try {
    index = await fetchJson("data/index.json");
  } catch (error) {
    setStatus("未能讀取年份目錄 data/index.json。", true);
    return;
  }

  if (!index || !index.range || !Array.isArray(index.years)) {
    setStatus("年份目錄格式不正確。", true);
    return;
  }

  const start = Number(index.range.start);
  const end = Number(index.range.end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || end < start) {
    setStatus("年份目錄格式不正確。", true);
    return;
  }

  rangeLabel.textContent = start + "–" + end;
  const listed = new Map(index.years.map(function (item) { return [item.year, item]; }));
  yearList = [];
  for (let year = start; year <= end; year += 1) {
    yearList.push(normalizeMeta(year, listed.get(year)));
  }
  metaByYear = new Map(yearList.map(function (item) { return [item.year, item]; }));

  const readyCount = yearList.filter(function (item) { return item.status === "ready"; }).length;
  coverageEl.textContent = "已收錄 " + readyCount + " 年 · 待補 " + (yearList.length - readyCount) + " 年";

  renderFilters();
  renderYears();
  setStatus("", false);

  const fromHash = yearFromHash();
  selectYear(fromHash == null ? start : fromHash);
}

function normalizeMeta(year, source) {
  const ready = !!(source && source.status === "ready" && source.file);
  return {
    year: year,
    status: ready ? "ready" : "pending",
    file: ready ? String(source.file) : null,
    count: source && Number.isFinite(Number(source.count)) ? Number(source.count) : 0,
  };
}

function renderYears() {
  yearNav.replaceChildren();
  const scroller = document.createElement("div");
  scroller.className = "year-scroller";
  let decade = null;
  yearList.forEach(function (meta) {
    const bucket = Math.floor(meta.year / 10) * 10;
    if (bucket !== decade) {
      decade = bucket;
      const mark = document.createElement("span");
      mark.className = "decade-mark";
      mark.textContent = bucket + "年代";
      scroller.append(mark);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "year " + (meta.status === "ready" ? "is-ready" : "is-pending");
    button.setAttribute("aria-pressed", "false");
    const num = document.createElement("span");
    num.className = "year-num";
    num.textContent = String(meta.year);
    button.append(num);
    if (meta.status !== "ready") {
      const tag = document.createElement("span");
      tag.className = "year-tag";
      tag.textContent = "待補";
      button.append(tag);
    }
    button.addEventListener("click", function () {
      selectYear(meta.year, false);
    });
    scroller.append(button);
    yearButtons.set(meta.year, button);
  });
  yearNav.append(scroller);
}

function renderFilters() {
  fillSelect(regionSelect, (index.regions || []).map(function (item) {
    const code = typeof item === "string" ? item : item.code;
    const label = item && typeof item === "object" && item.label ? item.label : regionLabel(code);
    return { value: code, label: label };
  }));
  fillSelect(categorySelect, (index.categories || []).map(function (item) {
    return { value: item.code, label: item.label || item.code };
  }));
}

function fillSelect(select, options) {
  const current = select.value;
  select.replaceChildren();
  const all = document.createElement("option");
  all.value = "";
  all.textContent = "全部";
  select.append(all);
  options.forEach(function (option) {
    if (!option.value) return;
    const node = document.createElement("option");
    node.value = option.value;
    node.textContent = option.label;
    select.append(node);
  });
  select.value = current;
}

function selectYear(year, fromHistory) {
  const meta = metaByYear.get(year);
  if (!meta) return;
  selectedYear = year;
  const nextHash = "#" + year;
  if (!fromHistory && location.hash !== nextHash) {
    history[historyReady ? "pushState" : "replaceState"]({ year: year }, "", nextHash);
  }
  historyReady = true;
  document.title = year + " · ChronoAnchor 時間錨點";
  updateYearButtons();
  quizEvent = null;
  quizPhase = "idle";
  quizAnswer.value = "";

  const button = yearButtons.get(year);
  if (button) scrollYearIntoView(button);

  if (meta.status !== "ready") {
    loadedEvents = [];
    showPending(meta);
    renderQuiz();
    return;
  }

  if (cache.has(year)) {
    loadedEvents = cache.get(year);
    showReady(meta);
    renderQuiz();
    return;
  }

  const token = ++loadToken;
  loadedEvents = [];
  showLoading(meta);
  renderQuiz();
  fetchJson(meta.file).then(function (data) {
    if (token !== loadToken || selectedYear !== year) return;
    if (!Array.isArray(data)) throw new Error("年份檔不是事件陣列。");
    cache.set(year, data);
    loadedEvents = data;
    showReady(meta);
    renderQuiz();
  }).catch(function () {
    if (token !== loadToken || selectedYear !== year) return;
    loadedEvents = [];
    showError(meta);
    renderQuiz();
  });
}

function scrollYearIntoView(button) {
  const scroller = button.closest(".year-scroller");
  if (!scroller) return;
  const mark = button.previousElementSibling;
  const target = mark && mark.classList.contains("decade-mark") ? mark : button;
  const scrollerBox = scroller.getBoundingClientRect();
  const targetBox = target.getBoundingClientRect();
  const visible = targetBox.left >= scrollerBox.left - 1 && targetBox.right <= scrollerBox.right + 1;
  if (visible) return;
  target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: motionQuery.matches ? "auto" : "smooth" });
}

function updateYearButtons() {
  yearButtons.forEach(function (button, year) {
    const pressed = year === selectedYear;
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
  });
}

function showPending(meta) {
  yearPanel.hidden = false;
  yearPanel.classList.add("is-pending");
  yearHeading.textContent = String(meta.year);
  yearKicker.textContent = "待補";
  eventList.replaceChildren();
  emptyNote.hidden = false;
  emptyNote.textContent = "呢一年尚未收錄，待補。";
  setStatus(meta.year + "，待補。", false);
}

function showLoading(meta) {
  yearPanel.hidden = false;
  yearPanel.classList.remove("is-pending");
  yearHeading.textContent = String(meta.year);
  yearKicker.textContent = "載入緊…";
  eventList.replaceChildren();
  emptyNote.hidden = true;
  emptyNote.textContent = "";
  setStatus("載入緊 " + meta.year + "。", false);
}

function showError(meta) {
  yearPanel.hidden = false;
  yearPanel.classList.remove("is-pending");
  yearHeading.textContent = String(meta.year);
  yearKicker.textContent = "載入失敗";
  eventList.replaceChildren();
  emptyNote.hidden = false;
  emptyNote.textContent = "未能載入呢一年嘅事件檔。";
  setStatus("未能載入 " + meta.year + "。", true);
}

function showReady(meta) {
  yearPanel.hidden = false;
  yearPanel.classList.remove("is-pending");
  yearHeading.textContent = String(meta.year);
  const visible = renderEventList(loadedEvents);
  const total = loadedEvents.length;
  yearKicker.textContent = visible.length === total
    ? total + " 則記事"
    : total + " 則記事，篩選後 " + visible.length + " 則";
  setStatus(meta.year + "，" + visible.length + " 則記事。", false);
}

function renderEventList(events) {
  eventList.replaceChildren();
  const visible = filteredEvents(events);
  if (!visible.length) {
    emptyNote.hidden = false;
    emptyNote.textContent = events.length ? "呢個篩選之下沒有事件。" : "呢一年未有事件。";
    return visible;
  }
  emptyNote.hidden = true;
  emptyNote.textContent = "";
  const fragment = document.createDocumentFragment();
  visible.forEach(function (event) {
    fragment.append(renderCard(event));
  });
  eventList.append(fragment);
  return visible;
}

function renderCard(event) {
  const item = document.createElement("li");
  const article = document.createElement("article");
  article.className = "card";
  if (event.id) article.id = String(event.id);

  const meta = document.createElement("p");
  meta.className = "meta";
  const month = monthText(event.month);
  if (month) {
    const monthNode = document.createElement("span");
    monthNode.className = "meta-month";
    monthNode.textContent = month;
    meta.append(monthNode);
  }
  const region = document.createElement("span");
  region.textContent = regionLabel(event.region);
  const category = document.createElement("span");
  category.textContent = categoryLabel(event.category);
  meta.append(region, category);

  const title = document.createElement("h3");
  title.textContent = event.title || "";
  const summary = document.createElement("p");
  summary.className = "summary";
  summary.textContent = event.summary || "";

  article.append(meta, title, summary);
  item.append(article);
  return item;
}

function onFilterChange() {
  const meta = metaByYear.get(selectedYear);
  if (!meta || meta.status !== "ready") return;
  const visible = renderEventList(loadedEvents);
  const total = loadedEvents.length;
  yearKicker.textContent = visible.length === total
    ? total + " 則記事"
    : total + " 則記事，篩選後 " + visible.length + " 則";
  if (quizEvent && !visible.some(function (event) { return event.id === quizEvent.id; })) {
    quizEvent = null;
    quizPhase = "idle";
    quizAnswer.value = "";
  }
  renderQuiz();
}

function filteredEvents(events) {
  const region = regionSelect.value;
  const category = categorySelect.value;
  return events.filter(function (event) {
    if (region && event.region !== region) return false;
    if (category && event.category !== category) return false;
    return true;
  });
}

function renderQuiz() {
  const meta = metaByYear.get(selectedYear);
  const ready = meta && meta.status === "ready" && loadedEvents.length > 0;
  quizSection.hidden = !ready;
  quizScore.textContent = "答中 " + progress.correct + " · 試過 " + progress.attempted;
  if (!ready) return;

  const pool = quizPool();
  quizAnswer.disabled = quizPhase !== "open";
  quizCheck.disabled = quizPhase !== "open";
  quizReveal.disabled = quizPhase !== "open";
  quizNext.textContent = quizPhase === "idle" ? "抽一題" : "下一題";
  quizNext.disabled = pool.length === 0;
  quizForm.classList.toggle("is-idle", quizPhase === "idle" || pool.length === 0);

  quizFeedback.classList.remove("is-right", "is-wrong");
  if (!pool.length) {
    quizClue.textContent = "呢個篩選之下沒有可複習嘅事件。";
    quizFeedback.textContent = "";
    return;
  }
  if (!quizEvent || quizPhase === "idle") {
    quizClue.textContent = "撳「抽一題」，用提示諗返個關鍵字。紀錄只留喺呢部裝置。";
    quizFeedback.textContent = "";
    return;
  }

  quizClue.textContent = quizEvent.puzzle_clue || "";
  if (quizPhase === "open") {
    quizFeedback.textContent = "";
  } else if (quizPhase === "solved") {
    quizFeedback.classList.add("is-right");
    quizFeedback.textContent = "";
    appendAnswerNote(quizFeedback, "啱。");
  } else if (quizPhase === "revealed") {
    quizFeedback.textContent = "";
    appendAnswerNote(quizFeedback, "答案係");
  }
}

function appendAnswerNote(node, lead) {
  node.textContent = "";
  node.append(document.createTextNode(lead + " "));
  const keyword = document.createElement("strong");
  keyword.textContent = quizEvent.puzzle_keyword || "";
  node.append(keyword);
  node.append(document.createTextNode("。對應："));
  const jump = document.createElement("button");
  jump.type = "button";
  jump.className = "text-button";
  jump.textContent = quizEvent.title || "";
  jump.addEventListener("click", function () {
    highlightCard(quizEvent.id);
  });
  node.append(jump);
}

function quizPool() {
  return filteredEvents(loadedEvents).filter(function (event) {
    return event.puzzle_clue && event.puzzle_keyword;
  });
}

function drawQuestion() {
  const pool = quizPool();
  if (!pool.length) return;
  const choices = pool.length > 1 && quizEvent
    ? pool.filter(function (event) { return event.id !== quizEvent.id; })
    : pool;
  quizEvent = choices[Math.floor(Math.random() * choices.length)];
  quizPhase = "open";
  quizAnswer.value = "";
  clearCardHit();
  renderQuiz();
  quizAnswer.focus();
}

function checkAnswer() {
  if (quizPhase !== "open" || !quizEvent) return;
  const given = quizAnswer.value;
  if (fold(given) === "") return;
  const row = eventProgress(quizEvent.id);
  row.attempts += 1;
  progress.attempted += 1;
  if (fold(given) === fold(quizEvent.puzzle_keyword)) {
    row.correct += 1;
    progress.correct += 1;
    quizPhase = "solved";
    saveProgress(progress);
    renderQuiz();
    highlightCard(quizEvent.id);
    return;
  }
  saveProgress(progress);
  quizFeedback.classList.remove("is-right");
  quizFeedback.classList.add("is-wrong");
  quizFeedback.textContent = "未中，可以再試，或者睇答案。";
  quizScore.textContent = "答中 " + progress.correct + " · 試過 " + progress.attempted;
}

function revealAnswer() {
  if (quizPhase !== "open" || !quizEvent) return;
  quizPhase = "revealed";
  renderQuiz();
  highlightCard(quizEvent.id);
}

function highlightCard(id) {
  clearCardHit();
  if (!id) return;
  const card = document.getElementById(String(id));
  if (!card) return;
  card.classList.add("is-hit");
  card.scrollIntoView({ block: "center", behavior: motionQuery.matches ? "auto" : "smooth" });
}

function clearCardHit() {
  document.querySelectorAll(".card.is-hit").forEach(function (card) {
    card.classList.remove("is-hit");
  });
}

function eventProgress(id) {
  if (!progress.events[id]) progress.events[id] = { attempts: 0, correct: 0 };
  return progress.events[id];
}

function regionLabel(code) {
  const list = index && index.regions ? index.regions : [];
  const found = list.find(function (item) {
    return item && typeof item === "object" && item.code === code && item.label;
  });
  if (found) return found.label;
  return REGION_LABELS[code] || String(code || "");
}

function categoryLabel(code) {
  const list = index && index.categories ? index.categories : [];
  const found = list.find(function (item) { return item.code === code; });
  return (found && found.label) || String(code || "");
}

function monthText(month) {
  if (typeof month !== "number" || !Number.isFinite(month)) return "";
  return month + "月";
}

function yearFromHash() {
  if (!index || !index.range) return null;
  const year = Number(String(location.hash || "").replace(/^#/, ""));
  if (!Number.isInteger(year)) return null;
  if (year < index.range.start || year > index.range.end) return null;
  return year;
}

function fold(value) {
  return String(value == null ? "" : value).trim().replace(/\s+/g, "").toLowerCase();
}

function setStatus(message, visibleError) {
  statusEl.textContent = message || "";
  statusEl.classList.toggle("is-error", !!visibleError);
  statusEl.hidden = !message;
  if (!visibleError) statusEl.classList.add("sr-only");
  else statusEl.classList.remove("sr-only");
}

async function fetchJson(path) {
  const response = await fetch(path, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

function loadProgress() {
  const empty = { attempted: 0, correct: 0, events: {} };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return empty;
    const data = JSON.parse(raw);
    return sanitizeProgress(data);
  } catch (error) {
    return empty;
  }
}

function sanitizeProgress(data) {
  const events = {};
  const source = data && data.events && typeof data.events === "object" ? data.events : {};
  Object.keys(source).forEach(function (id) {
    const row = source[id] || {};
    events[id] = {
      attempts: clampCount(row.attempts),
      correct: clampCount(row.correct),
    };
  });
  return {
    attempted: clampCount(data && data.attempted),
    correct: clampCount(data && data.correct),
    events: events,
  };
}

function saveProgress(value) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(sanitizeProgress(value)));
  } catch (error) {
    // Private mode and full storage can reject writes. The quiz still works.
  }
}

function clampCount(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.floor(number);
}
