import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Search,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Eye,
  ExternalLink,
} from 'lucide-react';

/**
 * Collapsible "Subject Syllabus Configuration" section embedded inside
 * the existing Create / Edit Question Bank Template modal.
 */
export default function TemplateSyllabusConfigSection({
  subjectId,
  syllabus,
  loadingSyllabus = false,
  syllabusConfig,
  onChangeSyllabusConfig,
}) {
  const [sectionOpen, setSectionOpen] = useState(true);
  const [expandedUnits, setExpandedUnits] = useState({});
  const [search, setSearch] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  if (!subjectId) return null;

  const includeEntire = syllabusConfig?.includeEntireSyllabus !== false;
  const selectedUnits = Array.isArray(syllabusConfig?.selectedUnits)
    ? syllabusConfig.selectedUnits
    : [];
  const allUnits = Array.isArray(syllabus?.units) ? syllabus.units : [];
  const isDraft = syllabus && !['active', 'approved'].includes(syllabus.status);

  const selectedUnitMap = new Map(selectedUnits.map((u) => [Number(u.unitNumber), u]));

  const q = search.trim().toLowerCase();
  const visibleUnits = allUnits.filter((u) => {
    if (!q) return true;
    const uMatch = String(u.title || '').toLowerCase().includes(q) || `unit ${u.unitNumber}`.includes(q);
    const tMatch = (u.topics || []).some((t) => String(t.title || '').toLowerCase().includes(q));
    return uMatch || tMatch;
  });

  const emitUnits = (nextUnits) => {
    onChangeSyllabusConfig({
      syllabusId: syllabus?._id || null,
      syllabusVersion: syllabus?.version || '',
      syllabusStatus: syllabus?.status || '',
      includeEntireSyllabus: false,
      selectedUnits: nextUnits,
    });
  };

  const toggleEntireMode = (useEntire) => {
    onChangeSyllabusConfig({
      syllabusId: syllabus?._id || null,
      syllabusVersion: syllabus?.version || '',
      syllabusStatus: syllabus?.status || '',
      includeEntireSyllabus: useEntire,
      selectedUnits: useEntire
        ? []
        : allUnits.map((u) => ({
            unitNumber: u.unitNumber,
            unitTitle: u.title,
            topics: (u.topics || []).map((t) => t.title),
          })),
    });
  };

  const selectAllUnits = () => {
    emitUnits(
      allUnits.map((u) => ({
        unitNumber: u.unitNumber,
        unitTitle: u.title,
        topics: (u.topics || []).map((t) => t.title),
      }))
    );
  };

  const clearAllUnits = () => emitUnits([]);

  const toggleUnit = (u) => {
    if (selectedUnitMap.has(Number(u.unitNumber))) {
      emitUnits(selectedUnits.filter((x) => Number(x.unitNumber) !== Number(u.unitNumber)));
    } else {
      emitUnits([
        ...selectedUnits,
        {
          unitNumber: u.unitNumber,
          unitTitle: u.title,
          topics: (u.topics || []).map((t) => t.title),
        },
      ]);
    }
  };

  const toggleTopic = (u, topicTitle) => {
    const existing = selectedUnitMap.get(Number(u.unitNumber));
    if (!existing) {
      emitUnits([
        ...selectedUnits,
        { unitNumber: u.unitNumber, unitTitle: u.title, topics: [topicTitle] },
      ]);
      return;
    }
    const exists = (existing.topics || []).includes(topicTitle);
    const nextTopics = exists
      ? existing.topics.filter((t) => t !== topicTitle)
      : [...(existing.topics || []), topicTitle];
    if (nextTopics.length === 0) {
      emitUnits(selectedUnits.filter((x) => Number(x.unitNumber) !== Number(u.unitNumber)));
    } else {
      emitUnits(
        selectedUnits.map((x) =>
          Number(x.unitNumber) === Number(u.unitNumber) ? { ...x, topics: nextTopics } : x
        )
      );
    }
  };

  const selectAllTopicsForUnit = (u) => {
    const allTopics = (u.topics || []).map((t) => t.title);
    const existing = selectedUnitMap.get(Number(u.unitNumber));
    if (existing) {
      emitUnits(
        selectedUnits.map((x) =>
          Number(x.unitNumber) === Number(u.unitNumber) ? { ...x, topics: allTopics } : x
        )
      );
    } else {
      emitUnits([...selectedUnits, { unitNumber: u.unitNumber, unitTitle: u.title, topics: allTopics }]);
    }
  };

  const previewList = includeEntire
    ? allUnits.map((u) => ({
        unitNumber: u.unitNumber,
        unitTitle: u.title,
        topics: (u.topics || []).map((t) => t.title),
      }))
    : [...selectedUnits].sort((a, b) => Number(a.unitNumber) - Number(b.unitNumber));

  return (
    <div className="border border-blue-200 rounded-xl overflow-hidden bg-blue-50/30">
      <button
        type="button"
        onClick={() => setSectionOpen((o) => !o)}
        className="w-full flex items-center justify-between px-4 py-2.5 bg-blue-50 text-blue-950 text-xs font-bold"
      >
        <span className="inline-flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-blue-800" />
          Subject Syllabus Configuration
          {syllabus && (
            <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[10px] font-semibold">
              v{syllabus.version} • {allUnits.length} unit(s)
            </span>
          )}
        </span>
        {sectionOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
      </button>

      {sectionOpen && (
        <div className="p-3.5 space-y-3 text-xs">
          {loadingSyllabus ? (
            <div className="flex items-center gap-2 text-blue-800 py-3">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading syllabus for selected subject...
            </div>
          ) : !syllabus ? (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                No syllabus available for this subject.
              </span>
              <Link
                to="/department/syllabus"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100"
              >
                <ExternalLink className="w-3 h-3" /> Open Syllabus Manager
              </Link>
            </div>
          ) : (
            <>
              {/* Status banner */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg border ${
                  isDraft
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  {isDraft ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  Syllabus v{syllabus.version} ({isDraft ? 'Draft — Review Only, Not Yet Approved' : 'Approved / Active'})
                </span>
                <span className="text-[11px]">
                  {[syllabus.courseProgram, syllabus.academicYear, syllabus.yearLevel, syllabus.semester]
                    .filter(Boolean)
                    .join(' • ')}
                </span>
              </div>

              {/* Entire vs Selected mode */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="radio"
                      checked={includeEntire}
                      onChange={() => toggleEntireMode(true)}
                    />
                    Include Entire Syllabus ({allUnits.length} units)
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="radio"
                      checked={!includeEntire}
                      onChange={() => toggleEntireMode(false)}
                    />
                    Select Specific Units &amp; Topics
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPreview((p) => !p)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 bg-white text-blue-800 font-semibold hover:bg-blue-50"
                >
                  <Eye className="w-3.5 h-3.5" /> {showPreview ? 'Hide Preview' : 'Preview Syllabus'}
                </button>
              </div>

              {!includeEntire && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search units or topics..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={selectAllUnits}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Select All Units
                      </button>
                      <button
                        type="button"
                        onClick={clearAllUnits}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {visibleUnits.map((u) => {
                      const selU = selectedUnitMap.get(Number(u.unitNumber));
                      const isUnitSelected = Boolean(selU);
                      const isExpanded = Boolean(expandedUnits[u.unitNumber]);
                      const topics = u.topics || [];
                      return (
                        <div key={u.unitNumber} className="bg-white border border-slate-200 rounded-lg p-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={isUnitSelected}
                                onChange={() => toggleUnit(u)}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedUnits((prev) => ({
                                    ...prev,
                                    [u.unitNumber]: !prev[u.unitNumber],
                                  }))
                                }
                                className="inline-flex items-center gap-1 font-semibold text-slate-900 text-left"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="w-3.5 h-3.5 text-blue-700" />
                                ) : (
                                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                                )}
                                Unit {u.unitNumber}: {u.title}
                              </button>
                            </div>
                            <span className="text-[10px] text-slate-500">
                              {selU?.topics?.length || 0}/{topics.length} topic(s)
                            </span>
                          </div>
                          {isExpanded && topics.length > 0 && (
                            <div className="mt-2 pl-6 space-y-1">
                              <button
                                type="button"
                                onClick={() => selectAllTopicsForUnit(u)}
                                className="text-[10px] font-semibold text-blue-700 hover:underline mb-1"
                              >
                                Select all topics in Unit {u.unitNumber}
                              </button>
                              {topics.map((t, idx) => {
                                const checked = Boolean(selU?.topics?.includes(t.title));
                                return (
                                  <label key={idx} className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleTopic(u, t.title)}
                                    />
                                    <span>{t.title}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {showPreview && (
                <div className="p-3 rounded-lg bg-white border border-blue-200 space-y-1.5 max-h-40 overflow-y-auto">
                  <p className="font-bold text-blue-900 text-[11px]">
                    Selected Syllabus Preview ({previewList.length} unit(s) included in Excel dropdowns)
                  </p>
                  {previewList.length === 0 ? (
                    <p className="text-slate-400 italic">No units selected.</p>
                  ) : (
                    previewList.map((u) => (
                      <div key={u.unitNumber} className="text-[11px]">
                        <strong className="text-slate-900">Unit {u.unitNumber}: {u.unitTitle}</strong>
                        {u.topics?.length > 0 && (
                          <p className="text-slate-600 pl-3">{u.topics.join(', ')}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
