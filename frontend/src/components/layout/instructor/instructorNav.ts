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
  to: string;
}

export const INSTRUCTOR_NAV_ITEMS: InstructorNavItem[] = [
  {
    key: "review-queue",
    label: "Review Queue",
    to: "/teacher/reviews",
  },
  {
    key: "discussions",
    label: "Discussions",
    to: "/teacher/discussions",
  },
  {
    key: "moderation",
    label: "Moderation",
    to: "/teacher/moderation",
  },
  {
    key: "analytics",
    label: "Analytics",
    to: "/teacher/analytics",
  },
  {
    key: "course-authoring",
    label: "Course Authoring",
    to: "/teacher/authoring",
  },
  {
    key: "grading-reports",
    label: "Grading Reports",
    to: "/teacher/reports",
  },
];
