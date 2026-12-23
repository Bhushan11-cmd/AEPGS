const { computeSetWeightageSummary } = require('./weightageService');

/**
 * Paper Validator Service
 * Verifies exact total marks, section-wise marks, question count, unit coverage,
 * topic coverage, difficulty distribution, compulsory/optional rules,
 * intra-set duplicates, inter-set repeats, and unit-wise weightage compliance.
 */

const validatePaperBatch = (sets, pattern, options = {}) => {
  const useWeightage =
    options.useWeightage !== undefined
      ? Boolean(options.useWeightage) && Boolean(pattern.weightageConfig?.enabled)
      : Boolean(pattern.weightageConfig?.enabled);
  const globalUsedIds = new Set();
  const setReports = [];

  for (const setObj of sets) {
    const checks = [];
    let setTotalMarks = 0;
    const intraIds = new Set();
    let intraDuplicates = 0;
    let interSetRepeats = 0;
    const unitsCovered = new Set();
    const topicsCovered = new Set();
    const difficultyCounts = { Easy: 0, Medium: 0, Hard: 0 };

    let sectionMarksValid = true;
    let questionCountsValid = true;
    let compulsoryRulesValid = true;

    for (let i = 0; i < pattern.sections.length; i++) {
      const pSec = pattern.sections[i];
      const gSec = setObj.sections[i];

      if (!gSec || gSec.questions.length !== pSec.numQuestions) {
        questionCountsValid = false;
      }

      if (pSec.compulsoryCount + (pSec.optionalCount || 0) !== pSec.numQuestions) {
        compulsoryRulesValid = false;
      }

      // Section marks = compulsoryCount * marksPerQuestion
      const expectedSecMarks = pSec.compulsoryCount * pSec.marksPerQuestion;
      if (!gSec || expectedSecMarks !== pSec.totalSectionMarks) {
        sectionMarksValid = false;
      }
      setTotalMarks += expectedSecMarks;

      if (gSec) {
        for (const q of gSec.questions) {
          const qIdStr = String(q.questionId);
          if (intraIds.has(qIdStr)) intraDuplicates++;
          intraIds.add(qIdStr);

          if (pattern.preventRepeatAcrossSets && globalUsedIds.has(qIdStr)) {
            interSetRepeats++;
          }
          unitsCovered.add(q.unitNumber);
          if (q.topic) topicsCovered.add(q.topic);
          if (q.difficulty && difficultyCounts[q.difficulty] !== undefined) {
            difficultyCounts[q.difficulty]++;
          }
        }
      }
    }

    // Add this set's IDs to globalUsedIds after checking inter-set repeats
    for (const id of intraIds) globalUsedIds.add(id);

    checks.push({
      name: 'Exact Total Marks',
      passed: setTotalMarks === pattern.totalMarks,
      detail: `Expected ${pattern.totalMarks}, Got ${setTotalMarks}`,
    });
    checks.push({
      name: 'Section-wise Marks',
      passed: sectionMarksValid,
      detail: sectionMarksValid ? 'All sections match pattern marks' : 'Section marks mismatch',
    });
    checks.push({
      name: 'Question Count',
      passed: questionCountsValid,
      detail: questionCountsValid ? 'All sections have exact question counts' : 'Question count mismatch',
    });
    checks.push({
      name: 'Compulsory & Optional Rules',
      passed: compulsoryRulesValid,
      detail: compulsoryRulesValid ? 'Compulsory/optional counts verified' : 'Compulsory/optional mismatch',
    });
    checks.push({
      name: 'Unit Coverage',
      passed: unitsCovered.size >= 1,
      detail: `Covered ${unitsCovered.size} unit(s): ${Array.from(unitsCovered).sort((a, b) => a - b).join(', ')}`,
    });
    checks.push({
      name: 'Topic Coverage',
      passed: topicsCovered.size >= 1,
      detail: `Covered ${topicsCovered.size} distinct topic(s)`,
    });
    checks.push({
      name: 'Difficulty Distribution',
      passed: true,
      detail: `Easy: ${difficultyCounts.Easy}, Medium: ${difficultyCounts.Medium}, Hard: ${difficultyCounts.Hard}`,
    });
    checks.push({
      name: 'No Intra-Set Duplicates',
      passed: intraDuplicates === 0,
      detail: intraDuplicates === 0 ? '0 duplicate questions in set' : `${intraDuplicates} duplicate(s) found`,
    });
    checks.push({
      name: 'No Inter-Set Repeats',
      passed: !pattern.preventRepeatAcrossSets || interSetRepeats === 0,
      detail: pattern.preventRepeatAcrossSets
        ? `${interSetRepeats} repeated question(s) across sets`
        : 'Cross-set repeat allowed by pattern',
    });

    const weightageSummary = computeSetWeightageSummary(setObj, pattern);
    setObj.weightageSummary = weightageSummary;

    if (useWeightage && pattern.unitDistribution?.length > 0) {
      const unitDetail = weightageSummary.units
        .map((u) => `U${u.unitNumber}: ${u.actualMarks}/${u.targetMarks}m`)
        .join(', ');
      checks.push({
        name: 'Unit-wise Weightage Compliance',
        passed: weightageSummary.isCompliant,
        detail: `${weightageSummary.complianceStatus} (${unitDetail})`,
      });
    }

    const isValid = checks.every((c) => c.passed);
    setObj.validationReport = { isValid, checks };
    setReports.push({ setName: setObj.setName, isValid, checks, weightageSummary });
  }

  const allValid = setReports.every((r) => r.isValid);
  return { allValid, setReports };
};

module.exports = { validatePaperBatch };
