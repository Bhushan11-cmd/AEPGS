import { useState } from 'react';
import { Scale, ChevronDown, ChevronRight, Equal, CheckCircle2, AlertTriangle } from 'lucide-react';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export const createDefaultWeightageConfig = () => ({
  enabled: false,
  mode: 'percentage',
  allowDeviation: false,
  maxDeviationMarks: 0,
});

/**
 * Reusable Unit-wise & optional Topic-wise Weightage configuration editor.
 * Reused in Department Pattern create/edit modal and quick Weightage modal.
 */
export default function WeightageConfigEditor({
  syllabusUnits = [],
  totalMarks = 0,
  weightageConfig,
  unitDistribution = [],
  onChangeConfig,
  onChangeUnits,
}) {
  const [expandedUnits, setExpandedUnits] = useState({});
  const cfg = weightageConfig || createDefaultWeightageConfig();
  const mode = cfg.mode === 'marks' ? 'marks' : 'percentage';
  const numericTotal = Number(totalMarks) || 0;

  const ensureRowsFromSyllabus = () => {
    const existingMap = new Map(unitDistribution.map((u) => [Number(u.unitNumber), u]));
    if (!syllabusUnits || syllabusUnits.length === 0) return unitDistribution;
    return syllabusUnits.map((su) => {
      const uNum = Number(su.unitNumber);
      const prev = existingMap.get(uNum);
      const topics = (su.topics || []).map((t) => {
        const tTitle = typeof t === 'string' ? t : t.title;
        const prevTopic = (prev?.topics || []).find(
          (pt) => String(pt.topic || '').toLowerCase() === String(tTitle || '').toLowerCase()
        );
        return {
          topic: tTitle,
          percentage: Number(prevTopic?.percentage || 0),
          targetMarks: Number(prevTopic?.targetMarks || 0),
        };
      });
      return {
        unitNumber: uNum,
        unitTitle: su.title || prev?.unitTitle || `Unit ${uNum}`,
        percentage: Number(prev?.percentage || 0),
        targetMarks: Number(prev?.targetMarks || 0),
        minQuestions: Number(prev?.minQuestions || 0),
        maxQuestions: Number(prev?.maxQuestions || 0),
        topics,
      };
    });
  };

  const rows = cfg.enabled ? ensureRowsFromSyllabus() : unitDistribution;

  const toggleEnabled = (enabled) => {
    onChangeConfig({ ...cfg, enabled });
    if (enabled && (!unitDistribution || unitDistribution.length === 0) && syllabusUnits.length > 0) {
      onChangeUnits(buildEqualDistribution(syllabusUnits, numericTotal, mode));
    }
  };

  const handleModeChange = (nextMode) => {
    const synced = ensureRowsFromSyllabus().map((u) => {
      if (nextMode === 'marks') {
        return { ...u, targetMarks: round2((numericTotal * (Number(u.percentage) || 0)) / 100) };
      }
      return {
        ...u,
        percentage: numericTotal > 0 ? round2(((Number(u.targetMarks) || 0) / numericTotal) * 100) : 0,
      };
    });
    onChangeConfig({ ...cfg, mode: nextMode });
    onChangeUnits(synced);
  };

  const buildEqualDistribution = (unitsList, totMarks, currentMode) => {
    const count = unitsList.length;
    if (count === 0) return [];
    const basePct = Math.floor((10000 / count)) / 100;
    let pctAssigned = 0;
    const baseMarks = Math.floor(((totMarks * 100) / count)) / 100;
    let marksAssigned = 0;

    return unitsList.map((su, idx) => {
      const isLast = idx === count - 1;
      const pct = isLast ? round2(100 - pctAssigned) : basePct;
      const marks = isLast ? round2(totMarks - marksAssigned) : baseMarks;
      pctAssigned += pct;
      marksAssigned += marks;
      return {
        unitNumber: Number(su.unitNumber),
        unitTitle: su.title || `Unit ${su.unitNumber}`,
        percentage: currentMode === 'percentage' ? pct : totMarks > 0 ? round2((marks / totMarks) * 100) : 0,
        targetMarks: currentMode === 'marks' ? marks : round2((totMarks * pct) / 100),
        minQuestions: 0,
        maxQuestions: 0,
        topics: (su.topics || []).map((t) => ({
          topic: typeof t === 'string' ? t : t.title,
          percentage: 0,
          targetMarks: 0,
        })),
      };
    });
  };

  const handleDistributeEqually = () => {
    if (syllabusUnits.length === 0) return;
    onChangeUnits(buildEqualDistribution(syllabusUnits, numericTotal, mode));
  };

  const handleLoadFromSyllabusMarks = () => {
    const totalSylMarks = syllabusUnits.reduce((s, u) => s + Number(u.marksWeightage || 0), 0);
    if (totalSylMarks <= 0) {
      handleDistributeEqually();
      return;
    }
    let pctAssigned = 0;
    const next = syllabusUnits.map((su, idx) => {
      const isLast = idx === syllabusUnits.length - 1;
      const rawPct = (Number(su.marksWeightage || 0) / totalSylMarks) * 100;
      const pct = isLast ? round2(100 - pctAssigned) : round2(rawPct);
      pctAssigned += pct;
      return {
        unitNumber: Number(su.unitNumber),
        unitTitle: su.title || `Unit ${su.unitNumber}`,
        percentage: pct,
        targetMarks: round2((numericTotal * pct) / 100),
        minQuestions: 0,
        maxQuestions: 0,
        topics: (su.topics || []).map((t) => ({
          topic: typeof t === 'string' ? t : t.title,
          percentage: 0,
          targetMarks: 0,
        })),
      };
    });
    onChangeUnits(next);
  };

  const updateUnitValue = (unitNumber, rawValue) => {
    const val = Math.max(0, Number(rawValue) || 0);
    const next = rows.map((u) => {
      if (Number(u.unitNumber) !== Number(unitNumber)) return u;
      if (mode === 'marks') {
        const pct = numericTotal > 0 ? round2((val / numericTotal) * 100) : 0;
        return { ...u, targetMarks: val, percentage: pct };
      }
      const marks = round2((numericTotal * val) / 100);
      return { ...u, percentage: val, targetMarks: marks };
    });
    onChangeUnits(next);
  };

  const updateTopicValue = (unitNumber, topicName, rawValue) => {
    const val = Math.max(0, Number(rawValue) || 0);
    const next = rows.map((u) => {
      if (Number(u.unitNumber) !== Number(unitNumber)) return u;
      const unitTargetMarks = Number(u.targetMarks || 0);
      const updatedTopics = (u.topics || []).map((t) => {
        if (t.topic !== topicName) return t;
        if (mode === 'marks') {
          const pct = unitTargetMarks > 0 ? round2((val / unitTargetMarks) * 100) : 0;
          return { ...t, targetMarks: val, percentage: pct };
        }
        const marks = round2((unitTargetMarks * val) / 100);
        return { ...t, percentage: val, targetMarks: marks };
      });
      return { ...u, topics: updatedTopics };
    });
    onChangeUnits(next);
  };

  const totalPct = round2(rows.reduce((s, u) => s + Number(u.percentage || 0), 0));
  const totalUnitMarks = round2(rows.reduce((s, u) => s + Number(u.targetMarks || 0), 0));
  const isValidTotal =
    mode === 'marks'
      ? Math.abs(totalUnitMarks - numericTotal) <= 0.05
      : Math.abs(totalPct - 100) <= 0.05;

  return (
    <div className="space-y-3 border border-slate-200 rounded-xl p-4 bg-slate-50/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-blue-900" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900">
            Unit-wise Weightage Configuration
          </h4>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(cfg.enabled)}
            onChange={(e) => toggleEnabled(e.target.checked)}
          />
          Enable Unit-wise Weightage
        </label>
      </div>

      {!cfg.enabled && (
        <p className="text-xs text-slate-500">
          Optional: Enable to assign exact percentage or marks weightage to each syllabus unit (total must equal 100%) and optional topic-wise weightage inside each unit.
        </p>
      )}

      {cfg.enabled && (
        <div className="space-y-3 pt-1">
          {syllabusUnits.length === 0 ? (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              No syllabus units found for the selected syllabus. Please select a syllabus with units defined.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
                  <button
                    type="button"
                    onClick={() => handleModeChange('percentage')}
                    className={`px-3 py-1.5 text-xs font-semibold ${
                      mode === 'percentage' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Percentage (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange('marks')}
                    className={`px-3 py-1.5 text-xs font-semibold ${
                      mode === 'marks' ? 'bg-blue-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Marks ({numericTotal}m)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDistributeEqually}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Equal className="w-3.5 h-3.5" /> Distribute Equally
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadFromSyllabusMarks}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                  >
                    Load from Syllabus
                  </button>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-600 uppercase">
                    <tr>
                      <th className="px-3 py-2">Unit</th>
                      <th className="px-3 py-2 w-32">{mode === 'marks' ? 'Target Marks' : 'Weightage (%)'}</th>
                      <th className="px-3 py-2 w-28">{mode === 'marks' ? 'Weightage (%)' : 'Target Marks'}</th>
                      <th className="px-3 py-2 w-28 text-right">Topics</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((u) => {
                      const hasTopics = (u.topics || []).length > 0;
                      const isExpanded = Boolean(expandedUnits[u.unitNumber]);
                      const topicSumPct = round2(
                        (u.topics || []).reduce((s, t) => s + Number(t.percentage || 0), 0)
                      );
                      const topicSumMarks = round2(
                        (u.topics || []).reduce((s, t) => s + Number(t.targetMarks || 0), 0)
                      );
                      const hasAnyTopicVal = (u.topics || []).some(
                        (t) => Number(t.percentage || 0) > 0 || Number(t.targetMarks || 0) > 0
                      );
                      const topicValid =
                        !hasAnyTopicVal ||
                        (mode === 'marks'
                          ? Math.abs(topicSumMarks - Number(u.targetMarks || 0)) <= 0.05
                          : Math.abs(topicSumPct - 100) <= 0.05);

                      return (
                        <tr key={u.unitNumber} className="align-top">
                          <td colSpan={4} className="p-0">
                            <div className="grid grid-cols-[1fr_8rem_7rem_7rem] items-center px-3 py-2 gap-2">
                              <div>
                                <p className="font-semibold text-slate-900">
                                  Unit {u.unitNumber}: {u.unitTitle}
                                </p>
                                {hasAnyTopicVal && (
                                  <span
                                    className={`inline-block mt-0.5 text-[10px] font-semibold ${
                                      topicValid ? 'text-emerald-700' : 'text-rose-600'
                                    }`}
                                  >
                                    Topic total:{' '}
                                    {mode === 'marks'
                                      ? `${topicSumMarks}/${u.targetMarks}m`
                                      : `${topicSumPct}%/100%`}
                                  </span>
                                )}
                              </div>

                              <div>
                                <input
                                  type="number"
                                  min={0}
                                  max={mode === 'marks' ? numericTotal : 100}
                                  step="0.5"
                                  value={mode === 'marks' ? u.targetMarks : u.percentage}
                                  onChange={(e) => updateUnitValue(u.unitNumber, e.target.value)}
                                  className="w-full px-2 py-1 rounded border border-slate-300 text-xs font-semibold text-right"
                                />
                              </div>

                              <div className="text-slate-600 font-medium pl-1">
                                {mode === 'marks'
                                  ? `${round2(u.percentage)}%`
                                  : `${round2(u.targetMarks)} marks`}
                              </div>

                              <div className="text-right">
                                {hasTopics ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedUnits((prev) => ({
                                        ...prev,
                                        [u.unitNumber]: !prev[u.unitNumber],
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-blue-800 hover:bg-blue-50"
                                  >
                                    {isExpanded ? (
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    ) : (
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    )}
                                    {u.topics.length} topic(s)
                                  </button>
                                ) : (
                                  <span className="text-[11px] text-slate-400">No topics</span>
                                )}
                              </div>
                            </div>

                            {isExpanded && hasTopics && (
                              <div className="bg-slate-50 border-t border-slate-100 px-6 py-2.5 space-y-1.5">
                                <p className="text-[11px] font-semibold text-slate-500">
                                  Optional Topic-wise Weightage inside Unit {u.unitNumber} (leave all 0 to skip, or sum to{' '}
                                  {mode === 'marks' ? `${u.targetMarks} marks` : '100%'})
                                </p>
                                {u.topics.map((t) => (
                                  <div
                                    key={t.topic}
                                    className="flex items-center justify-between gap-3 text-xs py-0.5"
                                  >
                                    <span className="text-slate-700 truncate">{t.topic}</span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <input
                                        type="number"
                                        min={0}
                                        max={mode === 'marks' ? Number(u.targetMarks || 0) : 100}
                                        step="0.5"
                                        value={mode === 'marks' ? t.targetMarks : t.percentage}
                                        onChange={(e) =>
                                          updateTopicValue(u.unitNumber, t.topic, e.target.value)
                                        }
                                        className="w-20 px-2 py-1 rounded border border-slate-300 bg-white text-xs text-right"
                                      />
                                      <span className="w-16 text-[11px] text-slate-500">
                                        {mode === 'marks' ? `${t.percentage}%` : `${t.targetMarks}m`}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-semibold ${
                  isValidTotal
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {isValidTotal ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                  Total Unit Weightage: {totalPct}% ({totalUnitMarks} / {numericTotal} marks)
                </span>
                {!isValidTotal && (
                  <span>
                    {mode === 'marks'
                      ? `Remaining: ${round2(numericTotal - totalUnitMarks)} marks`
                      : `Remaining: ${round2(100 - totalPct)}%`}
                  </span>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
