import { db } from './index.ts';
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
} from './schema.ts';
import { eq, desc, and } from 'drizzle-orm';

export async function getOrCreateStaffUser(
  uid: string,
  email: string,
  name: string,
  role: 'SUPER_ADMIN' | 'ADMIN' | 'FACULTY' = 'SUPER_ADMIN'
) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        name: name || email.split('@')[0],
        role,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, role },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database query failed in getOrCreateStaffUser:', error);
    throw new Error('Failed to synchronize staff user record.', { cause: error });
  }
}

export async function logAuditActivity(
  userId: string,
  userRole: string,
  activity: string,
  entityType: string = 'SYSTEM'
) {
  try {
    await db.insert(auditLogs).values({
      userId,
      userRole,
      activity,
      entityType,
    });
  } catch (error) {
    console.error('Failed to record audit log:', error);
  }
}

export async function ensureInitialInstitutionalSeed() {
  try {
    const existingDepts = await db.select().from(departments);
    if (existingDepts.length > 0) {
      // Also ensure at least one School Class & Subject exist so both School and College work out-of-the-box
      const hasSchoolClass = existingDepts.some((d) => d.institutionType === 'SCHOOL');
      if (!hasSchoolClass) {
        const [class10] = await db
          .insert(departments)
          .values({
            departmentName: 'Class 10 (High School)',
            departmentCode: 'CLASS-10',
            institutionType: 'SCHOOL',
          })
          .returning();

        const [sciSubj] = await db
          .insert(subjects)
          .values({
            subjectName: 'General Science (Physics, Chemistry & Biology)',
            subjectCode: 'SCI-10',
            departmentId: class10.id,
            institutionType: 'SCHOOL',
            semester: 'Class 10',
            syllabusUnits: [],
          })
          .returning();

        const [sciRes] = await db
          .insert(academicResources)
          .values({
            subjectId: sciSubj.id,
            title: 'Class 10 Science Complete Study Guide & Textbook Notes',
            fileName: 'Class10_Science_Complete_Notes.pdf',
            fileType: 'PDF',
            filePath: '/storage/uploads/Class10_Science_Complete_Notes.pdf',
            fileSize: 284000,
            resourceType: 'Textbook',
            academicYear: '2026-2027',
            unitNumber: 1,
            topicTags: 'Chemical Reactions, Acids Bases & Salts, Light Reflection & Refraction, Life Processes, Electricity',
            ocrEnabled: false,
            processingStatus: 'INDEXED',
            chunkCount: 2,
            uploadedBy: 'admin@institution.edu',
          })
          .returning();

        await db.insert(resourceChunks).values([
          {
            resourceId: sciRes.id,
            subjectId: sciSubj.id,
            chunkIndex: 0,
            unitNumber: 1,
            topicMetadata: 'Chemical Reactions, Acids, Bases, Metals & Non-Metals',
            sourceLocation: 'Class10_Science_Complete_Notes.pdf · Segment 1',
            content:
              'Chemical Reactions and Equations: A chemical equation is balanced so that the number of atoms of each element remains conserved on both reactant and product sides (Law of Conservation of Mass). Types of reactions include Combination, Decomposition (thermal, electrolytic, photolytic), Displacement, Double Displacement (precipitation), and Oxidation-Reduction (Redox). Acids produce H+ (H3O+) ions in aqueous solution and turn blue litmus red; Bases produce OH- ions and turn red litmus blue. Neutralization reaction: Acid + Base -> Salt + Water. pH scale measures hydrogen ion concentration from 0 to 14.',
          },
          {
            resourceId: sciRes.id,
            subjectId: sciSubj.id,
            chunkIndex: 1,
            unitNumber: 1,
            topicMetadata: 'Light Reflection, Refraction, Ohm Law, Life Processes',
            sourceLocation: 'Class10_Science_Complete_Notes.pdf · Segment 2',
            content:
              'Light and Electricity: Mirror formula is 1/v + 1/u = 1/f and lens formula is 1/v - 1/u = 1/f. Snell law of refraction states that the ratio of sine of angle of incidence to sine of angle of refraction is constant (n = sin i / sin r). Ohm Law states that potential difference V across a metallic conductor is directly proportional to current I at constant temperature (V = I * R). Resistors in series: Rs = R1 + R2 + R3; in parallel: 1/Rp = 1/R1 + 1/R2 + 1/R3. Life processes include autotrophic photosynthesis (6CO2 + 12H2O -> C6H12O6 + 6O2 + 6H2O), aerobic/anaerobic respiration, human double circulation, and nephron filtration.',
          },
        ]);
      }
      return;
    }

    // 1. Seed initial departments
    const [cseDept, eceDept] = await db
      .insert(departments)
      .values([
        {
          departmentName: 'Computer Science and Engineering',
          departmentCode: 'CSE',
        },
        {
          departmentName: 'Artificial Intelligence and Data Science',
          departmentCode: 'AIDS',
        },
      ])
      .returning();

    // 2. Seed initial subjects with Units I-V syllabus structure
    const [dsSubject, dbmsSubject] = await db
      .insert(subjects)
      .values([
        {
          subjectName: 'Data Structures and Algorithms',
          subjectCode: 'CS3401',
          departmentId: cseDept.id,
          semester: 'Semester III',
          syllabusUnits: [
            {
              unitNumber: 1,
              title: 'Linear Data Structures – List, Stack, Queue',
              topics: ['Abstract Data Types (ADTs)', 'Singly & Doubly Linked Lists', 'Stack ADT & Infix to Postfix', 'Circular & Priority Queues'],
            },
            {
              unitNumber: 2,
              title: 'Non-Linear Data Structures – Trees',
              topics: ['Binary Trees & Traversals', 'Binary Search Trees (BST)', 'AVL Trees & Rotations', 'B-Trees and Binary Heaps'],
            },
            {
              unitNumber: 3,
              title: 'Graphs and Shortest Path Algorithms',
              topics: ['Graph Representations', 'Breadth-First & Depth-First Traversal', 'Dijkstra Shortest Path', 'Prim and Kruskal Minimum Spanning Tree'],
            },
            {
              unitNumber: 4,
              title: 'Searching, Sorting and Hashing Techniques',
              topics: ['Binary Search', 'Quick Sort, Merge Sort & Heap Sort', 'Hash Functions', 'Collision Resolution: Open Addressing & Chaining'],
            },
            {
              unitNumber: 5,
              title: 'Algorithm Design Paradigms & Complexity',
              topics: ['Asymptotic Notations (Big-O, Omega, Theta)', 'Divide and Conquer', 'Dynamic Programming & Greedy Strategy', 'NP-Completeness Overview'],
            },
          ],
        },
        {
          subjectName: 'Database Management Systems',
          subjectCode: 'CS3492',
          departmentId: cseDept.id,
          semester: 'Semester IV',
          syllabusUnits: [
            {
              unitNumber: 1,
              title: 'Relational Databases & SQL Foundations',
              topics: ['Relational Data Model', 'DDL, DML, DCL', 'Relational Algebra', 'Entity-Relationship Diagrams'],
            },
            {
              unitNumber: 2,
              title: 'Database Design & Normalization',
              topics: ['Functional Dependencies', '1NF, 2NF, 3NF, BCNF', '4NF and Multivalued Dependencies', 'Decomposition & Lossless Join'],
            },
            {
              unitNumber: 3,
              title: 'Transaction Processing & Concurrency',
              topics: ['ACID Properties', 'Serializability', 'Two-Phase Locking (2PL)', 'Deadlock Handling & Recovery'],
            },
            {
              unitNumber: 4,
              title: 'Storage Indexing & Query Optimization',
              topics: ['RAID Levels', 'B+ Tree and Hash Indexing', 'Query Processing Cost', 'Heuristic Optimization'],
            },
            {
              unitNumber: 5,
              title: 'Distributed & NoSQL Databases',
              topics: ['Distributed Transactions', 'CAP Theorem', 'Document, Key-Value & Column-Family Stores', 'Database Security'],
            },
          ],
        },
      ])
      .returning();

    // 3. Seed Predefined Institutional Examination Templates (SRS Section 2.2.7)
    const [univTemplate, midTemplate, quizTemplate] = await db
      .insert(templates)
      .values([
        {
          templateName: 'University End-Semester Pattern A (100 Marks)',
          description: 'Standard 3-hour university examination paper with Part A (10x2), Part B (5x13 with internal choice), and Part C (1x15 case study).',
          totalMarks: 100,
          durationMinutes: 180,
          instructions: 'Answer ALL questions in Part A. Answer all 5 either/or questions in Part B. Answer the compulsory application/case question in Part C.',
          isPredefined: true,
          createdBy: 'SYSTEM_DEFAULT',
        },
        {
          templateName: 'Balanced Three-Section University Pattern B (100 Marks)',
          description: '100-mark examination paper with Part A (10x2 = 20), Part B (6x5 = 30), and Part C (5x10 = 50).',
          totalMarks: 100,
          durationMinutes: 180,
          instructions: 'All sections are compulsory. Draw neat diagrams and write algorithm pseudocode wherever necessary.',
          isPredefined: true,
          createdBy: 'SYSTEM_DEFAULT',
        },
        {
          templateName: 'Continuous Internal Assessment (CIA - 50 Marks)',
          description: '90-minute mid-semester internal assessment covering specified units with Part A (5x2 = 10), Part B (4x5 = 20), and Part C (2x10 = 20).',
          totalMarks: 50,
          durationMinutes: 90,
          instructions: 'Answer all questions. Clearly state time and space complexity for algorithmic problems.',
          isPredefined: true,
          createdBy: 'SYSTEM_DEFAULT',
        },
      ])
      .returning();

    await db.insert(templateSections).values([
      // Pattern A (100 Marks)
      {
        templateId: univTemplate.id,
        sectionName: 'Part A — Short Answer Questions',
        questionType: 'Short Answer',
        questionCount: 10,
        marksEach: 2,
        sectionTotal: 20,
        internalChoice: false,
        sectionOrder: 1,
      },
      {
        templateId: univTemplate.id,
        sectionName: 'Part B — Descriptive & Analytical Questions',
        questionType: 'Descriptive',
        questionCount: 5,
        marksEach: 13,
        sectionTotal: 65,
        internalChoice: true,
        sectionOrder: 2,
      },
      {
        templateId: univTemplate.id,
        sectionName: 'Part C — Case-Based / Problem-Solving Question',
        questionType: 'Case-Based',
        questionCount: 1,
        marksEach: 15,
        sectionTotal: 15,
        internalChoice: false,
        sectionOrder: 3,
      },
      // Pattern B (100 Marks)
      {
        templateId: midTemplate.id,
        sectionName: 'Part A — Short Concept Definitions',
        questionType: 'Short Answer',
        questionCount: 10,
        marksEach: 2,
        sectionTotal: 20,
        internalChoice: false,
        sectionOrder: 1,
      },
      {
        templateId: midTemplate.id,
        sectionName: 'Part B — Medium Analytical Problems',
        questionType: 'Descriptive',
        questionCount: 6,
        marksEach: 5,
        sectionTotal: 30,
        internalChoice: false,
        sectionOrder: 2,
      },
      {
        templateId: midTemplate.id,
        sectionName: 'Part C — Comprehensive Essay / Design Questions',
        questionType: 'Essay',
        questionCount: 5,
        marksEach: 10,
        sectionTotal: 50,
        internalChoice: true,
        sectionOrder: 3,
      },
      // CIA (50 Marks)
      {
        templateId: quizTemplate.id,
        sectionName: 'Part A — Short Answer',
        questionType: 'Short Answer',
        questionCount: 5,
        marksEach: 2,
        sectionTotal: 10,
        internalChoice: false,
        sectionOrder: 1,
      },
      {
        templateId: quizTemplate.id,
        sectionName: 'Part B — Structured Problems',
        questionType: 'Problem-Solving',
        questionCount: 4,
        marksEach: 5,
        sectionTotal: 20,
        internalChoice: false,
        sectionOrder: 2,
      },
      {
        templateId: quizTemplate.id,
        sectionName: 'Part C — Long Descriptive Questions',
        questionType: 'Descriptive',
        questionCount: 2,
        marksEach: 10,
        sectionTotal: 20,
        internalChoice: true,
        sectionOrder: 3,
      },
    ]);

    // 4. Seed initial indexed Academic Resources & Chunks for CS3401 so Faculty can test RAG immediately or upload new ones
    const [res1, res2] = await db
      .insert(academicResources)
      .values([
        {
          subjectId: dsSubject.id,
          title: 'CS3401 Lecture Notes — Units I to III (Lists, Trees & Graphs)',
          fileName: 'CS3401_Data_Structures_Notes_Units_1_to_3.pdf',
          fileType: 'PDF',
          filePath: '/storage/uploads/CS3401_Data_Structures_Notes_Units_1_to_3.pdf',
          fileSize: 428500,
          resourceType: 'Notes',
          academicYear: '2026-2027',
          unitNumber: 1,
          topicTags: 'Linked Lists, Stack ADT, AVL Trees, BST, Dijkstra, MST',
          ocrEnabled: false,
          processingStatus: 'INDEXED',
          chunkCount: 3,
          uploadedBy: 'admin@institution.edu',
        },
        {
          subjectId: dsSubject.id,
          title: 'CS3401 Question Bank & Reference Manual — Units IV & V',
          fileName: 'CS3401_Sorting_Hashing_Paradigms_Reference.docx',
          fileType: 'DOCX',
          filePath: '/storage/uploads/CS3401_Sorting_Hashing_Paradigms_Reference.docx',
          fileSize: 312400,
          resourceType: 'Question Bank',
          academicYear: '2026-2027',
          unitNumber: 4,
          topicTags: 'Quick Sort, Merge Sort, Hashing Collision Resolution, Dynamic Programming',
          ocrEnabled: false,
          processingStatus: 'INDEXED',
          chunkCount: 2,
          uploadedBy: 'admin@institution.edu',
        },
      ])
      .returning();

    await db.insert(resourceChunks).values([
      {
        resourceId: res1.id,
        subjectId: dsSubject.id,
        chunkIndex: 0,
        unitNumber: 1,
        topicMetadata: 'Linear Data Structures, Linked List, Stack, Queue',
        sourceLocation: 'CS3401_Data_Structures_Notes_Units_1_to_3.pdf · Page 4–12 (Unit I)',
        content:
          'Unit I: Linear Data Structures. An Abstract Data Type (ADT) specifies a set of operations independent of implementation. Singly linked lists store nodes with data and a next pointer allowing O(1) head insertion. Doubly linked lists maintain prev and next pointers enabling bidirectional traversal. Stack ADT operates on LIFO principle supporting push, pop, and peek in O(1) time; applications include infix-to-postfix conversion, balancing parentheses, and recursion activation records. Circular queues overcome array front-waste using modulo arithmetic: rear = (rear + 1) % capacity.',
      },
      {
        resourceId: res1.id,
        subjectId: dsSubject.id,
        chunkIndex: 1,
        unitNumber: 2,
        topicMetadata: 'Trees, Binary Search Tree, AVL Rotations, B-Trees',
        sourceLocation: 'CS3401_Data_Structures_Notes_Units_1_to_3.pdf · Page 18–31 (Unit II)',
        content:
          'Unit II: Non-Linear Tree Structures. A Binary Search Tree (BST) enforces that left subtree keys are smaller and right subtree keys are larger than the node key. Inorder traversal of a BST yields sorted order. AVL Trees are height-balanced BSTs where the balance factor |height(left) - height(right)| <= 1 for every node. Violations are restored via four rotations: LL (Single Right), RR (Single Left), LR (Left-Right Double Rotation), and RL (Right-Left Double Rotation). Binary Heaps satisfy the completeness and heap-order property for O(log n) priority queue operations.',
      },
      {
        resourceId: res1.id,
        subjectId: dsSubject.id,
        chunkIndex: 2,
        unitNumber: 3,
        topicMetadata: 'Graphs, BFS, DFS, Dijkstra, Prim, Kruskal',
        sourceLocation: 'CS3401_Data_Structures_Notes_Units_1_to_3.pdf · Page 35–49 (Unit III)',
        content:
          'Unit III: Graph Algorithms. Graphs G=(V,E) are represented using Adjacency Matrices O(|V|^2) or Adjacency Lists O(|V|+|E|). Breadth-First Search (BFS) explores level-by-level using a FIFO queue, whereas Depth-First Search (DFS) uses a stack or recursion and classifies edges into tree, back, forward, and cross edges. Dijkstra algorithm computes single-source shortest paths on non-negative weighted graphs using a greedy relaxation strategy with a min-priority queue in O((V+E) log V). Prim and Kruskal algorithms construct Minimum Spanning Trees (MST).',
      },
      {
        resourceId: res2.id,
        subjectId: dsSubject.id,
        chunkIndex: 0,
        unitNumber: 4,
        topicMetadata: 'Searching, Quick Sort, Merge Sort, Hashing, Chaining, Open Addressing',
        sourceLocation: 'CS3401_Sorting_Hashing_Paradigms_Reference.docx · Section 4.1–4.5 (Unit IV)',
        content:
          'Unit IV: Searching, Sorting and Hashing. Merge Sort uses divide-and-conquer to guarantee O(n log n) worst-case time with O(n) auxiliary space. Quick Sort partitions around a pivot in O(n log n) average time and O(n^2) worst case. Hashing maps keys to table indices via hash function h(k) = k mod m. Collision resolution techniques include Separate Chaining (linked lists at each bucket) and Open Addressing (Linear Probing h(k,i) = (h(k)+i) mod m, Quadratic Probingh(k,i) = (h(k)+c1*i+c2*i^2) mod m, and Double Hashing).Rehashing resizes the table when load factor lambda exceeds 0.75.',
      },
      {
        resourceId: res2.id,
        subjectId: dsSubject.id,
        chunkIndex: 1,
        unitNumber: 5,
        topicMetadata: 'Asymptotic Complexity, Dynamic Programming, Greedy, NP-Completeness',
        sourceLocation: 'CS3401_Sorting_Hashing_Paradigms_Reference.docx · Section 5.1–5.4 (Unit V)',
        content:
          'Unit V: Algorithm Design Paradigms & Complexity. Asymptotic notations characterize growth rates: Big-O (upper bound), Big-Omega (lower bound), and Theta (tight bound). Dynamic Programming solves problems with optimal substructure and overlapping subproblems using bottom-up tabulation or memoization (e.g., 0/1 Knapsack, Floyd-Warshall All-Pairs Shortest Path, Longest Common Subsequence). Greedy algorithms make locally optimal choices (e.g., Huffman Coding, Fractional Knapsack). P vs NP classifies polynomial-time decidable problems and NP-Complete reductions.',
      },
    ]);
  } catch (error) {
    console.error('Database seed check failed:', error);
  }
}

export async function getAllDepartmentsAndSubjects() {
  try {
    const depts = await db.select().from(departments).orderBy(departments.id);
    const subjs = await db.select().from(subjects).orderBy(subjects.id);
    return { departments: depts, subjects: subjs };
  } catch (error) {
    console.error('Database query failed in getAllDepartmentsAndSubjects:', error);
    throw new Error('Failed to load departments and subjects.', { cause: error });
  }
}

export async function getAllResourcesWithChunks(subjectId?: number) {
  try {
    const resourcesList = subjectId
      ? await db
          .select()
          .from(academicResources)
          .where(eq(academicResources.subjectId, subjectId))
          .orderBy(desc(academicResources.id))
      : await db.select().from(academicResources).orderBy(desc(academicResources.id));

    const chunksList = subjectId
      ? await db
          .select()
          .from(resourceChunks)
          .where(eq(resourceChunks.subjectId, subjectId))
          .orderBy(resourceChunks.id)
      : await db.select().from(resourceChunks).orderBy(resourceChunks.id);

    return { resources: resourcesList, chunks: chunksList };
  } catch (error) {
    console.error('Database query failed in getAllResourcesWithChunks:', error);
    throw new Error('Failed to fetch academic resources.', { cause: error });
  }
}

export async function getAllTemplatesWithSections() {
  try {
    const tmpls = await db.select().from(templates).orderBy(templates.id);
    const secs = await db.select().from(templateSections).orderBy(templateSections.sectionOrder);
    return tmpls.map((t) => ({
      ...t,
      sections: secs.filter((s) => s.templateId === t.id),
    }));
  } catch (error) {
    console.error('Database query failed in getAllTemplatesWithSections:', error);
    throw new Error('Failed to fetch examination templates.', { cause: error });
  }
}

export async function getAllGeneratedPapers() {
  try {
    const papers = await db.select().from(generatedPapers).orderBy(desc(generatedPapers.id));
    const questions = await db.select().from(generatedQuestions).orderBy(generatedQuestions.id);
    return papers.map((p) => ({
      ...p,
      questions: questions.filter((q) => q.paperId === p.id),
    }));
  } catch (error) {
    console.error('Database query failed in getAllGeneratedPapers:', error);
    throw new Error('Failed to fetch generated question papers.', { cause: error });
  }
}
