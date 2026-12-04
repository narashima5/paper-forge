import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import * as dotenv from 'dotenv';
import { db } from './src/db/index.ts';
import {
  users,
  departments,
  subjects,
  academicResources,
  resourceChunks,
  templates,
  templateSections,
  generatedPapers,
  generatedQuestions,
  chatSessions,
  chatMessages,
  auditLogs,
} from './src/db/schema.ts';
import { eq, desc } from 'drizzle-orm';
import { requireAuth, AuthRequest } from './src/middleware/auth.ts';
import {
  getOrCreateStaffUser,
  logAuditActivity,
  ensureInitialInstitutionalSeed,
  getAllDepartmentsAndSubjects,
  getAllResourcesWithChunks,
  getAllTemplatesWithSections,
  getAllGeneratedPapers,
} from './src/db/repository.ts';
import {
  chunkAcademicDocumentText,
  parseNaturalLanguageRequirementChain,
  generateGroundedQuestionPaperChain,
  regenerateSingleQuestionChain,
  runDeterministicPaperValidation,
  ParsedExamParameters,
  GeneratedQuestionItem,
} from './src/lib/langchain-engine.ts';

dotenv.config();

const app = express();
app.use(express.json({ limit: '25mb' }));

// Local Free Object Storage Directories (/storage/uploads and /storage/exports)
const STORAGE_ROOT = path.resolve(process.cwd(), 'storage');
const UPLOADS_DIR = path.join(STORAGE_ROOT, 'uploads');
const EXPORTS_DIR = path.join(STORAGE_ROOT, 'exports');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(EXPORTS_DIR, { recursive: true });

// Runtime Service Config State (editable via Resource Hub -> Credentials & Service tab)
let systemServiceConfig = {
  clerkPublishableKey: process.env.VITE_CLERK_PUBLISHABLE_KEY || '',
  clerkConfigured: Boolean(process.env.VITE_CLERK_PUBLISHABLE_KEY),
  storageProvider: 'Local Free Disk Storage (/storage/uploads & /storage/exports)',
  storagePath: UPLOADS_DIR,
  aiFramework: 'LangChain + Gemini (gemini-4-hydrogen)',
  backendEngine: 'Python FastAPI + Node Proxy Bridge',
  chunkSize: 700,
  chunkOverlap: 100,
  strictSourceGrounding: true,
};

// 1. Bootstrap & Seed Route
app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureInitialInstitutionalSeed();
    const uid = req.staffUid || 'staff_super_admin';
    const email = req.staffEmail || 'admin@institution.edu';
    const role = req.staffRole || 'SUPER_ADMIN';

    const staffUser = await getOrCreateStaffUser(uid, email, email.split('@')[0], role);
    const { departments: depts, subjects: subjs } = await getAllDepartmentsAndSubjects();
    const { resources, chunks } = await getAllResourcesWithChunks();
    const tmpls = await getAllTemplatesWithSections();
    const papers = await getAllGeneratedPapers();
    const logs = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(25);

    res.json({
      staffUser,
      departments: depts,
      subjects: subjs,
      resources,
      chunks,
      templates: tmpls,
      papers,
      auditLogs: logs,
      serviceConfig: systemServiceConfig,
    });
  } catch (error: any) {
    console.error('Bootstrap API error:', error);
    res.status(500).json({ error: error.message || 'Failed to load workspace data.' });
  }
});

// 2. Update Role / Staff Profile (Strictly 3 roles: SUPER_ADMIN, ADMIN, FACULTY)
app.post('/api/staff/role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { role } = req.body;
    if (!['SUPER_ADMIN', 'ADMIN', 'FACULTY'].includes(role)) {
      return res.status(400).json({ error: 'Invalid institutional role. Only SUPER_ADMIN, ADMIN, and FACULTY are supported.' });
    }
    const uid = req.staffUid || 'staff_super_admin';
    const email = req.staffEmail || 'admin@institution.edu';
    const updatedUser = await getOrCreateStaffUser(uid, email, email.split('@')[0], role);
    await logAuditActivity(uid, role, `Switched active institutional role to ${role}`, 'RBAC');
    res.json({ staffUser: updatedUser });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update staff role.' });
  }
});

// 3. Create Department (Admin / Super Admin)
app.post('/api/departments', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.staffRole === 'FACULTY') {
      return res.status(403).json({ error: 'Access denied: Only Super Admin or Admin can create departments.' });
    }
    const { departmentName, departmentCode } = req.body;
    if (!departmentName || !departmentCode) {
      return res.status(400).json({ error: 'Department name and code are required.' });
    }
    const [created] = await db
      .insert(departments)
      .values({
        departmentName: departmentName.trim(),
        departmentCode: departmentCode.trim().toUpperCase(),
      })
      .returning();

    await logAuditActivity(
      req.staffUid || 'admin',
      req.staffRole || 'ADMIN',
      `Created Department ${created.departmentCode} - ${created.departmentName}`,
      'DEPARTMENT'
    );
    res.json({ department: created });
  } catch (error: any) {
    console.error('Error creating department:', error);
    res.status(500).json({ error: 'Failed to create department (ensure department code is unique).' });
  }
});

// 4. Create Subject & Syllabus Units (Admin / Super Admin)
app.post('/api/subjects', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.staffRole === 'FACULTY') {
      return res.status(403).json({ error: 'Access denied: Only Super Admin or Admin can add subjects.' });
    }
    const { subjectName, subjectCode, departmentId, semester, syllabusUnits } = req.body;
    if (!subjectName || !subjectCode || !departmentId) {
      return res.status(400).json({ error: 'Subject name, subject code, and department are required.' });
    }

    const parsedUnits = Array.isArray(syllabusUnits) && syllabusUnits.length > 0
      ? syllabusUnits
      : [
          { unitNumber: 1, title: 'Unit I — Foundations & Core Concepts', topics: ['Core Definitions', 'Architecture'] },
          { unitNumber: 2, title: 'Unit II — Structural Models & Analysis', topics: ['Modeling', 'Analytical Methods'] },
          { unitNumber: 3, title: 'Unit III — Algorithms & Processing', topics: ['Algorithm Design', 'Optimization'] },
          { unitNumber: 4, title: 'Unit IV — Implementation & Indexing', topics: ['Implementation', 'Performance'] },
          { unitNumber: 5, title: 'Unit V — Advanced Applications & Case Studies', topics: ['Case Studies', 'Design Paradigms'] },
        ];

    const [created] = await db
      .insert(subjects)
      .values({
        subjectName: subjectName.trim(),
        subjectCode: subjectCode.trim().toUpperCase(),
        departmentId: Number(departmentId),
        semester: semester || 'Semester III',
        syllabusUnits: parsedUnits,
      })
      .returning();

    await logAuditActivity(
      req.staffUid || 'admin',
      req.staffRole || 'ADMIN',
      `Created Subject ${created.subjectCode} - ${created.subjectName}`,
      'SUBJECT'
    );
    res.json({ subject: created });
  } catch (error: any) {
    console.error('Error creating subject:', error);
    res.status(500).json({ error: 'Failed to create subject (ensure subject code is unique).' });
  }
});

// 5. Upload & Index Academic Resource (PDF, DOCX, PPTX, TXT) into Local Storage + PostgreSQL Chunks
app.post('/api/resources/upload', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.staffRole === 'FACULTY') {
      return res.status(403).json({
        error: 'Access denied: Per SRS Section 2.2.2, only Admin or Super Admin roles can upload academic resources.',
      });
    }

    const {
      subjectId,
      title,
      fileName,
      fileType,
      fileSize,
      resourceType,
      academicYear,
      unitNumber,
      topicTags,
      ocrEnabled,
      extractedText,
      base64Content,
    } = req.body;

    if (!subjectId || !title || !fileName) {
      return res.status(400).json({ error: 'Subject, resource title, and file name are required.' });
    }

    // Write physical file to free local storage (/storage/uploads/)
    const safeFileName = `${Date.now()}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const storedFilePath = path.join(UPLOADS_DIR, safeFileName);

    if (base64Content) {
      const buffer = Buffer.from(base64Content, 'base64');
      fs.writeFileSync(storedFilePath, buffer);
    } else if (extractedText) {
      fs.writeFileSync(storedFilePath, extractedText, 'utf-8');
    }

    // Extract & normalize text content for LangChain chunking
    const rawContent =
      extractedText && extractedText.trim().length > 20
        ? extractedText
        : `Academic Resource: ${title} (${fileName}). Unit ${unitNumber || 1} Topics: ${topicTags || 'Core Syllabus Concepts'}.`;

    const chunks = chunkAcademicDocumentText(
      rawContent,
      fileName,
      Number(unitNumber) || 1,
      topicTags || title,
      systemServiceConfig.chunkSize,
      systemServiceConfig.chunkOverlap
    );

    const [createdResource] = await db
      .insert(academicResources)
      .values({
        subjectId: Number(subjectId),
        title: title.trim(),
        fileName,
        fileType: (fileType || 'PDF').toUpperCase(),
        filePath: `/storage/uploads/${safeFileName}`,
        fileSize: Number(fileSize) || Buffer.byteLength(rawContent, 'utf-8'),
        resourceType: resourceType || 'Notes',
        academicYear: academicYear || '2026-2027',
        unitNumber: Number(unitNumber) || 1,
        topicTags: topicTags || '',
        ocrEnabled: Boolean(ocrEnabled),
        processingStatus: chunks.length > 0 ? 'INDEXED' : 'FAILED',
        chunkCount: chunks.length,
        uploadedBy: req.staffEmail || 'admin@institution.edu',
      })
      .returning();

    const insertedChunks = [];
    for (const c of chunks) {
      const [ins] = await db
        .insert(resourceChunks)
        .values({
          resourceId: createdResource.id,
          subjectId: Number(subjectId),
          chunkIndex: c.chunkIndex,
          content: c.content,
          unitNumber: c.unitNumber,
          topicMetadata: c.topicMetadata,
          sourceLocation: c.sourceLocation,
        })
        .returning();
      insertedChunks.push(ins);
    }

    await logAuditActivity(
      req.staffUid || 'admin',
      req.staffRole || 'ADMIN',
      `Uploaded & indexed ${fileType} resource "${title}" (${chunks.length} chunks)`,
      'ACADEMIC_RESOURCE'
    );

    res.json({
      resource: createdResource,
      chunks: insertedChunks,
    });
  } catch (error: any) {
    console.error('Error uploading academic resource:', error);
    res.status(500).json({ error: error.message || 'Failed to process and index academic document.' });
  }
});

// 6. Delete Academic Resource
app.delete('/api/resources/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.staffRole === 'FACULTY') {
      return res.status(403).json({ error: 'Only Admin or Super Admin can delete resources.' });
    }
    const resourceId = Number(req.params.id);
    await db.delete(resourceChunks).where(eq(resourceChunks.resourceId, resourceId));
    await db.delete(academicResources).where(eq(academicResources.id, resourceId));

    await logAuditActivity(
      req.staffUid || 'admin',
      req.staffRole || 'ADMIN',
      `Deleted academic resource #${resourceId} and associated knowledge base chunks`,
      'ACADEMIC_RESOURCE'
    );
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to delete academic resource.' });
  }
});

// 7. Create Custom Institutional Examination Template (FR-14)
app.post('/api/templates', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.staffRole === 'FACULTY') {
      return res.status(403).json({ error: 'Only Admin or Super Admin can create institutional templates.' });
    }
    const { templateName, description, durationMinutes, instructions, sections } = req.body;
    if (!templateName || !Array.isArray(sections) || sections.length === 0) {
      return res.status(400).json({ error: 'Template name and at least one section are required.' });
    }

    const totalMarks = sections.reduce(
      (sum: number, s: any) => sum + Number(s.questionCount) * Number(s.marksEach),
      0
    );

    const [createdTemplate] = await db
      .insert(templates)
      .values({
        templateName: templateName.trim(),
        description: description || `${totalMarks}-Mark Institutional Pattern`,
        totalMarks,
        durationMinutes: Number(durationMinutes) || 180,
        instructions: instructions || 'Answer all questions according to section instructions.',
        isPredefined: false,
        createdBy: req.staffEmail || 'admin@institution.edu',
      })
      .returning();

    const createdSections = [];
    for (let i = 0; i < sections.length; i++) {
      const s = sections[i];
      const [sec] = await db
        .insert(templateSections)
        .values({
          templateId: createdTemplate.id,
          sectionName: s.sectionName,
          questionType: s.questionType || 'Descriptive',
          questionCount: Number(s.questionCount),
          marksEach: Number(s.marksEach),
          sectionTotal: Number(s.questionCount) * Number(s.marksEach),
          internalChoice: Boolean(s.internalChoice),
          sectionOrder: i + 1,
        })
        .returning();
      createdSections.push(sec);
    }

    await logAuditActivity(
      req.staffUid || 'admin',
      req.staffRole || 'ADMIN',
      `Created Examination Template "${createdTemplate.templateName}" (${totalMarks} Marks)`,
      'TEMPLATE'
    );

    res.json({
      template: {
        ...createdTemplate,
        sections: createdSections,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to save examination template.' });
  }
});

// 8. Update External Service & LangChain Configuration (Super Admin)
app.post('/api/config/services', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.staffRole !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Only Super Admin can modify external service configurations.' });
    }
    const { clerkPublishableKey, chunkSize, chunkOverlap, strictSourceGrounding } = req.body;
    systemServiceConfig = {
      ...systemServiceConfig,
      clerkPublishableKey:
        typeof clerkPublishableKey === 'string'
          ? clerkPublishableKey.trim()
          : systemServiceConfig.clerkPublishableKey,
      clerkConfigured: Boolean(
        (typeof clerkPublishableKey === 'string'
          ? clerkPublishableKey.trim()
          : systemServiceConfig.clerkPublishableKey).length > 5
      ),
      chunkSize: Number(chunkSize) || 700,
      chunkOverlap: Number(chunkOverlap) || 100,
      strictSourceGrounding:
        typeof strictSourceGrounding === 'boolean'
          ? strictSourceGrounding
          : systemServiceConfig.strictSourceGrounding,
    };

    await logAuditActivity(
      req.staffUid || 'super_admin',
      'SUPER_ADMIN',
      'Updated external service credentials & LangChain RAG parameters',
      'CONFIG'
    );

    res.json({ serviceConfig: systemServiceConfig });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update configuration.' });
  }
});

// 9. LangChain Conversational Requirement Analysis & Question Paper Generation
app.post('/api/chat/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const {
      prompt,
      subjectId,
      templateId,
      overrideExamParams,
      institutionName,
      examTitle,
      examDate,
    } = req.body;

    if (!subjectId || !prompt) {
      return res.status(400).json({ error: 'Subject and natural-language prompt are required.' });
    }

    const [subj] = await db.select().from(subjects).where(eq(subjects.id, Number(subjectId)));
    if (!subj) {
      return res.status(404).json({ error: 'Selected subject not found.' });
    }

    const allTemplates = await getAllTemplatesWithSections();
    const selectedTemplate = templateId
      ? allTemplates.find((t) => t.id === Number(templateId))
      : undefined;

    // Step 1: Parse parameters or use confirmed discrepancy override
    let examParams: ParsedExamParameters;
    if (overrideExamParams) {
      examParams = overrideExamParams;
    } else {
      examParams = await parseNaturalLanguageRequirementChain(
        prompt,
        subj.subjectName,
        subj.subjectCode,
        selectedTemplate
      );
    }

    // Step 2: Create or record chat session message
    const [session] = await db
      .insert(chatSessions)
      .values({
        userId: req.staffUid || 'faculty',
        subjectId: subj.id,
        templateId: selectedTemplate?.id || null,
      })
      .returning();

    await db.insert(chatMessages).values({
      sessionId: session.id,
      sender: 'USER',
      messageContent: prompt,
      extractedParams: examParams,
    });

    // Step 3: Deterministic Discrepancy Gate (SRS Section 2.2.4, Page 4)
    if (examParams.hasDiscrepancy && !overrideExamParams) {
      await db.insert(chatMessages).values({
        sessionId: session.id,
        sender: 'ASSISTANT',
        messageContent: examParams.discrepancyExplanation,
        extractedParams: examParams,
      });

      return res.json({
        status: 'CLARIFICATION_REQUIRED',
        sessionId: session.id,
        examParams,
        assistantMessage: examParams.discrepancyExplanation,
      });
    }

    // Step 4: Retrieve grounded chunks for Subject
    const { chunks } = await getAllResourcesWithChunks(subj.id);

    // Step 5: Execute LangChain Grounded Question Paper Generator
    const generatedItems = await generateGroundedQuestionPaperChain({
      subjectName: subj.subjectName,
      subjectCode: subj.subjectCode,
      syllabusUnits: (subj.syllabusUnits as any[]) || [],
      chunks,
      examParams,
      userPrompt: prompt,
    });

    // Step 6: Run Deterministic Validation Engine
    const validationReport = runDeterministicPaperValidation(
      generatedItems,
      examParams.requestedTotalMarks,
      examParams.sections,
      examParams.units
    );

    // Step 7: Save Generated Paper & Questions in Cloud SQL PostgreSQL
    const paperTitle =
      examTitle ||
      `${subj.subjectCode} — ${subj.subjectName} (${
        selectedTemplate ? selectedTemplate.templateName : `${examParams.requestedTotalMarks}-Mark Examination`
      })`;

    const [savedPaper] = await db
      .insert(generatedPapers)
      .values({
        userId: req.staffUid || 'faculty',
        subjectId: subj.id,
        templateId: selectedTemplate?.id || null,
        title: paperTitle,
        institutionName:
          institutionName || 'Autonomous Institute of Engineering & Technology',
        examDate: examDate || new Date().toISOString().slice(0, 10),
        durationMinutes: examParams.durationMinutes,
        totalMarks: examParams.requestedTotalMarks,
        difficultyLevel: examParams.difficulty,
        validationReport,
        status: validationReport.isValid ? 'VALIDATED' : 'DRAFT',
      })
      .returning();

    const savedQuestions = [];
    for (const q of generatedItems) {
      const [sq] = await db
        .insert(generatedQuestions)
        .values({
          paperId: savedPaper.id,
          sectionName: q.sectionName,
          questionNumber: q.questionNumber,
          questionText: q.questionText,
          questionType: q.questionType,
          options: q.options || [],
          answerHint: q.answerHint,
          marks: q.marks,
          difficulty: q.difficulty,
          unitNumber: q.unitNumber,
          topic: q.topic,
          sourceResourceId: q.sourceResourceId || null,
          sourceReference: q.sourceReference,
        })
        .returning();
      savedQuestions.push(sq);
    }

    const summaryMsg = `Generated and deterministically validated "${paperTitle}" with ${savedQuestions.length} grounded questions summing to ${validationReport.computedTotalMarks}/${validationReport.expectedTotalMarks} marks across Units ${examParams.units.join(', ')}.`;

    await db.insert(chatMessages).values({
      sessionId: session.id,
      sender: 'ASSISTANT',
      messageContent: summaryMsg,
      extractedParams: examParams,
    });

    await logAuditActivity(
      req.staffUid || 'faculty',
      req.staffRole || 'FACULTY',
      `Generated question paper "${paperTitle}" (${savedQuestions.length} questions, ${validationReport.computedTotalMarks} marks)`,
      'GENERATED_PAPER'
    );

    res.json({
      status: 'GENERATED',
      sessionId: session.id,
      assistantMessage: summaryMsg,
      examParams,
      paper: {
        ...savedPaper,
        questions: savedQuestions,
      },
    });
  } catch (error: any) {
    console.error('Error in /api/chat/generate:', error);
    res.status(500).json({
      error: error.message || 'LangChain question paper generation failed.',
    });
  }
});

// 10. Regenerate Single Question with AI (FR-22)
app.post('/api/questions/:id/regenerate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const questionId = Number(req.params.id);
    const { customInstruction } = req.body;

    const [targetQ] = await db
      .select()
      .from(generatedQuestions)
      .where(eq(generatedQuestions.id, questionId));
    if (!targetQ) {
      return res.status(404).json({ error: 'Question not found.' });
    }

    const [paper] = await db
      .select()
      .from(generatedPapers)
      .where(eq(generatedPapers.id, targetQ.paperId));
    const [subj] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, paper.subjectId));

    const siblingQuestions = await db
      .select()
      .from(generatedQuestions)
      .where(eq(generatedQuestions.paperId, paper.id));

    const { chunks } = await getAllResourcesWithChunks(subj.id);

    const regenerated = await regenerateSingleQuestionChain({
      subjectName: subj.subjectName,
      subjectCode: subj.subjectCode,
      targetQuestion: {
        sectionName: targetQ.sectionName,
        questionNumber: targetQ.questionNumber,
        questionText: targetQ.questionText,
        questionType: targetQ.questionType,
        options: (targetQ.options as string[]) || [],
        answerHint: targetQ.answerHint,
        marks: targetQ.marks,
        difficulty: targetQ.difficulty as 'Easy' | 'Medium' | 'Hard',
        unitNumber: targetQ.unitNumber,
        topic: targetQ.topic,
        sourceReference: targetQ.sourceReference,
      },
      existingQuestionTexts: siblingQuestions.map((q) => q.questionText),
      customInstruction,
      chunks,
    });

    const [updatedQ] = await db
      .update(generatedQuestions)
      .set({
        questionText: regenerated.questionText,
        answerHint: regenerated.answerHint,
        topic: regenerated.topic,
        sourceReference: regenerated.sourceReference,
        options: regenerated.options || [],
      })
      .where(eq(generatedQuestions.id, questionId))
      .returning();

    await logAuditActivity(
      req.staffUid || 'faculty',
      req.staffRole || 'FACULTY',
      `Regenerated Q#${targetQ.questionNumber} in Paper #${paper.id}`,
      'QUESTION_EDIT'
    );

    res.json({ question: updatedQ });
  } catch (error: any) {
    console.error('Error regenerating single question:', error);
    res.status(500).json({ error: error.message || 'Failed to regenerate question.' });
  }
});

// 11. Manual Inline Edit of a Question & Re-Validation (FR-21)
app.put('/api/questions/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const questionId = Number(req.params.id);
    const { questionText, marks, difficulty, unitNumber, topic, answerHint } = req.body;

    const [updatedQ] = await db
      .update(generatedQuestions)
      .set({
        questionText,
        marks: Number(marks),
        difficulty,
        unitNumber: Number(unitNumber),
        topic,
        answerHint,
      })
      .where(eq(generatedQuestions.id, questionId))
      .returning();

    // Recompute paper total and validation report
    const allPaperQuestions = await db
      .select()
      .from(generatedQuestions)
      .where(eq(generatedQuestions.paperId, updatedQ.paperId))
      .orderBy(generatedQuestions.id);

    const [paper] = await db
      .select()
      .from(generatedPapers)
      .where(eq(generatedPapers.id, updatedQ.paperId));

    // Derive section requirements from current paper sections
    const sectionMap = new Map<string, { count: number; marksEach: number; type: string }>();
    for (const q of allPaperQuestions) {
      const prev = sectionMap.get(q.sectionName);
      sectionMap.set(q.sectionName, {
        count: (prev?.count || 0) + 1,
        marksEach: q.marks,
        type: q.questionType,
      });
    }

    const derivedSections = Array.from(sectionMap.entries()).map(([secName, info]) => ({
      sectionName: secName,
      questionType: info.type as any,
      questionCount: info.count,
      marksEach: info.marksEach,
      internalChoice: false,
    }));

    const newValidation = runDeterministicPaperValidation(
      allPaperQuestions.map((q) => ({
        sectionName: q.sectionName,
        questionNumber: q.questionNumber,
        questionText: q.questionText,
        questionType: q.questionType,
        options: (q.options as string[]) || [],
        answerHint: q.answerHint,
        marks: q.marks,
        difficulty: q.difficulty as any,
        unitNumber: q.unitNumber,
        topic: q.topic,
        sourceReference: q.sourceReference,
      })),
      paper.totalMarks,
      derivedSections,
      [1, 2, 3, 4, 5]
    );

    const [updatedPaper] = await db
      .update(generatedPapers)
      .set({
        validationReport: newValidation,
        status: newValidation.isValid ? 'VALIDATED' : 'DRAFT',
      })
      .where(eq(generatedPapers.id, paper.id))
      .returning();

    res.json({
      question: updatedQ,
      validationReport: updatedPaper.validationReport,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update question.' });
  }
});

async function startServer() {
  const PORT = 3000;
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(process.cwd(), 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(process.cwd(), 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Academic Question Paper Engine running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
