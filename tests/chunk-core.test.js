import test from "node:test";
import assert from "node:assert/strict";
import {
  STRATEGIES, PRESETS, validateConfig, estimateTokens, sentenceSpans,
  paragraphSpans, chunkText, chunkStats, coveredChars, mapSegments,
  buildIndex, searchBM25, evaluateQA, compareConfigs,
  generateComparisonMarkdown, generateComparisonJSON, generateChunksJSON,
} from "../js/chunk-core.js";
import { SAMPLE_DOCS, QA_PAIRS, qaForDoc } from "../js/sample-data.js";

const DOC = SAMPLE_DOCS[0];
const QA = qaForDoc(DOC.id);

// A fixture with many short sentences and paragraphs.
const FIXTURE = [
  "Alpha bravo charlie delta echo. Foxtrot golf hotel india juliet.",
  "Kilo lima mike november oscar. Papa quebec romeo sierra tango.",
  "Uniform victor whiskey xray yankee. Zulu alpha bravo charlie delta.",
  "Echo foxtrot golf hotel india. Juliet kilo lima mike november.",
].join("\n\n");

function assertFullCoverage(text, chunks) {
  assert.equal(coveredChars(chunks), text.length, "union of chunks covers the whole text");
  assert.equal(chunkStats(text, chunks).coveragePct, 100);
  for (const c of chunks) assert.equal(c.text, text.slice(c.start, c.end));
}

test("validateConfig accepts presets and rejects bad configs", () => {
  for (const preset of Object.values(PRESETS))
    assert.deepEqual(validateConfig(preset.config), []);
  assert.ok(validateConfig({ strategy: "nope", size: 100, overlap: 0 }).length);
  assert.ok(validateConfig({ strategy: "fixed", size: 5, overlap: 0 }).length);
  assert.ok(validateConfig({ strategy: "fixed", size: 100, overlap: 100 }).length);
  assert.ok(validateConfig({ strategy: "fixed", size: 100, overlap: -1 }).length);
  assert.ok(validateConfig(null).length);
  assert.throws(() => chunkText("hello world", { strategy: "fixed", size: 100, overlap: 100 }), RangeError);
});

test("estimateTokens is chars/4, rounded up", () => {
  assert.equal(estimateTokens(0), 0);
  assert.equal(estimateTokens(4), 1);
  assert.equal(estimateTokens(5), 2);
  assert.equal(estimateTokens(400), 100);
});

test("empty and whitespace text produce no chunks and zeroed stats", () => {
  assert.deepEqual(chunkText("", { strategy: "fixed", size: 100, overlap: 0 }), []);
  assert.deepEqual(chunkText("   \n\n ", { strategy: "sentence", size: 100, overlap: 0 }), []);
  const stats = chunkStats("", []);
  assert.equal(stats.chunkCount, 0);
  assert.equal(stats.coveragePct, 0);
  assert.equal(stats.redundancyPct, 0);
});

test("sentenceSpans tile the text and respect decimals", () => {
  const text = "The limit is $49.00 per parcel. Weight is 2.5 kg! Really? Yes.";
  const spans = sentenceSpans(text);
  assert.equal(spans.map((s) => text.slice(s.start, s.end)).join(""), text);
  assert.equal(spans.length, 4);
  assert.ok(text.slice(spans[0].start, spans[0].end).includes("$49.00"));
});

test("paragraphSpans tile the text and split on blank lines", () => {
  const spans = paragraphSpans(FIXTURE);
  assert.equal(spans.length, 4);
  assert.equal(spans.map((s) => FIXTURE.slice(s.start, s.end)).join(""), FIXTURE);
});

for (const strategy of STRATEGIES) {
  test(`${strategy}: full coverage and size bound on fixture and bundled doc`, () => {
    for (const text of [FIXTURE, DOC.text]) {
      const chunks = chunkText(text, { strategy, size: 200, overlap: 60 });
      assert.ok(chunks.length > 1);
      assertFullCoverage(text, chunks);
      for (const c of chunks) assert.ok(c.length <= 200, `chunk length ${c.length} <= 200`);
      // Indexes are sequential and starts are non-decreasing.
      chunks.forEach((c, i) => assert.equal(c.index, i));
      for (let i = 1; i < chunks.length; i++)
        assert.ok(chunks[i].start >= chunks[i - 1].start);
    }
  });

  test(`${strategy}: overlap actually overlaps consecutive chunks`, () => {
    const chunks = chunkText(DOC.text, { strategy, size: 400, overlap: 120 });
    const overlappingPairs = chunks.filter(
      (c, i) => i > 0 && c.start < chunks[i - 1].end
    ).length;
    assert.ok(overlappingPairs >= chunks.length - 2,
      `${overlappingPairs} of ${chunks.length - 1} boundaries overlap`);
    assert.ok(chunkStats(DOC.text, chunks).redundancyPct > 0);
  });

  test(`${strategy}: zero overlap means zero redundancy`, () => {
    const chunks = chunkText(DOC.text, { strategy, size: 400, overlap: 0 });
    assert.equal(chunkStats(DOC.text, chunks).redundancyPct, 0);
    assertFullCoverage(DOC.text, chunks);
  });
}

test("fixed-size cuts exactly at size and can split mid-word", () => {
  const text = "x".repeat(250);
  const chunks = chunkText(text, { strategy: "fixed", size: 100, overlap: 0 });
  assert.deepEqual(chunks.map((c) => c.length), [100, 100, 50]);
  const overlapped = chunkText(text, { strategy: "fixed", size: 100, overlap: 30 });
  assert.deepEqual(overlapped.map((c) => c.start), [0, 70, 140, 210]);
});

test("sliding-window chunks start and end on word boundaries", () => {
  const chunks = chunkText(DOC.text, { strategy: "sliding-window", size: 300, overlap: 80 });
  for (const c of chunks.slice(1)) {
    assert.ok(/\s/.test(DOC.text[c.start - 1]), `chunk ${c.index} starts at a word boundary`);
  }
  for (const c of chunks.slice(0, -1)) {
    assert.ok(/\s/.test(c.text.at(-1)) || /\s/.test(DOC.text[c.end]),
      `chunk ${c.index} ends at a word boundary`);
  }
});

test("sentence strategy never splits mid-sentence (except oversize)", () => {
  const chunks = chunkText(DOC.text, { strategy: "sentence", size: 300, overlap: 0 });
  for (const c of chunks.slice(0, -1)) {
    assert.ok(/[.!?]["')\]]?\s*$/.test(c.text) || c.text.endsWith("\n"),
      `chunk ends at a sentence/line boundary: ...${c.text.slice(-40)}`);
  }
});

test("sentence strategy hard-splits a single oversize sentence", () => {
  const longSentence = `Start ${"filler ".repeat(80)}end.`;
  const chunks = chunkText(longSentence, { strategy: "sentence", size: 100, overlap: 20 });
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.length <= 100);
  assertFullCoverage(longSentence, chunks);
});

test("paragraph strategy keeps whole paragraphs together when they fit", () => {
  const chunks = chunkText(FIXTURE, { strategy: "paragraph", size: 10000, overlap: 0 });
  assert.equal(chunks.length, 1);
  const two = chunkText(FIXTURE, { strategy: "paragraph", size: 150, overlap: 0 });
  assert.ok(two.length >= 2);
  assertFullCoverage(FIXTURE, two);
});

test("paragraph strategy subdivides an oversize paragraph by sentences", () => {
  const bigPara = Array.from({ length: 20 }, (_, i) => `Sentence number ${i} has some words in it.`).join(" ");
  const chunks = chunkText(bigPara, { strategy: "paragraph", size: 200, overlap: 0 });
  assert.ok(chunks.length > 1);
  for (const c of chunks) {
    assert.ok(c.length <= 200);
    assert.ok(/[.!?]\s*$/.test(c.text), "sub-chunks still end at sentence boundaries");
  }
  assertFullCoverage(bigPara, chunks);
});

test("redundancy calculation matches a hand-computed example", () => {
  // 100 chars, size 60, overlap 20 -> chunks [0,60) and [40,100):
  // total 120, covered 100, duplicated 20 -> 20/120 = 16.67%.
  const text = "y".repeat(100);
  const chunks = chunkText(text, { strategy: "fixed", size: 60, overlap: 20 });
  const stats = chunkStats(text, chunks);
  assert.equal(stats.chunkCount, 2);
  assert.equal(stats.totalChunkChars, 120);
  assert.equal(stats.duplicatedChars, 20);
  assert.equal(stats.redundancyPct, 16.67);
  assert.equal(stats.coveragePct, 100);
  assert.equal(stats.avgLength, 60);
  assert.equal(stats.minLength, 60);
  assert.equal(stats.maxLength, 60);
});

test("mapSegments reconstruct the document and flag overlap regions", () => {
  const chunks = chunkText(FIXTURE, { strategy: "fixed", size: 120, overlap: 40 });
  const segments = mapSegments(FIXTURE, chunks);
  assert.equal(segments.map((s) => s.text).join(""), FIXTURE);
  assert.ok(segments.some((s) => s.overlap && s.chunks.length === 2));
  assert.ok(segments.some((s) => !s.overlap && s.chunks.length === 1));
  assert.deepEqual(mapSegments("", []), []);
});

test("BM25 ranks the chunk containing rare query terms first", () => {
  const chunks = chunkText(DOC.text, PRESETS.balanced.config);
  const index = buildIndex(chunks);
  const results = searchBM25(index, "chill chamber temperature quarantined", 3);
  assert.ok(results.length >= 1);
  assert.ok(results[0].chunk.text.toLowerCase().includes("chill chamber"));
  assert.ok(results[0].score > 0);
  assert.ok(results[0].matchedTerms.includes("chill"));
  for (let i = 1; i < results.length; i++)
    assert.ok(results[i - 1].score >= results[i].score, "scores descending");
});

test("BM25 returns nothing for empty or unmatched queries", () => {
  const chunks = chunkText(DOC.text, PRESETS.balanced.config);
  const index = buildIndex(chunks);
  assert.deepEqual(searchBM25(index, "", 3), []);
  assert.deepEqual(searchBM25(index, "zebra xylophone quantum", 3), []);
  assert.deepEqual(searchBM25(buildIndex([]), "chill", 3), []);
});

test("evaluateQA: balanced preset hits every labelled question on the long doc", () => {
  const chunks = chunkText(DOC.text, PRESETS.balanced.config);
  const result = evaluateQA(chunks, QA, 3);
  assert.equal(result.total, QA.length);
  assert.equal(result.hits, QA.length);
  assert.equal(result.hitRate, 1);
  assert.ok(result.avgTop1Score > 0);
});

test("evaluateQA: tiny chunks miss at least one question (failure mode is real)", () => {
  const chunks = chunkText(DOC.text, PRESETS.tiny.config);
  const result = evaluateQA(chunks, QA, 3);
  assert.ok(result.hits < result.total, `tiny hit ${result.hits}/${result.total}`);
  const miss = result.perQuestion.find((q) => !q.hit);
  assert.ok(miss.missingKeywords.length > 0);
});

test("evaluateQA: every bundled doc is fully hit by the balanced preset", () => {
  for (const doc of SAMPLE_DOCS) {
    const chunks = chunkText(doc.text, PRESETS.balanced.config);
    const result = evaluateQA(chunks, qaForDoc(doc.id), 3);
    assert.equal(result.hitRate, 1, `${doc.id} hit-rate`);
  }
  assert.equal(QA_PAIRS.length, 12);
});

test("evaluateQA with no QA pairs reports null hit-rate", () => {
  const result = evaluateQA(chunkText(DOC.text, PRESETS.balanced.config), [], 3);
  assert.equal(result.total, 0);
  assert.equal(result.hitRate, null);
});

test("compareConfigs declares per-metric winners and deltas", () => {
  const cmp = compareConfigs(DOC.text, PRESETS.tiny.config, PRESETS.balanced.config, QA, 3);
  const byKey = Object.fromEntries(cmp.rows.map((r) => [r.key, r]));
  assert.equal(byKey.hitRate.winner, "B", "balanced wins hit-rate over tiny");
  assert.ok(byKey.hitRate.delta > 0);
  assert.equal(byKey.chunkCount.winner, "B", "balanced has far fewer chunks");
  assert.equal(byKey.coveragePct.winner, "tie");
  assert.equal(byKey.redundancyPct.winner, "A", "tiny has no overlap, so no redundancy");
  for (const row of cmp.rows)
    assert.ok(Math.abs(row.delta - (row.b - row.a)) < 0.001);
  assert.equal(cmp.wins.A + cmp.wins.B + cmp.rows.filter((r) => r.winner === "tie").length, cmp.rows.length);
});

test("compareConfigs: overlap-heavy redundancy dwarfs balanced", () => {
  const cmp = compareConfigs(DOC.text, PRESETS.balanced.config, PRESETS["overlap-heavy"].config, QA, 3);
  const redundancy = cmp.rows.find((r) => r.key === "redundancyPct");
  assert.ok(redundancy.b > 40, `overlap-heavy redundancy ${redundancy.b}%`);
  assert.equal(redundancy.winner, "A");
});

test("exports contain configs, winners and honest labelling", () => {
  const cmp = compareConfigs(DOC.text, PRESETS.tiny.config, PRESETS.balanced.config, QA, 3);
  const md = generateComparisonMarkdown(cmp, DOC.title);
  assert.ok(md.includes("# ChunkLab comparison"));
  assert.ok(md.includes("BM25"));
  assert.ok(md.includes("no LLM"));
  assert.ok(md.includes("QA hit-rate@k"));
  const json = JSON.parse(generateComparisonJSON(cmp, DOC.title));
  assert.equal(json.tool, "ChunkLab");
  assert.equal(json.a.config.strategy, "fixed");
  assert.equal(json.rows.length, cmp.rows.length);
  const chunksJson = JSON.parse(generateChunksJSON(DOC.text, PRESETS.balanced.config, DOC.title));
  assert.equal(chunksJson.chunks.length, chunksJson.stats.chunkCount);
  assert.equal(chunksJson.chunks[0].start, 0);
  assert.ok(chunksJson.note.includes("chars/4"));
});

test("chunking a document shorter than the chunk size yields one chunk", () => {
  for (const strategy of STRATEGIES) {
    const chunks = chunkText("One short sentence.", { strategy, size: 500, overlap: 50 });
    assert.equal(chunks.length, 1, strategy);
    assert.equal(chunks[0].text, "One short sentence.");
  }
});
