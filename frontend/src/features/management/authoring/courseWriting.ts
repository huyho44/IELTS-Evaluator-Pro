import type { CourseRow } from "../managementApi";

// Whether the instructor workspace offers Writing tools (activities, rubrics)
// for a course. Courses store no skill, so it is read from the title like the
// course card cover: a title naming only other skills hides them. Titles naming
// no skill keep them, and so do courses that already contain Writing practice.
export function offersWriting(
  course: Pick<CourseRow, "title" | "learningItems">,
): boolean {
  return (
    course.learningItems.some(
      (item) => item.practiceActivity?.skillArea === "WRITING",
    ) ||
    /\bwriting\b/i.test(course.title) ||
    !/\b(reading|listening|speaking)\b/i.test(course.title)
  );
}
