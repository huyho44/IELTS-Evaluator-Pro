export type InstructorSectionKey =
  | "review-queue"
  | "discussions"
  | "moderation"
  | "analytics"
  | "course-authoring"
  | "grading-reports";

export interface InstructorNavItem {
  key: InstructorSectionKey;
  label: string;
  subtitle: string;
  to: string;
}

export const INSTRUCTOR_NAV_ITEMS: InstructorNavItem[] = [
  {
    key: "review-queue",
    label: "Review Queue",
    subtitle: "Review submitted work",
    to: "/teacher/reviews",
  },
  {
    key: "discussions",
    label: "Discussions",
    subtitle: "Answer learner questions",
    to: "/teacher/discussions",
  },
  {
    key: "moderation",
    label: "Moderation",
    subtitle: "Reported content",
    to: "/teacher/moderation",
  },
  {
    key: "analytics",
    label: "Analytics",
    subtitle: "Enrollment and results",
    to: "/teacher/analytics",
  },
  {
    key: "course-authoring",
    label: "Course Authoring",
    subtitle: "Courses, activities and rubrics",
    to: "/teacher/authoring",
  },
  {
    key: "grading-reports",
    label: "Grading Reports",
    subtitle: "Assessment activity and quality",
    to: "/teacher/reports",
  },
];
