const Question = require('../models/Question');
const { AppError } = require('../middleware/errorHandler');
const { validatePaperBatch } = require('./paperValidator');
const {
  checkWeightageAvailability,
  questionMatchesSection,
  normalizeTopicKey,
  round2,
} = require('./weightageService');

const shuffleArray = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/**
 * Fetches approved questions matching department, subject, syllabus version, and language.
 */
const fetchApprovedPool = async ({ departmentId, subjectId, syllabusVersion, language = 'English' }) => {
  const query = {
    departmentId,
    subjectId,
    syllabusVersion,
    approvalStatus: 'Approved',
  };
  if (language && language !== 'Mixed') {
    query.language = { $in: [language, 'Mixed'] };
  }
  return Question.find(query).lean();
};

/**
 * Builds the target remaining-marks maps for units and optional topics for a single set.
 */
const buildWeightageTargets = (pattern) => {
  const unitRemaining = new Map();
  const topicRemaining = new Map();
  const configuredUnits = Array.isArray(pattern.unitDistribution) ? pattern.unitDistribution : [];

  for (const u of configuredUnits) {
    const uNum = Number(u.unitNumber);
    const targetMarks =
      Number(u.targetMarks) > 0
        ? round2(u.targetMarks)
        : round2(((Number(u.percentage) || 0) * Number(pattern.totalMarks || 0)) / 100);
    unitRemaining.set(uNum, targetMarks);

    for (const t of u.topics || []) {
      const tTarget =
        Number(t.targetMarks) > 0
          ? round2(t.targetMarks)
          : round2((targetMarks * (Number(t.percentage) || 0)) / 100);
      if (tTarget > 0) {
        topicRemaining.set(`${uNum}::${normalizeTopicKey(t.topic)}`, tTarget);
      }
    }
  }

  return { unitRemaining, topicRemaining };
};

/**
 * Rule-based & weightage-aware multi-set paper generator.
 * Never relaxes pattern or weightage constraints silently; reports exact shortfalls if bank is insufficient.
 */
const generatePaperSets = async ({
  departmentId,
  subjectId,
  syllabusVersion,
  pattern,
  language = 'English',
  numSets = 3,
  useWeightage = null,
}) => {
  const setCount = Math.max(3, Number(numSets) || 3);
  const weightageActive =
    useWeightage !== null
      ? Boolean(useWeightage) && Boolean(pattern.weightageConfig?.enabled) && Boolean(pattern.unitDistribution?.length)
      : Boolean(pattern.weightageConfig?.enabled) && Boolean(pattern.unitDistribution?.length);

  const approvedPool = await fetchApprovedPool({
    departmentId,
    subjectId,
    syllabusVersion,
    language,
  });

  if (approvedPool.length === 0) {
    throw new AppError(
      `No approved questions found for syllabus version "${syllabusVersion}" in language "${language}".`,
      400,
      {
        shortfalls: [
          {
            type: 'section',
            section: 'All',
            needed: pattern.sections.reduce((s, sec) => s + sec.numQuestions * setCount, 0),
            available: 0,
            deficit: pattern.sections.reduce((s, sec) => s + sec.numQuestions * setCount, 0),
          },
        ],
      }
    );
  }

  // Pre-flight feasibility check (sections + units + optional topics)
  const availability = checkWeightageAvailability({
    approvedPool,
    pattern,
    numSets: setCount,
    useWeightage: weightageActive,
  });

  if (!availability.isReady) {
    const summary = availability.shortfalls.map((s) => s.message).join(' | ');
    throw new AppError(
      `Insufficient approved questions to generate ${setCount} distinct sets${
        weightageActive ? ' matching configured unit weightage' : ''
      }. ${summary}`,
      400,
      { shortfalls: availability.shortfalls, availability }
    );
  }

  const setLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const allowDeviation = Boolean(pattern.weightageConfig?.allowDeviation);
  const maxAttempts = weightageActive ? 15 : 1;

  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const usedAcrossSets = new Set();
      const generatedSets = [];

      // Process larger-mark sections first when weightage is active so exact marks fill cleanly
      const indexedSections = pattern.sections.map((sec, originalIdx) => ({ sec, originalIdx }));
      const generationOrder = weightageActive
        ? [...indexedSections].sort((a, b) => Number(b.sec.marksPerQuestion) - Number(a.sec.marksPerQuestion))
        : indexedSections;

      for (let sIdx = 0; sIdx < setCount; sIdx++) {
        const setName = `Set ${setLetters[sIdx] || sIdx + 1}`;
        const usedInThisSet = new Set();
        const usedTopicsInSet = new Map();
        const builtSectionsByIdx = new Array(pattern.sections.length);
        const { unitRemaining, topicRemaining } = buildWeightageTargets(pattern);

        for (const { sec, originalIdx } of generationOrder) {
          const adv = sec.advancedSettings || {};
          let candidates = approvedPool.filter((q) => {
            const idStr = String(q._id);
            if (usedInThisSet.has(idStr)) return false;
            if (pattern.preventRepeatAcrossSets && usedAcrossSets.has(idStr)) return false;
            return questionMatchesSection(q, sec);
          });

          const selectionMode = adv.questionSelection?.enabled ? adv.questionSelection.mode : 'balanced';
          if (selectionMode === 'manual') {
            candidates.sort((a, b) => String(a.questionCode || '').localeCompare(String(b.questionCode || '')));
          } else {
            candidates = shuffleArray(candidates);
          }

          const selected = [];
          const unitCountsInSec = new Map();
          const topicCountsInSec = new Map();

          const maxPerTopic = adv.topicRestrictions?.enabled
            ? adv.topicRestrictions.avoidRepeatedTopics
              ? 1
              : Number(adv.topicRestrictions.maxPerTopic || 999)
            : adv.questionSelection?.enabled && adv.questionSelection.avoidRepeatedTopics
            ? 1
            : weightageActive
            ? 1
            : 999;

          const scoreWeightageCandidate = (q) => {
            const uNum = Number(q.unitNumber);
            const marks = Number(q.marks || 0);
            const uRem = unitRemaining.has(uNum) ? unitRemaining.get(uNum) : -999;
            const tKey = `${uNum}::${normalizeTopicKey(q.topic)}`;
            const tRem = topicRemaining.has(tKey) ? topicRemaining.get(tKey) : 0;
            const topicRepeatCount = usedTopicsInSet.get(normalizeTopicKey(q.topic)) || 0;

            // Strongly prefer units whose remaining target marks >= question marks
            const exactFit = uRem > 0 && Math.abs(uRem - marks) < 0.01 ? 1000 : 0;
            const fitsWithoutOvershoot = uRem >= marks ? 500 : 0;
            const topicFit = tRem >= marks ? 250 : tRem > 0 ? 100 : 0;
            const unitDeficitScore = Math.max(0, uRem) * 10;
            const overshootPenalty = uRem < marks ? (marks - Math.max(0, uRem)) * 40 : 0;
            const repeatTopicPenalty = topicRepeatCount * 35;

            return exactFit + fitsWithoutOvershoot + topicFit + unitDeficitScore - overshootPenalty - repeatTopicPenalty;
          };

          const pickFromPool = (poolList, predicate = () => true) => {
            const eligible = poolList.filter((q) => {
              if (!predicate(q)) return false;
              const topicKey = normalizeTopicKey(q.topic);
              return (topicCountsInSec.get(topicKey) || 0) < maxPerTopic;
            });
            const source = eligible.length > 0 ? eligible : poolList.filter(predicate);
            if (source.length === 0) return null;

            if (weightageActive) {
              source.sort((a, b) => scoreWeightageCandidate(b) - scoreWeightageCandidate(a));
            } else if (selectionMode === 'balanced') {
              source.sort((a, b) => {
                const uDiff = (unitCountsInSec.get(a.unitNumber) || 0) - (unitCountsInSec.get(b.unitNumber) || 0);
                if (uDiff !== 0) return uDiff;
                const tA = topicCountsInSec.get(normalizeTopicKey(a.topic)) || 0;
                const tB = topicCountsInSec.get(normalizeTopicKey(b.topic)) || 0;
                return tA - tB;
              });
            }

            const picked = source[0];
            const idxInCand = candidates.findIndex((c) => String(c._id) === String(picked._id));
            if (idxInCand !== -1) candidates.splice(idxInCand, 1);

            selected.push(picked);
            const pUnit = Number(picked.unitNumber);
            const pMarks = Number(picked.marks || 0);
            const pTopicKey = normalizeTopicKey(picked.topic);
            unitCountsInSec.set(pUnit, (unitCountsInSec.get(pUnit) || 0) + 1);
            topicCountsInSec.set(pTopicKey, (topicCountsInSec.get(pTopicKey) || 0) + 1);
            usedTopicsInSet.set(pTopicKey, (usedTopicsInSet.get(pTopicKey) || 0) + 1);

            if (weightageActive) {
              if (unitRemaining.has(pUnit)) {
                unitRemaining.set(pUnit, round2(unitRemaining.get(pUnit) - pMarks));
              }
              const fullTopicKey = `${pUnit}::${pTopicKey}`;
              if (topicRemaining.has(fullTopicKey)) {
                topicRemaining.set(fullTopicKey, round2(topicRemaining.get(fullTopicKey) - pMarks));
              }
            }

            const pickedId = String(picked._id);
            usedInThisSet.add(pickedId);
            if (pattern.preventRepeatAcrossSets) usedAcrossSets.add(pickedId);
            return picked;
          };

          // 1. Honor section-level unit-wise distribution if explicitly enabled on the section
          if (adv.unitDistribution?.enabled && Array.isArray(adv.unitDistribution.units)) {
            for (const uSpec of adv.unitDistribution.units) {
              const targetCount = Number(uSpec.count || 0);
              for (let k = 0; k < targetCount && selected.length < sec.numQuestions; k++) {
                const picked = pickFromPool(candidates, (q) => q.unitNumber === Number(uSpec.unitNumber));
                if (!picked) {
                  throw new AppError(
                    `Insufficient approved questions in Unit ${uSpec.unitNumber} for ${setName} Question ${sec.sectionName}.`,
                    400
                  );
                }
              }
            }
          }

          // 2. Honor section-level difficulty distribution if enabled
          if (adv.difficultyDistribution?.enabled && selected.length < sec.numQuestions) {
            const diffTargets = [
              ['Easy', Number(adv.difficultyDistribution.Easy || 0)],
              ['Medium', Number(adv.difficultyDistribution.Medium || 0)],
              ['Hard', Number(adv.difficultyDistribution.Hard || 0)],
            ];
            for (const [diffLabel, count] of diffTargets) {
              const alreadyHave = selected.filter((q) => q.difficulty === diffLabel).length;
              const needed = Math.max(0, count - alreadyHave);
              for (let k = 0; k < needed && selected.length < sec.numQuestions; k++) {
                pickFromPool(candidates, (q) => q.difficulty === diffLabel);
              }
            }
          }

          // 3. Fill any remaining slots up to sec.numQuestions
          while (selected.length < sec.numQuestions && candidates.length > 0) {
            pickFromPool(candidates);
          }

          if (selected.length < sec.numQuestions) {
            throw new AppError(
              `Could not complete ${setName} Question ${sec.sectionName}: needed ${sec.numQuestions}, found ${selected.length}.`,
              400
            );
          }

          // 4. Honor question ordering if enabled
          let orderedSelected = [...selected];
          if (adv.questionOrdering?.enabled) {
            if (adv.questionOrdering.mode === 'bank_order') {
              orderedSelected.sort((a, b) => String(a.questionCode || '').localeCompare(String(b.questionCode || '')));
            } else if (adv.questionOrdering.mode === 'shuffle') {
              orderedSelected = shuffleArray(orderedSelected);
            } else if (adv.questionOrdering.mode === 'shuffle_within_type') {
              const byType = new Map();
              for (const q of orderedSelected) {
                if (!byType.has(q.questionType)) byType.set(q.questionType, []);
                byType.get(q.questionType).push(q);
              }
              orderedSelected = [];
              for (const group of byType.values()) {
                orderedSelected.push(...shuffleArray(group));
              }
            }
          }

          const instructionParts = [
            sec.instructions ||
              (sec.optionalCount > 0
                ? `Attempt any ${sec.compulsoryCount} out of ${sec.numQuestions} questions. (${sec.marksPerQuestion} marks each)`
                : `Attempt all ${sec.compulsoryCount} questions. (${sec.marksPerQuestion} marks each)`),
          ];
          if (adv.internalChoiceSettings?.enabled && Array.isArray(adv.internalChoiceSettings.groups) && adv.internalChoiceSettings.groups.length > 0) {
            const icSummary = adv.internalChoiceSettings.groups
              .map((g) => g.label || `OR group (${g.optionCount || 2} options)`)
              .join('; ');
            instructionParts.push(`Internal Choices: ${icSummary}`);
          }
          if (adv.negativeMarking?.enabled && Number(adv.negativeMarking.marksPerWrong) > 0) {
            instructionParts.push(`Negative Marking: -${adv.negativeMarking.marksPerWrong} mark(s) per incorrect answer.`);
          }
          if (adv.additionalInstructions?.enabled && adv.additionalInstructions.text) {
            instructionParts.push(adv.additionalInstructions.text);
          }
          const sectionInstructions = instructionParts.filter(Boolean).join(' | ');

          builtSectionsByIdx[originalIdx] = {
            sectionName: sec.sectionName,
            title: sec.title || `Question ${sec.sectionName}`,
            questionType: sec.questionType,
            instructions: sectionInstructions,
            marksPerQuestion: sec.marksPerQuestion,
            compulsoryCount: sec.compulsoryCount,
            optionalCount: sec.optionalCount || 0,
            totalSectionMarks: sec.totalSectionMarks,
            questions: orderedSelected.map((q) => ({
              questionId: q._id,
              questionCode: q.questionCode,
              questionType: q.questionType,
              questionText: q.questionText,
              options: q.options || [],
              marks: q.marks,
              unitNumber: q.unitNumber,
              topic: q.topic,
              difficulty: q.difficulty,
              bloomLevel: q.bloomLevel,
            })),
          };
        }

        // Assign sequential question numbers in the original pattern section order
        let qCounter = 1;
        for (const secObj of builtSectionsByIdx) {
          for (const q of secObj.questions) {
            q.questionNumber = `Q${qCounter++}`;
          }
        }

        generatedSets.push({
          setName,
          departmentId,
          subjectId,
          totalMarks: pattern.totalMarks,
          durationMinutes: pattern.durationMinutes,
          sections: builtSectionsByIdx,
        });
      }

      const validation = validatePaperBatch(generatedSets, pattern, { useWeightage: weightageActive });
      if (!validation.allValid) {
        if (weightageActive && attempt < maxAttempts - 1) {
          lastError = new AppError(
            'Could not satisfy exact unit-wise weightage across all sets with the available approved question mark combinations.',
            400,
            { validation, availability }
          );
          continue;
        }
        const failedChecks = validation.setReports
          .flatMap((r) =>
            r.checks
              .filter((c) => !c.passed)
              .map((c) => `${r.setName} — ${c.name}: ${c.detail}`)
          )
          .join(' | ');
        throw new AppError(
          `Generated paper sets failed strict validation. ${failedChecks}`,
          400,
          { validation, availability }
        );
      }

      const weightageSummary = validation.setReports.map((r) => ({
        setName: r.setName,
        ...r.weightageSummary,
      }));

      return { generatedSets, validation, availability, weightageSummary, useWeightage: weightageActive };
    } catch (err) {
      lastError = err;
      if (!weightageActive || allowDeviation || attempt === maxAttempts - 1) {
        throw err;
      }
    }
  }

  throw lastError || new AppError('Failed to generate paper sets.', 400);
};

module.exports = { generatePaperSets, fetchApprovedPool };
