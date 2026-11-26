import Head from 'next/head';
import { useState, useMemo, useRef, useEffect } from 'react';

// Compare Association Context
// Search helpers below are copied unchanged from pages/extractassociations.js.

const INITIAL_INDEX_SENTENCE_LIMIT = 200;

function isAbbrev(s, abbrev) {
  const single_abbrv = abbrev || [
    "a.m", "p.m", "etc", "vol", "inc", "jr", "dr",
    "tex", "co", "prof", "rev", "revd", "hon", "v.s",
    "ie", "eg", "et al", "st", "ph.d", "capt",
    "mr", "mrs", "ms"
  ];

  const lower = s.toLowerCase();

  if (
    single_abbrv.includes(lower) ||
    single_abbrv.includes(lower.replace(/\.$/, ""))
  ) {
    return true;
  }

  let cleaned = s;

  if (cleaned.endsWith(".")) {
    cleaned = cleaned.slice(0, -1);
  }

  const parts = cleaned.split(".");

  return (
    parts.length > 1 &&
    parts.filter(x => x.length <= 2).length > 0
  );
}

function extractsentences(body_text, abbrev, divider) {

  const sentences = [];

  const text = body_text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();

  if (!text) {
    return sentences;
  }

  divider = divider || [".", "?", "!"];

  let start = 0;


  for (let i = 0; i < text.length; i++) {

    const char = text[i];

    if (!divider.includes(char)) {
      continue;
    }


    // -----------------------------------------------
    // Decimal numbers
    // Don't split:
    //
    // 3.14
    // 10.5
    // -----------------------------------------------

    if (
      char === "." &&
      /\d/.test(text[i - 1] || "") &&
      /\d/.test(text[i + 1] || "")
    ) {
      continue;
    }


    // -----------------------------------------------
    // Get the text since the previous boundary
    // -----------------------------------------------

    const current = text.slice(start, i + 1);

    const words = current.trim().split(/\s+/);

    const lastWord = words[words.length - 1] || "";


    // -----------------------------------------------
    // Abbreviations
    // -----------------------------------------------

    if (
      char === "." &&
      isAbbrev(lastWord, abbrev)
    ) {
      continue;
    }


    // -----------------------------------------------
    // Initials
    //
    // A. Smith
    // J.R.R. Tolkien
    // U.S.
    // -----------------------------------------------

    if (
      char === "." &&
      /^[A-Za-z](?:\.[A-Za-z])*\.?$/.test(lastWord)
    ) {
      continue;
    }


    // -----------------------------------------------
    // URLs / emails
    // -----------------------------------------------

    if (
      char === "." &&
      (
        lastWord.includes("@") ||
        /^https?:\/\//i.test(lastWord) ||
        /^www\./i.test(lastWord)
      )
    ) {
      continue;
    }


    // -----------------------------------------------
    // Sentence boundary
    //
    // NO SPACE REQUIRED.
    //
    // These all work:
    //
    // Hello. World.
    // Hello.World.
    // Hello.\nWorld.
    // Hello!What?
    // -----------------------------------------------

    let end = i + 1;


    // Include closing punctuation
    while (
      end < text.length &&
      ['"', "'", ")", "]", "}"].includes(text[end])
    ) {
      end++;
    }


    const sentence = text
      .slice(start, end)
      .trim();


    if (sentence) {
      sentences.push(sentence);
    }


    start = end;

    i = end - 1;
  }


  // -----------------------------------------------
  // Anything left without punctuation
  // -----------------------------------------------

  const remainder = text
    .slice(start)
    .trim();

  if (remainder) {
    sentences.push(remainder);
  }


  return sentences;
}
function tokenizeSentence(sentence, stopwordSet) {
  return sentence
    .toLowerCase()
    // Normalize curly apostrophes to normal apostrophes
    .replace(/[’‘]/g, "'")
    // Remove punctuation EXCEPT apostrophes inside words
    .replace(/(?<![a-zA-Z0-9])'|'(?![a-zA-Z0-9])|[^a-zA-Z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter(word => !stopwordSet.has(word));
}

function parseBooleanSearch(query) {
  if (!/(?:^|\s+)(?:AND|OR|NOT)(?:\s+|$)/i.test(query)) {
    return null;
  }

  const parts = query
    .trim()
    .split(/((?<!\S)(?:AND|OR|NOT)(?=\s|$)|[()])/i)
    .filter(part => part && part.trim())
    .map(part => {
      const value = part.trim();
      return /^(AND|OR|NOT)$/i.test(value)
        ? value.toUpperCase()
        : value;
    });

  const required = [];
  const excluded = [];
  const orGroups = [];
  let currentClause = [];
  let pendingNot = false;
  let depth = 0;
  let invalid = false;

  const flushClause = () => {
    if (!currentClause.length) return;

    const terms = [...new Set(currentClause.map(({ term }) => term))];
    const hasNegatedTerm = currentClause.some(({ negated }) => negated);
    const hasPositiveTerm = currentClause.some(({ negated }) => !negated);

    if (hasNegatedTerm && hasPositiveTerm) {
      invalid = true;
    } else if (hasNegatedTerm) {
      if (terms.length > 1) invalid = true;
      else excluded.push(...terms);
    } else if (terms.length > 1) {
      orGroups.push(terms);
    } else {
      required.push(...terms);
    }

    currentClause = [];
  };

  for (const part of parts) {
    if (part === '(') {
      depth++;
    } else if (part === ')') {
      if (depth === 0) return null;
      depth--;
    } else if (part === 'AND') {
      if (depth > 0) return null;
      flushClause();
    } else if (part === 'OR') {
      if (!currentClause.length) return null;
    } else if (part === 'NOT') {
      flushClause();
      if (pendingNot) return null;
      pendingNot = true;
    } else {
      currentClause.push({
        term: part.toLowerCase(),
        negated: pendingNot
      });
      pendingNot = false;
    }
  }

  if (depth !== 0 || pendingNot) return null;
  flushClause();

  if (invalid) return null;

  return {
    required: [...new Set(required)],
    excluded: [...new Set(excluded)],
    orGroups
  };
}

function countPhraseInWords(words, phrase) {
  const phraseWords = phrase
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (!phraseWords.length) return 0;

  let count = 0;

  for (let i = 0; i <= words.length - phraseWords.length; i++) {
    let matches = true;

    for (let j = 0; j < phraseWords.length; j++) {
      if (words[i + j] !== phraseWords[j]) {
        matches = false;
        break;
      }
    }

    if (matches) count++;
  }

  return count;
}

function countSearchTerm(words, term) {
  const termWords = term
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (termWords.length === 1) {
    return words.filter(word => word === termWords[0]).length;
  }

  return countPhraseInWords(words, term);
}

function countBooleanSearchTerm(words, term, stopwordSet) {
  const termWords = tokenizeSentence(term, new Set())
    .filter(word => !stopwordSet.has(word));

  if (!termWords.length) return 0;

  const wordCounts = new Map();
  words.forEach(word => {
    wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
  });

  return Math.min(
    ...termWords.map(word => wordCounts.get(word) || 0)
  );
}

function matchesBooleanSearch(booleanSearch, termCounts) {
  if (!booleanSearch) return true;

  return (
    booleanSearch.required.every(term => (termCounts.get(term) || 0) > 0) &&
    booleanSearch.excluded.every(term => (termCounts.get(term) || 0) === 0) &&
    booleanSearch.orGroups.every(group =>
      group.some(term => (termCounts.get(term) || 0) > 0)
    )
  );
}


function highlightSearchTerms(sentence, terms) {
  if (!sentence || !terms?.length) return sentence;

  const escapedTerms = terms
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  if (!escapedTerms.length) return sentence;

  const regex = new RegExp(
    `\\b(${escapedTerms.join('|')})\\b`,
    'gi'
  );

  return sentence.split(regex).map((part, index) =>
    index % 2 === 1 ? (
      <mark
        key={index}
        style={{
          background: '#333',
          color: '#fff',
          padding: '1px 2px',
          borderRadius: '2px'
        }}
      >
        {part}
      </mark>
    ) : (
      part
    )
  );
}


const connectedstopwords = [
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "if",
  "then",
  "so",
  "because",
  "of",
  "to",
  "in",
  "on",
  "at",
  "for",
  "from",
  "with",
  "by",
  "about",
  "as",
  "into",
  "through",
  "during",
  "before",
  "after",
  "between",
  "is",
  "am",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "i",
  "me",
  "my",
  "mine",
  "myself",
  "you",
  "your",
  "yours",
  "yourself",
  "he",
  "him",
  "his",
  "himself",
  "she",
  "her",
  "hers",
  "herself",
  "it",
  "its",
  "itself",
  "we",
  "us",
  "our",
  "ours",
  "ourselves",
  "they",
  "them",
  "their",
  "theirs",
  "themselves",
  "this",
  "that",
  "these",
  "those"
]

// =====================================================================
// CORE — ported 1:1 from extractassociations.js (highlightedData useMemo
// + exploreContext), made pure so it can run once per document.
// =====================================================================

function buildIndex(text, customStopwords, useDefault) {
  const stopwordSet = new Set(useDefault ? connectedstopwords : []);
  customStopwords.split(',').forEach(word => {
    const trimmed = word.trim().toLowerCase();
    if (trimmed) stopwordSet.add(trimmed);
  });
  const sentences = extractsentences(text);
  const indexedSentenceWords = sentences
    .slice(0, INITIAL_INDEX_SENTENCE_LIMIT)
    .map(sentence => tokenizeSentence(sentence, stopwordSet));
  return { sentences, indexedSentenceWords, indexedSentenceCount: indexedSentenceWords.length, stopwordSet };
}

function searchIndex(result, query, doc) {
  const none = { hasMatch: false, terms: [], occurrence: 0, connected: 0, contexts: [] };
  if (!query.trim()) return none;

  const booleanSearch = parseBooleanSearch(query);
  const terms = booleanSearch
    ? [...booleanSearch.required, ...booleanSearch.excluded, ...booleanSearch.orGroups.flat()]
    : query.split(',').map(term => term.trim().toLowerCase()).filter(Boolean);
  const uniqueTerms = [...new Set(terms)];
  const searchableTerms = booleanSearch
    ? [...new Set([...booleanSearch.required, ...booleanSearch.orGroups.flat()])]
    : uniqueTerms;
  if (uniqueTerms.length === 0) return none;

  const wordsOf = (sentence, index) =>
    index < result.indexedSentenceCount
      ? result.indexedSentenceWords[index]
      : tokenizeSentence(sentence, result.stopwordSet);
  const countTerm = (words, term) =>
    booleanSearch ? countBooleanSearchTerm(words, term, result.stopwordSet) : countSearchTerm(words, term);

  const connectionWeightMap = new Map();
  const uniqueTermSet = new Set(searchableTerms);
  const termFrequencies = new Map(searchableTerms.map(term => [term, 0]));

  result.sentences.forEach((sentence, index) => {
    const words = wordsOf(sentence, index);
    const sentenceCounts = new Map();
    words.forEach(word => sentenceCounts.set(word, (sentenceCounts.get(word) || 0) + 1));

    const termCounts = new Map(uniqueTerms.map(term => [term, countTerm(words, term)]));
    const matchesBoolean = matchesBooleanSearch(booleanSearch, termCounts);
    const termsInSentence = matchesBoolean
      ? searchableTerms.map(term => [term, termCounts.get(term) || 0]).filter(([, count]) => count > 0)
      : [];

    termsInSentence.forEach(([term, count]) =>
      termFrequencies.set(term, termFrequencies.get(term) + count));

    sentenceCounts.forEach((wordCount, word) => {
      if (uniqueTermSet.has(word)) return;
      termsInSentence.forEach(([term, termCount]) => {
        if (!connectionWeightMap.has(word)) connectionWeightMap.set(word, new Map());
        const connections = connectionWeightMap.get(word);
        connections.set(term, (connections.get(term) || 0) + termCount * wordCount);
      });
    });
  });

  const matchingTerms = new Set(searchableTerms.filter(term => termFrequencies.get(term) > 0));
  const hasMatchingTerms = booleanSearch
    ? booleanSearch.required.every(term => termFrequencies.get(term) > 0) &&
    booleanSearch.orGroups.every(group => group.some(term => termFrequencies.get(term) > 0)) &&
    matchingTerms.size > 0
    : matchingTerms.size === uniqueTerms.length;
  if (!hasMatchingTerms) return none;

  const level1Set = new Set(
    [...connectionWeightMap.entries()]
      .filter(([, connections]) => {
        const connectedTerms = new Set(connections.keys());
        const requiredMatch = booleanSearch ? booleanSearch.required.every(t => connectedTerms.has(t)) : true;
        const orGroupsMatch = booleanSearch ? booleanSearch.orGroups.every(g => g.some(t => connectedTerms.has(t))) : true;
        return requiredMatch && orGroupsMatch;
      })
      .map(([word]) => word)
  );
  const matched = [...matchingTerms];
  const occurrence = matched.reduce((total, term) => total + termFrequencies.get(term), 0);

  // ---- exploreContext(): evidence sentences, then ±1 windows merged ----
  const commonWords = [...level1Set];
  const evidence = [];
  result.sentences.forEach((sentence, index) => {
    const words = wordsOf(sentence, index);
    const sentenceWordSet = new Set(words);
    const termCounts = new Map(uniqueTerms.map(term => [term, countTerm(words, term)]));
    if (!matchesBooleanSearch(booleanSearch, termCounts)) return;
    const matchedTerms = matched.filter(term => termCounts.get(term) > 0);
    if (matchedTerms.length === 0) return;
    const connections = matchedTerms
      .map(term => ({
        term,
        words: commonWords.filter(word =>
          sentenceWordSet.has(word) && connectionWeightMap.get(word)?.has(term))
      }))
      .filter(connection => connection.words.length > 0);
    if (connections.length === 0) return;
    evidence.push({ index, matchedTerms, connections });
  });

  const windows = [];
  evidence.forEach(item => {
    const start = Math.max(0, item.index - 1);
    const end = Math.min(result.sentences.length - 1, item.index + 1);
    const prev = windows[windows.length - 1];
    if (prev && start <= prev.end) {
      prev.end = Math.max(prev.end, end);
      prev.evidence.push(item);
    } else {
      windows.push({ start, end, evidence: [item] });
    }
  });

  // Retain everything needed to render / re-diff the context later.
  const contexts = windows.map(w => ({
    ...w,
    id: `${doc.id}:${w.start}-${w.end}`,
    docId: doc.id,
    docName: doc.name,
    terms: matched,
    sentences: result.sentences.slice(w.start, w.end + 1),
    all: result.sentences
  }));
  return { hasMatch: true, terms: matched, occurrence, connected: level1Set.size, contexts };
}

// =====================================================================
// DIFF — sentence-level LCS, word-level LCS inside changed pairs
// =====================================================================

function lcsDiff(a, b, eq = (x, y) => x === y) {
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = eq(a[i], b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (eq(a[i], b[j])) { ops.push({ t: 'eq', a: a[i], b: b[j] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ t: 'del', a: a[i++] });
    else ops.push({ t: 'add', b: b[j++] });
  }
  while (i < n) ops.push({ t: 'del', a: a[i++] });
  while (j < m) ops.push({ t: 'add', b: b[j++] });
  return ops;
}

function wordDiff(l, r) {
  const split = s => s.split(/(\s+)/).filter(Boolean);
  const left = [], right = [];
  lcsDiff(split(l), split(r)).forEach(op => {
    if (op.t === 'eq') { left.push({ t: 'eq', w: op.a }); right.push({ t: 'eq', w: op.b }); }
    else if (op.t === 'del') left.push({ t: 'chg', w: op.a });
    else right.push({ t: 'chg', w: op.b });
  });
  return { left, right };
}

function contextItems(c, pad) {
  const s = Math.max(0, c.start - pad), e = Math.min(c.all.length - 1, c.end + pad);
  const ev = new Set(c.evidence.map(x => x.index));
  return c.all.slice(s, e + 1).map((text, k) => ({
    n: s + k + 1, s: text, ext: s + k < c.start || s + k > c.end, ev: ev.has(s + k)
  }));
}

function buildRows(A, B) {
  const rows = [];
  let dels = [], adds = [];
  const flush = () => {
    const k = Math.max(dels.length, adds.length);
    for (let i = 0; i < k; i++) {
      const l = dels[i], r = adds[i];
      if (l && r) {
        const w = wordDiff(l.s, r.s);
        rows.push({ type: 'change', l: { ...l, segs: w.left }, r: { ...r, segs: w.right } });
      } else if (l) rows.push({ type: 'del', l: { ...l, segs: [{ t: 'chg', w: l.s }] } });
      else rows.push({ type: 'add', r: { ...r, segs: [{ t: 'chg', w: r.s }] } });
    }
    dels = []; adds = [];
  };
  lcsDiff(A, B, (x, y) => x.s === y.s).forEach(op => {
    if (op.t === 'eq') { flush(); rows.push({ type: 'eq', l: op.a, r: op.b }); }
    else if (op.t === 'del') dels.push(op.a);
    else adds.push(op.b);
  });
  flush();
  rows.forEach((r, i) => { r.i = i; });
  return rows;
}

// Git-style hunks: consecutive changed rows, with source line ranges and the changed words.
function buildHunks(rows) {
  const chg = it => (it ? it.segs.filter(s => s.t === 'chg' && s.w.trim()).map(s => s.w.trim()).join(' ') : '');
  const cut = s => (s.length > 70 ? s.slice(0, 70) + '…' : s);
  const rng = a => (a.length ? `${a[0]},${a.length}` : '–');
  const hunks = [];
  let cur = null;
  rows.forEach(r => {
    if (r.type === 'eq') { cur = null; return; }
    if (!cur) { cur = { id: hunks.length, first: r.i, rows: [], l: [], r: [], rem: [], add: [] }; hunks.push(cur); }
    cur.rows.push(r.i);
    if (r.l) { cur.l.push(r.l.n); cur.rem.push(chg(r.l)); }
    if (r.r) { cur.r.push(r.r.n); cur.add.push(chg(r.r)); }
  });
  return hunks.map(h => ({
    ...h, label: `@@ −${rng(h.l)} +${rng(h.r)} @@`,
    rem: cut(h.rem.filter(Boolean).join(' ⋯ ')), add: cut(h.add.filter(Boolean).join(' ⋯ '))
  }));
}

// Auto-pairing of contexts between two documents (1st↔1st, 2nd↔2nd, ...).
const emptyCtx = (doc, i) => ({
  id: `empty:${doc.id}:${i}`, docId: doc.id, docName: `${doc.name} (no matching context)`,
  empty: true, start: 0, end: -1, evidence: [], terms: [], sentences: [], all: []
});
const ctxWords = c => new Set(c.sentences.join(' ').toLowerCase().match(/[a-z0-9']{3,}/g) || []);
function similarity(x, y) {
  let inter = 0;
  x.forEach(w => { if (y.has(w)) inter++; });
  const union = x.size + y.size - inter;
  return union ? inter / union : 0;
}
// mode 'order': pair by position. mode 'similarity': monotonic best alignment, so an
// inserted/removed match doesn't shift every later pair.
function alignContexts(A, B, mode) {
  if (mode === 'order')
    return Array.from({ length: Math.max(A.length, B.length) }, (_, i) => ({ a: A[i] || null, b: B[i] || null }));
  const SA = A.map(ctxWords), SB = B.map(ctxWords), T = 0.25, n = A.length, m = B.length;
  const sim = (i, j) => similarity(SA[i], SB[j]);
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const sc = sim(i - 1, j - 1);
      dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1], sc >= T ? dp[i - 1][j - 1] + sc : -1);
    }
  const out = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0) {
      const sc = sim(i - 1, j - 1);
      if (sc >= T && dp[i][j] === dp[i - 1][j - 1] + sc) { out.push({ a: A[i - 1], b: B[j - 1] }); i--; j--; continue; }
    }
    if (j === 0 || (i > 0 && dp[i - 1][j] >= dp[i][j - 1])) out.push({ a: A[--i], b: null });
    else out.push({ a: null, b: B[--j] });
  }
  return out.reverse();
}

// Group runs of unchanged rows into collapsible folds (GitHub-style).
function foldRows(rows, keep) {
  const out = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].type !== 'eq') { out.push({ k: 'row', row: rows[i] }); i++; continue; }
    let j = i;
    while (j < rows.length && rows[j].type === 'eq') j++;
    const top = i === 0 ? 0 : keep, bottom = j === rows.length ? 0 : keep;
    const whole = i === 0 && j === rows.length;
    if (!whole && j - i - top - bottom >= 2) {
      rows.slice(i, i + top).forEach(row => out.push({ k: 'row', row }));
      out.push({ k: 'fold', id: String(i + top), rows: rows.slice(i + top, j - bottom) });
      rows.slice(j - bottom, j).forEach(row => out.push({ k: 'row', row }));
    } else rows.slice(i, j).forEach(row => out.push({ k: 'row', row }));
    i = j;
  }
  return out;
}

// =====================================================================
// UI
// =====================================================================

async function extractPdfText(file) {
  if (!window.pdfjsLib) throw new Error('PDF text extraction is unavailable. Please reload the page and try again.');
  const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  let extractedText = '';
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const items = (await page.getTextContent()).items;
    let pageText = '';
    for (let i = 0; i < items.length; i++) {
      const current = items[i];
      if (!current.str) continue;
      if (i === 0) { pageText = current.str; continue; }
      const previous = items[i - 1];
      if (Math.abs(current.transform[5] - previous.transform[5]) > 2) pageText += '\n';
      else {
        const gap = current.transform[4] - (previous.transform[4] + previous.width);
        if (gap > 1 && !pageText.endsWith(' ') && !current.str.startsWith(' ')) pageText += ' ';
      }
      pageText += current.str;
    }
    extractedText += pageText.trim() + '\n';
  }
  return extractedText.replace(/\s+/g, ' ');
}

const C = {
  bg: '#000', panel: '#0a0a0a', line: '#222', dim: '#777', text: '#c8c8c8',
  addBg: 'rgba(46,160,67,0.18)', addStrong: 'rgba(46,160,67,0.55)',
  delBg: 'rgba(248,81,73,0.18)', delStrong: 'rgba(248,81,73,0.55)'
};
const mono = { fontFamily: 'monospace' };
const btn = (on, color) => ({
  background: on ? (color || '#333') : '#111', color: '#fff',
  border: `1px solid ${on ? '#888' : '#333'}`, padding: '2px 8px', cursor: 'pointer', ...mono, fontSize: 12
});
const DEFAULT_VIEW = { pad: 0, keep: 1, all: false, open: {}, hunk: -1 };
const SAMPLE = [
  ['report_v1.txt', 'The company reported revenue of 10 million dollars. Growth was driven by the cat food segment. The board approved a small dividend. Margins were stable across all regions. Cat owners remained loyal to the brand. Management expects flat revenue next year.'],
  ['report_v2.txt', 'The company reported revenue of 12 million dollars. Growth was driven by the cat food segment. The board approved a large dividend and a buyback. Margins improved across all regions. Cat owners remained loyal to the brand. Management expects strong revenue growth next year.']
];

function renderSegs(segs, termWords, searchTerms, strongBg) {
  const searchRegex = searchTerms?.length
    ? new RegExp(`(${searchTerms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
    : null;

  return segs.map((seg, i) => {
    const cleaned = (seg.w || '').toLowerCase().replace(/[^a-z0-9']/g, '');
    const assocHit = termWords.has(cleaned);
    const baseStyle = {
      background: seg.t === 'chg' ? strongBg : 'transparent',
      borderBottom: assocHit ? '1px dotted #fff' : 'none',
      color: assocHit ? '#fff' : undefined,
      fontWeight: assocHit ? 'bold' : undefined,
    };

    if (!searchRegex || !seg.w) {
      return <span key={i} style={baseStyle}>{seg.w}</span>;
    }

    const parts = [];
    let last = 0;
    let match;
    const text = seg.w;
    const re = new RegExp(searchRegex.source, 'gi');
    while ((match = re.exec(text)) !== null) {
      if (match.index > last) parts.push(text.slice(last, match.index));
      parts.push(
        <span key={`${i}-${match.index}`} style={{
          background: '#fff3b0',
          color: '#000',
          fontWeight: 'bold',
          padding: '0 1px',
          borderRadius: '2px'
        }}>{match[0]}</span>
      );
      last = re.lastIndex;
    }
    if (last < text.length) parts.push(text.slice(last));

    return <span key={i} style={baseStyle}>{parts}</span>;
  });
}

function Cell({ item, kind, terms, searchTerms }) {
  const termWords = useMemo(() => new Set((terms || []).flatMap(t => t.split(/\s+/))), [terms]);
  if (!item) return <div style={{ background: '#050505', borderLeft: `1px solid ${C.line}` }} />;
  const isChange = kind === 'change' || kind === 'del' || kind === 'add';
  const side = isChange ? (kind === 'add' || (kind === 'change' && item.side === 'r') ? 'add' : 'del') : null;
  const bg = !isChange ? 'transparent' : side === 'add' ? C.addBg : C.delBg;
  const strong = side === 'add' ? C.addStrong : C.delStrong;
  const segs = item.segs || [{ t: 'eq', w: item.s }];
  return (
    <div style={{ display: 'flex', background: bg, borderLeft: isChange ? `3px solid ${side === 'add' ? '#3fb950' : '#f85149'}` : `3px solid transparent`, minWidth: 0 }}>
      <span title={item.ev ? 'Evidence sentence from the association search' : ''}
        style={{
          width: 52, flex: 'none', textAlign: 'right', padding: '4px 6px', fontSize: 11, userSelect: 'none',
          background: isChange ? (side === 'add' ? 'rgba(46,160,67,0.4)' : 'rgba(248,81,73,0.4)') : 'transparent',
          color: isChange ? '#fff' : C.dim
        }}>
        {item.ev ? '● ' : ''}{item.n}
      </span>
      <span style={{ width: 14, flex: 'none', color: side === 'add' ? '#3fb950' : '#f85149', padding: '4px 0' }}>
        {isChange ? (side === 'add' ? '+' : '−') : ''}
      </span>
      <span style={{
        flex: 1, padding: '4px 8px 4px 0', lineHeight: 1.6, fontSize: 13, wordBreak: 'break-word',
        color: item.ext ? '#777' : C.text
      }}>
        {renderSegs(segs, termWords, searchTerms, strong)}
      </span>
    </div>
  );
}

const slotLabel = c => c.empty ? c.docName : `${c.docName} · sentences ${c.start + 1}–${c.end + 1}`;

function Column({ title, sub, width, children, actions }) {
  return (
    <section style={{
      flex: 'none', width, height: '100%', display: 'flex', flexDirection: 'column',
      background: C.panel, border: `1px solid ${C.line}`, borderRadius: 6, overflow: 'hidden', minWidth: 0
    }}>
      <header style={{ padding: '8px 10px', borderBottom: `1px solid ${C.line}`, display: 'flex', gap: 8, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ color: '#fff', fontSize: 13, fontWeight: 'bold', ...mono, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
          {sub && <div style={{ color: C.dim, fontSize: 11, ...mono }}>{sub}</div>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

function DiffWindow({ a, b, view, onView, label, onPin, pinned, onClose, onSwap, nav, search, onSearchChange }) {
  const rows = useMemo(() => buildRows(contextItems(a, view.pad), contextItems(b, view.pad)), [a, b, view.pad]);
  const blocks = useMemo(() => foldRows(rows, view.keep), [rows, view.keep]);
  const hunks = useMemo(() => buildHunks(rows), [rows]);
  const rowHunk = useMemo(() => {
    const m = {};
    hunks.forEach(h => h.rows.forEach(i => { m[i] = h.id; }));
    return m;
  }, [hunks]);
  const searchTerms = useMemo(
    () => (search || '')
      .split(',')
      .flatMap(term => term.trim().toLowerCase().match(/[a-z0-9']+/g) || [])
      .filter(Boolean),
    [search]
  );
  const contextHasTerm = useMemo(() => {
    if (!searchTerms.length) return false;
    const text = rows.flatMap(r => [r.l, r.r].filter(Boolean).map(item => item.s || '')).join(' ').toLowerCase();
    return searchTerms.some(w => text.includes(w));
  }, [rows, searchTerms]);
  const visibleHunks = useMemo(() => {
    if (!searchTerms.length) return hunks;
    return hunks.filter(h => {
      const text = h.rows.flatMap(i => [rows[i].l, rows[i].r].filter(Boolean).map(item => item.s || '')).join(' ').toLowerCase();
      return searchTerms.some(w => text.includes(w));
    });
  }, [hunks, rows, searchTerms]);
  const activeHunkIndex = visibleHunks.findIndex(h => h.id === view.hunk);
  const bodyRef = useRef(null);
  const hunkAt = new Map(hunks.map(h => [h.first, h]));
  const add = rows.filter(r => r.type === 'add' || r.type === 'change').length;
  const del = rows.filter(r => r.type === 'del' || r.type === 'change').length;

  const go = id => {
    onView({ hunk: id });
    bodyRef.current?.querySelector(`[data-h="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const next = () => {
    if (visibleHunks.length) go(visibleHunks[activeHunkIndex < 0 ? 0 : (activeHunkIndex + 1) % visibleHunks.length].id);
  };
  const prev = () => {
    if (visibleHunks.length) go(visibleHunks[activeHunkIndex < 0 ? visibleHunks.length - 1 : (activeHunkIndex - 1 + visibleHunks.length) % visibleHunks.length].id);
  };

  const copyDiff = () => {
    const lines = [];
    rows.forEach(r => {
      if (r.type === 'eq') return;
      const lText = r.l ? (r.l.segs || []).map(s => s.w).join('') : '';
      const rText = r.r ? (r.r.segs || []).map(s => s.w).join('') : '';
      if (r.type === 'del' || r.type === 'change') lines.push(`- ${lText}`);
      if (r.type === 'add' || r.type === 'change') lines.push(`+ ${rText}`);
    });
    const text = lines.length ? lines.join('\n') : '(no changes)';
    navigator.clipboard.writeText(text).catch(() => {});
  };

  const renderRow = (row, key) => {
    const active = rowHunk[row.i] === view.hunk;
    return (
      <div key={key} style={{
        display: 'grid', gridTemplateColumns: '1fr 1fr', borderTop: '1px solid #111',
        boxShadow: active ? 'inset 0 0 0 1px #58a6ff88' : 'none'
      }}>
        <Cell item={row.l && { ...row.l, side: 'l' }} kind={row.type} terms={a.terms} searchTerms={searchTerms} />
        <Cell item={row.r && { ...row.r, side: 'r' }} kind={row.type} terms={b.terms} searchTerms={searchTerms} />
      </div>
    );
  };

  const slot = (c, name, color) => (
    <div style={{ padding: '6px 10px', borderLeft: `1px solid ${C.line}`, minWidth: 0 }}>
      <div style={{ color, fontSize: 12 }}>{name} — {slotLabel(c)}</div>
    </div>
  );

  const small = { ...btn(false), padding: '1px 6px' };
  return (
    <Column width="min(1100px, 94vw)" title={label}
      sub={`${searchTerms.length ? `${visibleHunks.length} of ` : ''}${hunks.length} change${hunks.length === 1 ? '' : 's'} · +${add} −${del} · ${rows.filter(r => r.type === 'eq').length} unchanged`}
      actions={<>
        <input type="text" placeholder="Search terms (comma-separated)" value={search || ''} onChange={e => onSearchChange(e.target.value)} style={{ width: 200, padding: '2px 6px', fontSize: 12, ...mono }} />
        <button type="button" style={small} onClick={copyDiff}>Copy</button>
        <button type="button" style={small} onClick={onSwap}>Swap</button>
        <button type="button" style={btn(pinned, '#1f3a5f')} onClick={onPin}>{pinned ? 'Pinned' : 'Pin'}</button>
        {onClose && <button type="button" aria-label="Close window" style={small} onClick={onClose}>×</button>}
      </>}>
      {nav}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '6px 10px', borderBottom: `1px solid ${C.line}`, ...mono, fontSize: 12 }}>
        <button type="button" style={small} onClick={prev} disabled={!visibleHunks.length}>↑ Prev change</button>
        <button type="button" style={small} onClick={next} disabled={!visibleHunks.length}>↓ Next change</button>
        <span style={{ color: C.dim }}>{activeHunkIndex >= 0 ? `${activeHunkIndex + 1}/${visibleHunks.length}` : `${visibleHunks.length} total`}</span>
        <button type="button" style={small} onClick={() => onView({ all: true })}>Expand all</button>
        <button type="button" style={small} onClick={() => onView({ all: false, open: {} })}>Collapse all</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderBottom: `1px solid ${C.line}`, ...mono }}>
        {slot(a, 'A', '#f85149')}
        {slot(b, 'B', '#3fb950')}
      </div>
      <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <div ref={bodyRef} style={{ flex: 1, overflowY: 'auto', minWidth: 0, ...mono }}>
          {searchTerms.length > 0 && !contextHasTerm && (
            <div style={{ padding: 8, color: C.dim, fontSize: 12 }}>No matches for these search terms.</div>
          )}
          {searchTerms.length === 0 && hunks.length === 0 && (
            <div style={{ padding: 8, color: '#3fb950', fontSize: 12 }}>These contexts are identical.</div>
          )}
          {searchTerms.length > 0 && contextHasTerm && visibleHunks.length === 0 && (
            blocks.map((blk, i) => {
              if (blk.k === 'row') return renderRow(blk.row, `searchrow${i}`);
              return blk.rows.map((row, k) => renderRow(row, `searchfold${i}-${k}`));
            })
          )}
          {searchTerms.length > 0 && visibleHunks.length > 0 && visibleHunks.map(h => (
            <div key={`h${h.id}`}>
              <div data-h={h.id} onClick={() => onView({ hunk: h.id })} style={{
                background: h.id === view.hunk ? '#12233f' : '#0d1117',
                color: '#58a6ff', padding: '4px 10px', fontSize: 12, cursor: 'pointer', borderTop: '1px solid #1c2a40'
              }}>
                {h.label}{' '}
                {h.rem && <span style={{ color: '#f85149' }}>− {h.rem}</span>}{' '}
                {h.add && <span style={{ color: '#3fb950' }}>+ {h.add}</span>}
              </div>
              {h.rows.map(i => renderRow(rows[i], `match${h.id}-${i}`))}
            </div>
          ))}
          {searchTerms.length === 0 && blocks.map((blk, i) => {
            if (blk.k === 'row') {
              const h = hunkAt.get(blk.row.i);
              return (
                <div key={`r${i}`}>
                  {h && (
                    <div data-h={h.id} onClick={() => onView({ hunk: h.id })} style={{
                      background: h.id === view.hunk ? '#12233f' : '#0d1117',
                      color: '#58a6ff', padding: '4px 10px', fontSize: 12, cursor: 'pointer', borderTop: '1px solid #1c2a40'
                    }}>
                      {h.label}{' '}
                      {h.rem && <span style={{ color: '#f85149' }}>− {h.rem}</span>}{' '}
                      {h.add && <span style={{ color: '#3fb950' }}>+ {h.add}</span>}
                    </div>
                  )}
                  {renderRow(blk.row, `row${i}`)}
                </div>
              );
            }
            const open = view.all || view.open[blk.id];
            const toggle = () => onView({ all: false, open: { ...view.open, [blk.id]: !open } });
            return (
              <div key={`f${i}`}>
                <button type="button" onClick={toggle} style={{
                  width: '100%', textAlign: 'left', background: '#0d1117', color: '#8b949e',
                  border: 0, borderTop: '1px solid #111', padding: '4px 10px', cursor: 'pointer', ...mono, fontSize: 12
                }}>
                  {open ? '▾ Collapse' : '▸ Expand'} {blk.rows.length} unchanged sentence{blk.rows.length === 1 ? '' : 's'}
                </button>
                {open && blk.rows.map((row, k) => renderRow(row, `f${i}-${k}`))}
              </div>
            );
          })}
        </div>
        {/* change minimap: where in the context the diffs sit */}
        <div title="Change map — click a mark to jump" style={{ width: 12, flex: 'none', display: 'flex', flexDirection: 'column', borderLeft: `1px solid ${C.line}` }}>
          {rows.map(r => (
            <div key={r.i} onClick={() => rowHunk[r.i] != null && go(rowHunk[r.i])}
              style={{
                flex: 1, minHeight: 2, cursor: rowHunk[r.i] != null ? 'pointer' : 'default',
                background: r.type === 'eq' ? 'transparent' : r.type === 'add' ? '#3fb950' : r.type === 'del' ? '#f85149' : '#d29922'
              }} />
          ))}
        </div>
      </div>
    </Column>
  );
}

export default function CompareContext() {
  const [docs, setDocs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [customStopwords, setCustomStopwords] = useState('');
  const [stopWordsByDefault, setStopWordsByDefault] = useState(true);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [manual, setManual] = useState(null);
  const [sel, setSel] = useState(0);
  const [pairMode, setPairMode] = useState('similarity');
  const [pins, setPins] = useState([]);
  const [views, setViews] = useState({});
  const [diffSearch, setDiffSearch] = useState('');
  const fileRef = useRef(null);
  const nextId = useRef(1);

  const addDoc = (name, text) => setDocs(d => [...d, { id: `d${nextId.current++}`, name, text }]);

  async function handleFiles(event) {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (!files.length) return;
    setBusy(true); setError('');
    for (const file of files) {
      const lower = file.name.toLowerCase();
      try {
        if (lower.endsWith('.pdf') || file.type === 'application/pdf') addDoc(file.name, await extractPdfText(file));
        else if (lower.endsWith('.txt') || file.type === 'text/plain') addDoc(file.name, await file.text());
        else setError(`${file.name}: please choose PDF or .txt files.`);
      } catch (e) { setError(`${file.name}: ${e.message || 'could not read file'}`); }
    }
    setBusy(false);
  }

  const runSearch = () => {
    setSel(0); setManual(null);
    setResults(docs.map(doc => {
      const index = buildIndex(doc.text, customStopwords, stopWordsByDefault);
      return { doc, ...searchIndex(index, query, doc) };
    }));
  };

  // Auto pairs: contexts of the first two documents, matched 1st↔1st, 2nd↔2nd (or by similarity).
  const aligned = useMemo(
    () => (results && results.length > 1 ? alignContexts(results[0].contexts, results[1].contexts, pairMode) : []),
    [results, pairMode]
  );
  const curIdx = Math.min(sel, Math.max(aligned.length - 1, 0));
  const autoPair = aligned[curIdx]
    ? { a: aligned[curIdx].a || emptyCtx(results[0].doc, curIdx), b: aligned[curIdx].b || emptyCtx(results[1].doc, curIdx) }
    : { a: null, b: null };
  const pair = manual || autoPair;
  const { a, b } = pair;
  const pairStats = useMemo(() => aligned.map(p => {
    if (!p.a) return { k: 'b', t: 'only in B' };
    if (!p.b) return { k: 'a', t: 'only in A' };
    const h = buildHunks(buildRows(contextItems(p.a, 0), contextItems(p.b, 0))).length;
    return h ? { k: 'chg', t: `${h} change${h === 1 ? '' : 's'}` } : { k: 'same', t: 'identical' };
  }), [aligned]);
  const pairIdxById = useMemo(() => {
    const m = {};
    aligned.forEach((p, i) => { if (p.a) m[p.a.id] = i; if (p.b) m[p.b.id] = i; });
    return m;
  }, [aligned]);
  const step = d => {
    if (!aligned.length) return;
    setManual(null);
    setSel(Math.min(aligned.length - 1, Math.max(0, curIdx + d)));
  };

  // Manual override (A/B buttons) — contexts are snapshots, so new searches never drop a comparison.
  const pick = (slot, ctx) => setManual(() => {
    const other = slot === 'a' ? 'b' : 'a';
    const next = { ...pair };
    if (pair[slot]?.id === ctx.id) { next[slot] = null; return next; }
    if (pair[other]?.id === ctx.id) next[other] = pair[slot];
    next[slot] = ctx;
    return next;
  });

  useEffect(() => {
    const onKey = e => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    [a, b].forEach(c => c && document.querySelector(`[data-ctx="${c.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  }, [a?.id, b?.id]);

  const keyOf = (a, b) => `${a.id}~${b.id}`;
  const viewOf = key => ({ ...DEFAULT_VIEW, ...views[key] });
  const patchView = (key, patch) => setViews(v => ({ ...v, [key]: { ...DEFAULT_VIEW, ...v[key], ...patch } }));
  const liveKey = a && b ? keyOf(a, b) : null;
  const livePinned = pins.some(p => p.key === liveKey);

  const liveSearchWords = useMemo(() =>
    diffSearch.split(',').flatMap(t => t.trim().toLowerCase().match(/[a-z0-9']+/g) || []).filter(Boolean),
    [diffSearch]
  );

  const visiblePairIndices = useMemo(() => {
    if (!liveSearchWords.length) return aligned.map((_, i) => i);
    return aligned.reduce((acc, p, i) => {
      if (!p.a || !p.b) return acc;
      const rows = buildRows(contextItems(p.a, 0), contextItems(p.b, 0));
      const text = rows.flatMap(r => [r.l, r.r].filter(Boolean).map(item => item.s || '')).join(' ').toLowerCase();
      if (liveSearchWords.some(w => text.includes(w))) acc.push(i);
      return acc;
    }, []);
  }, [aligned, liveSearchWords]);

  const togglePin = (key, x, y) =>
    setPins(ps => (ps.some(p => p.key === key) ? ps.filter(p => p.key !== key) : [...ps, { key, a: x, b: y }]));

  const small = { ...btn(false), padding: '1px 6px' };
  const chipBg = { same: '#111', chg: '#5a4408', a: '#5a1a16', b: '#14451f' };
  const nav = aligned.length > 0 && (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '6px 10px', borderBottom: `1px solid ${C.line}`, ...mono, fontSize: 12 }}>
      <button type="button" style={small} onClick={() => step(-1)} disabled={curIdx === 0}>◀</button>
      <span style={{ color: manual ? '#d29922' : '#fff', whiteSpace: 'nowrap' }}>
        {manual ? 'Manual' : `Pair ${curIdx + 1}/${aligned.length}${liveSearchWords.length ? ` (${visiblePairIndices.length} match)` : ''}`}
      </span>
      <button type="button" style={small} onClick={() => step(1)} disabled={curIdx >= aligned.length - 1}>▶</button>
      <div style={{ display: 'flex', gap: 3, overflowX: 'auto', flex: 1, padding: '2px 0' }}>
        {visiblePairIndices.map(i => {
          const st = pairStats[i];
          return (
            <button key={i} type="button" title={`Pair ${i + 1}: ${st.t}`} aria-label={`Pair ${i + 1}: ${st.t}`}
              onClick={() => { setManual(null); setSel(i); }}
              style={{
                ...btn(false), background: chipBg[st.k], padding: '1px 6px', flex: 'none',
                border: `1px solid ${i === curIdx && !manual ? '#fff' : '#333'}`, color: st.k === 'same' ? C.dim : '#fff'
              }}>{i + 1}</button>
          );
        })}
      </div>
      {manual && <button type="button" style={small} onClick={() => setManual(null)}>Back to auto</button>}
      <span style={{ color: C.dim, whiteSpace: 'nowrap' }}>← → keys</span>
    </div>
  );
  return (
    <>
      <Head>
        <title>Compare Association Context</title>
        <meta name="description" content="Run the association search across documents and diff the retrieved context side by side." />
        <link rel="icon" href="/favicon.ico" />
        <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.6.347/pdf.min.js"></script>
        <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.6.347/pdf.worker.min.js"></script>
      </Head>
      <main style={{
        padding: 12, background: C.bg, color: C.text, fontFamily: 'system-ui', height: '100vh',
        width: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box'
      }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'baseline', marginBottom: 8 }}>
          <h1 style={{ color: '#fff', fontSize: 18, margin: 0 }}>Compare Association Context</h1>
          <span style={{ color: C.dim, fontSize: 12 }}>Scroll the deck sideways — one window per document, then the diff.</span>
        </div>

        <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 12, overflowX: 'auto', overflowY: 'hidden', alignItems: 'stretch' }}>
          {/* SETUP */}
          <Column width={320} title="Documents & search">
            <div style={{ padding: 10, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? 'Extracting text...' : 'Upload PDFs or TXT'}</button>
                <input ref={fileRef} type="file" multiple accept="application/pdf,.pdf,.txt,text/plain" onChange={handleFiles} style={{ display: 'none' }} />
                <button type="button" onClick={() => SAMPLE.forEach(([n, t]) => addDoc(n, t))}>Load sample</button>
              </div>
              {error && <span role="alert" style={{ color: '#ff6b6b', fontSize: 12 }}>{error}</span>}
              {docs.map((d, i) => (
                <div key={d.id} style={{ ...mono, fontSize: 12, border: '1px solid #333', padding: '4px 8px', display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ color: i === 0 ? '#f85149' : i === 1 ? '#3fb950' : C.dim }}>{i === 0 ? 'A' : i === 1 ? 'B' : '·'}</span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</span>
                  <span style={{ color: C.dim }}>{d.text.length.toLocaleString()}</span>
                  <button type="button" aria-label={`Remove ${d.name}`} style={{ ...btn(false), padding: '0 5px' }}
                    onClick={() => setDocs(x => x.filter(y => y.id !== d.id))}>×</button>
                </div>
              ))}
              <input type="text" value={customStopwords} onChange={e => setCustomStopwords(e.target.value)} placeholder="Custom stopwords (comma separated)" />
              <label style={{ ...mono, color: '#aaa', display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
                <input type="checkbox" checked={stopWordsByDefault} onChange={e => setStopWordsByDefault(e.target.checked)} /> Stop words
              </label>
              <label style={{ ...mono, color: '#aaa', fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>Pair contexts by
                <select value={pairMode} onChange={e => { setPairMode(e.target.value); setSel(0); setManual(null); }}>
                  <option value="order">Order (1st↔1st)</option>
                  <option value="similarity">Similarity (handles shifts)</option>
                </select>
              </label>
              <input type="text" value={query} onChange={e => setQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && docs.length && query.trim() && runSearch()}
                placeholder="Search terms, comma separated (or AND / OR / NOT)..." />
              <button type="button" onClick={runSearch} disabled={!docs.length || !query.trim()}>Search all documents</button>
              <div style={{ ...mono, color: C.dim, fontSize: 11 }}>
                Each document is indexed on its first {INITIAL_INDEX_SENTENCE_LIMIT} sentences; search expands across the full text.
              </div>
            </div>
          </Column>

          {/* DIFF WINDOWS: live pair first, then pinned comparisons */}
          {a && b && (
            <DiffWindow key={`live-${liveKey}`} a={a} b={b} label="Diff · live" view={viewOf(liveKey)}
              onView={p => patchView(liveKey, p)} onPin={() => togglePin(liveKey, a, b)} pinned={livePinned} nav={nav}
              onSwap={() => setManual({ a: b, b: a })}
              search={diffSearch} onSearchChange={setDiffSearch} />
          )}
          {pins.map(p => (
            <DiffWindow key={`pin-${p.key}`} a={p.a} b={p.b} pinned label="Diff · pinned" view={viewOf(p.key)}
              onView={x => patchView(p.key, x)} onPin={() => togglePin(p.key)}
              onClose={() => togglePin(p.key)} onSwap={() => {
                const nk = keyOf(p.b, p.a);
                setPins(ps => ps.map(q => (q.key === p.key ? { key: nk, a: p.b, b: p.a } : q)));
              }}
              search={diffSearch} onSearchChange={setDiffSearch} />
          ))}
          {!(a && b) && (
            <Column width={360} title="Diff">
              <div style={{ padding: 16, color: C.dim, ...mono, fontSize: 13 }}>
                Search two or more documents — matches are paired automatically (1st↔1st, 2nd↔2nd) and diffed here. Step through pairs with ◀ ▶ or the ← → keys.
                {(a || b) && <div style={{ marginTop: 8 }}>{a ? `A = ${slotLabel(a)}` : `B = ${slotLabel(b)}`}</div>}
                {(a || b) && <button type="button" style={{ ...small, marginTop: 8 }} onClick={() => setManual(null)}>Back to auto pairs</button>}
              </div>
            </Column>
          )}
        </div>
      </main>
    </>
  );
}
