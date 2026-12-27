// ChunkLab UI wiring. All logic lives in chunk-core.js (pure, tested);
// this file only reads controls, renders, and handles downloads.
import {
  STRATEGIES, STRATEGY_LABELS, PRESETS, DEFAULT_CONFIG,
  validateConfig, estimateTokens, chunkText, chunkStats, mapSegments,
  buildIndex, searchBM25, evaluateQA, compareConfigs, describeConfig,
  formatValue, generateComparisonMarkdown, generateComparisonJSON,
  generateChunksJSON,
} from "./chunk-core.js";
import { SAMPLE_DOCS, qaForDoc } from "./sample-data.js";

const $ = (id) => document.getElementById(id);
const els = {
  docSelect: $("doc-select"), docSummary: $("doc-summary"), docText: $("doc-text"),
  restoreDoc: $("restore-doc"), clearDoc: $("clear-doc"),
  presetRow: $("preset-row"), presetDescription: $("preset-description"),
  strategy: $("strategy"), size: $("size"), sizeOut: $("size-out"),
  sizeTokensOut: $("size-tokens-out"), overlap: $("overlap"), overlapOut: $("overlap-out"),
  topK: $("top-k"), topKOut: $("top-k-out"), configError: $("config-error"),
  exportChunks: $("export-chunks"),
  metricGrid: $("metric-grid"), statsStatus: $("stats-status"),
  chunkMap: $("chunk-map"), mapEmpty: $("map-empty"),
  chunkTable: $("chunk-table"), chunkBody: $("chunk-body"), chunkEmpty: $("chunk-empty"),
  queryForm: $("query-form"), query: $("query"), queryError: $("query-error"),
  queryResults: $("query-results"),
  qaSummary: $("qa-summary"), qaTable: $("qa-table"), qaBody: $("qa-body"), qaEmpty: $("qa-empty"),
  compareA: $("compare-a"), compareB: $("compare-b"),
  runCompare: $("run-compare"), compareError: $("compare-error"),
  compareResults: $("compare-results"),
  exportCompareMd: $("export-compare-md"), exportCompareJson: $("export-compare-json"),
};

const state = {
  docId: SAMPLE_DOCS[0].id, // null when the user pastes their own text
  docTitle: SAMPLE_DOCS[0].title,
  text: SAMPLE_DOCS[0].text,
  config: { ...DEFAULT_CONFIG },
  topK: 3,
  chunks: [],
  lastComparison: null,
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function download(filename, content, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ---------- Controls setup ----------
function strategyOptions(selected) {
  return STRATEGIES.map(
    (s) => `<option value="${s}"${s === selected ? " selected" : ""}>${STRATEGY_LABELS[s]}</option>`
  ).join("");
}

els.docSelect.innerHTML = SAMPLE_DOCS.map(
  (d) => `<option value="${d.id}">${escapeHtml(d.title)}</option>`
).join("");
els.strategy.innerHTML = strategyOptions(state.config.strategy);
els.presetRow.innerHTML = Object.entries(PRESETS).map(
  ([key, p]) => `<button type="button" class="btn preset-btn" data-preset="${key}" aria-pressed="false">${p.label}</button>`
).join("");

function compareFieldset(side, config) {
  const p = `compare-${side}`;
  return `
    <label for="${p}-strategy">Strategy</label>
    <select id="${p}-strategy">${strategyOptions(config.strategy)}</select>
    <label for="${p}-size">Chunk size: <output id="${p}-size-out" for="${p}-size">${config.size}</output> chars</label>
    <input type="range" id="${p}-size" min="100" max="3000" step="20" value="${config.size}">
    <label for="${p}-overlap">Overlap: <output id="${p}-overlap-out" for="${p}-overlap">${config.overlap}</output> chars</label>
    <input type="range" id="${p}-overlap" min="0" max="1000" step="10" value="${config.overlap}">
    <p class="muted small">${escapeHtml(describeConfig(config))}</p>`;
}
els.compareA.insertAdjacentHTML("beforeend", compareFieldset("a", PRESETS.tiny.config));
els.compareB.insertAdjacentHTML("beforeend", compareFieldset("b", PRESETS.balanced.config));

function readCompareConfig(side) {
  return {
    strategy: $(`compare-${side}-strategy`).value,
    size: Number($(`compare-${side}-size`).value),
    overlap: Number($(`compare-${side}-overlap`).value),
  };
}
for (const side of ["a", "b"]) {
  for (const field of ["size", "overlap"]) {
    $(`compare-${side}-${field}`).addEventListener("input", (e) => {
      $(`compare-${side}-${field}-out`).textContent = e.target.value;
    });
  }
}

// ---------- Rendering ----------
function metricCard(value, label, warn = false) {
  return `<div class="metric-card${warn ? " warn" : ""}">
    <div class="metric-value">${escapeHtml(value)}</div>
    <div class="metric-label">${escapeHtml(label)}</div></div>`;
}

function render() {
  const errors = validateConfig(state.config);
  els.configError.hidden = !errors.length;
  els.configError.textContent = errors.join(" ");
  els.sizeOut.textContent = state.config.size;
  els.sizeTokensOut.textContent = estimateTokens(state.config.size);
  els.overlapOut.textContent = state.config.overlap;
  els.topKOut.textContent = state.topK;

  const qa = state.docId ? qaForDoc(state.docId) : [];
  els.docSummary.textContent = state.docId
    ? `${state.text.length.toLocaleString()} characters · ${qa.length} labelled QA pairs for this document.`
    : `${state.text.length.toLocaleString()} characters of your text (local only, never uploaded).`;

  if (errors.length || !state.text.trim()) {
    state.chunks = [];
    els.metricGrid.innerHTML = `<p class="empty-state">${
      errors.length ? "Fix the configuration error to see chunk statistics."
                    : "The document is empty — paste some text or restore a bundled document."}</p>`;
    els.statsStatus.textContent = "";
    els.chunkMap.innerHTML = "";
    els.mapEmpty.hidden = false;
    els.chunkTable.hidden = true;
    els.chunkEmpty.hidden = false;
    renderQA([], qa);
    return;
  }

  state.chunks = chunkText(state.text, state.config);
  const stats = chunkStats(state.text, state.chunks);
  els.statsStatus.textContent = describeConfig(state.config);
  els.metricGrid.innerHTML = [
    metricCard(String(stats.chunkCount), "chunks"),
    metricCard(`${stats.avgLength} chars`, `avg length (min ${stats.minLength}, max ${stats.maxLength})`),
    metricCard(`≈${stats.avgTokenEstimate}`, "avg tokens per chunk (est.)"),
    metricCard(`${stats.redundancyPct}%`, "redundancy from overlap", stats.redundancyPct > 25),
    metricCard(`${stats.coveragePct}%`, "document coverage"),
    metricCard(stats.duplicatedChars.toLocaleString(), "duplicated chars indexed"),
  ].join("");

  // Visual chunk map
  els.mapEmpty.hidden = true;
  els.chunkMap.innerHTML = mapSegments(state.text, state.chunks).map((seg) => {
    const cls = seg.overlap ? "seg seg-overlap" : `seg seg-${seg.chunks[0] % 2 ? "b" : "a"}`;
    const title = seg.overlap
      ? `Overlap: chunks ${seg.chunks.map((i) => `#${i}`).join(" + ")} (chars ${seg.start}–${seg.end})`
      : `Chunk #${seg.chunks[0]} (chars ${seg.start}–${seg.end})`;
    return `<span class="${cls}" tabindex="0" title="${escapeHtml(title)}" aria-label="${escapeHtml(title)}">${escapeHtml(seg.text)}</span>`;
  }).join("");

  // Chunk list
  els.chunkTable.hidden = false;
  els.chunkEmpty.hidden = true;
  els.chunkBody.innerHTML = state.chunks.map((c) => `<tr>
    <td>#${c.index}</td><td>${c.start}–${c.end}</td><td>${c.length}</td>
    <td>≈${c.tokenEstimate}</td>
    <td class="chunk-preview">${escapeHtml(c.text.trim().slice(0, 140))}${c.text.trim().length > 140 ? "…" : ""}</td>
  </tr>`).join("");

  renderQA(state.chunks, qa);
}

function renderQA(chunks, qaPairs) {
  const hasQA = qaPairs.length > 0;
  els.qaTable.hidden = !hasQA;
  els.qaEmpty.hidden = hasQA;
  if (!hasQA) {
    els.qaSummary.textContent = "";
    els.qaBody.innerHTML = "";
    return;
  }
  const result = evaluateQA(chunks, qaPairs, state.topK);
  els.qaSummary.textContent = chunks.length
    ? `Hit-rate@${state.topK}: ${result.hits}/${result.total} (${Math.round(result.hitRate * 100)}%) · avg top-1 BM25 score ${result.avgTop1Score}. A hit means every expected keyword is in the top-${state.topK} chunks.`
    : "No chunks to retrieve from yet.";
  els.qaBody.innerHTML = result.perQuestion.map((q) => `<tr>
    <td><span class="pill ${q.hit ? "pill-hit" : "pill-miss"}">${q.hit ? "hit" : "miss"}</span></td>
    <td><button type="button" class="question-link" data-question="${escapeHtml(q.question)}">${escapeHtml(q.question)}</button></td>
    <td>${q.keywords.map((k) =>
      q.missingKeywords.includes(k)
        ? `<span class="pill pill-miss" title="Not in top-${state.topK}">${escapeHtml(k)}</span>`
        : escapeHtml(k)).join(", ")}</td>
    <td>${q.topScore}</td>
  </tr>`).join("");
  els.qaBody.querySelectorAll(".question-link").forEach((btn) =>
    btn.addEventListener("click", () => {
      els.query.value = btn.dataset.question;
      runQuery();
      els.query.focus();
    }));
}

// ---------- Retrieval ----------
function highlightTerms(text, terms) {
  let html = escapeHtml(text);
  for (const term of terms) {
    const re = new RegExp(`(${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    html = html.replace(re, "<mark>$1</mark>");
  }
  return html;
}

function runQuery() {
  const query = els.query.value.trim();
  els.queryError.hidden = true;
  if (!query) {
    els.queryError.textContent = "Type a query first — or click a labelled question below.";
    els.queryError.hidden = false;
    return;
  }
  if (!state.chunks.length) {
    els.queryError.textContent = "There are no chunks to search. Add document text and a valid configuration first.";
    els.queryError.hidden = false;
    return;
  }
  const results = searchBM25(buildIndex(state.chunks), query, state.topK);
  if (!results.length) {
    els.queryResults.innerHTML = `<p class="empty-state">No chunk matched any query term. BM25 is lexical — try words that actually appear in the document (that gap is exactly what embeddings would paper over).</p>`;
    return;
  }
  els.queryResults.innerHTML = results.map((r, i) => `<article class="result-card">
    <div class="result-head">
      <strong>#${i + 1} · Chunk #${r.chunk.index}</strong>
      <span class="result-score">BM25 ${r.score}</span>
    </div>
    <p class="muted small">chars ${r.chunk.start}–${r.chunk.end} · ${r.chunk.length} chars · ≈${r.chunk.tokenEstimate} tokens (est.) · matched: ${r.matchedTerms.map(escapeHtml).join(", ")}</p>
    <p class="result-text">${highlightTerms(r.chunk.text.trim(), r.matchedTerms)}</p>
  </article>`).join("");
}

els.queryForm.addEventListener("submit", (e) => {
  e.preventDefault();
  runQuery();
});

// ---------- Compare ----------
function runCompare() {
  const configA = readCompareConfig("a");
  const configB = readCompareConfig("b");
  const errors = [
    ...validateConfig(configA).map((e) => `Config A: ${e}`),
    ...validateConfig(configB).map((e) => `Config B: ${e}`),
  ];
  if (!state.text.trim()) errors.push("The document is empty — nothing to compare on.");
  els.compareError.hidden = !errors.length;
  els.compareError.textContent = errors.join(" ");
  if (errors.length) return;

  const qa = state.docId ? qaForDoc(state.docId) : [];
  const comparison = compareConfigs(state.text, configA, configB, qa, state.topK);
  state.lastComparison = comparison;
  els.exportCompareMd.disabled = false;
  els.exportCompareJson.disabled = false;

  const winnerPill = (w) =>
    w === "tie" ? `<span class="pill pill-tie">tie</span>`
                : `<span class="pill pill-winner">${w} wins</span>`;
  els.compareResults.innerHTML = `
    <p class="wins-line">Metric wins: A ${comparison.wins.A} · B ${comparison.wins.B} of ${comparison.rows.length}
      <span class="muted small">(hit-rate@${state.topK} is the quality signal; the rest are cost/shape)</span></p>
    <p class="muted small"><strong>A:</strong> ${escapeHtml(describeConfig(configA))}<br>
    <strong>B:</strong> ${escapeHtml(describeConfig(configB))}${qa.length ? "" : "<br>No labelled QA for pasted text, so hit-rate is n/a."}</p>
    <div class="table-scroll"><table class="data-table">
      <caption class="visually-hidden">Comparison metrics for configurations A and B</caption>
      <thead><tr><th scope="col">Metric</th><th scope="col">A</th><th scope="col">B</th>
      <th scope="col">Delta (B − A)</th><th scope="col">Winner</th></tr></thead>
      <tbody>${comparison.rows.map((r) => `<tr>
        <td>${escapeHtml(r.label)} <span class="muted small">(${r.higherBetter ? "higher" : "lower"} is better)</span></td>
        <td>${formatValue(r.a, r.format)}</td><td>${formatValue(r.b, r.format)}</td>
        <td>${r.delta === null ? "n/a" : formatValue(r.delta, r.format)}</td>
        <td>${winnerPill(r.winner)}</td></tr>`).join("")}
      </tbody></table></div>`;
}

els.runCompare.addEventListener("click", runCompare);
els.exportCompareMd.addEventListener("click", () => {
  if (state.lastComparison)
    download("chunklab-comparison.md", generateComparisonMarkdown(state.lastComparison, state.docTitle), "text/markdown");
});
els.exportCompareJson.addEventListener("click", () => {
  if (state.lastComparison)
    download("chunklab-comparison.json", generateComparisonJSON(state.lastComparison, state.docTitle), "application/json");
});
els.exportChunks.addEventListener("click", () => {
  if (!state.text.trim() || validateConfig(state.config).length) {
    els.configError.textContent = "Nothing to export — add document text and a valid configuration first.";
    els.configError.hidden = false;
    return;
  }
  download("chunklab-chunks.json", generateChunksJSON(state.text, state.config, state.docTitle), "application/json");
});

// ---------- Events ----------
function syncControlsFromConfig() {
  els.strategy.value = state.config.strategy;
  els.size.value = state.config.size;
  els.overlap.value = state.config.overlap;
}

function markPreset(key) {
  els.presetRow.querySelectorAll(".preset-btn").forEach((btn) =>
    btn.setAttribute("aria-pressed", String(btn.dataset.preset === key)));
}

els.presetRow.addEventListener("click", (e) => {
  const btn = e.target.closest(".preset-btn");
  if (!btn) return;
  const preset = PRESETS[btn.dataset.preset];
  state.config = { ...preset.config };
  els.presetDescription.textContent = preset.description;
  markPreset(btn.dataset.preset);
  syncControlsFromConfig();
  render();
});

els.strategy.addEventListener("change", () => {
  state.config.strategy = els.strategy.value;
  markPreset(null);
  render();
});
els.size.addEventListener("input", () => {
  state.config.size = Number(els.size.value);
  markPreset(null);
  render();
});
els.overlap.addEventListener("input", () => {
  state.config.overlap = Number(els.overlap.value);
  markPreset(null);
  render();
});
els.topK.addEventListener("input", () => {
  state.topK = Number(els.topK.value);
  render();
});

function loadBundledDoc(docId) {
  const doc = SAMPLE_DOCS.find((d) => d.id === docId) ?? SAMPLE_DOCS[0];
  state.docId = doc.id;
  state.docTitle = doc.title;
  state.text = doc.text;
  els.docSelect.value = doc.id;
  els.docText.value = doc.text;
  state.lastComparison = null;
  els.exportCompareMd.disabled = true;
  els.exportCompareJson.disabled = true;
  render();
}

els.docSelect.addEventListener("change", () => loadBundledDoc(els.docSelect.value));
els.restoreDoc.addEventListener("click", () => loadBundledDoc(els.docSelect.value));
els.clearDoc.addEventListener("click", () => {
  state.docId = null;
  state.docTitle = "Pasted text";
  state.text = "";
  els.docText.value = "";
  render();
  els.docText.focus();
});
els.docText.addEventListener("input", () => {
  const bundled = SAMPLE_DOCS.find((d) => d.id === state.docId);
  if (!bundled || els.docText.value !== bundled.text) {
    state.docId = null;
    state.docTitle = "Pasted text";
  }
  state.text = els.docText.value;
  render();
});

// ---------- Init ----------
els.docText.value = state.text;
els.topK.value = state.topK;
syncControlsFromConfig();
markPreset("balanced");
els.presetDescription.textContent = PRESETS.balanced.description;
render();
runCompare();
