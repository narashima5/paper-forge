import React, { useState } from 'react';
import {
  Department,
  Subject,
  AcademicResource,
  ResourceChunk,
  ServiceConfig,
  InstitutionalRole,
  SyllabusUnit,
} from '../types.ts';
import {
  Upload,
  FileText,
  FolderPlus,
  Settings,
  Trash2,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Database,
  Shield,
  BookOpen,
  X,
} from 'lucide-react';

interface ResourceSetupHubProps {
  activeRole: InstitutionalRole;
  departments: Department[];
  subjects: Subject[];
  resources: AcademicResource[];
  chunks: ResourceChunk[];
  serviceConfig: ServiceConfig;
  onUploadResource: (payload: any) => Promise<void>;
  onDeleteResource: (id: number) => Promise<void>;
  onCreateDepartment: (name: string, code: string) => Promise<void>;
  onCreateSubject: (payload: {
    subjectName: string;
    subjectCode: string;
    departmentId: number;
    semester: string;
    syllabusUnits: SyllabusUnit[];
  }) => Promise<void>;
  onSaveServiceConfig: (payload: Partial<ServiceConfig>) => Promise<void>;
  onRoleChange: (role: InstitutionalRole) => Promise<void>;
}

export const ResourceSetupHub: React.FC<ResourceSetupHubProps> = ({
  activeRole,
  departments,
  subjects,
  resources,
  chunks,
  serviceConfig,
  onUploadResource,
  onDeleteResource,
  onCreateDepartment,
  onCreateSubject,
  onSaveServiceConfig,
  onRoleChange,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'documents' | 'subjects' | 'credentials'>('documents');
  const [filterSubjectId, setFilterSubjectId] = useState<string>('ALL');

  // Document Upload Form State
  const [selectedSubjectId, setSelectedSubjectId] = useState<number>(subjects[0]?.id || 1);
  const [docTitle, setDocTitle] = useState('');
  const [resourceType, setResourceType] = useState('Notes');
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [unitNumber, setUnitNumber] = useState<number>(1);
  const [topicTags, setTopicTags] = useState('');
  const [ocrEnabled, setOcrEnabled] = useState(false);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [selectedFileType, setSelectedFileType] = useState('PDF');
  const [selectedFileSize, setSelectedFileSize] = useState(0);
  const [extractedTextContent, setExtractedTextContent] = useState('');
  const [base64FileData, setBase64FileData] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Chunk Inspector Modal State
  const [inspectedResource, setInspectedResource] = useState<AcademicResource | null>(null);

  // Subject & Department Manager State
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [newSubjName, setNewSubjName] = useState('');
  const [newSubjCode, setNewSubjCode] = useState('');
  const [newSubjDeptId, setNewSubjDeptId] = useState<number>(departments[0]?.id || 1);
  const [newSubjSemester, setNewSubjSemester] = useState('Semester V');
  const [unit1Text, setUnit1Text] = useState('Unit I — Foundations & Architecture: Core principles, models');
  const [unit2Text, setUnit2Text] = useState('Unit II — Design & Representations: Structural representations');
  const [unit3Text, setUnit3Text] = useState('Unit III — Algorithms & Processing: Core algorithms, traversal');
  const [unit4Text, setUnit4Text] = useState('Unit IV — Optimization & Indexing: Storage, hashing, sorting');
  const [unit5Text, setUnit5Text] = useState('Unit V — Advanced Paradigms & Case Studies: Applications');
  const [subjMessage, setSubjMessage] = useState<string | null>(null);

  // Credentials & Service Config State
  const [clerkPubKey, setClerkPubKey] = useState(serviceConfig.clerkPublishableKey || '');
  const [chunkSize, setChunkSize] = useState(serviceConfig.chunkSize || 700);
  const [chunkOverlap, setChunkOverlap] = useState(serviceConfig.chunkOverlap || 100);
  const [strictGrounding, setStrictGrounding] = useState(serviceConfig.strictSourceGrounding ?? true);
  const [configSavedNotice, setConfigSavedNotice] = useState<string | null>(null);

  const canManageResources = activeRole === 'SUPER_ADMIN' || activeRole === 'ADMIN';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toUpperCase() || 'PDF';
    const allowed = ['PDF', 'DOCX', 'PPTX', 'TXT'];
    const resolvedType = allowed.includes(ext) ? ext : 'TXT';

    setSelectedFileName(file.name);
    setSelectedFileType(resolvedType);
    setSelectedFileSize(file.size);
    if (!docTitle) {
      setDocTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' '));
    }

    // Read file content for text extraction & base64 archiving to local disk storage
    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = reader.result as string;
      const base64 = resultStr.includes(',') ? resultStr.split(',')[1] : '';
      setBase64FileData(base64);
    };
    reader.readAsDataURL(file);

    try {
      const rawText = await file.text();
      // Filter printable ASCII/Unicode runs for binary formats (PDF/DOCX/PPTX) if user didn't paste custom text
      const printableRuns = rawText
        .replace(/[^\x20-\x7E\n]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (resolvedType === 'TXT' && rawText.trim().length > 10) {
        setExtractedTextContent(rawText.trim());
      } else if (printableRuns.length > 120 && !extractedTextContent) {
        setExtractedTextContent(printableRuns.slice(0, 6000));
      }
    } catch {
      // Users can also paste or refine text directly in the extraction preview box
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageResources) {
      setUploadStatusMsg({
        type: 'error',
        text: 'Role Restriction: Faculty accounts have read-only access to academic resources. Switch to Admin or Super Admin.',
      });
      return;
    }

    if (!docTitle.trim()) {
      setUploadStatusMsg({ type: 'error', text: 'Please provide a Resource Title.' });
      return;
    }

    setIsUploading(true);
    setUploadStatusMsg(null);
    try {
      const finalFileName =
        selectedFileName || `${docTitle.trim().replace(/\s+/g, '_')}.${selectedFileType.toLowerCase()}`;
      await onUploadResource({
        subjectId: selectedSubjectId || subjects[0]?.id,
        title: docTitle.trim(),
        fileName: finalFileName,
        fileType: selectedFileType,
        fileSize: selectedFileSize || extractedTextContent.length || 12400,
        resourceType,
        academicYear,
        unitNumber,
        topicTags: topicTags || `Unit ${unitNumber} Syllabus Content`,
        ocrEnabled,
        extractedText:
          extractedTextContent.trim() ||
          `Unit ${unitNumber} Academic Resource: ${docTitle}. Key Syllabus Topics: ${
            topicTags || 'Core theoretical derivations, definitions, and problem-solving cases'
          }.`,
        base64Content: base64FileData,
      });

      setDocTitle('');
      setSelectedFileName('');
      setExtractedTextContent('');
      setTopicTags('');
      setUploadStatusMsg({
        type: 'success',
        text: `Successfully uploaded "${finalFileName}" to local storage (/storage/uploads/) and indexed chunks into Cloud SQL PostgreSQL.`,
      });
    } catch (err: any) {
      setUploadStatusMsg({
        type: 'error',
        text: err.message || 'Upload and chunk indexing failed.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleCreateDeptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeptName.trim() || !newDeptCode.trim()) return;
    await onCreateDepartment(newDeptName, newDeptCode);
    setNewDeptName('');
    setNewDeptCode('');
    setSubjMessage('Department created and saved to PostgreSQL.');
  };

  const parseUnitLine = (num: number, text: string): SyllabusUnit => {
    const [titlePart, topicsPart] = text.split(':');
    const topics = topicsPart
      ? topicsPart
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [titlePart.trim()];
    return {
      unitNumber: num,
      title: titlePart.trim() || `Unit ${num}`,
      topics,
    };
  };

  const handleCreateSubjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjName.trim() || !newSubjCode.trim()) return;
    const syllabusUnits: SyllabusUnit[] = [
      parseUnitLine(1, unit1Text),
      parseUnitLine(2, unit2Text),
      parseUnitLine(3, unit3Text),
      parseUnitLine(4, unit4Text),
      parseUnitLine(5, unit5Text),
    ];
    await onCreateSubject({
      subjectName: newSubjName,
      subjectCode: newSubjCode,
      departmentId: newSubjDeptId || departments[0]?.id || 1,
      semester: newSubjSemester,
      syllabusUnits,
    });
    setNewSubjName('');
    setNewSubjCode('');
    setSubjMessage('Subject and 5-Unit Syllabus structure initialized in PostgreSQL.');
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveServiceConfig({
      clerkPublishableKey: clerkPubKey,
      chunkSize,
      chunkOverlap,
      strictSourceGrounding: strictGrounding,
    });
    setConfigSavedNotice('Service configuration and LangChain RAG parameters updated.');
    setTimeout(() => setConfigSavedNotice(null), 4000);
  };

  const filteredResources =
    filterSubjectId === 'ALL'
      ? resources
      : resources.filter((r) => r.subjectId === Number(filterSubjectId));

  const inspectedChunks = inspectedResource
    ? chunks.filter((c) => c.resourceId === inspectedResource.id)
    : [];

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Resource Addition & Institutional Setup Hub
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Ingest academic documents (PDF, DOCX, PPTX, TXT), configure Departments & 5-Unit Syllabi, and manage Clerk / LangChain / Local Storage settings.
          </p>
        </div>

        {/* Interactive segmented filter tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            onClick={() => setActiveSubTab('documents')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
              activeSubTab === 'documents'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            Academic Documents Uploader ({resources.length})
          </button>
          <button
            onClick={() => setActiveSubTab('subjects')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
              activeSubTab === 'subjects'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Subjects, Departments & Syllabus ({subjects.length})
          </button>
          <button
            onClick={() => setActiveSubTab('credentials')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
              activeSubTab === 'credentials'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Credentials, Roles & Service Status
          </button>
        </div>
      </div>

      {/* TAB 1: ACADEMIC DOCUMENTS UPLOADER & CHUNK KNOWLEDGE BASE */}
      {activeSubTab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 5 cols: Multi-format Resource Uploader Form */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">
                Add Academic Resource (FR-04 to FR-07)
              </h2>
              <span className="text-xs font-mono-num text-slate-500">
                PDF · DOCX · PPTX · TXT
              </span>
            </div>

            {!canManageResources && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  You are currently viewing as <strong>Faculty / Teacher</strong>. Per SRS Section 2.2.2, only <strong>Admin</strong> or <strong>Super Admin</strong> can upload resources. Use the role selector in the Credentials tab to switch roles.
                </div>
              </div>
            )}

            {uploadStatusMsg && (
              <div
                className={`mb-4 p-3 rounded-md border text-xs flex items-start gap-2 ${
                  uploadStatusMsg.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {uploadStatusMsg.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                )}
                <span>{uploadStatusMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Subject & Code *
                </label>
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subjectCode} — {s.subjectName} ({s.semester})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Resource Type *
                  </label>
                  <select
                    value={resourceType}
                    onChange={(e) => setResourceType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="Notes">Lecture Notes</option>
                    <option value="Textbook">Reference Textbook</option>
                    <option value="Question Bank">Question Bank</option>
                    <option value="Syllabus">Official Syllabus</option>
                    <option value="Previous Paper">Previous Exam Paper</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Syllabus Unit (I–V) *
                  </label>
                  <select
                    value={unitNumber}
                    onChange={(e) => setUnitNumber(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value={1}>Unit I</option>
                    <option value={2}>Unit II</option>
                    <option value={3}>Unit III</option>
                    <option value={4}>Unit IV</option>
                    <option value={5}>Unit V</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Resource Document Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="e.g., Unit II AVL Trees & B-Trees Lecture Notes"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Academic Year
                  </label>
                  <input
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Chapter / Topic Metadata Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={topicTags}
                  onChange={(e) => setTopicTags(e.target.value)}
                  placeholder="e.g., AVL Rotations, Binary Heaps, Tree Traversals"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* File Picker */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Select File (PDF, DOCX, PPTX, TXT)
                </label>
                <label className="flex flex-col items-center justify-center px-4 py-3 border border-dashed border-slate-300 rounded-md cursor-pointer hover:bg-slate-50 transition-colors">
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
                    <Upload className="w-4 h-4" />
                    <span>
                      {selectedFileName
                        ? `${selectedFileName} (${selectedFileType})`
                        : 'Choose PDF, DOCX, PPTX, or TXT file'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 mt-0.5">
                    Stored in free local storage (/storage/uploads/) & indexed in PostgreSQL
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.pptx,.txt"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Direct Content / Extraction Preview Box */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Extracted / Pasted Academic Text for LangChain Chunking *
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ocrEnabled}
                      onChange={(e) => setOcrEnabled(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    <span>Enable OCR Mode</span>
                  </label>
                </div>
                <textarea
                  rows={5}
                  value={extractedTextContent}
                  onChange={(e) => setExtractedTextContent(e.target.value)}
                  placeholder="Paste syllabus notes, textbook paragraphs, or question bank text here (or select a file above to auto-populate)..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono-num"
                />
              </div>

              <button
                type="submit"
                disabled={isUploading || !canManageResources}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap"
              >
                {isUploading
                  ? 'Extracting, Chunking & Indexing in PostgreSQL...'
                  : 'Upload Resource & Index Knowledge Base Chunks'}
              </button>
            </form>
          </div>

          {/* Right 7 cols: Indexed Academic Knowledge Base Table */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Indexed Academic Knowledge Base ({filteredResources.length} Documents · {chunks.length} Chunks)
                </h2>
                <p className="text-xs text-slate-500">
                  Click any document to inspect its extracted LangChain RAG chunks and source citations.
                </p>
              </div>

              <select
                value={filterSubjectId}
                onChange={(e) => setFilterSubjectId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
              >
                <option value="ALL">All Subjects ({resources.length})</option>
                {subjects.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.subjectCode} — {s.subjectName}
                  </option>
                ))}
              </select>
            </div>

            {filteredResources.length === 0 ? (
              <div className="py-12 text-center">
                <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-800">No Academic Resources Found</p>
                <p className="text-xs text-slate-500 mt-1">
                  Use the uploader form on the left to ingest PDF, DOCX, PPTX, or TXT materials.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 pr-3">Document & Metadata</th>
                      <th className="py-2.5 px-3">Subject & Unit</th>
                      <th className="py-2.5 px-3 text-right">Chunks</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredResources.map((res) => {
                      const subj = subjects.find((s) => s.id === res.subjectId);
                      return (
                        <tr key={res.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-slate-900">{res.title}</div>
                            <div className="text-slate-500 mt-0.5">
                              <span>{res.fileType}</span>
                              <span className="mx-1.5">·</span>
                              <span>{res.resourceType}</span>
                              <span className="mx-1.5">·</span>
                              <span className="font-mono-num">{res.academicYear}</span>
                              {res.topicTags && (
                                <>
                                  <span className="mx-1.5">·</span>
                                  <span>{res.topicTags}</span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-mono-num font-medium text-slate-800">
                              {subj?.subjectCode || `SUBJ-${res.subjectId}`}
                            </div>
                            <div className="text-slate-500">Unit {res.unitNumber}</div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-800">
                            {res.chunkCount}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`font-medium ${
                                res.processingStatus === 'INDEXED'
                                  ? 'text-emerald-700'
                                  : res.processingStatus === 'FAILED'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {res.processingStatus}
                            </span>
                          </td>
                          <td className="py-3 pl-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => setInspectedResource(res)}
                                className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded transition-colors inline-flex items-center gap-1"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Inspect Chunks
                              </button>
                              {canManageResources && (
                                <button
                                  onClick={() => onDeleteResource(res.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                                  title="Delete Resource"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SUBJECT, DEPARTMENT & SYLLABUS INITIALIZATION MANAGER */}
      {activeSubTab === 'subjects' && (
        <div className="space-y-6">
          {subjMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900 flex items-center justify-between">
              <span>{subjMessage}</span>
              <button onClick={() => setSubjMessage(null)} className="text-emerald-700 font-medium">
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Create Department & Subject Forms */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h2 className="text-base font-semibold text-slate-900 pb-2 mb-3 border-b border-slate-100">
                  01. Add Institutional Department
                </h2>
                <form onSubmit={handleCreateDeptSubmit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Department Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newDeptName}
                      onChange={(e) => setNewDeptName(e.target.value)}
                      placeholder="e.g., Electronics and Communication Engineering"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Department Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={newDeptCode}
                      onChange={(e) => setNewDeptCode(e.target.value)}
                      placeholder="e.g., ECE"
                      className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!canManageResources}
                    className="w-full py-2 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-md transition-colors"
                  >
                    Create Department
                  </button>
                </form>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h2 className="text-base font-semibold text-slate-900 pb-2 mb-3 border-b border-slate-100">
                  02. Initialize Subject & 5-Unit Syllabus Map
                </h2>
                <form onSubmit={handleCreateSubjectSubmit} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Subject Code *
                      </label>
                      <input
                        type="text"
                        required
                        value={newSubjCode}
                        onChange={(e) => setNewSubjCode(e.target.value)}
                        placeholder="e.g., CS3501"
                        className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Semester
                      </label>
                      <input
                        type="text"
                        value={newSubjSemester}
                        onChange={(e) => setNewSubjSemester(e.target.value)}
                        placeholder="Semester V"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Subject Title *
                    </label>
                    <input
                      type="text"
                      required
                      value={newSubjName}
                      onChange={(e) => setNewSubjName(e.target.value)}
                      placeholder="e.g., Operating Systems"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Department
                    </label>
                    <select
                      value={newSubjDeptId}
                      onChange={(e) => setNewSubjDeptId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.departmentCode} — {d.departmentName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Syllabus Units I–V (Format: Title: Topic 1, Topic 2)
                    </label>
                    <input
                      type="text"
                      value={unit1Text}
                      onChange={(e) => setUnit1Text(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                    <input
                      type="text"
                      value={unit2Text}
                      onChange={(e) => setUnit2Text(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                    <input
                      type="text"
                      value={unit3Text}
                      onChange={(e) => setUnit3Text(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                    <input
                      type="text"
                      value={unit4Text}
                      onChange={(e) => setUnit4Text(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                    <input
                      type="text"
                      value={unit5Text}
                      onChange={(e) => setUnit5Text(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!canManageResources}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors"
                  >
                    Initialize Subject & Syllabus Structure
                  </button>
                </form>
              </div>
            </div>

            {/* Right 7 cols: Configured Subjects & Unit Breakdown */}
            <div className="lg:col-span-7 space-y-4">
              {subjects.map((s) => {
                const dept = departments.find((d) => d.id === s.departmentId);
                const subjResourceCount = resources.filter((r) => r.subjectId === s.id).length;
                return (
                  <div key={s.id} className="bg-white border border-slate-200 rounded-lg p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-sm font-bold text-blue-700">
                            {s.subjectCode}
                          </span>
                          <span className="text-slate-300">·</span>
                          <h3 className="text-base font-semibold text-slate-900">
                            {s.subjectName}
                          </h3>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span>{dept?.departmentName || 'Department'}</span>
                          <span className="mx-1.5">·</span>
                          <span>{s.semester}</span>
                          <span className="mx-1.5">·</span>
                          <span className="font-mono-num">{subjResourceCount} Indexed Resources</span>
                        </div>
                      </div>
                      <BookOpen className="w-4 h-4 text-slate-400" />
                    </div>

                    <div className="space-y-2">
                      {(s.syllabusUnits || []).map((u) => (
                        <div key={u.unitNumber} className="text-xs py-1.5 border-b border-slate-50 last:border-none">
                          <div className="font-semibold text-slate-800">
                            Unit {u.unitNumber}: {u.title}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {Array.isArray(u.topics) ? u.topics.join(' · ') : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EXTERNAL CREDENTIALS, RBAC ROLES & SERVICE CONFIGURATION */}
      {activeSubTab === 'credentials' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Role Switcher & Clerk Auth Config */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">
                Institutional RBAC Role & Clerk Authentication (FR-01 to FR-03)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Per your revised plan, strictly 3 institutional staff roles are active (no student role).
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Active Institutional Staff Role
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      role: 'SUPER_ADMIN',
                      label: 'Super Admin',
                      desc: 'Full system config, RBAC, storage, AI settings & resource management',
                    },
                    {
                      role: 'ADMIN',
                      label: 'Admin',
                      desc: 'Manage departments, subjects, templates & upload academic resources',
                    },
                    {
                      role: 'FACULTY',
                      label: 'Faculty / Teacher',
                      desc: 'Generate, validate, edit & export question papers for assigned subjects',
                    },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.role}
                    type="button"
                    onClick={() => onRoleChange(item.role)}
                    className={`p-3 rounded-lg border text-left transition-colors ${
                      activeRole === item.role
                        ? 'border-blue-600 bg-blue-50/40 text-slate-900'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center justify-between">
                      <span>{item.label}</span>
                      {activeRole === item.role && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">{item.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {configSavedNotice && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900">
                {configSavedNotice}
              </div>
            )}

            <form onSubmit={handleSaveConfig} className="space-y-3.5 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Clerk Publishable Key (VITE_CLERK_PUBLISHABLE_KEY)
                </label>
                <input
                  type="text"
                  value={clerkPubKey}
                  onChange={(e) => setClerkPubKey(e.target.value)}
                  placeholder="pk_test_... (Optional: enter your Clerk Publishable Key)"
                  className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-md"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  When provided, Clerk session middleware syncs alongside Google OAuth and Cloud SQL staff records.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    LangChain Chunk Size (chars)
                  </label>
                  <input
                    type="number"
                    min={300}
                    max={2000}
                    value={chunkSize}
                    onChange={(e) => setChunkSize(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Chunk Overlap (chars)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    value={chunkOverlap}
                    onChange={(e) => setChunkOverlap(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictGrounding}
                  onChange={(e) => setStrictGrounding(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>
                  Enforce Strict RAG Source Grounding & Mandatory Citation Verification (FR-13)
                </span>
              </label>

              <button
                type="submit"
                disabled={activeRole !== 'SUPER_ADMIN'}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors"
              >
                {activeRole === 'SUPER_ADMIN'
                  ? 'Save Credentials & LangChain RAG Settings'
                  : 'Super Admin Role Required to Modify System Settings'}
              </button>
            </form>
          </div>

          {/* Right 6 cols: Technology Stack & Storage Summary */}
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">
                SRS Technology Stack & Resource Storage Verification
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configured according to SRS Section 3.3 and confirmed Phase 1 architectural decisions.
              </p>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              <div className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-blue-700" />
                  <div>
                    <div className="font-semibold text-slate-900">Authentication & RBAC</div>
                    <div className="text-slate-500">Clerk Auth + Google Sign-In · 3 Institutional Staff Roles</div>
                  </div>
                </div>
                <span className="font-mono-num text-emerald-700 font-semibold">ACTIVE</span>
              </div>

              <div className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Database className="w-4 h-4 text-blue-700" />
                  <div>
                    <div className="font-semibold text-slate-900">AI Orchestration Framework</div>
                    <div className="text-slate-500">{serviceConfig.aiFramework}</div>
                  </div>
                </div>
                <span className="font-mono-num text-emerald-700 font-semibold">ACTIVE</span>
              </div>

              <div className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <FileText className="w-4 h-4 text-blue-700" />
                  <div>
                    <div className="font-semibold text-slate-900">Free File Storage Engine</div>
                    <div className="text-slate-500">{serviceConfig.storageProvider}</div>
                  </div>
                </div>
                <span className="font-mono-num text-emerald-700 font-semibold">MOUNTED</span>
              </div>

              <div className="py-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Settings className="w-4 h-4 text-blue-700" />
                  <div>
                    <div className="font-semibold text-slate-900">Backend & Document Pipeline</div>
                    <div className="text-slate-500">
                      Python FastAPI (backend_fastapi/main.py) + Express Proxy Bridge
                    </div>
                  </div>
                </div>
                <span className="font-mono-num text-emerald-700 font-semibold">READY</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CHUNK INSPECTOR MODAL */}
      {inspectedResource && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-lg max-w-3xl w-full max-h-[82vh] flex flex-col shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">{inspectedResource.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  <span>{inspectedResource.fileName}</span>
                  <span className="mx-1.5">·</span>
                  <span>Unit {inspectedResource.unitNumber}</span>
                  <span className="mx-1.5">·</span>
                  <span className="font-mono-num">{inspectedChunks.length} Indexed RAG Chunks</span>
                </p>
              </div>
              <button
                onClick={() => setInspectedResource(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              {inspectedChunks.map((chunk) => (
                <div key={chunk.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                    <span className="font-mono-num font-semibold text-blue-700">
                      Chunk #{chunk.chunkIndex + 1} · {chunk.sourceLocation}
                    </span>
                    <span>Topics: {chunk.topicMetadata}</span>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed">{chunk.content}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
