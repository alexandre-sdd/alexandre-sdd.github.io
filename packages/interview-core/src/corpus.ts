import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { agentEvidence } from "../../../interview/agent-evidence.js";
import type {
  CaseStudyRecord,
  CorpusChunk,
  EducationRecord,
  ExperienceRecord,
  GeneratedCorpus,
  LearningProfile,
  PortfolioContent,
  ProjectRecord,
  SkillGroupRecord
} from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../../../");
const contentFilePath = path.join(repoRoot, "content.json");
const generatedCorpusPath = path.join(repoRoot, "packages/interview-core/generated/corpus.json");

const agentSections = agentEvidence(JSON.parse(fs.readFileSync(path.join(repoRoot, "assets/condorchito/scores.json"), "utf8")));

function toPublicUrl(url: string | undefined, fallback = "/work/"): string {
  if (!url) return fallback;
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("#")) return `/work/${url}`;
  return `/${url.replace(/^(\.\/|\.\.\/|\/)+/, "")}`;
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function slugify(value: string): string {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

function addChunk(chunks: CorpusChunk[], chunk: CorpusChunk): void {
  chunks.push({ ...chunk, text: normalizeText(chunk.text) });
}

function contentFingerprint(chunks: CorpusChunk[]): string {
  return `content:${crypto.createHash("sha256").update(JSON.stringify(chunks)).digest("hex").slice(0, 12)}`;
}

function joinLearning(items: string[]): string {
  return items.filter(Boolean).join(" ");
}

function addLearningChunks(
  chunks: CorpusChunk[],
  params: {
    idPrefix: string;
    sourceType: CorpusChunk["sourceType"];
    sourceId: string;
    projectId?: string;
    title: string;
    publicUrl: string;
    learning?: LearningProfile;
  }
): void {
  if (!params.learning) return;

  addChunk(chunks, {
    id: `${params.idPrefix}:learning-role`,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    projectId: params.projectId,
    title: params.title,
    section: "Role and scope",
    text: `Role: ${params.learning.role} Skills learned or used: ${params.learning.skills.join(", ")}.`,
    citationLabel: `${params.title} - role and scope`,
    publicUrl: params.publicUrl,
    evidenceStrength: "core"
  });

  addChunk(chunks, {
    id: `${params.idPrefix}:learning-decisions`,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    projectId: params.projectId,
    title: params.title,
    section: "Decisions and tradeoffs",
    text: `Decisions: ${joinLearning(params.learning.decisions)} Tradeoffs: ${joinLearning(params.learning.tradeoffs)}`,
    citationLabel: `${params.title} - decisions and tradeoffs`,
    publicUrl: params.publicUrl,
    evidenceStrength: "core"
  });

  addChunk(chunks, {
    id: `${params.idPrefix}:learning-lessons`,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    projectId: params.projectId,
    title: params.title,
    section: "Failures and lessons",
    text: `Failure modes: ${joinLearning(params.learning.failures)} Lessons learned: ${joinLearning(params.learning.lessons)}`,
    citationLabel: `${params.title} - failures and lessons`,
    publicUrl: params.publicUrl,
    evidenceStrength: "core"
  });

  addChunk(chunks, {
    id: `${params.idPrefix}:learning-evidence`,
    sourceType: params.sourceType,
    sourceId: params.sourceId,
    projectId: params.projectId,
    title: params.title,
    section: "Evidence and next improvements",
    text: `Evidence level: ${params.learning.evidenceLevel}. Evidence notes: ${params.learning.evidenceNotes} Next improvements: ${joinLearning(params.learning.nextImprovements)}`,
    citationLabel: `${params.title} - evidence and next improvements`,
    publicUrl: params.publicUrl,
    evidenceStrength: "supporting"
  });
}

function addOverviewChunks(chunks: CorpusChunk[], content: PortfolioContent): void {
  const regions = content.recruiterQuickFacts?.searchGeography;
  addChunk(chunks, {
    id: "overview:profile",
    sourceType: "overview",
    sourceId: "profile",
    title: `${content.name} profile`,
    section: "Portfolio overview",
    text: [
      `${content.name}. Published location: ${content.location}.`,
      regions && `Job search regions: ${regions}.`,
      `${content.headline}. ${content.targetRoleLine}.`,
      content.about,
      `Highlights: ${content.heroProofBullets.join(" ")} Impact: ${content.impactHighlights.join(" ")}`
    ].filter(Boolean).join(" "),
    citationLabel: "Portfolio overview",
    publicUrl: "/work/#home",
    evidenceStrength: "core"
  });
}

function addAvailability(chunks: CorpusChunk[], content: PortfolioContent): void {
  if (!content.availability?.trim()) return;
  addChunk(chunks, {
    id: "overview:availability",
    sourceType: "overview",
    sourceId: "profile",
    title: "Full-time availability",
    section: "Available start date",
    text: `${content.name} can start full-time work in ${content.availability}. The published date gives a month only.`,
    citationLabel: "Portfolio availability",
    publicUrl: "/",
    evidenceStrength: "core"
  });
}

function addAgentChunks(chunks: CorpusChunk[]): void {
  for (const [section, facts] of Object.entries(agentSections)) {
    addChunk(chunks, {
      id: `project:condorchito:${slugify(section)}`,
      sourceType: "project",
      sourceId: "condorchito",
      projectId: "condorchito",
      title: "Condorchito",
      section,
      text: facts.join(" "),
      citationLabel: `Condorchito – ${section}`,
      publicUrl: "/condorchito.html",
      evidenceStrength: "core"
    });
  }
}

function projectEvidenceUrl(project: ProjectRecord): string {
  return toPublicUrl(
    project.artifacts?.report || project.artifacts?.writeup || project.artifacts?.code || project.artifacts?.demo,
    `/work/#${project.id}`
  );
}

function addProjectSourceKnowledgeChunk(chunks: CorpusChunk[], project: ProjectRecord): void {
  // Keep each document tied to its exact citation URL, even within a project.
  project.sourceKnowledge?.forEach((note, index) => {
    addChunk(chunks, {
      id: `project:${project.id}:source-knowledge${index === 0 ? "" : `:${index}`}`,
      sourceType: "project",
      sourceId: project.id,
      projectId: project.id,
      title: project.title,
      section: "Repository knowledge",
      text: `Source ${note.source}: ${note.facts.join(" ")}`,
      citationLabel: `${project.title} - ${note.source}`,
      publicUrl: toPublicUrl(note.url, projectEvidenceUrl(project)),
      evidenceStrength: "core"
    });
  });
}

function addProjectChunks(chunks: CorpusChunk[], project: ProjectRecord): void {
  const start = chunks.length;

  addChunk(chunks, {
    id: `project:${project.id}:summary`,
    sourceType: "project",
    sourceId: project.id,
    projectId: project.id,
    title: project.title,
    section: "Project summary",
    text: `Summary: ${project.summary} Result: ${project.result ?? "No explicit result line was provided."} Tags: ${(project.tags ?? []).join(", ")}.`,
    citationLabel: `${project.title} - summary`,
    publicUrl: projectEvidenceUrl(project),
    evidenceStrength: "core"
  });

  if (project.highlights && project.highlights.length > 0) {
    addChunk(chunks, {
      id: `project:${project.id}:highlights`,
      sourceType: "project",
      sourceId: project.id,
      projectId: project.id,
      title: project.title,
      section: "Project highlights",
      text: project.highlights.join(" "),
      citationLabel: `${project.title} - highlights`,
      publicUrl: projectEvidenceUrl(project),
      evidenceStrength: "supporting"
    });
  }

  addLearningChunks(chunks, {
    idPrefix: `project:${project.id}`,
    sourceType: "project",
    sourceId: project.id,
    projectId: project.id,
    title: project.title,
    publicUrl: projectEvidenceUrl(project),
    learning: project.learning
  });

  addProjectSourceKnowledgeChunk(chunks, project);
  if (project.academic) {
    for (const chunk of chunks.slice(start)) chunk.academic = true;
  }
}

function addCaseStudyChunks(chunks: CorpusChunk[], caseStudy: CaseStudyRecord): void {
  const publicUrl = toPublicUrl(caseStudy.page, "/work/#case-studies");

  addChunk(chunks, {
    id: `case-study:${caseStudy.id}:summary`,
    sourceType: "case-study",
    sourceId: caseStudy.id,
    projectId: caseStudy.id,
    title: caseStudy.title,
    section: "Case study summary",
    text: `${caseStudy.dates ? caseStudy.dates + ". " : ""}${caseStudy.summary} Context: ${(caseStudy.context ?? []).join(" ")}`,
    citationLabel: `${caseStudy.title} - summary`,
    publicUrl,
    evidenceStrength: "core"
  });

  addChunk(chunks, {
    id: `case-study:${caseStudy.id}:problem`,
    sourceType: "case-study",
    sourceId: caseStudy.id,
    projectId: caseStudy.id,
    title: caseStudy.title,
    section: "Problem and constraints",
    text: `Problem: ${(caseStudy.problem ?? []).join(" ")} Constraints: ${(caseStudy.constraints ?? []).join(" ")}`,
    citationLabel: `${caseStudy.title} - problem and constraints`,
    publicUrl,
    evidenceStrength: "core"
  });

  addChunk(chunks, {
    id: `case-study:${caseStudy.id}:approach`,
    sourceType: "case-study",
    sourceId: caseStudy.id,
    projectId: caseStudy.id,
    title: caseStudy.title,
    section: "Approach and results",
    text: `Approach: ${(caseStudy.approach ?? []).join(" ")} Results: ${(caseStudy.results ?? []).join(" ")} Next improvements: ${(caseStudy.nextImprovements ?? []).join(" ")}`,
    citationLabel: `${caseStudy.title} - approach and results`,
    publicUrl,
    evidenceStrength: "core"
  });

  addLearningChunks(chunks, {
    idPrefix: `case-study:${caseStudy.id}`,
    sourceType: "case-study",
    sourceId: caseStudy.id,
    projectId: caseStudy.id,
    title: caseStudy.title,
    publicUrl,
    learning: caseStudy.learning
  });
}

function addExperienceChunks(chunks: CorpusChunk[], experience: ExperienceRecord, index: number): void {
  const sourceId = `${experience.company}:${experience.role}`;
  const title = `${experience.role} at ${experience.company}`;

  addChunk(chunks, {
    id: `experience:${index}`,
    sourceType: "experience",
    sourceId,
    title,
    section: "Experience highlights",
    text: `Published dates: ${experience.dates} in ${experience.location}. ${experience.highlights.join(" ")}`,
    citationLabel: `${experience.role} - ${experience.company}`,
    publicUrl: `/work/#experience-${index}`,
    evidenceStrength: "supporting"
  });

  addLearningChunks(chunks, {
    idPrefix: `experience:${index}`,
    sourceType: "experience",
    sourceId,
    title,
    publicUrl: `/work/#experience-${index}`,
    learning: experience.learning
  });
}

function addEducationChunks(chunks: CorpusChunk[], education: EducationRecord, index: number): void {
  addChunk(chunks, {
    id: `education:${index}`,
    sourceType: "education",
    sourceId: education.school,
    title: `${education.degree} at ${education.school}`,
    section: "Education",
    text: `Published dates: ${education.dates} in ${education.location}. ${education.details.join(" ")}`,
    citationLabel: `${education.degree} - ${education.school}`,
    publicUrl: `/work/#education-${index}`,
    evidenceStrength: "supporting"
  });

  education.courseworkMemory?.forEach((group, groupIndex) => {
    const courseText = group.courses.map((course) => `${course.title}: ${course.notes}`).join(" ");
    const text = `Coursework category: ${group.category}. Courses and applied work: ${courseText}`;
    const slug = slugify(group.category) || `group-${groupIndex + 1}`;

    addChunk(chunks, {
      id: `education:${index}:coursework:${slug}`,
      sourceType: "education",
      sourceId: education.school,
      title: `${education.degree} at ${education.school}`,
      section: `Coursework - ${group.category}`,
      text,
      citationLabel: `${education.degree} coursework - ${education.school}`,
      publicUrl: `/work/#education-${index}`,
      evidenceStrength: "supporting"
    });
  });
}

function addSkillChunks(chunks: CorpusChunk[], skillGroup: SkillGroupRecord, index: number): void {
  addChunk(chunks, {
    id: `skills:${index}`,
    sourceType: "skills",
    sourceId: skillGroup.group,
    title: skillGroup.group,
    section: "Skills",
    text: skillGroup.items.join(", "),
    citationLabel: `${skillGroup.group} skills`,
    publicUrl: "/work/#skills",
    evidenceStrength: "supporting"
  });
}

export function buildCorpusFromContent(content: PortfolioContent): GeneratedCorpus {
  const chunks: CorpusChunk[] = [];

  addOverviewChunks(chunks, content);
  addAvailability(chunks, content);
  addAgentChunks(chunks);
  content.projects.forEach((project) => addProjectChunks(chunks, project));
  content.caseStudies.forEach((caseStudy) => addCaseStudyChunks(chunks, caseStudy));
  content.experience.forEach((experience, index) => addExperienceChunks(chunks, experience, index));
  content.education.forEach((education, index) => addEducationChunks(chunks, education, index));
  content.skills.forEach((group, index) => addSkillChunks(chunks, group, index));

  return {
    generatedAt: contentFingerprint(chunks),
    chunkCount: chunks.length,
    chunks
  };
}

export function loadPortfolioContent(contentPath = contentFilePath): PortfolioContent {
  return JSON.parse(fs.readFileSync(contentPath, "utf8")) as PortfolioContent;
}

export function writeGeneratedCorpus(outputPath = generatedCorpusPath, contentPath = contentFilePath): GeneratedCorpus {
  const content = loadPortfolioContent(contentPath);
  const corpus = buildCorpusFromContent(content);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(corpus, null, 2)}\n`, "utf8");
  return corpus;
}

let cachedCorpus: GeneratedCorpus | null = null;

export function loadGeneratedCorpus(corpusPath = generatedCorpusPath): GeneratedCorpus {
  if (cachedCorpus) return cachedCorpus;

  if (!fs.existsSync(corpusPath)) {
    cachedCorpus = writeGeneratedCorpus(corpusPath);
    return cachedCorpus;
  }

  cachedCorpus = JSON.parse(fs.readFileSync(corpusPath, "utf8")) as GeneratedCorpus;
  return cachedCorpus;
}
