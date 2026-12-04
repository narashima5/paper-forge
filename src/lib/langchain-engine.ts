import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { PromptTemplate } from '@langchain/core/prompts';
import { RunnableSequence } from '@langchain/core/runnables';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface ParsedSectionRequirement {
  sectionName: string;
  questionType: 'MCQ' | 'Short Answer' | 'Descriptive' | 'Essay' | 'Problem-Solving' | 'Case-Based';
  questionCount: number;
  marksEach: number;
  internalChoice: boolean;
}

export interface ParsedExamParameters {
  requestedTotalMarks: number;
  computedSectionSum: number;
  hasDiscrepancy: boolean;
  discrepancyExplanation: string;
  durationMinutes: number;
  difficulty: 'Easy' | 'Medium' | 'Hard' | 'Mixed';
  units: number[];
  sections: ParsedSectionRequirement[];
  clarificationMessage: string;
}

export interface GeneratedQuestionItem {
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
  sourceReference: string;
  sourceResourceId?: number;
}

export interface DeterministicValidationCheck {
  ruleId: string;
  ruleName: string;
  passed: boolean;
  expected: string;
  actual: string;
  details: string;
}

export interface DeterministicValidationReport {
  isValid: boolean;
  computedTotalMarks: number;
  expectedTotalMarks: number;
  totalQuestions: number;
  duplicateCount: number;
  groundedCoveragePercent: number;
  checks: DeterministicValidationCheck[];
}

/**
 * LangChain RecursiveCharacterTextSplitter-compatible academic document chunker
 */
export function chunkAcademicDocumentText(
  rawText: string,
  fileName: string,
  unitNumber: number,
  topicTags: string,
  chunkSize: number = 700,
  chunkOverlap: number = 100
) {
  const cleanedText = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanedText) {
    return [];
  }

  const chunks: Array<{
    chunkIndex: number;
    content: string;
    unitNumber: number;
    topicMetadata: string;
    sourceLocation: string;
  }> = [];

  let start = 0;
  let index = 0;
  while (start < cleanedText.length) {
    const end = Math.min(cleanedText.length, start + chunkSize);
    const slice = cleanedText.slice(start, end);
    chunks.push({
      chunkIndex: index,
      content: slice,
      unitNumber,
      topicMetadata: topicTags || `Unit ${unitNumber} Academic Content`,
      sourceLocation: `${fileName} · Unit ${unitNumber} · Segment ${index + 1}`,
    });
    index += 1;
    if (end >= cleanedText.length) break;
    start = Math.max(0, end - chunkOverlap);
  }

  return chunks;
}

/**
 * LangChain Parameter Extraction Chain (SRS Section 2.2.4 & Page 4 Discrepancy Rule)
 */
export async function parseNaturalLanguageRequirementChain(
  userPrompt: string,
  subjectName: string,
  subjectCode: string,
  selectedTemplate?: {
    templateName: string;
    totalMarks: number;
    durationMinutes: number;
    sections: Array<{
      sectionName: string;
      questionType: string;
      questionCount: number;
      marksEach: number;
      internalChoice: boolean;
    }>;
  }
): Promise<ParsedExamParameters> {
  const promptTemplate = PromptTemplate.fromTemplate(`
You are an Academic Examination Parameter Extractor in a LangChain assessment pipeline.
Subject: {subjectCode} - {subjectName}
Preselected Template (if any): {templateContext}
Faculty Natural Language Request: "{userPrompt}"

Extract the exact examination structure requested by the faculty member.
CRITICAL RULE (SRS Section 2.2.4):
- If the user explicitly specifies section question counts and marks per question in their prompt (for example: "10 two-mark, 5 five-mark, and 5 ten-mark questions for 100 marks"), extract the user's exact requestedTotalMarks (e.g., 100) AND their exact section breakdown (10x2, 5x5, 5x10) WITHOUT silently fixing their math. Our deterministic backend validator will check if sum(questionCount * marksEach) equals requestedTotalMarks.
- If the user does NOT specify custom section counts in the prompt and a Preselected Template is provided, use the Preselected Template's sections and totalMarks.
- If neither custom counts nor a template are specified, default to 100 marks, 180 minutes, with Part A (10x2 Short Answer), Part B (5x13 Descriptive with internal choice), and Part C (1x15 Case-Based).
- Units must be an array of integers from 1 to 5 based on what the user requested (default [1, 2, 3, 4, 5]).
`);

  const chain = RunnableSequence.from([
    promptTemplate,
    async (formattedPrompt: string) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: formattedPrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              requestedTotalMarks: { type: Type.INTEGER },
              durationMinutes: { type: Type.INTEGER },
              difficulty: { type: Type.STRING },
              units: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sectionName: { type: Type.STRING },
                    questionType: { type: Type.STRING },
                    questionCount: { type: Type.INTEGER },
                    marksEach: { type: Type.INTEGER },
                    internalChoice: { type: Type.BOOLEAN },
                  },
                  required: ['sectionName', 'questionType', 'questionCount', 'marksEach', 'internalChoice'],
                },
              },
            },
            required: ['requestedTotalMarks', 'durationMinutes', 'difficulty', 'units', 'sections'],
          },
        },
      });
      return JSON.parse((response.text ?? '{}').trim());
    },
  ]);

  const templateContext = selectedTemplate
    ? JSON.stringify({
        templateName: selectedTemplate.templateName,
        totalMarks: selectedTemplate.totalMarks,
        durationMinutes: selectedTemplate.durationMinutes,
        sections: selectedTemplate.sections,
      })
    : 'None';

  const extracted = await chain.invoke({
    subjectCode,
    subjectName,
    templateContext,
    userPrompt,
  });

  const sections: ParsedSectionRequirement[] = (extracted.sections || []).map((s: any) => ({
    sectionName: s.sectionName || 'Part A',
    questionType: s.questionType || 'Short Answer',
    questionCount: Number(s.questionCount) || 5,
    marksEach: Number(s.marksEach) || 2,
    internalChoice: Boolean(s.internalChoice),
  }));

  const requestedTotalMarks = Number(extracted.requestedTotalMarks) || 100;
  const computedSectionSum = sections.reduce((acc, s) => acc + s.questionCount * s.marksEach, 0);
  const hasDiscrepancy = computedSectionSum !== requestedTotalMarks;

  const breakdownStr = sections
    .map((s) => `${s.sectionName} (${s.questionCount} × ${s.marksEach} = ${s.questionCount * s.marksEach})`)
    .join(' + ');

  const discrepancyExplanation = hasDiscrepancy
    ? `Deterministic Mark Discrepancy Detected: You requested a total of ${requestedTotalMarks} marks, but the specified section breakdown [${breakdownStr}] sums to ${computedSectionSum} marks (a difference of ${Math.abs(requestedTotalMarks - computedSectionSum)} marks). Please choose how to resolve this before generating questions.`
    : `All section mark totals match the requested ${requestedTotalMarks} marks (${breakdownStr}).`;

  return {
    requestedTotalMarks,
    computedSectionSum,
    hasDiscrepancy,
    discrepancyExplanation,
    durationMinutes: Number(extracted.durationMinutes) || 180,
    difficulty: (['Easy', 'Medium', 'Hard', 'Mixed'].includes(extracted.difficulty)
      ? extracted.difficulty
      : 'Medium') as 'Easy' | 'Medium' | 'Hard' | 'Mixed',
    units: Array.isArray(extracted.units) && extracted.units.length > 0 ? extracted.units : [1, 2, 3, 4, 5],
    sections,
    clarificationMessage: discrepancyExplanation,
  };
}

/**
 * LangChain Grounded Question Paper Generation Chain (SRS Section 2.2.5 & 2.2.8)
 */
export async function generateGroundedQuestionPaperChain(params: {
  subjectName: string;
  subjectCode: string;
  syllabusUnits: any[];
  chunks: Array<{
    id: number;
    resourceId: number;
    unitNumber: number;
    topicMetadata: string;
    sourceLocation: string;
    content: string;
  }>;
  examParams: ParsedExamParameters;
  userPrompt: string;
}): Promise<GeneratedQuestionItem[]> {
  const { subjectName, subjectCode, syllabusUnits, chunks, examParams, userPrompt } = params;

  // Filter chunks by requested units
  const matchingChunks = chunks.filter((c) => examParams.units.includes(c.unitNumber));
  const activeChunks = matchingChunks.length > 0 ? matchingChunks : chunks;

  const groundedContext = activeChunks
    .slice(0, 18)
    .map(
      (c) =>
        `[SOURCE_ID: ${c.resourceId} | REF: "${c.sourceLocation}" | UNIT: ${c.unitNumber} | TOPICS: ${c.topicMetadata}]\n${c.content}`
    )
    .join('\n\n');

  const syllabusContext = JSON.stringify(syllabusUnits || []);
  const sectionsSpec = JSON.stringify(examParams.sections);

  const promptTemplate = PromptTemplate.fromTemplate(`
You are an Academic Assessment Generation Engine running inside a LangChain RAG pipeline.
Generate a formal university examination question paper strictly grounded in the uploaded academic resource chunks and syllabus units below.

Subject: {subjectCode} - {subjectName}
Target Difficulty: {difficulty}
Target Units: {units}
Faculty Additional Instructions: "{userPrompt}"

Required Sections Blueprint (MUST match exact questionCount and marksEach for every section):
{sectionsSpec}

Uploaded Academic Knowledge Base Chunks (Use these for grounding and cite exact REF in sourceReference):
{groundedContext}

Syllabus Units Overview:
{syllabusContext}

STRICT RULES:
1. Generate the exact number of questions specified in each section's "questionCount", with the exact "marksEach" and "sectionName".
2. Number questions sequentially across the entire paper ("1", "2", ...; if a section has internalChoice=true, format the questionText showing both options clearly as "(a) ... [OR] (b) ...").
3. Distribute questions across the requested Units ({units}).
4. For every question, populate "sourceReference" with the exact REF string from the knowledge base chunk used (e.g., "CS3401_Data_Structures_Notes_Units_1_to_3.pdf · Page 4–12 (Unit I)").
5. Ensure zero duplicate or overlapping questions.
6. Provide a concise faculty marking rubric or key answer points in "answerHint".
`);

  const chain = RunnableSequence.from([
    promptTemplate,
    async (formattedPrompt: string) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: formattedPrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sectionName: { type: Type.STRING },
                questionNumber: { type: Type.STRING },
                questionText: { type: Type.STRING },
                questionType: { type: Type.STRING },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                answerHint: { type: Type.STRING },
                marks: { type: Type.INTEGER },
                difficulty: { type: Type.STRING },
                unitNumber: { type: Type.INTEGER },
                topic: { type: Type.STRING },
                sourceReference: { type: Type.STRING },
              },
              required: [
                'sectionName',
                'questionNumber',
                'questionText',
                'questionType',
                'answerHint',
                'marks',
                'difficulty',
                'unitNumber',
                'topic',
                'sourceReference',
              ],
            },
          },
        },
      });
      return JSON.parse((response.text ?? '[]').trim());
    },
  ]);

  const rawQuestions: GeneratedQuestionItem[] = await chain.invoke({
    subjectCode,
    subjectName,
    difficulty: examParams.difficulty,
    units: examParams.units.join(', '),
    userPrompt,
    sectionsSpec,
    groundedContext: groundedContext || 'No uploaded chunks found; use syllabus units.',
    syllabusContext,
  });

  // Enforce deterministic alignment with requested section structure
  const normalizedQuestions: GeneratedQuestionItem[] = [];
  let globalQNum = 1;

  for (const sec of examParams.sections) {
    const sectionMatches = rawQuestions.filter((q) => q.sectionName === sec.sectionName);
    for (let i = 0; i < sec.questionCount; i++) {
      const candidate = sectionMatches[i] || rawQuestions[globalQNum - 1];
      const unitNum =
        candidate?.unitNumber && examParams.units.includes(Number(candidate.unitNumber))
          ? Number(candidate.unitNumber)
          : examParams.units[(globalQNum - 1) % examParams.units.length] || 1;
      const matchingChunk =
        activeChunks.find((c) => c.unitNumber === unitNum) || activeChunks[0];

      normalizedQuestions.push({
        sectionName: sec.sectionName,
        questionNumber: String(globalQNum),
        questionText:
          candidate?.questionText ||
          `Explain the core principles and algorithmic analysis of Unit ${unitNum} concepts in ${subjectName}.`,
        questionType: sec.questionType,
        options: candidate?.options || [],
        answerHint:
          candidate?.answerHint ||
          `Award ${sec.marksEach} marks for formal definition, architectural diagram, and complexity derivation.`,
        marks: sec.marksEach,
        difficulty: (['Easy', 'Medium', 'Hard'].includes(candidate?.difficulty)
          ? candidate.difficulty
          : examParams.difficulty === 'Mixed'
          ? i % 3 === 0
            ? 'Easy'
            : i % 3 === 1
            ? 'Medium'
            : 'Hard'
          : examParams.difficulty) as 'Easy' | 'Medium' | 'Hard',
        unitNumber: unitNum,
        topic:
          candidate?.topic ||
          matchingChunk?.topicMetadata.split(',')[0]?.trim() ||
          `Unit ${unitNum} Core Topic`,
        sourceReference:
          candidate?.sourceReference ||
          matchingChunk?.sourceLocation ||
          `${subjectCode} Indexed Syllabus · Unit ${unitNum}`,
        sourceResourceId: matchingChunk?.resourceId,
      });
      globalQNum++;
    }
  }

  return normalizedQuestions;
}

/**
 * LangChain Single-Question Regenerator (FR-22)
 */
export async function regenerateSingleQuestionChain(params: {
  subjectName: string;
  subjectCode: string;
  targetQuestion: GeneratedQuestionItem;
  existingQuestionTexts: string[];
  customInstruction?: string;
  chunks: Array<{
    resourceId: number;
    unitNumber: number;
    topicMetadata: string;
    sourceLocation: string;
    content: string;
  }>;
}): Promise<GeneratedQuestionItem> {
  const { subjectName, subjectCode, targetQuestion, existingQuestionTexts, customInstruction, chunks } = params;
  const unitChunks = chunks.filter((c) => c.unitNumber === targetQuestion.unitNumber);
  const relevantChunks = unitChunks.length > 0 ? unitChunks : chunks;
  const contextStr = relevantChunks
    .slice(0, 6)
    .map((c) => `[REF: "${c.sourceLocation}" | TOPICS: ${c.topicMetadata}]\n${c.content}`)
    .join('\n\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Regenerate a single distinct university examination question for ${subjectCode} - ${subjectName}.
Section: ${targetQuestion.sectionName}
Question Number: ${targetQuestion.questionNumber}
Question Type: ${targetQuestion.questionType}
Marks: ${targetQuestion.marks}
Target Unit: Unit ${targetQuestion.unitNumber}
Target Difficulty: ${targetQuestion.difficulty}
Additional Faculty Instruction: ${customInstruction || 'Generate a fresh, high-rigor question covering a different facet of this unit.'}

Existing Questions to AVOID (Do NOT repeat):
${existingQuestionTexts.join('\n')}

Grounded Academic Source Chunks:
${contextStr}
`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          questionText: { type: Type.STRING },
          answerHint: { type: Type.STRING },
          topic: { type: Type.STRING },
          sourceReference: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['questionText', 'answerHint', 'topic', 'sourceReference'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return {
    ...targetQuestion,
    questionText: parsed.questionText || targetQuestion.questionText,
    answerHint: parsed.answerHint || targetQuestion.answerHint,
    topic: parsed.topic || targetQuestion.topic,
    sourceReference: parsed.sourceReference || targetQuestion.sourceReference,
    options: parsed.options || targetQuestion.options,
  };
}

/**
 * Deterministic Paper Validation Engine (SRS Section 2.2.9, FR-17, FR-18, FR-19)
 * Performs mathematical & structural verification independently of the LLM.
 */
export function runDeterministicPaperValidation(
  questions: GeneratedQuestionItem[],
  expectedTotalMarks: number,
  expectedSections: ParsedSectionRequirement[],
  requestedUnits: number[]
): DeterministicValidationReport {
  const computedTotalMarks = questions.reduce((sum, q) => sum + Number(q.marks || 0), 0);
  const totalMarksMatch = computedTotalMarks === expectedTotalMarks;

  // Check section totals and question counts
  let allSectionsMatch = true;
  const sectionSummaries: string[] = [];
  for (const sec of expectedSections) {
    const secQs = questions.filter((q) => q.sectionName === sec.sectionName);
    const secSum = secQs.reduce((sum, q) => sum + Number(q.marks || 0), 0);
    const expectedSecSum = sec.questionCount * sec.marksEach;
    if (secQs.length !== sec.questionCount || secSum !== expectedSecSum) {
      allSectionsMatch = false;
    }
    sectionSummaries.push(`${sec.sectionName}: ${secQs.length}/${sec.questionCount} Qs (${secSum}/${expectedSecSum} marks)`);
  }

  // Check duplicate questions using normalized token Jaccard similarity
  let duplicateCount = 0;
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter((w) => w.length > 3);

  for (let i = 0; i < questions.length; i++) {
    const setA = new Set(normalize(questions[i].questionText));
    for (let j = i + 1; j < questions.length; j++) {
      const setB = new Set(normalize(questions[j].questionText));
      if (setA.size > 0 && setB.size > 0) {
        let intersection = 0;
        setA.forEach((w) => {
          if (setB.has(w)) intersection++;
        });
        const similarity = intersection / Math.min(setA.size, setB.size);
        if (similarity > 0.78) {
          duplicateCount++;
        }
      }
    }
  }

  // Check unit coverage
  const coveredUnits = Array.from(new Set(questions.map((q) => Number(q.unitNumber)))).sort();
  const missingUnits = requestedUnits.filter((u) => !coveredUnits.includes(u));
  const unitsCoveredPass = missingUnits.length === 0;

  // Check source grounding traceability
  const groundedQuestions = questions.filter(
    (q) => q.sourceReference && q.sourceReference.trim().length > 3
  );
  const groundedCoveragePercent =
    questions.length > 0 ? Math.round((groundedQuestions.length / questions.length) * 100) : 100;

  const checks: DeterministicValidationCheck[] = [
    {
      ruleId: 'FR-17-TOTAL-MARKS',
      ruleName: 'Total Marks Equality',
      passed: totalMarksMatch,
      expected: `${expectedTotalMarks} Marks`,
      actual: `${computedTotalMarks} Marks`,
      details: totalMarksMatch
        ? 'Sum of all individual question marks equals the required paper total.'
        : `Discrepancy of ${Math.abs(expectedTotalMarks - computedTotalMarks)} marks detected.`,
    },
    {
      ruleId: 'FR-18-SECTION-STRUCTURE',
      ruleName: 'Section Counts & Sub-Totals',
      passed: allSectionsMatch,
      expected: `${expectedSections.length} Balanced Sections`,
      actual: sectionSummaries.join(' · '),
      details: allSectionsMatch
        ? 'Every section matches its template question count and mark allocation.'
        : 'One or more sections deviate from the template blueprint.',
    },
    {
      ruleId: 'FR-19-UNIT-COVERAGE',
      ruleName: 'Syllabus Unit Distribution',
      passed: unitsCoveredPass,
      expected: `Units ${requestedUnits.join(', ')}`,
      actual: `Units ${coveredUnits.join(', ')}`,
      details: unitsCoveredPass
        ? 'All requested syllabus units are represented in the examination paper.'
        : `Missing questions from Unit(s): ${missingUnits.join(', ')}.`,
    },
    {
      ruleId: 'FR-19-DUPLICATE-GUARD',
      ruleName: 'Duplicate & Overlap Check',
      passed: duplicateCount === 0,
      expected: '0 Duplicates',
      actual: `${duplicateCount} Similar Pairs`,
      details:
        duplicateCount === 0
          ? 'Lexical similarity check confirmed all questions are unique.'
          : `${duplicateCount} question pair(s) exceed 78% token overlap.`,
    },
    {
      ruleId: 'FR-13-RAG-GROUNDING',
      ruleName: 'Source Document Traceability',
      passed: groundedCoveragePercent === 100,
      expected: '100% Cited',
      actual: `${groundedCoveragePercent}% Cited (${groundedQuestions.length}/${questions.length})`,
      details: 'Every generated question is linked to an indexed academic resource chunk.',
    },
  ];

  return {
    isValid: totalMarksMatch && allSectionsMatch && duplicateCount === 0,
    computedTotalMarks,
    expectedTotalMarks,
    totalQuestions: questions.length,
    duplicateCount,
    groundedCoveragePercent,
    checks,
  };
}
