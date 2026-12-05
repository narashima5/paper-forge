import React, { useState } from 'react';
import {
  Department,
  Subject,
  AcademicResource,
  ResourceChunk,
  ServiceConfig,
  InstitutionalRole,
  InstitutionType,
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
  GraduationCap,
  School,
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
  onCreateDepartment: (
    name: string,
    code: string,
    institutionType: InstitutionType
  ) => Promise<void>;
  onCreateSubject: (payload: {
    subjectName: string;
    subjectCode: string;
    departmentId: number;
    semester: string;
    institutionType: InstitutionType;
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
  const [institutionMode, setInstitutionMode] = useState<'ALL' | 'SCHOOL' | 'COLLEGE'>('ALL');
  const [filterSubjectId, setFilterSubjectId] = useState<string>('ALL');

  // Simplified Subject-Based Document Upload Form State
  const [selectedSubjectId, setSelectedSubjectId] = useState<number>(subjects[0]?.id || 1);
  const [docTitle, setDocTitle] = useState('');
  const [resourceType, setResourceType] = useState('Notes');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [selectedFileType, setSelectedFileType] = useState('PDF');
  const [selectedFileSize, setSelectedFileSize] = useState(0);
  const [extractedTextContent, setExtractedTextContent] = useState('');
  const [base64FileData, setBase64FileData] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Chunk Inspector Modal State
  const [inspectedResource, setInspectedResource] = useState<AcademicResource | null>(null);

  // School & College Subject / Class / Department Setup State
  const [setupInstType, setSetupInstType] = useState<InstitutionType>('SCHOOL');
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [newSubjName, setNewSubjName] = useState('');
  const [newSubjCode, setNewSubjCode] = useState('');
  const [newSubjDeptId, setNewSubjDeptId] = useState<number>(departments[0]?.id || 1);
  const [newSubjSemester, setNewSubjSemester] = useState('Semester I');
  const [subjMessage, setSubjMessage] = useState<string | null>(null);

  // Credentials & Service Config State
  const [clerkPubKey, setClerkPubKey] = useState(serviceConfig.clerkPublishableKey || '');
  const [chunkSize, setChunkSize] = useState(serviceConfig.chunkSize || 700);
  const [chunkOverlap, setChunkOverlap] = useState(serviceConfig.chunkOverlap || 100);
  const [strictGrounding, setStrictGrounding] = useState(serviceConfig.strictSourceGrounding ?? true);
  const [configSavedNotice, setConfigSavedNotice] = useState<string | null>(null);

  const canManageResources = activeRole === 'SUPER_ADMIN' || activeRole === 'ADMIN';

  // Filter subjects by School vs College mode
  const visibleSubjects = subjects.filter((s) => {
    if (institutionMode === 'ALL') return true;
    const dept = departments.find((d) => d.id === s.departmentId);
    const type = s.institutionType || dept?.institutionType || 'COLLEGE';
    return type === institutionMode;
  });

  // Filter departments/classes matching the active setup tab toggle (SCHOOL vs COLLEGE)
  const matchingSetupDepts = departments.filter(
    (d) => (d.institutionType || 'COLLEGE') === setupInstType
  );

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

    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = reader.result as string;
      const base64 = resultStr.includes(',') ? resultStr.split(',')[1] : '';
      setBase64FileData(base64);
    };
    reader.readAsDataURL(file);

    try {
      const rawText = await file.text();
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
      // Optional manual text input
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

    const targetSubjectId = selectedSubjectId || visibleSubjects[0]?.id || subjects[0]?.id;
    const finalTitle =
      docTitle.trim() ||
      (selectedFileName ? selectedFileName.replace(/\.[^/.]+$/, '') : '');

    if (!finalTitle) {
      setUploadStatusMsg({ type: 'error', text: 'Please select a file or enter a Document Title.' });
      return;
    }

    setIsUploading(true);
    setUploadStatusMsg(null);
    try {
      const finalFileName =
        selectedFileName || `${finalTitle.replace(/\s+/g, '_')}.${selectedFileType.toLowerCase()}`;
      await onUploadResource({
        subjectId: targetSubjectId,
        title: finalTitle,
        fileName: finalFileName,
        fileType: selectedFileType,
        fileSize: selectedFileSize || extractedTextContent.length || 12400,
        resourceType,
        academicYear: '2026-2027',
        topicTags: finalTitle,
        ocrEnabled: false,
        extractedText:
          extractedTextContent.trim() ||
          `Subject Resource Document: ${finalTitle} (${resourceType}). Uploaded for subject ID ${targetSubjectId}.`,
        base64Content: base64FileData,
      });

      setDocTitle('');
      setSelectedFileName('');
      setExtractedTextContent('');
      setUploadStatusMsg({
        type: 'success',
        text: `Uploaded "${finalFileName}" for subject and indexed its chunks into PostgreSQL.`,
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
    if (!newDeptName.trim()) return;
    const autoCode =
      newDeptCode.trim() ||
      newDeptName
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '-')
        .slice(0, 12);

    await onCreateDepartment(newDeptName.trim(), autoCode, setupInstType);
    setNewDeptName('');
    setNewDeptCode('');
    setSubjMessage(
      setupInstType === 'SCHOOL'
        ? 'School Class created and saved to PostgreSQL.'
        : 'College Department created and saved to PostgreSQL.'
    );
  };

  const handleCreateSubjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjName.trim() || !newSubjCode.trim()) return;
    const targetDeptId =
      matchingSetupDepts.find((d) => d.id === newSubjDeptId)?.id ||
      matchingSetupDepts[0]?.id ||
      departments[0]?.id ||
      1;
    const targetDept = departments.find((d) => d.id === targetDeptId);

    await onCreateSubject({
      subjectName: newSubjName.trim(),
      subjectCode: newSubjCode.trim(),
      departmentId: targetDeptId,
      institutionType: setupInstType,
      semester:
        setupInstType === 'SCHOOL'
          ? targetDept?.departmentName || 'School Class'
          : newSubjSemester,
    });
    setNewSubjName('');
    setNewSubjCode('');
    setSubjMessage(
      setupInstType === 'SCHOOL'
        ? 'School Subject added to Class in PostgreSQL (no unit details required).'
        : 'College Subject added to Department in PostgreSQL (no unit details required).'
    );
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

  const filteredResources = resources.filter((r) => {
    if (filterSubjectId !== 'ALL' && r.subjectId !== Number(filterSubjectId)) {
      return false;
    }
    if (institutionMode !== 'ALL') {
      const subj = subjects.find((s) => s.id === r.subjectId);
      const dept = departments.find((d) => d.id === subj?.departmentId);
      const type = subj?.institutionType || dept?.institutionType || 'COLLEGE';
      return type === institutionMode;
    }
    return true;
  });

  const inspectedChunks = inspectedResource
    ? chunks.filter((c) => c.resourceId === inspectedResource.id)
    : [];

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Resource Addition & Setup Hub (Schools & Colleges)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Upload subject documents directly (PDF, DOCX, PPTX, TXT) for both School Classes and College Departments.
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
            Add Subject Documents ({resources.length})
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
            Classes, Departments & Subjects ({subjects.length})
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

      {/* TAB 1: SIMPLIFIED SUBJECT-BASED DOCUMENTS UPLOADER */}
      {activeSubTab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 5 cols: Simple Subject Document Uploader */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">
                Add Document by Subject
              </h2>
              <span className="text-xs font-mono-num text-slate-500">
                PDF · DOCX · PPTX · TXT
              </span>
            </div>

            {/* Filter subject selector by School vs College */}
            <div className="mb-4">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Filter Subjects by Institution Level
              </label>
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-md">
                {(
                  [
                    { id: 'ALL', label: 'All Subjects' },
                    { id: 'SCHOOL', label: 'School (Classes)' },
                    { id: 'COLLEGE', label: 'College (Depts)' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setInstitutionMode(tab.id);
                      const firstMatch = subjects.find((s) => {
                        if (tab.id === 'ALL') return true;
                        const dept = departments.find((d) => d.id === s.departmentId);
                        return (s.institutionType || dept?.institutionType || 'COLLEGE') === tab.id;
                      });
                      if (firstMatch) setSelectedSubjectId(firstMatch.id);
                    }}
                    className={`py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      institutionMode === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {!canManageResources && (
              <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  You are viewing as <strong>Faculty / Teacher</strong>. Only <strong>Admin</strong> or <strong>Super Admin</strong> can upload resources.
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

            <form onSubmit={handleUploadSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  1. Select Subject *
                </label>
                <select
                  value={selectedSubjectId}
                  onChange={(e) => setSelectedSubjectId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {visibleSubjects.map((s) => {
                    const dept = departments.find((d) => d.id === s.departmentId);
                    const isSchool =
                      (s.institutionType || dept?.institutionType) === 'SCHOOL';
                    return (
                      <option key={s.id} value={s.id}>
                        [{isSchool ? dept?.departmentName || 'School' : `${dept?.departmentCode || 'Dept'} · ${s.semester}`}] {s.subjectCode} — {s.subjectName}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    2. Document Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    placeholder="e.g., Complete Subject Notes or Textbook"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    value={resourceType}
                    onChange={(e) => setResourceType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="Notes">Notes</option>
                    <option value="Textbook">Textbook</option>
                    <option value="Question Bank">Question Bank</option>
                    <option value="Syllabus">Syllabus</option>
                    <option value="Previous Paper">Past Paper</option>
                  </select>
                </div>
              </div>

              {/* File Picker */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  3. Upload Document File (PDF, DOCX, PPTX, TXT)
                </label>
                <label className="flex flex-col items-center justify-center px-4 py-4 border border-dashed border-slate-300 rounded-md cursor-pointer hover:bg-slate-50 transition-colors">
                  <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
                    <Upload className="w-4 h-4" />
                    <span>
                      {selectedFileName
                        ? `${selectedFileName} (${selectedFileType})`
                        : 'Click to choose PDF, DOCX, PPTX, or TXT file'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 mt-1">
                    Automatically linked to the selected subject (no unit breakdown required)
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.pptx,.txt"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Direct Text Content Box */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Document Text Content (Auto-extracted from file or paste directly)
                </label>
                <textarea
                  rows={5}
                  value={extractedTextContent}
                  onChange={(e) => setExtractedTextContent(e.target.value)}
                  placeholder="Select a file above or paste subject study material, textbook chapters, or question bank text here..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 font-mono-num"
                />
              </div>

              <button
                type="submit"
                disabled={isUploading || !canManageResources}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors whitespace-nowrap"
              >
                {isUploading
                  ? 'Uploading & Indexing Document for Subject...'
                  : 'Add Document to Subject'}
              </button>
            </form>
          </div>

          {/* Right 7 cols: Subject Documents Knowledge Base Table */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Subject Documents Repository ({filteredResources.length} Documents)
                </h2>
                <p className="text-xs text-slate-500">
                  Documents are organized directly by Subject across School Classes and College Departments.
                </p>
              </div>

              <select
                value={filterSubjectId}
                onChange={(e) => setFilterSubjectId(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md"
              >
                <option value="ALL">All Visible Subjects ({filteredResources.length})</option>
                {visibleSubjects.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.subjectCode} — {s.subjectName}
                  </option>
                ))}
              </select>
            </div>

            {filteredResources.length === 0 ? (
              <div className="py-12 text-center">
                <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-800">No Documents Found for This Filter</p>
                <p className="text-xs text-slate-500 mt-1">
                  Select a subject on the left and upload a PDF, DOCX, PPTX, or TXT document.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 pr-3">Document Title & Format</th>
                      <th className="py-2.5 px-3">Subject & Class / Dept</th>
                      <th className="py-2.5 px-3 text-right">Chunks</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredResources.map((res) => {
                      const subj = subjects.find((s) => s.id === res.subjectId);
                      const dept = departments.find((d) => d.id === subj?.departmentId);
                      const isSchool =
                        (subj?.institutionType || dept?.institutionType) === 'SCHOOL';
                      return (
                        <tr key={res.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 pr-3">
                            <div className="font-semibold text-slate-900">{res.title}</div>
                            <div className="text-slate-500 mt-0.5">
                              <span>{res.fileType}</span>
                              <span className="mx-1.5">·</span>
                              <span>{res.resourceType}</span>
                              <span className="mx-1.5">·</span>
                              <span className="font-mono-num">{res.fileName}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900">
                              {subj?.subjectName || `Subject #${res.subjectId}`}
                            </div>
                            <div className="text-slate-500 mt-0.5">
                              <span className="font-mono-num">{subj?.subjectCode}</span>
                              <span className="mx-1.5">·</span>
                              <span>
                                {isSchool
                                  ? `School · ${dept?.departmentName || subj?.semester}`
                                  : `College · ${dept?.departmentCode || ''} (${subj?.semester})`}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono-num font-semibold text-slate-800">
                            {res.chunkCount}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`font-medium ${
                                res.processingStatus === 'INDEXED'
                                  ? 'text-emerald-700'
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
                                View Text
                              </button>
                              {canManageResources && (
                                <button
                                  onClick={() => onDeleteResource(res.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                                  title="Delete Document"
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

      {/* TAB 2: SCHOOL CLASSES, COLLEGE DEPARTMENTS & SUBJECTS (NO UNITS REQUIRED) */}
      {activeSubTab === 'subjects' && (
        <div className="space-y-6">
          {/* Top Switcher between School Mode and College Mode */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Select Institution Type to Add Subjects
              </h2>
              <p className="text-xs text-slate-500">
                Schools organize subjects by <strong>Class / Grade</strong> (no semesters or departments). Colleges organize subjects by <strong>Department & Semester</strong>.
              </p>
            </div>

            <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setSetupInstType('SCHOOL');
                  const firstSchoolClass = departments.find((d) => d.institutionType === 'SCHOOL');
                  if (firstSchoolClass) setNewSubjDeptId(firstSchoolClass.id);
                }}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-2 ${
                  setupInstType === 'SCHOOL'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <School className="w-4 h-4" />
                School Mode (Classes & Subjects)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSetupInstType('COLLEGE');
                  const firstCollegeDept = departments.find(
                    (d) => (d.institutionType || 'COLLEGE') === 'COLLEGE'
                  );
                  if (firstCollegeDept) setNewSubjDeptId(firstCollegeDept.id);
                }}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-2 ${
                  setupInstType === 'COLLEGE'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                College Mode (Departments, Semesters & Subjects)
              </button>
            </div>
          </div>

          {subjMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-900 flex items-center justify-between">
              <span>{subjMessage}</span>
              <button onClick={() => setSubjMessage(null)} className="text-emerald-700 font-medium">
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 5 cols: Create Class/Department & Create Subject (No unit inputs) */}
            <div className="lg:col-span-5 space-y-6">
              {/* Step 1: Add School Class OR College Department */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h2 className="text-base font-semibold text-slate-900 pb-2 mb-3 border-b border-slate-100">
                  {setupInstType === 'SCHOOL'
                    ? '01. Add School Class / Standard'
                    : '01. Add College Department'}
                </h2>
                <form onSubmit={handleCreateDeptSubmit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {setupInstType === 'SCHOOL' ? 'Class / Grade Name *' : 'Department Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newDeptName}
                      onChange={(e) => setNewDeptName(e.target.value)}
                      placeholder={
                        setupInstType === 'SCHOOL'
                          ? 'e.g., Class 10, Class 12, Grade 8'
                          : 'e.g., Computer Science and Engineering'
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {setupInstType === 'SCHOOL'
                        ? 'Class Short Code (Optional)'
                        : 'Department Code *'}
                    </label>
                    <input
                      type="text"
                      required={setupInstType === 'COLLEGE'}
                      value={newDeptCode}
                      onChange={(e) => setNewDeptCode(e.target.value)}
                      placeholder={
                        setupInstType === 'SCHOOL' ? 'e.g., CLASS-10 or 12TH' : 'e.g., CSE, ECE, MECH'
                      }
                      className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!canManageResources}
                    className="w-full py-2 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 rounded-md transition-colors"
                  >
                    {setupInstType === 'SCHOOL' ? 'Add School Class' : 'Add College Department'}
                  </button>
                </form>
              </div>

              {/* Step 2: Add Subject (Without any unit fields) */}
              <div className="bg-white border border-slate-200 rounded-lg p-5">
                <h2 className="text-base font-semibold text-slate-900 pb-2 mb-3 border-b border-slate-100">
                  {setupInstType === 'SCHOOL'
                    ? '02. Add School Subject to Class'
                    : '02. Add College Subject'}
                </h2>
                <form onSubmit={handleCreateSubjectSubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {setupInstType === 'SCHOOL' ? 'Select School Class *' : 'Select Department *'}
                    </label>
                    <select
                      value={newSubjDeptId}
                      onChange={(e) => setNewSubjDeptId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                    >
                      {matchingSetupDepts.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.departmentName} ({d.departmentCode})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Subject Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newSubjName}
                      onChange={(e) => setNewSubjName(e.target.value)}
                      placeholder={
                        setupInstType === 'SCHOOL'
                          ? 'e.g., Mathematics, Science, Social Studies, English'
                          : 'e.g., Operating Systems, Machine Learning'
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>

                  <div className={setupInstType === 'COLLEGE' ? 'grid grid-cols-2 gap-3' : ''}>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Subject Code *
                      </label>
                      <input
                        type="text"
                        required
                        value={newSubjCode}
                        onChange={(e) => setNewSubjCode(e.target.value)}
                        placeholder={setupInstType === 'SCHOOL' ? 'e.g., MATH-10' : 'e.g., CS3501'}
                        className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-md"
                      />
                    </div>

                    {setupInstType === 'COLLEGE' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Semester
                        </label>
                        <input
                          type="text"
                          value={newSubjSemester}
                          onChange={(e) => setNewSubjSemester(e.target.value)}
                          placeholder="e.g., Semester V"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                        />
                      </div>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={!canManageResources || matchingSetupDepts.length === 0}
                    className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-slate-300 rounded-md transition-colors"
                  >
                    {setupInstType === 'SCHOOL' ? 'Add School Subject' : 'Add College Subject'}
                  </button>
                </form>
              </div>
            </div>

            {/* Right 7 cols: All Configured School & College Subjects */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Configured Subjects ({subjects.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Both School Classes and College Departments can upload documents directly to any subject below.
                  </p>
                </div>
                <BookOpen className="w-4 h-4 text-slate-400" />
              </div>

              <div className="divide-y divide-slate-100">
                {subjects.map((s) => {
                  const dept = departments.find((d) => d.id === s.departmentId);
                  const isSchool =
                    (s.institutionType || dept?.institutionType) === 'SCHOOL';
                  const subjDocs = resources.filter((r) => r.subjectId === s.id);

                  return (
                    <div
                      key={s.id}
                      className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-xs font-bold text-blue-700">
                            {s.subjectCode}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-sm font-semibold text-slate-900">
                            {s.subjectName}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          <span>{isSchool ? 'School' : 'College'}</span>
                          <span className="mx-1.5">·</span>
                          <span>
                            {isSchool
                              ? `Class: ${dept?.departmentName || s.semester}`
                              : `Department: ${dept?.departmentName || 'General'} · ${s.semester}`}
                          </span>
                          <span className="mx-1.5">·</span>
                          <span className="font-mono-num font-medium text-slate-700">
                            {subjDocs.length} Uploaded Document(s)
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSubjectId(s.id);
                          setActiveSubTab('documents');
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
                      >
                        + Add Document
                      </button>
                    </div>
                  );
                })}
              </div>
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
                Strictly 3 staff roles are active for Schools and Colleges (Super Admin, Admin, Faculty / Teacher).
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
                      desc: 'Manage classes, departments, subjects, templates & upload documents',
                    },
                    {
                      role: 'FACULTY',
                      label: 'Faculty / Teacher',
                      desc: 'Generate, validate, edit & export question papers for subjects',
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
                Configured for both School (Class-based) and College (Department & Semester-based) institutions.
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
