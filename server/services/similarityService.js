/**
 * Layered Duplicate & Similarity Detection Service
 * Layer 1: Exact normalized text matching
 * Layer 2: Near-text matching (Jaccard token + Dice bigram similarity)
 * Layer 3: Weighted keyword / semantic overlap
 */

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'and', 'or',
  'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'how',
  'explain', 'define', 'describe', 'discuss', 'write', 'short', 'note', 'notes',
]);

const normalizeText = (text = '') =>
  String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokenize = (normalized) =>
  normalized.split(' ').filter((t) => t.length > 1);

const getKeywords = (tokens) =>
  tokens.filter((t) => !STOP_WORDS.has(t) && t.length > 2);

const jaccardSimilarity = (arrA, arrB) => {
  const setA = new Set(arrA);
  const setB = new Set(arrB);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
};

const bigrams = (str) => {
  const res = [];
  for (let i = 0; i < str.length - 1; i++) {
    res.push(str.slice(i, i + 2));
  }
  return res;
};

const diceSimilarity = (strA, strB) => {
  if (!strA || !strB) return 0;
  if (strA === strB) return 1;
  const bgA = bigrams(strA);
  const bgB = bigrams(strB);
  if (bgA.length === 0 || bgB.length === 0) return 0;
  const mapA = new Map();
  for (const bg of bgA) mapA.set(bg, (mapA.get(bg) || 0) + 1);
  let matches = 0;
  for (const bg of bgB) {
    const count = mapA.get(bg) || 0;
    if (count > 0) {
      matches++;
      mapA.set(bg, count - 1);
    }
  }
  return (2 * matches) / (bgA.length + bgB.length);
};

/**
 * Compare a candidate question text against existing questions in the same department & subject.
 */
const findSimilarQuestions = (candidateText, existingQuestions, threshold = 0.72) => {
  const normCandidate = normalizeText(candidateText);
  const candTokens = tokenize(normCandidate);
  const candKeywords = getKeywords(candTokens);

  const matches = [];

  for (const q of existingQuestions) {
    const normExisting = q.normalizedText || normalizeText(q.questionText);
    if (!normExisting) continue;

    // Layer 1: Exact normalized match
    if (normCandidate === normExisting) {
      matches.push({
        matchedQuestionId: q._id,
        questionCode: q.questionCode,
        questionText: q.questionText,
        unitNumber: q.unitNumber,
        topic: q.topic,
        score: 1.0,
        matchType: 'exact',
      });
      continue;
    }

    // Layer 2: Near-text (Token Jaccard + Character Dice)
    const existTokens = tokenize(normExisting);
    const tokenSim = jaccardSimilarity(candTokens, existTokens);
    const charSim = diceSimilarity(normCandidate, normExisting);
    const nearScore = 0.55 * tokenSim + 0.45 * charSim;

    // Layer 3: Keyword / Semantic overlap
    const existKeywords = getKeywords(existTokens);
    const keywordSim = jaccardSimilarity(candKeywords, existKeywords);

    const bestScore = Math.max(nearScore, keywordSim * 0.92);

    if (bestScore >= threshold) {
      matches.push({
        matchedQuestionId: q._id,
        questionCode: q.questionCode,
        questionText: q.questionText,
        unitNumber: q.unitNumber,
        topic: q.topic,
        score: Number(bestScore.toFixed(3)),
        matchType: nearScore >= threshold ? 'near_text' : 'semantic',
      });
    }
  }

  matches.sort((a, b) => b.score - a.score);
  return {
    normalizedText: normCandidate,
    similarityStatus: matches.length > 0 ? 'Possible Duplicate' : 'Unique',
    matches: matches.slice(0, 5),
  };
};

module.exports = { normalizeText, findSimilarQuestions };
