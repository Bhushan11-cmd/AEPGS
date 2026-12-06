import { useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  Trash2,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Plus,
  List,
} from 'lucide-react';

export const createDefaultAdvancedSettings = () => ({
  difficultyDistribution: { enabled: false, Easy: 0, Medium: 0, Hard: 0 },
  unitDistribution: { enabled: false, units: [] },
  questionSelection: { enabled: false, mode: 'balanced', avoidRepeatedTopics: false },
  questionOrdering: { enabled: false, mode: 'shuffle' },
  internalChoiceSettings: { enabled: false, groups: [] },
  topicRestrictions: { enabled: false, maxPerTopic: 2, avoidRepeatedTopics: false },
  additionalInstructions: { enabled: false, text: '' },
  negativeMarking: { enabled: false, marksPerWrong: 0.25 },
});

export default function QuestionPatternCard({
  sec,
  idx,
  totalCount,
  syllabusUnits = [],
  questionTypes = [],
  onUpdate,
  onMove,
  onDelete,
}) {
  const baseTypeOptions = Array.from(new Set([...(questionTypes || []), 'Descriptive', 'Any']));
  const [manualTypeMode, setManualTypeMode] = useState(false);
  const showManualInput = manualTypeMode || !baseTypeOptions.includes(sec.questionType);
  const [expanded, setExpanded] = useState(true);
  const [advOpen, setAdvOpen] = useState(false);

  const adv = { ...createDefaultAdvancedSettings(), ...(sec.advancedSettings || {}) };
  const questionTotal = Number(sec.compulsoryCount || 0) * Number(sec.marksPerQuestion || 0);

  const updateAdv = (key, patch) => {
    onUpdate(idx, {
      advancedSettings: {
        ...adv,
        [key]: { ...adv[key], ...patch },
      },
    });
  };

  const diffSum =
    Number(adv.difficultyDistribution?.Easy || 0) +
    Number(adv.difficultyDistribution?.Medium || 0) +
    Number(adv.difficultyDistribution?.Hard || 0);

  const unitSum = (adv.unitDistribution?.units || []).reduce((s, u) => s + Number(u.count || 0), 0);

  const availableUnits =
    syllabusUnits.length > 0
      ? syllabusUnits.map((u) => ({ unitNumber: u.unitNumber, title: u.title }))
      : [1, 2, 3, 4, 5].map((n) => ({ unitNumber: n, title: `Unit ${n}` }));

  const toggleUnitInDist = (unitNumber) => {
    const existing = adv.unitDistribution?.units || [];
    const found = existing.some((u) => u.unitNumber === unitNumber);
    const nextUnits = found
      ? existing.filter((u) => u.unitNumber !== unitNumber)
      : [...existing, { unitNumber, count: 1 }];
    updateAdv('unitDistribution', { units: nextUnits });
  };

  const updateUnitCount = (unitNumber, count) => {
    const nextUnits = (adv.unitDistribution?.units || []).map((u) =>
      u.unitNumber === unitNumber ? { ...u, count: Math.max(0, Number(count) || 0) } : u
    );
    updateAdv('unitDistribution', { units: nextUnits });
  };

  const activeAdvCount = Object.values(adv).filter((v) => v && v.enabled).length;

  return (
    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 hover:text-blue-900"
        >
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          <span>
            Question {sec.sectionName || idx + 1} — Question Total:{' '}
            <span className="text-blue-900">{questionTotal} Marks</span>
          </span>
          {activeAdvCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-semibold">
              {activeAdvCount} Advanced
            </span>
          )}
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onMove(idx, -1)}
            disabled={idx === 0}
            title="Move Up"
            className="p-1 rounded hover:bg-slate-200 disabled:opacity-30"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onMove(idx, 1)}
            disabled={idx === totalCount - 1}
            title="Move Down"
            className="p-1 rounded hover:bg-slate-200 disabled:opacity-30"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(idx)}
            title="Delete Question"
            className="p-1 rounded text-rose-600 hover:bg-rose-100"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-3">
          {/* Main Configuration Fields */}
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Question Name</label>
              <input
                type="text"
                required
                value={sec.sectionName}
                onChange={(e) => onUpdate(idx, { sectionName: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Question Type</label>
              {showManualInput ? (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    required
                    autoFocus={manualTypeMode}
                    value={sec.questionType || ''}
                    onChange={(e) => onUpdate(idx, { questionType: e.target.value })}
                    placeholder="Enter question type"
                    className="min-w-0 flex-1 px-2 py-1.5 rounded border border-slate-300 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setManualTypeMode(false);
                      onUpdate(idx, { questionType: baseTypeOptions[0] || 'Short Answer' });
                    }}
                    title="Choose from preset types"
                    className="p-1.5 rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 shrink-0"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <select
                  value={sec.questionType}
                  onChange={(e) => {
                    if (e.target.value === '__manual__') {
                      setManualTypeMode(true);
                      onUpdate(idx, { questionType: '' });
                    } else {
                      setManualTypeMode(false);
                      onUpdate(idx, { questionType: e.target.value });
                    }
                  }}
                  className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white"
                >
                  {baseTypeOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  <option value="__manual__">+ Add Manually...</option>
                </select>
              )}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Selection Type</label>
              <select
                value={sec.selectionType || 'Compulsory'}
                onChange={(e) => onUpdate(idx, { selectionType: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white"
              >
                <option value="Compulsory">Compulsory</option>
                <option value="Optional">Optional</option>
                <option value="Internal Choice">Internal Choice</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Available Questions</label>
              <input
                type="number"
                min={1}
                required
                value={sec.numQuestions}
                onChange={(e) => onUpdate(idx, { numQuestions: Math.max(1, Number(e.target.value)) })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Questions to Attempt</label>
              <input
                type="number"
                min={1}
                max={sec.numQuestions}
                disabled={sec.selectionType === 'Compulsory'}
                required
                value={sec.compulsoryCount}
                onChange={(e) => onUpdate(idx, { compulsoryCount: Math.max(1, Number(e.target.value)) })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Marks Per Question</label>
              <input
                type="number"
                min={1}
                required
                value={sec.marksPerQuestion}
                onChange={(e) => onUpdate(idx, { marksPerQuestion: Math.max(1, Number(e.target.value)) })}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Question Instructions</label>
              <input
                type="text"
                value={sec.instructions || ''}
                onChange={(e) => onUpdate(idx, { instructions: e.target.value })}
                placeholder={`Attempt any ${sec.compulsoryCount} out of ${sec.numQuestions} questions.`}
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">Internal Choice Configuration</label>
              <input
                type="text"
                value={sec.internalChoices || ''}
                onChange={(e) => onUpdate(idx, { internalChoices: e.target.value })}
                placeholder="e.g., Q1 OR Q2, Q3 OR Q4 (optional)"
                className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </div>
          </div>

          {/* Collapsible Advanced Question Settings */}
          <div className="border-t border-slate-200 pt-2">
            <button
              type="button"
              onClick={() => setAdvOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 hover:text-blue-950"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Advanced Question Settings (Optional)
              {advOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {advOpen && (
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {/* A. Difficulty Distribution */}
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer">
                    <span>A. Difficulty Distribution</span>
                    <input
                      type="checkbox"
                      checked={!!adv.difficultyDistribution?.enabled}
                      onChange={(e) => updateAdv('difficultyDistribution', { enabled: e.target.checked })}
                    />
                  </label>
                  {adv.difficultyDistribution?.enabled && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        {['Easy', 'Medium', 'Hard'].map((lvl) => (
                          <div key={lvl}>
                            <label className="block text-[11px] text-slate-500">{lvl}</label>
                            <input
                              type="number"
                              min={0}
                              value={adv.difficultyDistribution[lvl] || 0}
                              onChange={(e) =>
                                updateAdv('difficultyDistribution', { [lvl]: Math.max(0, Number(e.target.value)) })
                              }
                              className="w-full px-2 py-1 rounded border border-slate-300"
                            />
                          </div>
                        ))}
                      </div>
                      <p
                        className={`text-[11px] font-medium ${
                          diffSum === Number(sec.compulsoryCount) ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        Total: {diffSum} / {sec.compulsoryCount} (must match Questions to Attempt)
                      </p>
                    </div>
                  )}
                </div>

                {/* B. Unit-Wise Distribution */}
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer">
                    <span>B. Unit-Wise Distribution</span>
                    <input
                      type="checkbox"
                      checked={!!adv.unitDistribution?.enabled}
                      onChange={(e) => updateAdv('unitDistribution', { enabled: e.target.checked })}
                    />
                  </label>
                  {adv.unitDistribution?.enabled && (
                    <div className="space-y-2">
                      <div className="space-y-1.5 max-h-28 overflow-y-auto">
                        {availableUnits.map((u) => {
                          const entry = (adv.unitDistribution.units || []).find((x) => x.unitNumber === u.unitNumber);
                          return (
                            <div key={u.unitNumber} className="flex items-center justify-between gap-2">
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={!!entry}
                                  onChange={() => toggleUnitInDist(u.unitNumber)}
                                />
                                <span>
                                  Unit {u.unitNumber}: {u.title}
                                </span>
                              </label>
                              {entry && (
                                <input
                                  type="number"
                                  min={0}
                                  value={entry.count}
                                  onChange={(e) => updateUnitCount(u.unitNumber, e.target.value)}
                                  className="w-16 px-2 py-0.5 rounded border border-slate-300 text-right"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <p
                        className={`text-[11px] font-medium ${
                          unitSum === Number(sec.numQuestions) ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        Total: {unitSum} / {sec.numQuestions} (must match Available Questions)
                      </p>
                    </div>
                  )}
                </div>

                {/* C. Question Selection */}
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer">
                    <span>C. Question Selection</span>
                    <input
                      type="checkbox"
                      checked={!!adv.questionSelection?.enabled}
                      onChange={(e) => updateAdv('questionSelection', { enabled: e.target.checked })}
                    />
                  </label>
                  {adv.questionSelection?.enabled && (
                    <div className="space-y-2">
                      <select
                        value={adv.questionSelection.mode || 'balanced'}
                        onChange={(e) => updateAdv('questionSelection', { mode: e.target.value })}
                        className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white"
                      >
                        <option value="balanced">Balanced Question Selection</option>
                        <option value="random">Random Question Selection</option>
                        <option value="manual">Manual / Question Bank Order</option>
                      </select>
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!adv.questionSelection.avoidRepeatedTopics}
                          onChange={(e) => updateAdv('questionSelection', { avoidRepeatedTopics: e.target.checked })}
                        />
                        Avoid selecting questions from the same topic repeatedly
                      </label>
                    </div>
                  )}
                </div>

                {/* D. Question Ordering */}
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer">
                    <span>D. Question Ordering</span>
                    <input
                      type="checkbox"
                      checked={!!adv.questionOrdering?.enabled}
                      onChange={(e) => updateAdv('questionOrdering', { enabled: e.target.checked })}
                    />
                  </label>
                  {adv.questionOrdering?.enabled && (
                    <select
                      value={adv.questionOrdering.mode || 'shuffle'}
                      onChange={(e) => updateAdv('questionOrdering', { mode: e.target.value })}
                      className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white"
                    >
                      <option value="bank_order">Maintain Question Bank Order</option>
                      <option value="shuffle">Shuffle Question Order</option>
                      <option value="shuffle_within_type">Shuffle Only Within Same Question Type</option>
                    </select>
                  )}
                </div>

                {/* E. Internal Choice Settings */}
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer">
                    <span>E. Internal Choice Settings</span>
                    <input
                      type="checkbox"
                      checked={!!adv.internalChoiceSettings?.enabled}
                      onChange={(e) => updateAdv('internalChoiceSettings', { enabled: e.target.checked })}
                    />
                  </label>
                  {adv.internalChoiceSettings?.enabled && (
                    <div className="space-y-2">
                      {(adv.internalChoiceSettings.groups || []).map((g, gIdx) => (
                        <div key={gIdx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={g.label}
                            onChange={(e) => {
                              const next = [...(adv.internalChoiceSettings.groups || [])];
                              next[gIdx] = { ...next[gIdx], label: e.target.value };
                              updateAdv('internalChoiceSettings', { groups: next });
                            }}
                            placeholder="e.g. Q1a OR Q1b"
                            className="flex-1 px-2 py-1 rounded border border-slate-300"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = (adv.internalChoiceSettings.groups || []).filter((_, i) => i !== gIdx);
                              updateAdv('internalChoiceSettings', { groups: next });
                            }}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          updateAdv('internalChoiceSettings', {
                            groups: [
                              ...(adv.internalChoiceSettings.groups || []),
                              { label: `OR Group ${(adv.internalChoiceSettings.groups || []).length + 1}`, optionCount: 2 },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        <Plus className="w-3 h-3" /> Add OR Choice Group
                      </button>
                    </div>
                  )}
                </div>

                {/* F. Topic Restrictions */}
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer">
                    <span>F. Topic Restrictions</span>
                    <input
                      type="checkbox"
                      checked={!!adv.topicRestrictions?.enabled}
                      onChange={(e) => updateAdv('topicRestrictions', { enabled: e.target.checked })}
                    />
                  </label>
                  {adv.topicRestrictions?.enabled && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600">Max questions from one topic:</span>
                        <input
                          type="number"
                          min={1}
                          value={adv.topicRestrictions.maxPerTopic || 2}
                          onChange={(e) =>
                            updateAdv('topicRestrictions', { maxPerTopic: Math.max(1, Number(e.target.value)) })
                          }
                          className="w-16 px-2 py-1 rounded border border-slate-300"
                        />
                      </div>
                      <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!!adv.topicRestrictions.avoidRepeatedTopics}
                          onChange={(e) => updateAdv('topicRestrictions', { avoidRepeatedTopics: e.target.checked })}
                        />
                        Avoid repeated topics within this question group
                      </label>
                    </div>
                  )}
                </div>

                {/* G. Additional Instructions */}
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer">
                    <span>G. Additional Instructions</span>
                    <input
                      type="checkbox"
                      checked={!!adv.additionalInstructions?.enabled}
                      onChange={(e) => updateAdv('additionalInstructions', { enabled: e.target.checked })}
                    />
                  </label>
                  {adv.additionalInstructions?.enabled && (
                    <textarea
                      rows={2}
                      value={adv.additionalInstructions.text || ''}
                      onChange={(e) => updateAdv('additionalInstructions', { text: e.target.value })}
                      placeholder="Custom instructions displayed on the generated paper..."
                      className="w-full px-2 py-1 rounded border border-slate-300"
                    />
                  )}
                </div>

                {/* H. Negative Marking */}
                <div className="p-3 rounded-lg bg-white border border-slate-200 space-y-2">
                  <label className="flex items-center justify-between font-semibold text-slate-800 cursor-pointer">
                    <span>H. Negative Marking (MCQ / Objective)</span>
                    <input
                      type="checkbox"
                      disabled={!['MCQ', 'Any'].includes(sec.questionType)}
                      checked={!!adv.negativeMarking?.enabled}
                      onChange={(e) => updateAdv('negativeMarking', { enabled: e.target.checked })}
                    />
                  </label>
                  {!['MCQ', 'Any'].includes(sec.questionType) ? (
                    <p className="text-[11px] text-slate-400">Available for MCQ or Any objective question types.</p>
                  ) : (
                    adv.negativeMarking?.enabled && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-600">Negative marks per wrong answer:</span>
                        <input
                          type="number"
                          min={0.25}
                          max={sec.marksPerQuestion}
                          step={0.25}
                          value={adv.negativeMarking.marksPerWrong || 0.25}
                          onChange={(e) =>
                            updateAdv('negativeMarking', { marksPerWrong: Math.max(0.25, Number(e.target.value)) })
                          }
                          className="w-20 px-2 py-1 rounded border border-slate-300"
                        />
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
