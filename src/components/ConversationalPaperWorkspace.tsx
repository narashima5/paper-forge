import React, { useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Subject,
  ExamTemplate,
  GeneratedPaper,
  GeneratedQuestion,
  AcademicResource,
} from '../types.ts';
import {
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Download,
  Edit3,
  BookOpen,
  FileCheck,
  Eye,
  EyeOff,
  Save,
} from 'lucide-react';

interface ChatMessageItem {
  id: string;
  sender: 'USER' | 'ASSISTANT';
  content: string;
  timestamp: string;
  discrepancyParams?: any;
}

interface ConversationalPaperWorkspaceProps {
  subjects: Subject[];
  templates: ExamTemplate[];
  resources: AcademicResource[];
  activePaper: GeneratedPaper | null;
  onGeneratePaper: (payload: {
    prompt: string;
    subjectId: number;
    templateId?: number;
    overrideExamParams?: any;
    institutionName?: string;
    examTitle?: string;
    examDate?: string;
  }) => Promise<any>;
  onRegenerateQuestion: (questionId: number, customInstruction?: string) => Promise<void>;
  onUpdateQuestion: (
    questionId: number,
    payload: {
      questionText: string;
      marks: number;
      difficulty: 'Easy' | 'Medium' | 'Hard';
      unitNumber: number;
      topic: string;
      answerHint: string;
    }
  ) => Promise<void>;
}

export const ConversationalPaperWorkspace: React.FC<ConversationalPaperWorkspaceProps> = ({
  subjects,
  templates,
  resources,
  activePaper,
  onGeneratePaper,
  onRegenerateQuestion,
  onUpdateQuestion,
}) => {
  const [selectedSubjectId, setSelectedSubjectId] = useState<number>(subjects[0]?.id || 1);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    templates[0]?.id ? String(templates[0].id) : 'CUSTOM'
  );
  const [institutionName, setInstitutionName] = useState(
    'Autonomous Institute of Engineering & Technology'
  );
  const [examDate, setExamDate] = useState(new Date().toISOString().slice(0, 10));
  const [promptInput, setPromptInput] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [pendingDiscrepancyParams, setPendingDiscrepancyParams] = useState<any | null>(null);
  const [showFacultyRubricAndCitations, setShowFacultyRubricAndCitations] = useState(true);
  const [regeneratingQId, setRegeneratingQId] = useState<number | null>(null);
  const [editingQId, setEditingQId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<{
    questionText: string;
    marks: number;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    unitNumber: number;
    topic: string;
    answerHint: string;
  } | null>(null);

  const [messages, setMessages] = useState<ChatMessageItem[]>([
    {
      id: 'welcome-1',
      sender: 'ASSISTANT',
      content:
        'Select a Subject and an optional Institutional Template, or describe your examination requirements in natural language (e.g., "Generate a 100-mark Data Structures question paper covering Units I to V with medium difficulty"). If your requested mark breakdown has any discrepancy, I will pause and verify with you before generating.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const currentSubject = subjects.find((s) => s.id === selectedSubjectId) || subjects[0];
  const currentSubjectResources = resources.filter((r) => r.subjectId === selectedSubjectId);

  const handleQuickPrompt = (samplePrompt: string) => {
    setPromptInput(samplePrompt);
  };

  const handleSendPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptInput.trim() || isGenerating) return;

    const userText = promptInput.trim();
    setPromptInput('');
    setPendingDiscrepancyParams(null);

    const userMsg: ChatMessageItem = {
      id: `user-${Date.now()}`,
      sender: 'USER',
      content: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsGenerating(true);

    try {
      const result = await onGeneratePaper({
        prompt: userText,
        subjectId: selectedSubjectId,
        templateId: selectedTemplateId !== 'CUSTOM' ? Number(selectedTemplateId) : undefined,
        institutionName,
        examDate,
      });

      if (result.status === 'CLARIFICATION_REQUIRED') {
        setPendingDiscrepancyParams({
          originalPrompt: userText,
          examParams: result.examParams,
        });
      }

      const assistantMsg: ChatMessageItem = {
        id: `asst-${Date.now()}`,
        sender: 'ASSISTANT',
        content: result.assistantMessage || 'Question paper generated and validated.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        discrepancyParams:
          result.status === 'CLARIFICATION_REQUIRED' ? result.examParams : undefined,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          sender: 'ASSISTANT',
          content: `Generation Error: ${err.message || 'Unable to generate question paper.'}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleResolveDiscrepancy = async (resolutionMode: 'USE_COMPUTED_SUM' | 'ADJUST_LAST_SECTION') => {
    if (!pendingDiscrepancyParams) return;
    setIsGenerating(true);
    try {
      const clonedParams = JSON.parse(JSON.stringify(pendingDiscrepancyParams.examParams));
      if (resolutionMode === 'USE_COMPUTED_SUM') {
        clonedParams.requestedTotalMarks = clonedParams.computedSectionSum;
        clonedParams.hasDiscrepancy = false;
      } else {
        const diff = clonedParams.requestedTotalMarks - clonedParams.computedSectionSum;
        const lastSec = clonedParams.sections[clonedParams.sections.length - 1];
        if (lastSec && diff > 0 && diff % lastSec.marksEach === 0) {
          lastSec.questionCount += diff / lastSec.marksEach;
        } else if (lastSec) {
          clonedParams.sections.push({
            sectionName: `Part ${String.fromCharCode(65 + clonedParams.sections.length)} — Supplementary Question`,
            questionType: 'Descriptive',
            questionCount: 1,
            marksEach: Math.max(1, diff),
            internalChoice: false,
          });
        }
        clonedParams.computedSectionSum = clonedParams.requestedTotalMarks;
        clonedParams.hasDiscrepancy = false;
      }

      const result = await onGeneratePaper({
        prompt: pendingDiscrepancyParams.originalPrompt,
        subjectId: selectedSubjectId,
        templateId: selectedTemplateId !== 'CUSTOM' ? Number(selectedTemplateId) : undefined,
        overrideExamParams: clonedParams,
        institutionName,
        examDate,
      });

      setPendingDiscrepancyParams(null);
      setMessages((prev) => [
        ...prev,
        {
          id: `resolved-${Date.now()}`,
          sender: 'ASSISTANT',
          content: result.assistantMessage || 'Discrepancy resolved and paper generated.',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsGenerating(false);
    }
  };

  const startEditingQuestion = (q: GeneratedQuestion) => {
    setEditingQId(q.id);
    setEditDraft({
      questionText: q.questionText,
      marks: q.marks,
      difficulty: q.difficulty,
      unitNumber: q.unitNumber,
      topic: q.topic,
      answerHint: q.answerHint,
    });
  };

  const saveEditedQuestion = async (qId: number) => {
    if (!editDraft) return;
    await onUpdateQuestion(qId, editDraft);
    setEditingQId(null);
    setEditDraft(null);
  };

  const handleRegenerateSingle = async (qId: number) => {
    setRegeneratingQId(qId);
    try {
      await onRegenerateQuestion(qId);
    } finally {
      setRegeneratingQId(null);
    }
  };

  /**
   * Splits internal-choice question text (e.g., "(a) ... [OR] (b) ...", "... OR ...", "(a) ...\nOR\n(b) ...")
   * into [choiceA, choiceB] so the 1st question, "OR", and 2nd question render on separate lines.
   */
  const splitInternalChoiceQuestion = (text: string): string[] => {
    const regex = /\s*(?:\[OR\]|\(OR\)|\n\s*OR\s*\n|\s+OR\s+(?=\(?[bB2]\)))/i;
    if (regex.test(text)) {
      const parts = text
        .split(regex)
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length >= 2) {
        return parts;
      }
    }
    return [text];
  };

  /**
   * Formatted Institutional PDF Export (SRS Section 2.2.11, FR-24)
   * Student copy hides internal source citations and marking hints; Faculty copy includes them.
   */
  const handleExportPdf = (includeFacultyCitations: boolean) => {
    if (!activePaper) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 42;
    let y = 46;

    const checkPageBreak = (neededHeight: number) => {
      if (y + neededHeight > pageHeight - 45) {
        doc.addPage();
        y = 46;
      }
    };

    // Institutional Header
    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.text(activePaper.institutionName.toUpperCase(), pageWidth / 2, y, { align: 'center' });
    y += 18;

    doc.setFontSize(11);
    doc.text(activePaper.title, pageWidth / 2, y, { align: 'center' });
    y += 16;

    doc.setFont('times', 'normal');
    doc.setFontSize(9.5);
    const metaLine = `Date: ${activePaper.examDate}   |   Duration: ${activePaper.durationMinutes} Minutes   |   Maximum Marks: ${activePaper.totalMarks}`;
    doc.text(metaLine, pageWidth / 2, y, { align: 'center' });
    y += 12;

    doc.setLineWidth(0.8);
    doc.line(margin, y, pageWidth - margin, y);
    y += 16;

    // Group questions by Section
    const sectionNames = Array.from(
      new Set(activePaper.questions.map((q) => q.sectionName))
    );

    for (const secName of sectionNames) {
      const secQuestions = activePaper.questions.filter((q) => q.sectionName === secName);
      const secTotal = secQuestions.reduce((s, q) => s + q.marks, 0);

      checkPageBreak(36);
      doc.setFont('times', 'bold');
      doc.setFontSize(11);
      doc.text(
        `${secName.toUpperCase()} (${secQuestions.length} x ${secQuestions[0]?.marks || 2} = ${secTotal} Marks)`,
        margin,
        y
      );
      y += 16;

      for (const q of secQuestions) {
        const choiceParts = splitInternalChoiceQuestion(q.questionText);

        if (choiceParts.length >= 2) {
          doc.setFont('times', 'normal');
          doc.setFontSize(10);
          const firstLine = `Q${q.questionNumber}. ${choiceParts[0]}`;
          const firstSplit = doc.splitTextToSize(firstLine, pageWidth - margin * 2 - 55);
          const secondLine = `     ${choiceParts.slice(1).join(' ')}`;
          const secondSplit = doc.splitTextToSize(secondLine, pageWidth - margin * 2 - 55);

          checkPageBreak((firstSplit.length + secondSplit.length + 2) * 13 + 24);

          doc.text(firstSplit, margin, y);
          doc.setFont('times', 'bold');
          doc.text(`[${q.marks} Marks]`, pageWidth - margin, y, { align: 'right' });
          y += firstSplit.length * 13 + 2;

          doc.setFont('times', 'bold');
          doc.setFontSize(9.5);
          doc.text('OR', pageWidth / 2, y, { align: 'center' });
          y += 14;

          doc.setFont('times', 'normal');
          doc.setFontSize(10);
          doc.text(secondSplit, margin, y);
          y += secondSplit.length * 13;
        } else {
          doc.setFont('times', 'normal');
          doc.setFontSize(10);
          const qLine = `Q${q.questionNumber}. ${q.questionText}`;
          const splitLines = doc.splitTextToSize(qLine, pageWidth - margin * 2 - 55);
          checkPageBreak(splitLines.length * 13 + 24);

          doc.text(splitLines, margin, y);
          doc.setFont('times', 'bold');
          doc.text(`[${q.marks} Marks]`, pageWidth - margin, y, { align: 'right' });
          y += splitLines.length * 13;
        }

        if (Array.isArray(q.options) && q.options.length > 0) {
          doc.setFont('times', 'normal');
          doc.setFontSize(9.5);
          for (const opt of q.options) {
            checkPageBreak(14);
            doc.text(`    • ${opt}`, margin + 10, y);
            y += 13;
          }
        }

        if (includeFacultyCitations) {
          doc.setFont('times', 'italic');
          doc.setFontSize(8.5);
          const citeText = `   [Unit ${q.unitNumber} · ${q.difficulty} · Source: ${q.sourceReference}]`;
          const splitCite = doc.splitTextToSize(citeText, pageWidth - margin * 2);
          checkPageBreak(splitCite.length * 11 + 8);
          doc.text(splitCite, margin, y);
          y += splitCite.length * 11;
        }
        y += 8;
      }
      y += 10;
    }

    const suffix = includeFacultyCitations ? 'Faculty_Review_Copy' : 'Student_Exam_Paper';
    doc.save(`${activePaper.title.replace(/[^a-zA-Z0-9]/g, '_')}_${suffix}.pdf`);
  };

  // Group active paper questions by section
  const groupedSections: Array<{ sectionName: string; questions: GeneratedQuestion[] }> = [];
  if (activePaper) {
    const names = Array.from(new Set(activePaper.questions.map((q) => q.sectionName)));
    for (const name of names) {
      groupedSections.push({
        sectionName: name,
        questions: activePaper.questions.filter((q) => q.sectionName === name),
      });
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT 5 COLS: CONVERSATIONAL AI GENERATOR & DISCREPANCY RESOLVER */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg flex flex-col h-[calc(100vh-120px)] min-h-[640px]">
        {/* Configuration Header */}
        <div className="p-4 border-b border-slate-200 space-y-3 bg-slate-50/50">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              LangChain Conversational Paper Generator
            </h2>
            <span className="text-xs font-mono-num text-blue-700 font-medium">
              {currentSubjectResources.length} Grounded Docs
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Active Subject
              </label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subjectCode} — {s.subjectName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Examination Template (FR-14)
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                {templates.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.templateName} ({t.totalMarks}M)
                  </option>
                ))}
                <option value="CUSTOM">Custom Prompt-Driven Structure</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                Institution Header Name
              </label>
              <input
                type="text"
                value={institutionName}
                onChange={(e) => setInstitutionName(e.target.value)}
                className="w-full px-2.5 py-1 text-xs bg-white border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                Exam Date
              </label>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-2 py-1 text-xs font-mono-num bg-white border border-slate-300 rounded"
              />
            </div>
          </div>
        </div>

        {/* Chat Conversation Log */}
        <div className="flex-1 p-4 overflow-y-auto space-y-3">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`p-3 rounded-lg text-xs leading-relaxed ${
                msg.sender === 'USER'
                  ? 'bg-slate-900 text-white ml-6'
                  : 'bg-slate-50 border border-slate-200 text-slate-800 mr-4'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] opacity-75 mb-1">
                <span className="font-semibold">
                  {msg.sender === 'USER' ? 'Faculty Prompt' : 'LangChain RAG Engine'}
                </span>
                <span className="font-mono-num">{msg.timestamp}</span>
              </div>
              <p>{msg.content}</p>
            </div>
          ))}

          {/* Deterministic Mark Discrepancy Gate Card (SRS Page 4 Example) */}
          {pendingDiscrepancyParams && (
            <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-lg space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Deterministic Mark Discrepancy Gate (SRS Section 2.2.4)</span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                Requested Total: <strong className="font-mono-num">{pendingDiscrepancyParams.examParams.requestedTotalMarks} Marks</strong> ·
                Calculated Section Sum: <strong className="font-mono-num">{pendingDiscrepancyParams.examParams.computedSectionSum} Marks</strong>.
                How would you like to proceed?
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleResolveDiscrepancy('USE_COMPUTED_SUM')}
                  className="px-3 py-1.5 text-xs font-semibold bg-amber-800 text-white rounded hover:bg-amber-900 transition-colors"
                >
                  Proceed with {pendingDiscrepancyParams.examParams.computedSectionSum} Total Marks
                </button>
                <button
                  type="button"
                  onClick={() => handleResolveDiscrepancy('ADJUST_LAST_SECTION')}
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-amber-400 text-amber-900 rounded hover:bg-amber-100 transition-colors"
                >
                  Auto-Balance Sections to Match {pendingDiscrepancyParams.examParams.requestedTotalMarks} Marks
                </button>
              </div>
            </div>
          )}

          {isGenerating && (
            <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-lg text-xs text-blue-900 flex items-center gap-2.5">
              <RefreshCw className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
              <span>
                Retrieving grounded chunks for {currentSubject?.subjectCode}, synthesizing questions via LangChain, and running deterministic math checks...
              </span>
            </div>
          )}
        </div>

        {/* Preset Prompt Accelerators */}
        <div className="px-4 py-2 border-t border-slate-100 bg-slate-50/60">
          <div className="text-[11px] font-medium text-slate-500 mb-1.5">
            Sample Natural-Language Prompts (Click to populate):
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                handleQuickPrompt(
                  `Generate a ${currentSubject?.subjectName} question paper using the selected template with medium difficulty from the uploaded subject documents.`
                )
              }
              className="px-2.5 py-1 text-[11px] bg-white border border-slate-200 hover:border-blue-400 text-slate-700 rounded transition-colors"
            >
              Standard Subject Exam Paper
            </button>
            <button
              type="button"
              onClick={() =>
                handleQuickPrompt(
                  `Generate a ${currentSubject?.subjectName} paper for 100 marks with 10 two-mark, 5 five-mark, and 5 ten-mark questions.`
                )
              }
              className="px-2.5 py-1 text-[11px] bg-white border border-slate-200 hover:border-amber-400 text-slate-700 rounded transition-colors"
            >
              Test 95 vs 100 Mark Discrepancy Gate (SRS p.4)
            </button>
          </div>
        </div>

        {/* Input Box */}
        <form onSubmit={handleSendPrompt} className="p-3 border-t border-slate-200 flex gap-2">
          <input
            type="text"
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            placeholder="Describe question paper requirements (marks, units, difficulty, sections)..."
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={isGenerating || !promptInput.trim()}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Generate
          </button>
        </form>
      </div>

      {/* RIGHT 7 COLS: DETERMINISTIC VALIDATION CHECKLIST & PRINT-ACCURATE EXAM PAPER EDITOR */}
      <div className="lg:col-span-7 space-y-5">
        {!activePaper ? (
          <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
            <BookOpen className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-900">
              No Question Paper Selected or Generated Yet
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              Use the LangChain conversational generator on the left to create a grounded examination paper from your indexed academic resources.
            </p>
          </div>
        ) : (
          <>
            {/* Deterministic Validation Summary Bar (SRS Section 2.2.9) */}
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <FileCheck className="w-4 h-4 text-emerald-700" />
                  <h3 className="text-sm font-bold text-slate-900">
                    Deterministic Paper Validation Engine (FR-17 to FR-20)
                  </h3>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono-num">
                  <span
                    className={`font-bold ${
                      activePaper.validationReport?.isValid
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {activePaper.validationReport?.isValid
                      ? 'ALL CHECKS PASSED'
                      : 'REVIEW REQUIRED'}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="font-semibold text-slate-800">
                    {activePaper.validationReport?.computedTotalMarks}/
                    {activePaper.validationReport?.expectedTotalMarks} Marks
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-600">
                    {activePaper.validationReport?.totalQuestions} Questions
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {(activePaper.validationReport?.checks || []).map((chk) => (
                  <div
                    key={chk.ruleId}
                    className="p-2.5 bg-slate-50 border border-slate-200 rounded-md text-xs"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900">
                      <span>{chk.ruleName}</span>
                      {chk.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-600 mt-1">
                      Actual: {chk.actual}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Paper Export & View Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg px-4 py-3">
              <button
                type="button"
                onClick={() => setShowFacultyRubricAndCitations((v) => !v)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {showFacultyRubricAndCitations ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Hide Source Citations (Student Preview)
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Show Source Citations & Rubrics (Faculty View)
                  </>
                )}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExportPdf(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Student Exam PDF
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPdf(true)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Faculty Annotated PDF
                </button>
              </div>
            </div>

            {/* Formal Examination Paper Sheet Canvas */}
            <div className="bg-white border border-slate-300 rounded-lg p-8 shadow-xs">
              {/* Institutional Exam Paper Header */}
              <div className="text-center border-b-2 border-slate-900 pb-5 mb-6 font-serif-exam">
                <div className="text-base font-bold tracking-wide uppercase text-slate-900">
                  {activePaper.institutionName}
                </div>
                <div className="text-sm font-semibold text-slate-800 mt-1">
                  {activePaper.title}
                </div>
                <div className="flex flex-wrap items-center justify-between text-xs font-mono-num text-slate-700 mt-4 pt-2 border-t border-slate-200">
                  <span>Date: {activePaper.examDate}</span>
                  <span>Duration: {activePaper.durationMinutes} Minutes</span>
                  <span className="font-bold">Maximum Marks: {activePaper.totalMarks}</span>
                </div>
              </div>

              {/* Paper Sections & Questions */}
              <div className="space-y-8">
                {groupedSections.map((sec) => {
                  const secTotal = sec.questions.reduce((acc, q) => acc + Number(q.marks), 0);
                  return (
                    <div key={sec.sectionName} className="space-y-4">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <h4 className="text-sm font-bold uppercase tracking-wide text-slate-900 font-serif-exam">
                          {sec.sectionName}
                        </h4>
                        <span className="text-xs font-mono-num font-bold text-slate-800">
                          ({sec.questions.length} × {sec.questions[0]?.marks || 2} = {secTotal} Marks)
                        </span>
                      </div>

                      <div className="space-y-4">
                        {sec.questions.map((q) => {
                          const isEditing = editingQId === q.id;
                          const isRegenerating = regeneratingQId === q.id;

                          return (
                            <div
                              key={q.id}
                              className="p-4 border border-slate-200 rounded-md hover:border-slate-300 transition-colors"
                            >
                              {isEditing && editDraft ? (
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between text-xs font-semibold text-blue-700">
                                    <span>Editing Question Q{q.questionNumber}</span>
                                    <div className="flex items-center gap-2">
                                      <label className="text-slate-600">Marks:</label>
                                      <input
                                        type="number"
                                        value={editDraft.marks}
                                        onChange={(e) =>
                                          setEditDraft({
                                            ...editDraft,
                                            marks: Number(e.target.value),
                                          })
                                        }
                                        className="w-16 px-2 py-1 text-xs font-mono-num border border-slate-300 rounded"
                                      />
                                      <label className="text-slate-600">Unit:</label>
                                      <select
                                        value={editDraft.unitNumber}
                                        onChange={(e) =>
                                          setEditDraft({
                                            ...editDraft,
                                            unitNumber: Number(e.target.value),
                                          })
                                        }
                                        className="px-2 py-1 text-xs border border-slate-300 rounded"
                                      >
                                        {[1, 2, 3, 4, 5].map((u) => (
                                          <option key={u} value={u}>
                                            Unit {u}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  </div>

                                  <textarea
                                    rows={3}
                                    value={editDraft.questionText}
                                    onChange={(e) =>
                                      setEditDraft({ ...editDraft, questionText: e.target.value })
                                    }
                                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
                                  />

                                  <div>
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Faculty Answer Key / Marking Rubric Hint
                                    </label>
                                    <input
                                      type="text"
                                      value={editDraft.answerHint}
                                      onChange={(e) =>
                                        setEditDraft({ ...editDraft, answerHint: e.target.value })
                                      }
                                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                                    />
                                  </div>

                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingQId(null);
                                        setEditDraft(null);
                                      }}
                                      className="px-3 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => saveEditedQuestion(q.id)}
                                      className="px-3 py-1 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded inline-flex items-center gap-1"
                                    >
                                      <Save className="w-3.5 h-3.5" />
                                      Save & Re-Validate Marks
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className="flex items-start justify-between gap-4">
                                    <div className="flex-1 text-sm text-slate-900 font-serif-exam leading-relaxed">
                                      {(() => {
                                        const choiceParts = splitInternalChoiceQuestion(q.questionText);
                                        if (choiceParts.length >= 2) {
                                          return (
                                            <div className="space-y-1.5">
                                              <div>
                                                <span className="font-bold mr-2">Q{q.questionNumber}.</span>
                                                <span>{choiceParts[0]}</span>
                                              </div>
                                              <div className="text-center font-bold text-xs tracking-wider text-slate-700 py-0.5">
                                                OR
                                              </div>
                                              <div className="pl-7">
                                                <span>{choiceParts.slice(1).join(' ')}</span>
                                              </div>
                                            </div>
                                          );
                                        }
                                        return (
                                          <div>
                                            <span className="font-bold mr-2">Q{q.questionNumber}.</span>
                                            <span>{q.questionText}</span>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                    <span className="font-mono-num text-xs font-bold text-slate-900 whitespace-nowrap shrink-0">
                                      [{q.marks} Marks]
                                    </span>
                                  </div>

                                  {Array.isArray(q.options) && q.options.length > 0 && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2 pl-6 text-xs font-serif-exam text-slate-800">
                                      {q.options.map((opt, idx) => (
                                        <div key={idx}>
                                          ({String.fromCharCode(65 + idx)}) {opt}
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Unboxed metadata and faculty traceability controls (Zero-Pill Discipline) */}
                                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono-num font-medium text-slate-700">
                                        Unit {q.unitNumber}
                                      </span>
                                      <span>·</span>
                                      <span>{q.difficulty}</span>
                                      <span>·</span>
                                      <span>{q.questionType}</span>
                                      {q.topic && (
                                        <>
                                          <span>·</span>
                                          <span>{q.topic}</span>
                                        </>
                                      )}
                                      {showFacultyRubricAndCitations && q.sourceReference && (
                                        <>
                                          <span>·</span>
                                          <span className="text-blue-700 font-medium">
                                            Source: {q.sourceReference}
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => startEditingQuestion(q)}
                                        className="px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                                      >
                                        <Edit3 className="w-3 h-3" />
                                        Edit
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isRegenerating}
                                        onClick={() => handleRegenerateSingle(q.id)}
                                        className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded inline-flex items-center gap-1"
                                      >
                                        <RefreshCw
                                          className={`w-3 h-3 ${
                                            isRegenerating ? 'animate-spin' : ''
                                          }`}
                                        />
                                        {isRegenerating ? 'Regenerating...' : 'Regenerate with AI'}
                                      </button>
                                    </div>
                                  </div>

                                  {showFacultyRubricAndCitations && q.answerHint && (
                                    <div className="mt-2 text-[11px] text-slate-600 bg-slate-50 px-3 py-1.5 rounded">
                                      <strong className="text-slate-800">Marking Scheme Hint:</strong>{' '}
                                      {q.answerHint}
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
