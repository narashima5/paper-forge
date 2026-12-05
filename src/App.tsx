import React, { useEffect, useState, useCallback } from 'react';
import { signInWithPopup, onAuthStateChanged, User } from 'firebase/auth';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import {
  InstitutionalRole,
  StaffUser,
  Department,
  Subject,
  AcademicResource,
  ResourceChunk,
  ExamTemplate,
  GeneratedPaper,
  AuditLogItem,
  ServiceConfig,
  SyllabusUnit,
} from './types.ts';
import { ResourceSetupHub } from './components/ResourceSetupHub.tsx';
import { ConversationalPaperWorkspace } from './components/ConversationalPaperWorkspace.tsx';
import { TemplatesAndArchiveView } from './components/TemplatesAndArchiveView.tsx';

type NavView = 'resources' | 'generator' | 'templates' | 'archive';

export default function App() {
  const [activeView, setActiveView] = useState<NavView>('resources');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string>('staff_session_super_admin');
  const [activeRole, setActiveRole] = useState<InstitutionalRole>('SUPER_ADMIN');
  const [staffUser, setStaffUser] = useState<StaffUser | null>(null);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [resources, setResources] = useState<AcademicResource[]>([]);
  const [chunks, setChunks] = useState<ResourceChunk[]>([]);
  const [templates, setTemplates] = useState<ExamTemplate[]>([]);
  const [papers, setPapers] = useState<GeneratedPaper[]>([]);
  const [activePaper, setActivePaper] = useState<GeneratedPaper | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [serviceConfig, setServiceConfig] = useState<ServiceConfig>({
    clerkPublishableKey: '',
    clerkConfigured: false,
    storageProvider: 'Local Free Disk Storage (/storage/uploads & /storage/exports)',
    storagePath: '/storage/uploads',
    aiFramework: 'LangChain + Gemini (gemini-4-hydrogen)',
    backendEngine: 'Python FastAPI + Node Proxy Bridge',
    chunkSize: 700,
    chunkOverlap: 100,
    strictSourceGrounding: true,
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Sync Firebase Auth user token in memory (never localStorage)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const token = await user.getIdToken();
          setIdToken(token);
        } catch {
          setIdToken('staff_session_super_admin');
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const buildAuthHeaders = useCallback(
    (roleOverride?: InstitutionalRole) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        'x-staff-role': roleOverride || activeRole,
        'x-staff-uid': firebaseUser?.uid || 'staff_super_admin',
        'x-staff-email': firebaseUser?.email || 'admin@institution.edu',
      };
      return headers;
    },
    [idToken, activeRole, firebaseUser]
  );

  const loadBootstrapData = useCallback(
    async (roleOverride?: InstitutionalRole) => {
      setIsLoading(true);
      setErrorBanner(null);
      try {
        const res = await fetch('/api/bootstrap', {
          headers: buildAuthHeaders(roleOverride),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'Failed to load workspace data');
        }
        const data = await res.json();
        setStaffUser(data.staffUser);
        setDepartments(data.departments || []);
        setSubjects(data.subjects || []);
        setResources(data.resources || []);
        setChunks(data.chunks || []);
        setTemplates(data.templates || []);
        setPapers(data.papers || []);
        if (data.papers && data.papers.length > 0 && !activePaper) {
          setActivePaper(data.papers[0]);
        }
        setAuditLogs(data.auditLogs || []);
        if (data.serviceConfig) {
          setServiceConfig(data.serviceConfig);
        }
      } catch (err: any) {
        setErrorBanner(err.message || 'Unable to connect to workspace server.');
      } finally {
        setIsLoading(false);
      }
    },
    [buildAuthHeaders, activePaper]
  );

  useEffect(() => {
    loadBootstrapData();
  }, [loadBootstrapData]);

  const handleGoogleSignIn = async () => {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await cred.user.getIdToken();
      setIdToken(token);
      await loadBootstrapData();
    } catch (err: any) {
      setErrorBanner(`Sign-In Note: ${err.message || 'Using active institutional staff session.'}`);
    }
  };

  const handleRoleChange = async (newRole: InstitutionalRole) => {
    setActiveRole(newRole);
    const res = await fetch('/api/staff/role', {
      method: 'POST',
      headers: buildAuthHeaders(newRole),
      body: JSON.stringify({ role: newRole }),
    });
    if (res.ok) {
      const data = await res.json();
      setStaffUser(data.staffUser);
      await loadBootstrapData(newRole);
    }
  };

  const handleUploadResource = async (payload: any) => {
    const res = await fetch('/api/resources/upload', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Resource upload failed');
    }
    await loadBootstrapData();
  };

  const handleDeleteResource = async (id: number) => {
    const res = await fetch(`/api/resources/${id}`, {
      method: 'DELETE',
      headers: buildAuthHeaders(),
    });
    if (res.ok) {
      await loadBootstrapData();
    }
  };

  const handleCreateDepartment = async (
    departmentName: string,
    departmentCode: string,
    institutionType: 'COLLEGE' | 'SCHOOL' = 'COLLEGE'
  ) => {
    const res = await fetch('/api/departments', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ departmentName, departmentCode, institutionType }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Failed to create department/class');
    }
    await loadBootstrapData();
  };

  const handleCreateSubject = async (payload: {
    subjectName: string;
    subjectCode: string;
    departmentId: number;
    semester: string;
    institutionType: 'COLLEGE' | 'SCHOOL';
  }) => {
    const res = await fetch('/api/subjects', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Failed to create subject');
    }
    await loadBootstrapData();
  };

  const handleSaveServiceConfig = async (payload: Partial<ServiceConfig>) => {
    const res = await fetch('/api/config/services', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      setServiceConfig(data.serviceConfig);
    }
  };

  const handleGeneratePaper = async (payload: {
    prompt: string;
    subjectId: number;
    templateId?: number;
    overrideExamParams?: any;
    institutionName?: string;
    examTitle?: string;
    examDate?: string;
  }) => {
    const res = await fetch('/api/chat/generate', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Paper generation failed');
    }
    if (data.status === 'GENERATED' && data.paper) {
      setActivePaper(data.paper);
      await loadBootstrapData();
    }
    return data;
  };

  const handleRegenerateQuestion = async (questionId: number, customInstruction?: string) => {
    const res = await fetch(`/api/questions/${questionId}/regenerate`, {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ customInstruction }),
    });
    const data = await res.json();
    if (res.ok && data.question && activePaper) {
      const updatedQuestions = activePaper.questions.map((q) =>
        q.id === questionId ? data.question : q
      );
      setActivePaper({
        ...activePaper,
        questions: updatedQuestions,
      });
      await loadBootstrapData();
    }
  };

  const handleUpdateQuestion = async (
    questionId: number,
    payload: {
      questionText: string;
      marks: number;
      difficulty: 'Easy' | 'Medium' | 'Hard';
      unitNumber: number;
      topic: string;
      answerHint: string;
    }
  ) => {
    const res = await fetch(`/api/questions/${questionId}`, {
      method: 'PUT',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.ok && data.question && activePaper) {
      const updatedQuestions = activePaper.questions.map((q) =>
        q.id === questionId ? data.question : q
      );
      setActivePaper({
        ...activePaper,
        questions: updatedQuestions,
        validationReport: data.validationReport || activePaper.validationReport,
      });
      await loadBootstrapData();
    }
  };

  const handleCreateTemplate = async (payload: any) => {
    const res = await fetch('/api/templates', {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      await loadBootstrapData();
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between gap-8 px-6 py-3.5 bg-white border-b border-slate-200">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#resources"
          onClick={(e) => {
            e.preventDefault();
            setActiveView('resources');
          }}
          className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 font-display"
        >
          Academic Question Paper Engine
        </a>

        {/* Zone 2: 4 clean single-line text navigation links */}
        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600">
          <a
            href="#resources"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('resources');
            }}
            className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
              activeView === 'resources'
                ? 'text-blue-700 underline underline-offset-8 decoration-2'
                : 'hover:text-slate-900'
            }`}
          >
            Resource Setup Hub
          </a>
          <a
            href="#generator"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('generator');
            }}
            className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
              activeView === 'generator'
                ? 'text-blue-700 underline underline-offset-8 decoration-2'
                : 'hover:text-slate-900'
            }`}
          >
            AI Paper Generator
          </a>
          <a
            href="#templates"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('templates');
            }}
            className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
              activeView === 'templates'
                ? 'text-blue-700 underline underline-offset-8 decoration-2'
                : 'hover:text-slate-900'
            }`}
          >
            Exam Templates
          </a>
          <a
            href="#archive"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('archive');
            }}
            className={`transition-colors whitespace-nowrap shrink-0 py-1 ${
              activeView === 'archive'
                ? 'text-blue-700 underline underline-offset-8 decoration-2'
                : 'hover:text-slate-900'
            }`}
          >
            Saved Papers
          </a>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!firebaseUser) {
                handleGoogleSignIn();
              } else {
                setActiveView('generator');
              }
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            {firebaseUser ? 'New Question Paper' : 'Staff Sign In'}
          </button>
        </div>
      </header>

      {/* Contextual Workspace Status & Role Strip (Below Header) */}
      <div className="bg-slate-100/80 border-b border-slate-200 px-6 py-2 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-2">
          <span>Active Staff Session:</span>
          <strong className="text-slate-900">
            {firebaseUser?.email || staffUser?.email || 'admin@institution.edu'}
          </strong>
          <span>·</span>
          <span>Institutional Role:</span>
          <strong className="font-mono-num text-blue-700">{activeRole}</strong>
          <span>·</span>
          <span>Indexed Knowledge Base:</span>
          <strong className="font-mono-num text-slate-900">
            {resources.length} Documents ({chunks.length} RAG Chunks)
          </strong>
        </div>

        {/* Interactive Role Switcher for immediate staff RBAC verification (3 Roles Only: Super Admin, Admin, Faculty) */}
        <div className="flex items-center gap-1.5">
          <span className="text-slate-500 mr-1">Switch Role:</span>
          {(['SUPER_ADMIN', 'ADMIN', 'FACULTY'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => handleRoleChange(r)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                activeRole === r
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {r === 'SUPER_ADMIN' ? 'Super Admin' : r === 'ADMIN' ? 'Admin' : 'Faculty / Teacher'}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {errorBanner && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-center justify-between">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="font-semibold text-amber-800 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {isLoading && resources.length === 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 h-96 bg-white border border-slate-200 rounded-lg p-5 animate-pulse" />
            <div className="lg:col-span-7 h-96 bg-white border border-slate-200 rounded-lg p-5 animate-pulse" />
          </div>
        ) : (
          <>
            {activeView === 'resources' && (
              <ResourceSetupHub
                activeRole={activeRole}
                departments={departments}
                subjects={subjects}
                resources={resources}
                chunks={chunks}
                serviceConfig={serviceConfig}
                onUploadResource={handleUploadResource}
                onDeleteResource={handleDeleteResource}
                onCreateDepartment={handleCreateDepartment}
                onCreateSubject={handleCreateSubject}
                onSaveServiceConfig={handleSaveServiceConfig}
                onRoleChange={handleRoleChange}
              />
            )}

            {activeView === 'generator' && (
              <ConversationalPaperWorkspace
                subjects={subjects}
                templates={templates}
                resources={resources}
                activePaper={activePaper}
                onGeneratePaper={handleGeneratePaper}
                onRegenerateQuestion={handleRegenerateQuestion}
                onUpdateQuestion={handleUpdateQuestion}
              />
            )}

            {(activeView === 'templates' || activeView === 'archive') && (
              <TemplatesAndArchiveView
                mode={activeView}
                activeRole={activeRole}
                templates={templates}
                papers={papers}
                subjects={subjects}
                auditLogs={auditLogs}
                onCreateTemplate={handleCreateTemplate}
                onSelectPaperForEditor={(paper) => {
                  setActivePaper(paper);
                  setActiveView('generator');
                }}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
