export type InstitutionalRole = 'SUPER_ADMIN' | 'ADMIN' | 'FACULTY';

export interface StaffUser {
  id: number;
  uid: string;
  name: string;
  email: string;
  role: InstitutionalRole;
}

export type InstitutionType = 'COLLEGE' | 'SCHOOL';

export interface Department {
  id: number;
  departmentName: string;
  departmentCode: string;
  institutionType?: InstitutionType;
}

export interface SyllabusUnit {
  unitNumber: number;
  title: string;
  topics: string[];
}

export interface Subject {
  id: number;
  subjectName: string;
  subjectCode: string;
  departmentId: number;
  institutionType?: InstitutionType;
  semester: string;
  syllabusUnits?: SyllabusUnit[];
}

export interface AcademicResource {
  id: number;
  subjectId: number;
  title: string;
  fileName: string;
  fileType: string;
  filePath: string;
  fileSize: number;
  resourceType: string;
  academicYear: string;
  unitNumber: number;
  topicTags: string;
  ocrEnabled: boolean;
  processingStatus: 'PENDING' | 'PROCESSING' | 'INDEXED' | 'FAILED';
  chunkCount: number;
  uploadedBy: string;
  uploadDate: string;
}

export interface ResourceChunk {
  id: number;
  resourceId: number;
  subjectId: number;
  chunkIndex: number;
  content: string;
  unitNumber: number;
  topicMetadata: string;
  sourceLocation: string;
}

export interface TemplateSection {
  id?: number;
  templateId?: number;
  sectionName: string;
  questionType: string;
  questionCount: number;
  marksEach: number;
  sectionTotal: number;
  internalChoice: boolean;
  sectionOrder?: number;
}

export interface ExamTemplate {
  id: number;
  templateName: string;
  description: string;
  totalMarks: number;
  durationMinutes: number;
  instructions: string;
  isPredefined: boolean;
  createdBy: string;
  sections: TemplateSection[];
}

export interface ValidationCheck {
  ruleId: string;
  ruleName: string;
  passed: boolean;
  expected: string;
  actual: string;
  details: string;
}

export interface ValidationReport {
  isValid: boolean;
  computedTotalMarks: number;
  expectedTotalMarks: number;
  totalQuestions: number;
  duplicateCount: number;
  groundedCoveragePercent: number;
  checks: ValidationCheck[];
}

export interface GeneratedQuestion {
  id: number;
  paperId: number;
  sectionName: string;
  questionNumber: string;
  questionText: string;
  questionType: string;
  options?: string[];
  answerHint: string;
  marks: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  unitNumber: number;
  topic: string;
  sourceResourceId?: number;
  sourceReference: string;
}

export interface GeneratedPaper {
  id: number;
  userId: string;
  subjectId: number;
  templateId?: number;
  title: string;
  institutionName: string;
  examDate: string;
  durationMinutes: number;
  totalMarks: number;
  difficultyLevel: string;
  validationReport: ValidationReport;
  status: 'DRAFT' | 'VALIDATED' | 'APPROVED';
  createdDate: string;
  questions: GeneratedQuestion[];
}

export interface AuditLogItem {
  id: number;
  userId: string;
  userRole: string;
  activity: string;
  entityType: string;
  timestamp: string;
}

export interface ServiceConfig {
  clerkPublishableKey: string;
  clerkConfigured: boolean;
  storageProvider: string;
  storagePath: string;
  aiFramework: string;
  backendEngine: string;
  chunkSize: number;
  chunkOverlap: number;
  strictSourceGrounding: boolean;
}
