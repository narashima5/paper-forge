import React, { useState } from 'react';
import {
  ExamTemplate,
  GeneratedPaper,
  AuditLogItem,
  InstitutionalRole,
  Subject,
} from '../types.ts';
import { Plus, Trash2, FileText, Eye, Clock, ShieldCheck } from 'lucide-react';

interface TemplatesAndArchiveViewProps {
  mode: 'templates' | 'archive';
  activeRole: InstitutionalRole;
  templates: ExamTemplate[];
  papers: GeneratedPaper[];
  subjects: Subject[];
  auditLogs: AuditLogItem[];
  onCreateTemplate: (payload: {
    templateName: string;
    description: string;
    durationMinutes: number;
    instructions: string;
    sections: Array<{
      sectionName: string;
      questionType: string;
      questionCount: number;
      marksEach: number;
      internalChoice: boolean;
    }>;
  }) => Promise<void>;
  onSelectPaperForEditor: (paper: GeneratedPaper) => void;
}

export const TemplatesAndArchiveView: React.FC<TemplatesAndArchiveViewProps> = ({
  mode,
  activeRole,
  templates,
  papers,
  subjects,
  auditLogs,
  onCreateTemplate,
  onSelectPaperForEditor,
}) => {
  const [templateName, setTemplateName] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(180);
  const [instructions, setInstructions] = useState(
    'Answer all questions in Part A. Answer either (a) or (b) in Part B.'
  );
  const [sections, setSections] = useState([
    {
      sectionName: 'Part A — Short Answer Questions',
      questionType: 'Short Answer',
      questionCount: 10,
      marksEach: 2,
      internalChoice: false,
    },
    {
      sectionName: 'Part B — Descriptive Questions',
      questionType: 'Descriptive',
      questionCount: 5,
      marksEach: 16,
      internalChoice: true,
    },
  ]);
  const [isSaving, setIsSaving] = useState(false);

  const canManageTemplates = activeRole === 'SUPER_ADMIN' || activeRole === 'ADMIN';

  const handleAddSectionRow = () => {
    const nextLetter = String.fromCharCode(65 + sections.length);
    setSections([
      ...sections,
      {
        sectionName: `Part ${nextLetter} — Analytical Questions`,
        questionType: 'Case-Based',
        questionCount: 1,
        marksEach: 15,
        internalChoice: false,
      },
    ]);
  };

  const handleRemoveSectionRow = (idx: number) => {
    if (sections.length <= 1) return;
    setSections(sections.filter((_, i) => i !== idx));
  };

  const computedTotalMarks = sections.reduce(
    (sum, s) => sum + Number(s.questionCount) * Number(s.marksEach),
    0
  );

  const handleCreateTemplateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateName.trim() || !canManageTemplates) return;
    setIsSaving(true);
    try {
      await onCreateTemplate({
        templateName,
        description,
        durationMinutes,
        instructions,
        sections,
      });
      setTemplateName('');
      setDescription('');
    } finally {
      setIsSaving(false);
    }
  };

  if (mode === 'templates') {
    return (
      <div className="space-y-6">
        <div className="border-b border-slate-200 pb-4">
          <h1 className="text-xl font-bold text-slate-900">
            Institutional Examination Templates (FR-14 to FR-16)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Predefined university question paper patterns and custom multi-section blueprint builder.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 5 cols: Create Custom Template */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">
                Create Custom Institutional Pattern
              </h2>
              <span className="font-mono-num text-xs font-bold text-blue-700">
                Total: {computedTotalMarks} Marks
              </span>
            </div>

            <form onSubmit={handleCreateTemplateSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Template Name *
                </label>
                <input
                  type="text"
                  required
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="e.g., Autonomous R2026 End-Semester (100 Marks)"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pattern Description
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Standard 3-hour theory pattern"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Duration (Min)
                  </label>
                  <input
                    type="number"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Candidate Instructions
                </label>
                <textarea
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    Section Breakdown
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSectionRow}
                    className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Section
                  </button>
                </div>

                {sections.map((sec, idx) => (
                  <div key={idx} className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={sec.sectionName}
                        onChange={(e) => {
                          const next = [...sections];
                          next[idx].sectionName = e.target.value;
                          setSections(next);
                        }}
                        className="flex-1 px-2.5 py-1 text-xs font-medium bg-white border border-slate-300 rounded"
                      />
                      {sections.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveSectionRow(idx)}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-500">Type</label>
                        <select
                          value={sec.questionType}
                          onChange={(e) => {
                            const next = [...sections];
                            next[idx].questionType = e.target.value;
                            setSections(next);
                          }}
                          className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                        >
                          <option value="Short Answer">Short Answer</option>
                          <option value="Descriptive">Descriptive</option>
                          <option value="Essay">Essay</option>
                          <option value="Problem-Solving">Problem-Solving</option>
                          <option value="Case-Based">Case-Based</option>
                          <option value="MCQ">MCQ</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Count</label>
                        <input
                          type="number"
                          min={1}
                          value={sec.questionCount}
                          onChange={(e) => {
                            const next = [...sections];
                            next[idx].questionCount = Number(e.target.value);
                            setSections(next);
                          }}
                          className="w-full px-2 py-1 text-xs font-mono-num bg-white border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500">Marks Each</label>
                        <input
                          type="number"
                          min={1}
                          value={sec.marksEach}
                          onChange={(e) => {
                            const next = [...sections];
                            next[idx].marksEach = Number(e.target.value);
                            setSections(next);
                          }}
                          className="w-full px-2 py-1 text-xs font-mono-num bg-white border border-slate-300 rounded"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sec.internalChoice}
                          onChange={(e) => {
                            const next = [...sections];
                            next[idx].internalChoice = e.target.checked;
                            setSections(next);
                          }}
                        />
                        <span>Include Either/Or Internal Choice</span>
                      </label>
                      <span className="font-mono-num font-semibold text-slate-800">
                        Sub-total: {sec.questionCount * sec.marksEach} Marks
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={isSaving || !canManageTemplates}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors"
              >
                {canManageTemplates
                  ? 'Save Institutional Examination Template'
                  : 'Admin / Super Admin Required to Create Templates'}
              </button>
            </form>
          </div>

          {/* Right 7 cols: Existing Predefined & Custom Templates */}
          <div className="lg:col-span-7 space-y-4">
            {templates.map((t) => (
              <div key={t.id} className="bg-white border border-slate-200 rounded-lg p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{t.templateName}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">{t.description}</p>
                  </div>
                  <div className="text-right font-mono-num text-xs">
                    <div className="font-bold text-blue-700">{t.totalMarks} Marks</div>
                    <div className="text-slate-500">{t.durationMinutes} Mins</div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                        <th className="py-1.5 pr-3">Section</th>
                        <th className="py-1.5 px-3">Question Type</th>
                        <th className="py-1.5 px-3 text-right">Questions</th>
                        <th className="py-1.5 px-3 text-right">Marks Each</th>
                        <th className="py-1.5 pl-3 text-right">Section Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(t.sections || []).map((s, i) => (
                        <tr key={i}>
                          <td className="py-2 pr-3 font-medium text-slate-800">
                            {s.sectionName}
                            {s.internalChoice ? ' (Either/Or)' : ''}
                          </td>
                          <td className="py-2 px-3 text-slate-600">{s.questionType}</td>
                          <td className="py-2 px-3 text-right font-mono-num">{s.questionCount}</td>
                          <td className="py-2 px-3 text-right font-mono-num">{s.marksEach}</td>
                          <td className="py-2 pl-3 text-right font-mono-num font-semibold text-slate-900">
                            {s.sectionTotal}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ARCHIVE & AUDIT LOGS MODE
  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="text-xl font-bold text-slate-900">
          Generated Papers Repository & Institutional Audit Trail (FR-23, FR-28)
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Inspect previously generated question papers, reopen them in the editor/PDF exporter, and audit staff actions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-base font-semibold text-slate-900 pb-3 mb-4 border-b border-slate-100">
            Saved Question Papers ({papers.length})
          </h2>

          {papers.length === 0 ? (
            <div className="py-10 text-center">
              <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">No Generated Question Papers Yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Go to the Paper Generator workspace to create your first question paper.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {papers.map((p) => {
                const subj = subjects.find((s) => s.id === p.subjectId);
                return (
                  <div
                    key={p.id}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{p.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <span className="font-mono-num">{subj?.subjectCode || 'SUBJECT'}</span>
                        <span className="mx-1.5">·</span>
                        <span className="font-mono-num">{p.totalMarks} Marks</span>
                        <span className="mx-1.5">·</span>
                        <span className="font-mono-num">{p.questions.length} Questions</span>
                        <span className="mx-1.5">·</span>
                        <span>{p.difficultyLevel}</span>
                        <span className="mx-1.5">·</span>
                        <span className="text-emerald-700 font-medium">{p.status}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectPaperForEditor(p)}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Open in Editor & Export
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              RBAC Security & Activity Audit Log (FR-28)
            </h2>
            <ShieldCheck className="w-4 h-4 text-blue-700" />
          </div>

          <div className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto text-xs">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-2.5">
                <div className="font-medium text-slate-800">{log.activity}</div>
                <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                  <span className="font-mono-num font-semibold text-blue-700">{log.userRole}</span>
                  <span>·</span>
                  <span>{log.entityType}</span>
                  <span>·</span>
                  <Clock className="w-3 h-3 inline" />
                  <span className="font-mono-num">
                    {new Date(log.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
