import { isAxiosError } from "axios";
import axiosClient from "../../lib/api/axiosClient";
import type { StoredFile } from "../../lib/api/files";

export type UserRow = {
  id: string;
  email: string;
  displayName: string;
  status: string;
  roles: string[];
  targetBand: number | null;
  targetExamDate?: string | null;
};
export type SkillRow = {
  id: string;
  code: string;
  name: string;
  skillArea: string;
  observableDefinition: string;
  status: string;
  skillPrerequisites: {
    prerequisiteSkillId: string;
    minStrength: string | null;
    minSupport: string | null;
  }[];
};
export type ApplicationRow = {
  id: string;
  profileText: string;
  status: string;
  decisionReason: string | null;
  submittedAt: string;
  applicant: { displayName: string; email: string };
};
export type CourseRow = {
  id: string;
  title: string;
  description: string;
  status: string;
  enrollmentOpen: boolean;
  chapters: { id: string; title: string; position: number; status: string }[];
  learningItems: {
    id: string;
    title: string;
    kind: string;
    position: number;
    status: string;
    chapterId: string | null;
    lesson: {
      summary: string | null;
      lessonMaterials: {
        id: string;
        kind: string;
        position: number;
        contentText: string | null;
        externalUrl?: string | null;
        fileAsset?: StoredFile | null;
      }[];
    } | null;
    practiceActivity: {
      skillArea: string;
      responseMode?: string;
      activityVersions: {
        id: string;
        versionNo: number;
        publishedAt: string | null;
      }[];
    } | null;
  }[];
  prerequisites?: { prerequisiteCourseId: string }[];
  assignments: {
    id: string;
    title: string;
    activityId: string;
    assignmentVersions: {
      id: string;
      versionNo: number;
      mode: string;
      publishedAt: string | null;
    }[];
  }[];
  courseInstructors: {
    instructorId: string;
    responsibility: string;
    instructor: { displayName: string };
  }[];
};
export type Catalog = {
  courses: CourseRow[];
  skills: SkillRow[];
  rubrics: {
    id: string;
    title: string;
    rubricCode: string;
    versionNo: number;
    taskType: string;
  }[];
  gradingConfigs: {
    id: string;
    provider: string;
    modelId: string;
    rubricVersionId: string;
    createdAt: string;
    promptVersion: { promptCode: string; versionNo: number };
  }[];
};
export async function managementRequest<T>(
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  return (await axiosClient.request<T>({ method, url: path, data: body })).data;
}
export function managementError(cause: unknown): string {
  const message: unknown = isAxiosError(cause)
    ? cause.response?.data?.message
    : undefined;
  return typeof message === "string"
    ? message
    : cause instanceof Error
      ? cause.message
      : "The request could not be completed.";
}
export const field =
  "block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-xs transition-colors placeholder:text-slate-400 hover:border-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:bg-slate-50 disabled:text-slate-500";
export const selectField = "ui-select";
export const button =
  "inline-flex min-h-10 items-center justify-center rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50";
export const panel =
  "space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-6";
