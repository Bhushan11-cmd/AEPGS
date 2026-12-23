const { AppError } = require('../middleware/errorHandler');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const EPS = 0.05;

const normalizeTopicKey = (topic) => String(topic || '').trim().toLowerCase();

/**
 * Normalizes and validates unit-wise & optional topic-wise weightage configuration
 * for a PaperPattern. Total unit weightage must equal 100% (or totalMarks in marks mode).
 */
const normalizeAndValidateWeightage = ({ unitDistribution, weightageConfig, totalMarks, syllabus }) => {
  const numericTotalMarks = Number(totalMarks) || 0;
  const enabled = Boolean(weightageConfig?.enabled);
  const mode = weightageConfig?.mode === 'marks' ? 'marks' : 'percentage';
  const allowDeviation = Boolean(weightageConfig?.allowDeviation);
  const maxDeviationMarks = Math.max(0, Number(weightageConfig?.maxDeviationMarks || 0));

  const normalizedConfig = {
    enabled,
    mode,
    allowDeviation,
    maxDeviationMarks,
  };

  if (!enabled) {
    return {
      normalizedUnits: Array.isArray(unitDistribution) ? unitDistribution : [],
      normalizedConfig,
    };
  }

  if (numericTotalMarks <= 0) {
    throw new AppError('Total marks must be greater than 0 when weightage is enabled.', 400);
  }

  if (!Array.isArray(unitDistribution) || unitDistribution.length === 0) {
    throw new AppError('At least one unit weightage entry is required when weightage is enabled.', 400);
  }

  const syllabusUnitMap = new Map(
    (syllabus?.units || []).map((u) => [Number(u.unitNumber), u])
  );

  const seenUnits = new Set();
  const normalizedUnits = unitDistribution.map((u) => {
    const unitNumber = Number(u.unitNumber);
    if (!unitNumber || Number.isNaN(unitNumber) || unitNumber < 1) {
      throw new AppError('Each weightage entry must have a valid unitNumber (>= 1).', 400);
    }
    if (seenUnits.has(unitNumber)) {
      throw new AppError(`Duplicate weightage entry found for Unit ${unitNumber}.`, 400);
    }
    seenUnits.add(unitNumber);

    const sylUnit = syllabusUnitMap.get(unitNumber);
    const unitTitle = String(u.unitTitle || sylUnit?.title || `Unit ${unitNumber}`).trim();

    let percentage = 0;
    let targetMarks = 0;
    if (mode === 'marks') {
      targetMarks = round2(u.targetMarks);
      if (targetMarks < 0) {
        throw new AppError(`Unit ${unitNumber} target marks cannot be negative.`, 400);
      }
      percentage = round2((targetMarks / numericTotalMarks) * 100);
    } else {
      percentage = round2(u.percentage);
      if (percentage < 0 || percentage > 100) {
        throw new AppError(`Unit ${unitNumber} percentage must be between 0 and 100.`, 400);
      }
      targetMarks = round2((numericTotalMarks * percentage) / 100);
    }

    // Optional topic-wise weightage inside each unit
    const rawTopics = Array.isArray(u.topics)
      ? u.topics.filter((t) => t && String(t.topic || '').trim())
      : [];
    const hasTopicValues = rawTopics.some(
      (t) => Number(t.percentage || 0) > 0 || Number(t.targetMarks || 0) > 0
    );

    const normalizedTopics = [];
    if (hasTopicValues) {
      let topicPctSum = 0;
      let topicMarksSum = 0;

      for (const t of rawTopics) {
        const topicName = String(t.topic).trim();
        let tPct = 0;
        let tMarks = 0;
        if (mode === 'marks') {
          tMarks = round2(t.targetMarks);
          if (tMarks < 0) {
            throw new AppError(`Unit ${unitNumber} topic "${topicName}" marks cannot be negative.`, 400);
          }
          tPct = targetMarks > 0 ? round2((tMarks / targetMarks) * 100) : 0;
        } else {
          tPct = round2(t.percentage);
          if (tPct < 0 || tPct > 100) {
            throw new AppError(`Unit ${unitNumber} topic "${topicName}" percentage must be between 0 and 100.`, 400);
          }
          tMarks = round2((targetMarks * tPct) / 100);
        }
        topicPctSum += tPct;
        topicMarksSum += tMarks;
        normalizedTopics.push({
          topic: topicName,
          percentage: tPct,
          targetMarks: tMarks,
        });
      }

      if (mode === 'marks') {
        if (Math.abs(topicMarksSum - targetMarks) > EPS) {
          throw new AppError(
            `Unit ${unitNumber} topic weightage total (${round2(topicMarksSum)} marks) must equal unit target marks (${targetMarks} marks).`,
            400
          );
        }
      } else if (Math.abs(topicPctSum - 100) > EPS) {
        throw new AppError(
          `Unit ${unitNumber} topic weightage total (${round2(topicPctSum)}%) must equal 100%.`,
          400
        );
      }
    }

    return {
      unitNumber,
      unitTitle,
      minQuestions: Math.max(0, Number(u.minQuestions || 0)),
      maxQuestions: Math.max(0, Number(u.maxQuestions || 0)),
      targetMarks,
      percentage,
      topics: normalizedTopics,
    };
  });

  normalizedUnits.sort((a, b) => a.unitNumber - b.unitNumber);

  const pctSum = round2(normalizedUnits.reduce((s, u) => s + u.percentage, 0));
  const marksSum = round2(normalizedUnits.reduce((s, u) => s + u.targetMarks, 0));

  if (mode === 'marks') {
    if (Math.abs(marksSum - numericTotalMarks) > EPS) {
      throw new AppError(
        `Total unit marks (${marksSum}) must equal paper total marks (${numericTotalMarks}) so weightage equals 100%.`,
        400
      );
    }
  } else if (Math.abs(pctSum - 100) > EPS) {
    throw new AppError(
      `Total unit weightage (${pctSum}%) must equal 100%.`,
      400
    );
  }

  return { normalizedUnits, normalizedConfig };
};

/**
 * Checks whether a question matches a pattern section's structural constraints.
 */
const questionMatchesSection = (q, sec) => {
  const typeOk = sec.questionType === 'Any' || q.questionType === sec.questionType;
  const marksOk = q.marks === sec.marksPerQuestion;
  const unitOk = !sec.allowedUnits?.length || sec.allowedUnits.includes(q.unitNumber);
  const diffOk = !sec.allowedDifficulties?.length || sec.allowedDifficulties.includes(q.difficulty);
  return typeOk && marksOk && unitOk && diffOk;
};

/**
 * Pre-flight availability check covering sections, units, and optional topics.
 */
const checkWeightageAvailability = ({ approvedPool, pattern, numSets = 3, useWeightage = null }) => {
  const setCount = Math.max(3, Number(numSets) || 3);
  const preventRepeat = pattern.preventRepeatAcrossSets !== false;
  const weightageActive =
    useWeightage !== null
      ? Boolean(useWeightage) && Boolean(pattern.unitDistribution?.length)
      : Boolean(pattern.weightageConfig?.enabled) && Boolean(pattern.unitDistribution?.length);

  const totalPrintedMarksPerSet = (pattern.sections || []).reduce(
    (s, sec) => s + Number(sec.numQuestions) * Number(sec.marksPerQuestion),
    0
  );
  const minSectionMark = Math.max(
    1,
    Math.min(...(pattern.sections || []).map((s) => Number(s.marksPerQuestion || 1)))
  );

  // 1. Section-level availability
  const sectionChecks = (pattern.sections || []).map((sec) => {
    const matching = approvedPool.filter((q) => questionMatchesSection(q, sec));
    const needed = preventRepeat ? sec.numQuestions * setCount : sec.numQuestions;
    const deficit = Math.max(0, needed - matching.length);
    return {
      section: sec.sectionName,
      questionType: sec.questionType,
      marksPerQuestion: sec.marksPerQuestion,
      allowedUnits: sec.allowedUnits?.length ? sec.allowedUnits : 'All',
      available: matching.length,
      needed,
      deficit,
      sufficient: deficit === 0,
    };
  });

  const shortfalls = sectionChecks
    .filter((s) => !s.sufficient)
    .map((s) => ({
      type: 'section',
      section: s.section,
      questionType: s.questionType,
      marksPerQuestion: s.marksPerQuestion,
      allowedUnits: s.allowedUnits,
      available: s.available,
      needed: s.needed,
      deficit: s.deficit,
      message: `Section ${s.section} (${s.questionType}, ${s.marksPerQuestion}m): need ${s.needed}, have ${s.available} (missing ${s.deficit})`,
    }));

  // 2. Unit-wise and optional topic-wise availability
  const unitChecks = [];
  if (weightageActive) {
    const unitPoolFactor = preventRepeat ? setCount : 1;

    for (const u of pattern.unitDistribution) {
      const unitNum = Number(u.unitNumber);
      const targetMarks =
        Number(u.targetMarks) > 0
          ? round2(u.targetMarks)
          : round2(((Number(u.percentage) || 0) * pattern.totalMarks) / 100);
      const percentage =
        Number(u.percentage) > 0
          ? round2(u.percentage)
          : pattern.totalMarks > 0
          ? round2((targetMarks / pattern.totalMarks) * 100)
          : 0;

      const requiredMarksTotal = round2(targetMarks * unitPoolFactor);

      // Eligible approved questions belonging to this unit that fit at least one section
      const unitQuestions = approvedPool.filter(
        (q) =>
          Number(q.unitNumber) === unitNum &&
          (pattern.sections || []).some((sec) => questionMatchesSection(q, sec))
      );
      const availableMarks = round2(unitQuestions.reduce((s, q) => s + Number(q.marks || 0), 0));
      const availableQuestions = unitQuestions.length;

      // Approximate minimum questions needed using the unit's average marks or smallest section marks
      const avgMark =
        availableQuestions > 0
          ? availableMarks / availableQuestions
          : minSectionMark;
      const missingMarks = Math.max(0, round2(requiredMarksTotal - availableMarks));
      const neededQuestionsApprox = targetMarks > 0 ? Math.max(1, Math.ceil(requiredMarksTotal / Math.max(1, avgMark))) : 0;
      const missingQuestions =
        missingMarks > 0
          ? Math.max(1, Math.ceil(missingMarks / Math.max(1, minSectionMark)))
          : 0;
      const unitSufficient = targetMarks <= 0 || availableMarks + EPS >= requiredMarksTotal;

      // Topic checks inside unit
      const topicChecks = [];
      for (const t of u.topics || []) {
        const tTargetMarks =
          Number(t.targetMarks) > 0
            ? round2(t.targetMarks)
            : round2((targetMarks * (Number(t.percentage) || 0)) / 100);
        const tPercentage =
          Number(t.percentage) > 0
            ? round2(t.percentage)
            : targetMarks > 0
            ? round2((tTargetMarks / targetMarks) * 100)
            : 0;

        if (tTargetMarks <= 0) continue;

        const tKey = normalizeTopicKey(t.topic);
        const topicQuestions = unitQuestions.filter((q) => normalizeTopicKey(q.topic) === tKey);
        const tAvailMarks = round2(topicQuestions.reduce((s, q) => s + Number(q.marks || 0), 0));
        const tRequiredMarksTotal = round2(tTargetMarks * unitPoolFactor);
        const tMissingMarks = Math.max(0, round2(tRequiredMarksTotal - tAvailMarks));
        const tSufficient = tAvailMarks + EPS >= tRequiredMarksTotal;
        const tMissingQs =
          tMissingMarks > 0 ? Math.max(1, Math.ceil(tMissingMarks / Math.max(1, minSectionMark))) : 0;

        topicChecks.push({
          topic: t.topic,
          percentage: tPercentage,
          targetMarks: tTargetMarks,
          requiredMarksTotal: tRequiredMarksTotal,
          availableMarks: tAvailMarks,
          availableQuestions: topicQuestions.length,
          missingMarks: tMissingMarks,
          missingQuestions: tMissingQs,
          sufficient: tSufficient,
        });

        if (!tSufficient) {
          shortfalls.push({
            type: 'topic',
            unitNumber: unitNum,
            topic: t.topic,
            needed: tRequiredMarksTotal,
            available: tAvailMarks,
            deficit: tMissingMarks,
            missingQuestions: tMissingQs,
            message: `Unit ${unitNum} — Topic "${t.topic}": need ${tRequiredMarksTotal} marks across ${unitPoolFactor} set(s), have ${tAvailMarks} marks in ${topicQuestions.length} question(s) (missing ~${tMissingQs} Q / ${tMissingMarks}m)`,
          });
        }
      }

      unitChecks.push({
        unitNumber: unitNum,
        unitTitle: u.unitTitle || `Unit ${unitNum}`,
        percentage,
        targetMarks,
        requiredMarksTotal,
        availableMarks,
        availableQuestions,
        neededQuestionsApprox,
        missingMarks,
        missingQuestions,
        sufficient: unitSufficient,
        topicChecks,
      });

      if (!unitSufficient) {
        shortfalls.push({
          type: 'unit',
          unitNumber: unitNum,
          unitTitle: u.unitTitle || `Unit ${unitNum}`,
          needed: requiredMarksTotal,
          available: availableMarks,
          deficit: missingMarks,
          missingQuestions,
          message: `Unit ${unitNum} (${u.unitTitle || 'Unit ' + unitNum}): need ${requiredMarksTotal} marks across ${unitPoolFactor} set(s), have ${availableMarks} marks in ${availableQuestions} question(s) (missing ~${missingQuestions} Q / ${missingMarks}m)`,
        });
      }
    }
  }

  const isReady = shortfalls.length === 0;

  return {
    isReady,
    weightageEnabled: weightageActive,
    preventRepeatAcrossSets: preventRepeat,
    numSets: setCount,
    totalPaperMarks: Number(pattern.totalMarks) || 0,
    totalPrintedMarksPerSet,
    sectionChecks,
    unitChecks,
    shortfalls,
  };
};

/**
 * Computes detailed unit-wise, topic-wise, and compliance summary for a generated PaperSet.
 */
const computeSetWeightageSummary = (paperSet, pattern) => {
  const allQuestions = (paperSet.sections || []).flatMap((sec) => sec.questions || []);
  const totalPaperMarks = Number(paperSet.totalMarks || pattern?.totalMarks || 0);
  const totalPrintedMarks = round2(allQuestions.reduce((s, q) => s + Number(q.marks || 0), 0));

  const actualByUnit = new Map();
  const countByUnit = new Map();
  const topicMap = new Map();

  for (const q of allQuestions) {
    const uNum = Number(q.unitNumber);
    const marks = Number(q.marks || 0);
    actualByUnit.set(uNum, round2((actualByUnit.get(uNum) || 0) + marks));
    countByUnit.set(uNum, (countByUnit.get(uNum) || 0) + 1);

    const tName = String(q.topic || 'Unspecified').trim();
    const tKey = `${uNum}::${normalizeTopicKey(tName)}`;
    const prev = topicMap.get(tKey) || { unitNumber: uNum, topic: tName, questionCount: 0, marks: 0 };
    prev.questionCount += 1;
    prev.marks = round2(prev.marks + marks);
    topicMap.set(tKey, prev);
  }

  const configuredUnits = Array.isArray(pattern?.unitDistribution) ? pattern.unitDistribution : [];
  const allowDeviation = Boolean(pattern?.weightageConfig?.allowDeviation);
  const tolerance = allowDeviation ? Math.max(0, Number(pattern?.weightageConfig?.maxDeviationMarks || 0)) : EPS;

  let units = [];
  if (configuredUnits.length > 0) {
    const seen = new Set();
    units = configuredUnits.map((u) => {
      const uNum = Number(u.unitNumber);
      seen.add(uNum);
      const targetMarks =
        Number(u.targetMarks) > 0
          ? round2(u.targetMarks)
          : round2(((Number(u.percentage) || 0) * totalPaperMarks) / 100);
      const targetPercentage =
        Number(u.percentage) > 0
          ? round2(u.percentage)
          : totalPaperMarks > 0
          ? round2((targetMarks / totalPaperMarks) * 100)
          : 0;
      const actualMarks = actualByUnit.get(uNum) || 0;
      const actualPercentage = totalPrintedMarks > 0 ? round2((actualMarks / totalPrintedMarks) * 100) : 0;
      const diff = round2(actualMarks - targetMarks);
      const withinTolerance = Math.abs(diff) <= tolerance || (totalPrintedMarks > totalPaperMarks && actualMarks >= targetMarks);
      return {
        unitNumber: uNum,
        unitTitle: u.unitTitle || `Unit ${uNum}`,
        targetPercentage,
        targetMarks,
        actualMarks,
        actualPercentage,
        difference: diff,
        questionCount: countByUnit.get(uNum) || 0,
        compliant: withinTolerance,
      };
    });

    // Include any extra units present in the set that were not configured
    for (const [uNum, marks] of actualByUnit.entries()) {
      if (!seen.has(uNum)) {
        units.push({
          unitNumber: uNum,
          unitTitle: `Unit ${uNum}`,
          targetPercentage: 0,
          targetMarks: 0,
          actualMarks: marks,
          actualPercentage: totalPrintedMarks > 0 ? round2((marks / totalPrintedMarks) * 100) : 0,
          difference: marks,
          questionCount: countByUnit.get(uNum) || 0,
          compliant: false,
        });
      }
    }
    units.sort((a, b) => a.unitNumber - b.unitNumber);
  } else {
    units = Array.from(actualByUnit.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([uNum, marks]) => ({
        unitNumber: uNum,
        unitTitle: `Unit ${uNum}`,
        targetPercentage: 0,
        targetMarks: 0,
        actualMarks: marks,
        actualPercentage: totalPrintedMarks > 0 ? round2((marks / totalPrintedMarks) * 100) : 0,
        difference: 0,
        questionCount: countByUnit.get(uNum) || 0,
        compliant: true,
      }));
  }

  const topicDistribution = Array.from(topicMap.values()).sort(
    (a, b) => a.unitNumber - b.unitNumber || b.marks - a.marks
  );

  const weightageEnabled = Boolean(pattern?.weightageConfig?.enabled) && configuredUnits.length > 0;
  const isCompliant = !weightageEnabled || units.every((u) => u.compliant);

  return {
    weightageEnabled,
    totalPaperMarks,
    totalPrintedMarks,
    hasOptionalMarks: totalPrintedMarks > totalPaperMarks,
    isCompliant,
    complianceStatus: !weightageEnabled
      ? 'Not Configured'
      : isCompliant
      ? 'Compliant'
      : 'Deviation Detected',
    units,
    topicDistribution,
  };
};

module.exports = {
  round2,
  normalizeTopicKey,
  normalizeAndValidateWeightage,
  questionMatchesSection,
  checkWeightageAvailability,
  computeSetWeightageSummary,
};
