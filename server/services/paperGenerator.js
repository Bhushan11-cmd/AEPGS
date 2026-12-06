const Question = require('../models/Question');
const { AppError } = require('../middleware/errorHandler');
const { validatePaperBatch } = require('./paperValidator');

const shuffleArray = (arr) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

/**
 * Rule-based multi-set paper generator.
 * Never relaxes pattern constraints; reports exact shortfalls if bank is insufficient.
 */
const generatePaperSets = async ({
  departmentId,
  subjectId,
  syllabusVersion,
  pattern,
  language = 'English',
  numSets = 3,
}) => {
  const setCount = Math.max(3, Number(numSets) || 3);

  // Fetch only Approved questions matching department, subject, syllabusVersion, and language
  const query = {
    departmentId,
    subjectId,
    syllabusVersion,
    approvalStatus: 'Approved',
  };
  if (language && language !== 'Mixed') {
    query.language = { $in: [language, 'Mixed'] };
  }

  const approvedPool = await Question.find(query).lean();

  if (approvedPool.length === 0) {
    throw new AppError(
      `No approved questions found for syllabus version "${syllabusVersion}" in language "${language}".`,
      400,
      { shortfalls: [{ section: 'All', needed: pattern.sections.reduce((s, sec) => s + sec.numQuestions * setCount, 0), available: 0 }] }
    );
  }

  // Pre-flight feasibility check per section
  const shortfalls = [];
  for (const sec of pattern.sections) {
    const matching = approvedPool.filter((q) => {
      const typeOk = sec.questionType === 'Any' || q.questionType === sec.questionType;
      const marksOk = q.marks === sec.marksPerQuestion;
      const unitOk = !sec.allowedUnits?.length || sec.allowedUnits.includes(q.unitNumber);
      const diffOk = !sec.allowedDifficulties?.length || sec.allowedDifficulties.includes(q.difficulty);
      return typeOk && marksOk && unitOk && diffOk;
    });

    const requiredTotal = pattern.preventRepeatAcrossSets
      ? sec.numQuestions * setCount
      : sec.numQuestions;

    if (matching.length < requiredTotal) {
      shortfalls.push({
        section: sec.sectionName,
        questionType: sec.questionType,
        marksPerQuestion: sec.marksPerQuestion,
        allowedUnits: sec.allowedUnits?.length ? sec.allowedUnits : 'All',
        available: matching.length,
        needed: requiredTotal,
        deficit: requiredTotal - matching.length,
      });
    }
  }

  if (shortfalls.length > 0) {
    const summary = shortfalls
      .map(
        (s) =>
          `Section ${s.section} (${s.questionType}, ${s.marksPerQuestion}m): need ${s.needed}, have ${s.available} (add ${s.deficit} more)`
      )
      .join(' | ');
    throw new AppError(`Insufficient approved questions to generate ${setCount} distinct sets. ${summary}`, 400, {
      shortfalls,
    });
  }

  const setLetters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const usedAcrossSets = new Set();
  const generatedSets = [];

  for (let sIdx = 0; sIdx < setCount; sIdx++) {
    const setName = `Set ${setLetters[sIdx] || sIdx + 1}`;
    const usedInThisSet = new Set();
    const builtSections = [];
    let qCounter = 1;

    for (const sec of pattern.sections) {
      const adv = sec.advancedSettings || {};
      let candidates = approvedPool.filter((q) => {
        const idStr = String(q._id);
        if (usedInThisSet.has(idStr)) return false;
        if (pattern.preventRepeatAcrossSets && usedAcrossSets.has(idStr)) return false;
        const typeOk = sec.questionType === 'Any' || q.questionType === sec.questionType;
        const marksOk = q.marks === sec.marksPerQuestion;
        const unitOk = !sec.allowedUnits?.length || sec.allowedUnits.includes(q.unitNumber);
        const diffOk = !sec.allowedDifficulties?.length || sec.allowedDifficulties.includes(q.difficulty);
        return typeOk && marksOk && unitOk && diffOk;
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
        : 999;

      const pickFromPool = (poolList, predicate = () => true) => {
        const eligible = poolList.filter((q) => {
          if (!predicate(q)) return false;
          const topicKey = String(q.topic || '').toLowerCase();
          return (topicCountsInSec.get(topicKey) || 0) < maxPerTopic;
        });
        const source = eligible.length > 0 ? eligible : poolList.filter(predicate);
        if (source.length === 0) return null;

        if (selectionMode === 'balanced') {
          source.sort((a, b) => {
            const uDiff = (unitCountsInSec.get(a.unitNumber) || 0) - (unitCountsInSec.get(b.unitNumber) || 0);
            if (uDiff !== 0) return uDiff;
            const tA = topicCountsInSec.get(String(a.topic || '').toLowerCase()) || 0;
            const tB = topicCountsInSec.get(String(b.topic || '').toLowerCase()) || 0;
            return tA - tB;
          });
        }
        const picked = source[0];
        const idxInCand = candidates.findIndex((c) => String(c._id) === String(picked._id));
        if (idxInCand !== -1) candidates.splice(idxInCand, 1);

        selected.push(picked);
        unitCountsInSec.set(picked.unitNumber, (unitCountsInSec.get(picked.unitNumber) || 0) + 1);
        const tKey = String(picked.topic || '').toLowerCase();
        topicCountsInSec.set(tKey, (topicCountsInSec.get(tKey) || 0) + 1);
        const pickedId = String(picked._id);
        usedInThisSet.add(pickedId);
        if (pattern.preventRepeatAcrossSets) usedAcrossSets.add(pickedId);
        return picked;
      };

      // 1. Honor unit-wise distribution if enabled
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

      // 2. Honor difficulty distribution if enabled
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

      builtSections.push({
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
          questionNumber: `Q${qCounter++}`,
          questionText: q.questionText,
          questionType: q.questionType,
          options: q.options || [],
          marks: q.marks,
          unitNumber: q.unitNumber,
          topic: q.topic,
          difficulty: q.difficulty,
          bloomLevel: q.bloomLevel,
        })),
      });
    }

    generatedSets.push({
      setName,
      departmentId,
      subjectId,
      totalMarks: pattern.totalMarks,
      durationMinutes: pattern.durationMinutes,
      sections: builtSections,
    });
  }

  const validation = validatePaperBatch(generatedSets, pattern);
  if (!validation.allValid) {
    throw new AppError('Generated paper sets failed strict pattern validation.', 400, {
      validation,
    });
  }

  return { generatedSets, validation };
};

module.exports = { generatePaperSets };
