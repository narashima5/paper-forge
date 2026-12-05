import { relations } from 'drizzle-orm';
import { boolean, integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

// 1. Users table (Strictly 3 institutional roles: SUPER_ADMIN, ADMIN, FACULTY)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull().default('SUPER_ADMIN'), // 'SUPER_ADMIN' | 'ADMIN' | 'FACULTY'
  createdAt: timestamp('created_at').defaultNow(),
});

// 2. Departments / School Classes table (Supports both College Departments and School Classes/Grades)
export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  departmentName: text('department_name').notNull(), // e.g., 'Computer Science & Engineering' or 'Class 10 (Secondary)'
  departmentCode: text('department_code').notNull().unique(), // e.g., 'CSE' or 'CLASS-10'
  institutionType: text('institution_type').notNull().default('COLLEGE'), // 'COLLEGE' | 'SCHOOL'
  createdAt: timestamp('created_at').defaultNow(),
});

// 3. Subjects table
export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  subjectName: text('subject_name').notNull(),
  subjectCode: text('subject_code').notNull().unique(),
  departmentId: integer('department_id').references(() => departments.id).notNull(),
  institutionType: text('institution_type').notNull().default('COLLEGE'), // 'COLLEGE' | 'SCHOOL'
  semester: text('semester').notNull().default(''), // For College: 'Semester III'; For School: 'Class 10 / Standard X'
  syllabusUnits: jsonb('syllabus_units').notNull().default([]), // Optional, empty by default for simplified subject-level setup
  createdAt: timestamp('created_at').defaultNow(),
});

// 4. Academic Resources table
export const academicResources = pgTable('academic_resources', {
  id: serial('id').primaryKey(),
  subjectId: integer('subject_id').references(() => subjects.id).notNull(),
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  fileType: text('file_type').notNull(), // 'PDF' | 'DOCX' | 'PPTX' | 'TXT'
  filePath: text('file_path').notNull(),
  fileSize: integer('file_size').notNull().default(0),
  resourceType: text('resource_type').notNull(), // 'Notes' | 'Textbook' | 'Question Bank' | 'Syllabus' | 'Previous Paper'
  academicYear: text('academic_year').notNull(),
  unitNumber: integer('unit_number').notNull().default(1),
  topicTags: text('topic_tags').notNull().default(''),
  ocrEnabled: boolean('ocr_enabled').notNull().default(false),
  processingStatus: text('processing_status').notNull().default('INDEXED'), // 'PENDING' | 'PROCESSING' | 'INDEXED' | 'FAILED'
  chunkCount: integer('chunk_count').notNull().default(0),
  uploadedBy: text('uploaded_by').notNull(),
  uploadDate: timestamp('upload_date').defaultNow(),
});

// 5. Resource Chunks table
export const resourceChunks = pgTable('resource_chunks', {
  id: serial('id').primaryKey(),
  resourceId: integer('resource_id').references(() => academicResources.id).notNull(),
  subjectId: integer('subject_id').references(() => subjects.id).notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  unitNumber: integer('unit_number').notNull().default(1),
  topicMetadata: text('topic_metadata').notNull().default(''),
  sourceLocation: text('source_location').notNull().default('Section 1'),
});

// 6. Templates table
export const templates = pgTable('templates', {
  id: serial('id').primaryKey(),
  templateName: text('template_name').notNull(),
  description: text('description').notNull(),
  totalMarks: integer('total_marks').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  instructions: text('instructions').notNull(),
  isPredefined: boolean('is_predefined').notNull().default(true),
  createdBy: text('created_by').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// 7. Template Sections table
export const templateSections = pgTable('template_sections', {
  id: serial('id').primaryKey(),
  templateId: integer('template_id').references(() => templates.id).notNull(),
  sectionName: text('section_name').notNull(), // e.g., 'Part A', 'Part B'
  questionType: text('question_type').notNull(), // 'MCQ' | 'Short Answer' | 'Descriptive' | 'Essay' | 'Problem-Solving' | 'Case-Based'
  questionCount: integer('question_count').notNull(),
  marksEach: integer('marks_each').notNull(),
  sectionTotal: integer('section_total').notNull(),
  internalChoice: boolean('internal_choice').notNull().default(false),
  sectionOrder: integer('section_order').notNull().default(1),
});

// 8. Generated Papers table
export const generatedPapers = pgTable('generated_papers', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  subjectId: integer('subject_id').references(() => subjects.id).notNull(),
  templateId: integer('template_id').references(() => templates.id),
  title: text('title').notNull(),
  institutionName: text('institution_name').notNull().default('Autonomous Institute of Engineering & Technology'),
  examDate: text('exam_date').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  totalMarks: integer('total_marks').notNull(),
  difficultyLevel: text('difficulty_level').notNull().default('Medium'),
  validationReport: jsonb('validation_report').notNull(),
  status: text('status').notNull().default('VALIDATED'), // 'DRAFT' | 'VALIDATED' | 'APPROVED'
  createdDate: timestamp('created_date').defaultNow(),
});

// 9. Generated Questions table
export const generatedQuestions = pgTable('generated_questions', {
  id: serial('id').primaryKey(),
  paperId: integer('paper_id').references(() => generatedPapers.id).notNull(),
  sectionId: integer('section_id'),
  sectionName: text('section_name').notNull(),
  questionNumber: text('question_number').notNull(),
  questionText: text('question_text').notNull(),
  questionType: text('question_type').notNull(),
  options: jsonb('options'), // Array of strings if MCQ
  answerHint: text('answer_hint').notNull().default(''),
  marks: integer('marks').notNull(),
  difficulty: text('difficulty').notNull(), // 'Easy' | 'Medium' | 'Hard'
  unitNumber: integer('unit_number').notNull().default(1),
  topic: text('topic').notNull().default(''),
  sourceResourceId: integer('source_resource_id'),
  sourceReference: text('source_reference').notNull().default(''),
});

// 10. Chat Sessions table
export const chatSessions = pgTable('chat_sessions', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  subjectId: integer('subject_id').references(() => subjects.id).notNull(),
  templateId: integer('template_id'),
  activePaperId: integer('active_paper_id'),
  createdDate: timestamp('created_date').defaultNow(),
});

// 11. Chat Messages table
export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  sessionId: integer('session_id').references(() => chatSessions.id).notNull(),
  sender: text('sender').notNull(), // 'USER' | 'ASSISTANT' | 'SYSTEM'
  messageContent: text('message_content').notNull(),
  extractedParams: jsonb('extracted_params'),
  timestamp: timestamp('timestamp').defaultNow(),
});

// 12. Audit Logs table
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  userRole: text('user_role').notNull(),
  activity: text('activity').notNull(),
  entityType: text('entity_type').notNull().default('SYSTEM'),
  timestamp: timestamp('timestamp').defaultNow(),
});

// Relations
export const departmentsRelations = relations(departments, ({ many }) => ({
  subjects: many(subjects),
}));

export const subjectsRelations = relations(subjects, ({ one, many }) => ({
  department: one(departments, {
    fields: [subjects.departmentId],
    references: [departments.id],
  }),
  resources: many(academicResources),
  chunks: many(resourceChunks),
}));

export const academicResourcesRelations = relations(academicResources, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [academicResources.subjectId],
    references: [subjects.id],
  }),
  chunks: many(resourceChunks),
}));

export const templatesRelations = relations(templates, ({ many }) => ({
  sections: many(templateSections),
}));

export const templateSectionsRelations = relations(templateSections, ({ one }) => ({
  template: one(templates, {
    fields: [templateSections.templateId],
    references: [templates.id],
  }),
}));

export const generatedPapersRelations = relations(generatedPapers, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [generatedPapers.subjectId],
    references: [subjects.id],
  }),
  questions: many(generatedQuestions),
}));
