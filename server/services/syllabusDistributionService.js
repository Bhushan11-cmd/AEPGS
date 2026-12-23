const { AppError } = require('../middleware/errorHandler');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const EPS = 0.05;
const VALID_SOURCES = ['official_pdf', 'ai_suggested', 'manual', 'none'];
const VALID_VERIFY = ['pending', 'verified', 'needs_review'];

/**
 * Validates unit-wise & optional topic-wise Syllabus Weightage (%) independently of Exam Marks.
 * Incomplete Drafts are allowed when requireComplete=false.
 */
const validateSyllabusWeightage = (units = [], { requireComplete = false } = {}) => {
  if (!Array.isArray(units) || units.length === 0) {
    if (requireComplete) throw new AppError('Syllabus must have at least one unit to approve weightage.', 400);
    return { totalPercentage: 0, isComplete: false, errors: [] };
  }

  const seenUnits = new Set();
  const errors = [];
  let totalPercentage = 0;
  let hasAnyWeightage = false;

  for (const u of units) {
    const uNum = Number(u.unitNumber);
    if (seenUnits.has(uNum)) {
      errors.push(`Duplicate unit number detected: Unit ${uNum}.`);
    }
    seenUnits.add(uNum);

    if (u.weightagePercentage !== null && u.weightagePercentage !== undefined && u.weightagePercentage !== '') {
      const pct = Number(u.weightagePercentage);
      if (Number.isNaN(pct) || pct < 0 || pct > 100) {
        errors.push(`Unit ${uNum}: weightage percentage must be between 0 and 100.`);
      } else {
        hasAnyWeightage = true;
        totalPercentage = round2(totalPercentage + pct);
      }

      // Validate topic-wise percentages if any topic under this unit sets a value
      const seenTopics = new Set();
      let topicSum = 0;
      let hasAnyTopicPct = false;
      for (const t of u.topics || []) {
        const tKey = String(t.title || '').trim().toLowerCase();
        if (tKey && seenTopics.has(tKey)) {
          errors.push(`Unit ${uNum}: duplicate topic "${t.title}".`);
        }
        if (tKey) seenTopics.add(tKey);

        if (t.weightagePercentage !== null && t.weightagePercentage !== undefined && t.weightagePercentage !== '') {
          const tPct = Number(t.weightagePercentage);
          if (Number.isNaN(tPct) || tPct < 0 || tPct > 100) {
            errors.push(`Unit ${uNum}, topic "${t.title}": weightage percentage must be between 0 and 100.`);
          } else {
            hasAnyTopicPct = true;
            topicSum = round2(topicSum + tPct);
          }
        }
      }

      if (hasAnyTopicPct && requireComplete && Math.abs(topicSum - pct) > EPS) {
        errors.push(
          `Unit ${uNum}: topic weightage total (${topicSum}%) must equal parent unit weightage (${pct}%).`
        );
      }
    }
  }

  const isComplete = hasAnyWeightage && Math.abs(totalPercentage - 100) <= EPS;
  if (requireComplete && !isComplete) {
    errors.push(`Total unit-wise syllabus weightage (${totalPercentage}%) must equal 100% before approval.`);
  }

  if (errors.length > 0 && requireComplete) {
    throw new AppError(errors.join(' | '), 400, { errors });
  }

  return { totalPercentage, isComplete, errors };
};

/**
 * Validates unit-wise & optional topic-wise Examination Marks independently of Syllabus Weightage (%).
 * Supports any examination total (25, 30, 40, 50, 60, 70, 75, 80, 100, etc.).
 */
const validateSyllabusExamMarks = (units = [], totalExamMarks = null, { requireComplete = false } = {}) => {
  const errors = [];
  const hasTotal = totalExamMarks !== null && totalExamMarks !== undefined && totalExamMarks !== '';
  const targetTotal = hasTotal ? Number(totalExamMarks) : null;

  if (hasTotal && (Number.isNaN(targetTotal) || targetTotal <= 0)) {
    errors.push('Total examination marks must be a positive number.');
  }

  let totalAllocated = 0;
  let hasAnyMarks = false;
  const seenUnits = new Set();

  for (const u of units || []) {
    const uNum = Number(u.unitNumber);
    if (seenUnits.has(uNum)) {
      errors.push(`Duplicate unit number detected: Unit ${uNum}.`);
    }
    seenUnits.add(uNum);

    if (u.examMarks !== null && u.examMarks !== undefined && u.examMarks !== '') {
      const m = Number(u.examMarks);
      if (Number.isNaN(m) || m < 0) {
        errors.push(`Unit ${uNum}: examination marks cannot be negative.`);
      } else {
        hasAnyMarks = true;
        totalAllocated = round2(totalAllocated + m);
      }

      let topicMarksSum = 0;
      let hasAnyTopicMarks = false;
      for (const t of u.topics || []) {
        if (t.examMarks !== null && t.examMarks !== undefined && t.examMarks !== '') {
          const tm = Number(t.examMarks);
          if (Number.isNaN(tm) || tm < 0) {
            errors.push(`Unit ${uNum}, topic "${t.title}": examination marks cannot be negative.`);
          } else {
            hasAnyTopicMarks = true;
            topicMarksSum = round2(topicMarksSum + tm);
          }
        }
      }

      if (hasAnyTopicMarks && requireComplete && Math.abs(topicMarksSum - m) > EPS) {
        errors.push(
          `Unit ${uNum}: topic examination marks total (${topicMarksSum}) must equal unit examination marks (${m}).`
        );
      }
    }
  }

  const isComplete = hasTotal && hasAnyMarks && Math.abs(totalAllocated - targetTotal) <= EPS;
  if (requireComplete) {
    if (!hasTotal) {
      errors.push('Total examination marks must be configured before approval.');
    } else if (!isComplete) {
      errors.push(
        `Total allocated examination marks (${totalAllocated}) must equal configured total (${targetTotal}) before approval.`
      );
    }
  }

  if (errors.length > 0 && requireComplete) {
    throw new AppError(errors.join(' | '), 400, { errors });
  }

  return { targetTotal, totalAllocated, isComplete, errors };
};

/**
 * Computes summary metrics for a syllabus distribution.
 */
const buildDistributionSummary = (syllabus) => {
  const units = syllabus.units || [];
  const weightage = validateSyllabusWeightage(units, { requireComplete: false });
  const marks = validateSyllabusExamMarks(units, syllabus.totalExamMarks, { requireComplete: false });

  return {
    totalUnits: units.length,
    totalTopics: units.reduce((sum, u) => sum + (u.topics?.length || 0), 0),
    totalWeightagePercentage: weightage.totalPercentage,
    weightageIsComplete: weightage.isComplete,
    weightageErrors: weightage.errors,
    weightageApprovalStatus: syllabus.weightageApprovalStatus || 'draft',
    totalExamMarks: marks.targetTotal,
    totalAllocatedExamMarks: marks.totalAllocated,
    marksIsComplete: marks.isComplete,
    marksErrors: marks.errors,
    marksApprovalStatus: syllabus.marksApprovalStatus || 'draft',
  };
};

/**
 * Equal-split AI fallback helper (strictly marked as ai_suggested, never official_pdf).
 * Does NOT use teaching hours.
 */
const buildEqualFallbackSuggestion = (units = [], totalExamMarks = null) => {
  const count = units.length || 1;
  const basePct = Math.floor(10000 / count) / 100;
  let pctUsed = 0;

  const hasTotal = totalExamMarks !== null && Number(totalExamMarks) > 0;
  const target = hasTotal ? Number(totalExamMarks) : 0;
  const baseMarks = hasTotal ? Math.floor(target / count) : 0;
  let marksUsed = 0;

  return units.map((u, idx) => {
    const isLast = idx === count - 1;
    const pct = isLast ? round2(100 - pctUsed) : basePct;
    pctUsed += pct;

    const marks = hasTotal ? (isLast ? round2(target - marksUsed) : baseMarks) : null;
    if (hasTotal) marksUsed += marks;

    return {
      unitNumber: u.unitNumber,
      weightagePercentage: pct,
      weightageSource: 'ai_suggested',
      examMarks: marks,
      marksSource: hasTotal ? 'ai_suggested' : 'none',
    };
  });
};

/**
 * Calls Gemini (backend-only) to suggest a separate unit-wise weightage (%) and optional examination marks distribution.
 * Never claims suggestions are official university data; never uses teaching hours.
 */
const suggestDistributionWithAI = async ({ subjectName, syllabus, totalExamMarks = null, target = 'both' }) => {
  const units = syllabus.units || [];
  if (units.length === 0) {
    throw new AppError('Add at least one syllabus unit before requesting AI recommendations.', 400);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      source: 'ai_fallback',
      model: 'equal_distribution',
      note: 'GEMINI_API_KEY is not configured. Returned an equal AI-recommended placeholder distribution for your review.',
      suggestions: buildEqualFallbackSuggestion(units, totalExamMarks),
    };
  }

  const preferredModel = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').replace(/^models\//, '');
  const candidateModels = Array.from(new Set([preferredModel, 'gemini-3.5-flash-lite', 'gemini-flash-latest']));

  const unitSummary = units.map((u) => ({
    unitNumber: u.unitNumber,
    title: u.title,
    topics: (u.topics || []).map((t) => t.title).slice(0, 12),
  }));

  const prompt = `You are an academic curriculum expert suggesting a balanced syllabus weightage (%) and/or examination marks distribution for "${subjectName || syllabus.title}".
STRICT RULES:
1. Do NOT use teaching hours. Base recommendations strictly on conceptual breadth and number of core topics.
2. Keep syllabus weightage (%) and examination marks SEPARATE.
3. Unit weightagePercentage values MUST sum to EXACTLY 100.
4. ${totalExamMarks ? `Unit examMarks values MUST sum to EXACTLY ${Number(totalExamMarks)}.` : 'Set examMarks to null because totalExamMarks was not specified.'}
5. Return ONLY valid JSON matching:
{
  "rationale": "brief 1-2 sentence explanation",
  "units": [
    { "unitNumber": 1, "weightagePercentage": 20, "examMarks": ${totalExamMarks ? 10 : 'null'} }
  ]
}
Target mode: ${target}
Units:
${JSON.stringify(unitSummary)}`;

  for (const model of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
      });
      if (!response.ok) {
        console.warn(`[Gemini Distribution] Model "${model}" returned HTTP ${response.status}`);
        if (response.status === 404 || response.status === 503) continue;
        throw new Error(`HTTP ${response.status}`);
      }
      const json = await response.json();
      const raw = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      if (!Array.isArray(parsed?.units) || parsed.units.length === 0) {
        throw new Error('Invalid AI suggestion payload.');
      }
      const suggestions = units.map((u) => {
        const match = parsed.units.find((x) => Number(x.unitNumber) === Number(u.unitNumber));
        return {
          unitNumber: u.unitNumber,
          weightagePercentage: match && match.weightagePercentage !== undefined ? round2(match.weightagePercentage) : null,
          weightageSource: match ? 'ai_suggested' : 'none',
          examMarks:
            totalExamMarks && match && match.examMarks !== null && match.examMarks !== undefined
              ? round2(match.examMarks)
              : null,
          marksSource: totalExamMarks && match && match.examMarks !== null ? 'ai_suggested' : 'none',
        };
      });
      return {
        source: 'gemini_ai',
        model,
        note: parsed.rationale || 'AI-recommended distribution based on unit conceptual scope (not official university data).',
        suggestions,
      };
    } catch (err) {
      if (err.name === 'AbortError') {
        console.warn(`[Gemini Distribution] Model "${model}" timed out.`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    source: 'ai_fallback',
    model: 'equal_distribution',
    note: 'Gemini AI was temporarily unavailable; returned an equal AI-recommended distribution for manual review.',
    suggestions: buildEqualFallbackSuggestion(units, totalExamMarks),
  };
};

/**
 * Sanitizes incoming unit/topic updates while strictly preserving valid source tags.
 */
const sanitizeSource = (src, val, fallback = 'manual') => {
  if (val === null || val === undefined || val === '') return 'none';
  return VALID_SOURCES.includes(src) && src !== 'none' ? src : fallback;
};

const sanitizeVerify = (v) => (VALID_VERIFY.includes(v) ? v : 'pending');

module.exports = {
  round2,
  validateSyllabusWeightage,
  validateSyllabusExamMarks,
  buildDistributionSummary,
  suggestDistributionWithAI,
  sanitizeSource,
  sanitizeVerify,
};
