# ChunkLab — a RAG chunking visualiser that runs entirely in your browser

A zero-cost, static **chunking visualiser and retrieval test bench for
retrieval-augmented generation (RAG)** by [Kush Jain](https://kushrj.github.io)
(Data Scientist — production GenAI: RAG SOP Q&A, LLM ticket triage,
e-commerce chatbot).

Pick a chunking strategy, size and overlap; see exactly where the boundaries
fall on a visual chunk map; test whether BM25 retrieval can still find the
answers to labelled questions; then compare two configurations head-to-head
and export the result.

> **Honest labelling:** retrieval here is **BM25** (lexical term matching).
> There are **no embeddings and no LLM** anywhere in this app, and no API
> keys. Token counts are a rough **chars/4 estimate**, labelled as such
> wherever they appear. The bundled documents and QA pairs are fictional.
> The production upgrade path is documented below.

**Live demo:** deployed via GitHub Pages from this repository —
[github.com/KushRJ/chunklab](https://github.com/KushRJ/chunklab)

## Problem

Chunking is the quiet decision that makes or breaks a RAG system, and it is
usually made by copying a default (`chunk_size=1000, overlap=200`) from a
tutorial. Too small and the answer is shredded across chunks — no single
retrieved chunk contains the full fact. Too large and every retrieval drags
in whole sections of irrelevant text, diluting relevance scores and wasting
context window (and money). Too much overlap and most of your vector index
is duplicated text you pay to embed and store. Teams rarely *see* any of
this, because chunking happens in an ingestion script and its effects only
surface later as vague "the chatbot gave a bad answer" reports.

ChunkLab makes the trade-off visible and measurable in one screen: the
boundaries on the actual document, the redundancy you are paying for, and a
labelled hit-rate that moves as you turn the knobs.

## Features

- **Three bundled fictional documents**, embedded as a JS module (no fetch,
  works from `file://`, nothing uploaded): a long multi-section warehouse /
  cold-chain / claims SOP (~5,700 chars, 7 sections), an IT access policy
  and a clinic appointments/billing policy. Or **paste your own text** —
  it is processed locally and never leaves the tab.
- **Four real chunking strategies:**
  - *Fixed-size (characters)* — exact slices; happily cuts mid-word.
  - *Sentence-aware* — packs whole sentences up to the size limit; a single
    sentence longer than the limit is hard-split. Decimals (`$49.00`,
    `2.5 kg`) do not cause false splits; headings become their own unit.
  - *Paragraph* — packs whole paragraphs; an oversize paragraph falls back
    to its sentences, then to hard splits.
  - *Sliding window (word-aligned)* — fixed windows whose boundaries snap
    to word boundaries.
  - **Overlap** is honoured in every strategy: trailing whole
    sentences/paragraphs are repeated when they fit, otherwise the next
    chunk starts with a word-snapped character tail of the previous chunk,
    so overlap works even when the last unit is longer than the overlap.
- **Visual chunk map:** the document rendered with alternating chunk
  colours, overlap regions hatched in amber, hover/focus showing which
  chunk(s) cover each region — possible because every chunk carries exact
  `[start, end)` character offsets.
- **Exact statistics:** chunk count, avg/min/max length, avg token estimate
  (chars/4), **redundancy %** (share of indexed text that is duplicated
  overlap), **coverage %** (share of the document inside at least one
  chunk) and duplicated character count. Plus a chunk list table with
  offsets, lengths, token estimates and previews.
- **Retrieval test (BM25):** free-text query → top-k chunks with BM25
  scores, matched terms highlighted. BM25 is lexical — it matches words,
  not meaning; the UI says so.
- **Labelled QA pairs:** 12 questions across the three documents (6 on the
  long SOP), each with expected keyword phrases. A *hit* means every
  expected keyword appears in the top-k chunks. Hit-rate@k and avg top-1
  score update live as you change the chunking; clicking a question runs it.
- **Presets that show failure modes:** *Tiny chunks* (120-char fixed, no
  overlap), *Balanced* (600-char sentence-aware, 100 overlap), *Huge
  chunks* (2,400-char paragraph), *Overlap-heavy* (500-char sliding window,
  300 overlap). On the bundled SOP at top-3: Tiny produces 48 chunks and
  hits only 5/6 questions (answers shredded); Balanced produces 12 chunks,
  14.8% redundancy, 6/6 hits; Huge produces 3 chunks and still hits 6/6 but
  avg top-1 BM25 score collapses from 11.5 to 5.8 (dilution — and ~479
  estimated tokens of context per chunk); Overlap-heavy hits 6/6 at **58%
  redundancy** — most of the index is duplicated text.
- **Compare mode:** two full configurations (strategy/size/overlap each)
  over the same document and QA set → metrics table (chunk count, avg
  length, redundancy, coverage, QA hit-rate@k, avg top-1 score) with a
  declared winner per metric and deltas. The UI warns that hit-rate is the
  quality signal, the rest are cost/shape, and raw BM25 scores are not
  strictly comparable across chunkings.
- **Export:** comparison as Markdown or JSON (configs, metrics, winners,
  per-question hits), and the current chunking as JSON with offsets —
  generated locally as downloads.
- **Validation, error and empty states:** overlap ≥ size is rejected with
  an explanation, empty text and unmatched queries get explicit states,
  pasted text explains why labelled QA is unavailable for it.
- **Accessible & responsive:** semantic HTML, labelled controls, focusable
  chunk-map regions, `aria-live` results, keyboard-operable throughout,
  single-column layout on small screens.

## Architecture

Pure static site: vanilla HTML/CSS/JS ES modules, no build step, no CDN, no
fonts, no APIs, no keys. The logic core is DOM-free and shared verbatim
between the browser and the Node test suite.

```mermaid
flowchart LR
    subgraph Browser["Browser (everything client-side)"]
        UI["index.html + css/styles.css<br/>controls, chunk map, tables"]
        APP["js/app.js<br/>rendering, events, downloads"]
        CORE["js/chunk-core.js (pure, no DOM)<br/>4 strategies · offsets · stats<br/>BM25 · QA eval · comparison · export"]
        DATA["js/sample-data.js<br/>3 fictional docs + 12 labelled QA pairs"]
        UI --> APP
        APP --> CORE
        APP --> DATA
    end
    TESTS["tests/chunk-core.test.js<br/>node --test (35 tests)"] --> CORE
    TESTS --> DATA
```

Key design decision: **every chunk carries `[start, end)` character offsets**
into the original text, and the sentence/paragraph units tile the document.
That makes coverage, redundancy, overlap regions and the visual map exact
computations rather than approximations — and makes the invariants directly
testable (full coverage, size bounds, overlap actually overlapping).

## Run it

No build, no dependencies. Either open `index.html` directly in a browser
(sample data is embedded, so `file://` works), or serve the folder:

```bash
npm start          # python3 -m http.server 8000
# then open http://localhost:8000
```

## Tests

```bash
npm test           # node --test
```

35 tests, all passing, covering: config validation; sentence/paragraph span
tiling and decimal handling; per-strategy invariants (full coverage, chunk
size bounds, overlap actually overlaps, zero overlap ⇒ zero redundancy);
fixed-size exact slicing; sliding-window word boundaries; sentence strategy
never splitting mid-sentence except for a single oversize sentence;
paragraph subdivision of oversize paragraphs; a hand-computed redundancy
example (100 chars, size 60, overlap 20 ⇒ 16.67%); chunk-map segment
reconstruction; BM25 ranking and empty/unmatched queries; QA hit-rate
(Balanced hits 6/6 on the SOP, Tiny misses at least one — the failure mode
is asserted, not just claimed); comparison winners/deltas; and export
contents including the honest-labelling notes.

## Deploy (GitHub Pages, branch-based)

This repo is designed for **branch-based** Pages deployment — no GitHub
Actions workflow is needed or included:

1. Push this folder to a GitHub repository (e.g. `KushRJ/chunklab`) on the
   `main` branch.
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Select branch **`main`** and folder **`/(root)`**, then **Save**.
5. The site publishes at `https://<username>.github.io/chunklab/` within a
   minute or two. `index.html` at the root is the entry point; all asset
   paths are relative, so the project-site subpath works as-is.

## Privacy

Everything runs client-side. There are no accounts, trackers, analytics,
network calls or uploads; pasted text never leaves the tab, and exports are
generated locally as file downloads. All bundled documents, companies and
figures are fictional.

## Honest limitations

- **BM25 is not semantic retrieval.** It cannot match synonyms or
  paraphrases, so hit-rates here are a chunking-quality proxy under lexical
  retrieval, not a prediction of embedding-based RAG quality. A chunking
  that wins under BM25 usually also helps embeddings (intact facts, less
  dilution), but the numbers will differ.
- **Character-based sizing.** Production systems size chunks in tokens with
  the embedding model's tokeniser; chars/4 is only a rough estimate and
  breaks down for code, tables, numbers and non-English text.
- **Hit = keywords present**, not "the answer is correct". It does not check
  that keywords appear in the right relationship, and 12 labelled questions
  is a teaching set, not a statistically meaningful evaluation.
- **Plain-text structure only.** Headings are detected as lines and
  paragraphs by blank lines; there is no Markdown/HTML/PDF parsing, table
  handling, or layout awareness.
- **Raw BM25 scores are not comparable across chunkings** (document lengths
  and IDF change), which is why the comparison declares a winner on that
  metric but tells you to read hit-rate first.
- Single document at a time; no cross-document retrieval, metadata filters,
  or incremental re-indexing.

## Production upgrade path

How this pattern grows into a real ingestion pipeline:

1. **Token-based recursive splitting** with the embedding model's tokeniser,
   splitting on structure first (headings → paragraphs → sentences → words)
   and carrying heading breadcrumbs as chunk metadata.
2. **Embedding retrieval + reranking:** dense vectors for semantic recall,
   BM25 as the sparse half of hybrid search, a cross-encoder reranker on
   the top candidates — chunking choices then get measured against the real
   retriever, not a proxy.
3. **A real labelled eval set** (hundreds of questions, including
   unanswerable ones) with hit-rate/recall@k and answer-quality scoring,
   run in CI on every chunking or prompt change — see the sibling EvalDesk
   demo for that harness.
4. **Structure-aware parsing** for PDFs/HTML/tables, deduplication of
   overlap at index time, and per-source chunking policies (an SOP and a
   rate card rarely want the same settings).
5. **Cost accounting:** embedding and storage cost per redundant character,
   and context-window cost per retrieved chunk, so overlap is a budget
   decision with a number attached.

## License

MIT — see [LICENSE](LICENSE). Built by Kush Jain.
