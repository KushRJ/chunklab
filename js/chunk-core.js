// ChunkLab core — pure logic, no DOM. Importable from the browser app and
// from Node tests (`node --test`).
//
// Honest labelling: retrieval here is BM25 (lexical, term-frequency based).
// There are no embeddings and no LLM anywhere in this file or this app.
// Token counts are a rough estimate (chars / 4), labelled as such in the UI.
//
// Every chunk carries [start, end) character offsets into the original
// text. That one decision makes coverage, overlap regions, redundancy and
// the visual chunk map exact instead of approximate.

export const STRATEGIES = ["fixed", "sentence", "paragraph", "sliding-window"];

export const STRATEGY_LABELS = {
  fixed: "Fixed-size (characters)",
  sentence: "Sentence-aware",
  paragraph: "Paragraph",
  "sliding-window": "Sliding window (word-aligned)",
};

export const PRESETS = {
  tiny: {
    label: "Tiny chunks",
    description:
      "120-char fixed slices, no overlap. Failure mode: answers are shredded across chunks, so no single chunk contains the full fact and BM25 matches fragments.",
    config: { strategy: "fixed", size: 120, overlap: 0 },
  },
  balanced: {
    label: "Balanced",
    description:
      "600-char sentence-aware chunks with 100 chars of overlap. Sentences stay intact and boundary facts survive in two chunks — usually the sweet spot.",
    config: { strategy: "sentence", size: 600, overlap: 100 },
  },
  huge: {
    label: "Huge chunks",
    description:
      "2,400-char paragraph chunks, no overlap. Failure mode: each retrieved chunk drags in whole sections of irrelevant text, diluting BM25 scores and wasting context window.",
    config: { strategy: "paragraph", size: 2400, overlap: 0 },
  },
  "overlap-heavy": {
    label: "Overlap-heavy",
    description:
      "500-char sliding windows with 300 chars of overlap. Failure mode: redundancy explodes — most of the index is duplicated text you pay to embed and store.",
    config: { strategy: "sliding-window", size: 500, overlap: 300 },
  },
};

export const DEFAULT_CONFIG = { ...PRESETS.balanced.config };

// ---------- Validation ----------
export function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== "object") return ["Config is missing."];
  if (!STRATEGIES.includes(config.strategy))
    errors.push(`Strategy must be one of: ${STRATEGIES.join(", ")}.`);
  if (!Number.isInteger(config.size) || config.size < 10 || config.size > 10000)
    errors.push("Chunk size must be a whole number of characters between 10 and 10,000.");
  if (!Number.isInteger(config.overlap) || config.overlap < 0)
    errors.push("Overlap must be a whole number of characters, 0 or more.");
  else if (Number.isInteger(config.size) && config.overlap >= config.size)
    errors.push("Overlap must be smaller than the chunk size (otherwise the window never advances).");
  return errors;
}

export function estimateTokens(chars) {
  // Rough rule of thumb for English text. Always labelled an estimate.
  return Math.ceil(Math.max(0, chars) / 4);
}

function makeChunk(text, index, start, end) {
  return {
    index,
    start,
    end,
    text: text.slice(start, end),
    length: end - start,
    tokenEstimate: estimateTokens(end - start),
  };
}

// ---------- Unit spans (they tile the text: union is [0, text.length)) ----------

// Sentence spans. A boundary is sentence-ending punctuation followed by
// whitespace/end (decimals like 2.5 or $49.00 do not split), or a line
// break after a non-empty line (so headings become their own unit).
// Trailing whitespace attaches to the sentence before it.
export function sentenceSpans(text) {
  const s = String(text ?? "");
  const spans = [];
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "." || ch === "!" || ch === "?") {
      const prev = s[i - 1] ?? "";
      const next = s[i + 1] ?? "";
      const isDecimal = /\d/.test(prev) && /\d/.test(next);
      if (!isDecimal && (next === "" || /[\s"')\]]/.test(next))) {
        let end = i + 1;
        while (end < s.length && /["')\]]/.test(s[end])) end++;
        while (end < s.length && /\s/.test(s[end])) end++;
        spans.push({ start, end });
        start = end;
        i = end - 1;
      }
    } else if (ch === "\n" && s.slice(start, i).trim()) {
      spans.push({ start, end: i + 1 });
      start = i + 1;
    }
  }
  if (start < s.length) {
    if (s.slice(start).trim() || !spans.length) spans.push({ start, end: s.length });
    else spans[spans.length - 1].end = s.length; // trailing whitespace
  }
  return spans.filter((sp) => sp.end > sp.start);
}

// Paragraph spans: split on blank lines, separator attached to the
// paragraph before it, so the spans tile the text.
export function paragraphSpans(text) {
  const s = String(text ?? "");
  const spans = [];
  const re = /\n[ \t]*\n/g;
  let start = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    const end = m.index + m[0].length;
    spans.push({ start, end });
    start = end;
  }
  if (start < s.length) {
    if (s.slice(start).trim() || !spans.length) spans.push({ start, end: s.length });
    else if (spans.length) spans[spans.length - 1].end = s.length;
  }
  return spans.filter((sp) => sp.end > sp.start);
}

// Hard-split one span into size/overlap slices (used for a single unit
// that is bigger than the chunk size on its own).
function hardSplit(text, span, size, overlap, chunks) {
  const step = size - overlap;
  for (let start = span.start; start < span.end; start += step) {
    const end = Math.min(span.end, start + size);
    chunks.push(makeChunk(text, chunks.length, start, end));
    if (end === span.end) break;
  }
}

// Advance `pos` to the next word start, staying before `limit`.
function snapToWordStart(text, pos, limit) {
  let p = pos;
  while (p < limit && !/\s/.test(text[p - 1] ?? " ")) p++;
  return p < limit ? p : pos;
}

// Greedily pack tiling units into chunks of at most `size` chars.
// Overlap: trailing whole units totalling at most `overlap` chars are
// repeated at the start of the next chunk when they fit alongside the
// next new unit; otherwise the next chunk starts with a word-snapped
// character tail of the previous chunk (so overlap is honoured even
// when the last sentence/paragraph is longer than the overlap).
// A single unit bigger than `size` is hard-split.
function packUnits(text, units, size, overlap, chunks) {
  let i = 0;
  let prefixStart = null; // overlap tail start before units[i], if any
  while (i < units.length) {
    const unit = units[i];
    if (unit.end - unit.start > size && prefixStart === null) {
      hardSplit(text, unit, size, overlap, chunks);
      i += 1;
      if (overlap > 0 && i < units.length)
        prefixStart = snapToWordStart(text, unit.end - overlap, unit.end);
      continue;
    }
    let chunkStart = prefixStart ?? unit.start;
    if (unit.end - chunkStart > size) chunkStart = unit.start; // drop prefix
    let j = i;
    while (j < units.length && units[j].end - chunkStart <= size) j++;
    // j is the first unit that does not fit; chunk covers units[i..j)
    const chunkEnd = units[j - 1].end;
    chunks.push(makeChunk(text, chunks.length, chunkStart, chunkEnd));
    prefixStart = null;
    if (j >= units.length) break;
    if (overlap === 0) {
      i = j;
      continue;
    }
    // Prefer repeating whole trailing units.
    let k = j;
    while (k - 1 > i && chunkEnd - units[k - 1].start <= overlap) k--;
    while (k < j && units[j].end - units[k].start > size) k++;
    if (k < j) {
      i = k;
      continue;
    }
    // Fall back to a character tail of the chunk just emitted.
    let tail = snapToWordStart(text, chunkEnd - overlap, chunkEnd);
    if (units[j].end - tail > size) tail = units[j].end - size;
    if (tail > chunkStart && tail < chunkEnd) prefixStart = tail;
    i = j;
  }
}

// ---------- Chunking strategies ----------
export function chunkText(text, config) {
  const errors = validateConfig(config);
  if (errors.length) throw new RangeError(errors.join(" "));
  const s = String(text ?? "");
  if (!s.trim()) return [];
  const { strategy, size, overlap } = config;
  const chunks = [];

  if (strategy === "fixed") {
    // Exact character slices — happily cuts mid-word and mid-sentence.
    hardSplit(s, { start: 0, end: s.length }, size, overlap, chunks);
  } else if (strategy === "sliding-window") {
    // Like fixed, but the window end snaps back to a word boundary and
    // the next window starts at a word boundary inside the overlap, so
    // chunks never start or end mid-word (unless a single word is
    // longer than the window).
    let start = 0;
    while (start < s.length) {
      const rawEnd = Math.min(s.length, start + size);
      let end = rawEnd;
      if (rawEnd < s.length) {
        const snap = Math.max(
          s.lastIndexOf(" ", rawEnd - 1),
          s.lastIndexOf("\n", rawEnd - 1),
          s.lastIndexOf("\t", rawEnd - 1)
        );
        if (snap > start + size / 2) end = snap + 1;
      }
      chunks.push(makeChunk(s, chunks.length, start, end));
      if (end === s.length) break;
      if (overlap === 0) {
        start = end;
      } else {
        let next = end - overlap;
        // Advance to the next word start, staying inside this chunk so
        // coverage has no gap and some overlap survives.
        while (next < end && !/\s/.test(s[next - 1] ?? " ")) next++;
        start = next > start && next < end ? next : Math.max(start + 1, end - overlap);
      }
    }
  } else if (strategy === "sentence") {
    packUnits(s, sentenceSpans(s), size, overlap, chunks);
  } else if (strategy === "paragraph") {
    // Flatten: whole paragraphs are units; a paragraph bigger than the
    // chunk size is pre-split into its sentences so packing (and
    // overlap) works uniformly across paragraph boundaries.
    const units = paragraphSpans(s).flatMap((para) =>
      para.end - para.start > size
        ? sentenceSpans(s.slice(para.start, para.end)).map((sp) => ({
            start: sp.start + para.start,
            end: sp.end + para.start,
          }))
        : [para]
    );
    packUnits(s, units, size, overlap, chunks);
  }
  // Re-index defensively (recursion already appends in order).
  chunks.forEach((c, idx) => (c.index = idx));
  return chunks;
}

// ---------- Statistics ----------
export function coveredChars(chunks) {
  if (!chunks.length) return 0;
  const intervals = chunks.map((c) => [c.start, c.end]).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [curStart, curEnd] = intervals[0];
  for (const [start, end] of intervals.slice(1)) {
    if (start > curEnd) {
      total += curEnd - curStart;
      curStart = start;
      curEnd = end;
    } else {
      curEnd = Math.max(curEnd, end);
    }
  }
  return total + (curEnd - curStart);
}

export function chunkStats(text, chunks) {
  const docLength = String(text ?? "").length;
  if (!chunks.length) {
    return {
      chunkCount: 0, docLength, totalChunkChars: 0, avgLength: 0,
      minLength: 0, maxLength: 0, avgTokenEstimate: 0,
      coveredChars: 0, coveragePct: 0, redundancyPct: 0, duplicatedChars: 0,
    };
  }
  const lengths = chunks.map((c) => c.length);
  const total = lengths.reduce((a, b) => a + b, 0);
  const covered = coveredChars(chunks);
  const duplicated = total - covered;
  return {
    chunkCount: chunks.length,
    docLength,
    totalChunkChars: total,
    avgLength: round(total / chunks.length, 1),
    minLength: Math.min(...lengths),
    maxLength: Math.max(...lengths),
    avgTokenEstimate: round(estimateTokens(total / chunks.length), 0),
    coveredChars: covered,
    coveragePct: docLength ? round((covered / docLength) * 100, 2) : 0,
    // Share of the indexed text that is duplicated overlap.
    redundancyPct: total ? round((duplicated / total) * 100, 2) : 0,
    duplicatedChars: duplicated,
  };
}

// Segments for the visual chunk map: split the document at every chunk
// boundary; each segment lists the chunks covering it (>1 = overlap).
export function mapSegments(text, chunks) {
  const s = String(text ?? "");
  if (!s.length || !chunks.length) return [];
  const points = new Set([0, s.length]);
  for (const c of chunks) {
    points.add(c.start);
    points.add(c.end);
  }
  const sorted = [...points].sort((a, b) => a - b);
  const segments = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;
    const covering = chunks
      .filter((c) => c.start <= start && c.end >= end)
      .map((c) => c.index);
    segments.push({ start, end, text: s.slice(start, end), chunks: covering, overlap: covering.length > 1 });
  }
  return segments;
}

// ---------- BM25 retrieval (lexical; no embeddings, no LLM) ----------
const STOPWORDS = new Set(
  "a an the and or of to in on for with is are was were be been do does did how what when where who whom which why can could should would i you he she it we they my your his her its our their me him them us this that these those at by from as if then than so such into about after before between per".split(" ")
);

export function tokenize(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9$%.]+/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^[.%]+|[.%]+$/g, ""))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

export function buildIndex(chunks) {
  const docs = chunks.map((c) => {
    const tokens = tokenize(c.text);
    const tf = new Map();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { chunk: c, tf, length: tokens.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLength = docs.length ? docs.reduce((s, d) => s + d.length, 0) / docs.length : 0;
  const idf = new Map();
  for (const [term, n] of df) idf.set(term, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)));
  return { docs, idf, avgLength, size: docs.length };
}

const K1 = 1.5;
const B = 0.75;

export function searchBM25(index, query, topK = 3) {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !index.size) return [];
  const scored = index.docs.map((d) => {
    let score = 0;
    const matchedTerms = [];
    for (const term of terms) {
      const tf = d.tf.get(term) ?? 0;
      if (!tf) continue;
      matchedTerms.push(term);
      const idf = index.idf.get(term) ?? 0;
      const denom = tf + K1 * (1 - B + B * (d.length / (index.avgLength || 1)));
      score += idf * ((tf * (K1 + 1)) / denom);
    }
    return { chunk: d.chunk, score: round(score, 4), matchedTerms };
  });
  return scored
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.index - b.chunk.index)
    .slice(0, Math.max(1, topK));
}

// ---------- Labelled QA evaluation ----------
// A question is a "hit" when every expected keyword phrase appears
// somewhere in the top-k retrieved chunks (case-insensitive substring).
export function evaluateQA(chunks, qaPairs, topK = 3) {
  const index = buildIndex(chunks);
  const perQuestion = (qaPairs ?? []).map((qa) => {
    const results = searchBM25(index, qa.question, topK);
    const haystack = results.map((r) => r.chunk.text).join("\n").toLowerCase();
    const keywords = qa.keywords ?? [];
    const matchedKeywords = keywords.filter((k) => haystack.includes(k.toLowerCase()));
    const missingKeywords = keywords.filter((k) => !haystack.includes(k.toLowerCase()));
    return {
      id: qa.id,
      question: qa.question,
      keywords,
      hit: keywords.length > 0 && missingKeywords.length === 0,
      matchedKeywords,
      missingKeywords,
      topScore: results.length ? results[0].score : 0,
      topChunkIndex: results.length ? results[0].chunk.index : null,
      retrievedChunkIndexes: results.map((r) => r.chunk.index),
    };
  });
  const hits = perQuestion.filter((q) => q.hit).length;
  return {
    total: perQuestion.length,
    hits,
    hitRate: perQuestion.length ? round(hits / perQuestion.length, 4) : null,
    avgTop1Score: perQuestion.length
      ? round(perQuestion.reduce((s, q) => s + q.topScore, 0) / perQuestion.length, 4)
      : 0,
    topK,
    perQuestion,
  };
}

// ---------- Two-configuration comparison ----------
export const COMPARISON_METRICS = [
  { key: "chunkCount", label: "Chunk count", higherBetter: false, format: "int" },
  { key: "avgLength", label: "Avg chunk length (chars)", higherBetter: false, format: "num" },
  { key: "redundancyPct", label: "Redundancy from overlap", higherBetter: false, format: "pct" },
  { key: "coveragePct", label: "Document coverage", higherBetter: true, format: "pct" },
  { key: "hitRate", label: "QA hit-rate@k", higherBetter: true, format: "rate" },
  { key: "avgTop1Score", label: "Avg top-1 BM25 score", higherBetter: true, format: "num" },
];

export function summariseConfig(text, config, qaPairs, topK = 3) {
  const chunks = chunkText(text, config);
  const stats = chunkStats(text, chunks);
  const qa = evaluateQA(chunks, qaPairs, topK);
  return { config: { ...config }, chunks, stats, qa };
}

export function compareConfigs(text, configA, configB, qaPairs, topK = 3) {
  const a = summariseConfig(text, configA, qaPairs, topK);
  const b = summariseConfig(text, configB, qaPairs, topK);
  const value = (side, key) =>
    key === "hitRate" || key === "avgTop1Score" ? side.qa[key] : side.stats[key];
  const rows = COMPARISON_METRICS.map((m) => {
    const av = value(a, m.key);
    const bv = value(b, m.key);
    let winner = "tie";
    if (av !== null && bv !== null && av !== bv)
      winner = (m.higherBetter ? av > bv : av < bv) ? "A" : "B";
    return {
      ...m, a: av, b: bv,
      delta: av === null || bv === null ? null : round(bv - av, 4),
      winner,
    };
  });
  const wins = { A: rows.filter((r) => r.winner === "A").length, B: rows.filter((r) => r.winner === "B").length };
  return { a, b, rows, wins, topK };
}

export function describeConfig(config) {
  return `${STRATEGY_LABELS[config.strategy] ?? config.strategy}, size ${config.size} chars, overlap ${config.overlap} chars`;
}

export function formatValue(value, format) {
  if (value === null || value === undefined) return "n/a";
  if (format === "pct") return `${Number(value).toFixed(1)}%`;
  if (format === "rate") return `${(value * 100).toFixed(1)}%`;
  if (format === "int") return String(Math.round(value));
  return Number(value).toFixed(2).replace(/\.?0+$/, "");
}

// ---------- Export ----------
export function generateComparisonMarkdown(comparison, docTitle) {
  const { a, b, rows, wins, topK } = comparison;
  const lines = [
    `# ChunkLab comparison — ${docTitle}`,
    "",
    "> Retrieval is BM25 (lexical). No embeddings, no LLM. Token counts elsewhere are chars/4 estimates.",
    "> Note: raw BM25 scores are not strictly comparable across different chunkings (document lengths change); hit-rate@k is the fairer quality signal.",
    "",
    `- **Config A:** ${describeConfig(a.config)}`,
    `- **Config B:** ${describeConfig(b.config)}`,
    `- **QA set:** ${a.qa.total} labelled questions, hit = all expected keywords in top-${topK} chunks`,
    `- **Metric wins:** A ${wins.A} · B ${wins.B} (of ${rows.length})`,
    "",
    "| Metric | A | B | Delta (B − A) | Winner |",
    "|---|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.label} | ${formatValue(r.a, r.format)} | ${formatValue(r.b, r.format)} | ${r.delta === null ? "n/a" : formatValue(r.delta, r.format)} | ${r.winner === "tie" ? "tie" : r.winner} |`
    ),
    "",
    "## Per-question QA",
    "",
    "| ID | Question | A hit | B hit |",
    "|---|---|---|---|",
    ...a.qa.perQuestion.map((q, i) => {
      const qb = b.qa.perQuestion[i];
      return `| ${q.id} | ${q.question.replace(/\|/g, "\\|")} | ${q.hit ? "hit" : "miss"} | ${qb?.hit ? "hit" : "miss"} |`;
    }),
    "",
  ];
  return lines.join("\n");
}

export function generateComparisonJSON(comparison, docTitle) {
  const side = (s) => ({
    config: s.config,
    stats: s.stats,
    qa: {
      total: s.qa.total, hits: s.qa.hits, hitRate: s.qa.hitRate,
      avgTop1Score: s.qa.avgTop1Score, topK: s.qa.topK,
      perQuestion: s.qa.perQuestion,
    },
  });
  return JSON.stringify(
    {
      tool: "ChunkLab",
      document: docTitle,
      note: "BM25 lexical retrieval; no embeddings, no LLM. Token estimates are chars/4.",
      a: side(comparison.a),
      b: side(comparison.b),
      rows: comparison.rows,
      wins: comparison.wins,
    },
    null,
    2
  );
}

export function generateChunksJSON(text, config, docTitle) {
  const chunks = chunkText(text, config);
  return JSON.stringify(
    {
      tool: "ChunkLab",
      document: docTitle,
      note: "BM25-ready chunks with character offsets. Token estimates are chars/4.",
      config,
      stats: chunkStats(text, chunks),
      chunks: chunks.map((c) => ({
        index: c.index, start: c.start, end: c.end,
        length: c.length, tokenEstimate: c.tokenEstimate, text: c.text,
      })),
    },
    null,
    2
  );
}

export function round(n, places = 4) {
  const f = 10 ** places;
  return Math.round(n * f) / f;
}
