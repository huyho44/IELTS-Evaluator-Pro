import type { CourseRow } from "../managementApi";

export type CourseItem = CourseRow["learningItems"][number];

// Where a new item goes: a section ("" = no section) and a slot in it, counted
// from 0. A null slot means the end of the section.
export type Placement = { sectionId: string; slot: number | null };

export function sectionItems(
  course: Pick<CourseRow, "learningItems">,
  sectionId: string,
): CourseItem[] {
  return course.learningItems
    .filter((item) => (item.chapterId ?? "") === sectionId)
    .sort((a, b) => a.position - b.position);
}

// Course content as learners see it: sections in order, then loose items.
export function courseOutline(
  course: Pick<CourseRow, "chapters" | "learningItems">,
) {
  return [
    ...[...course.chapters]
      .sort((a, b) => a.position - b.position)
      .map((section) => ({
        id: section.id,
        title: section.title,
        hidden: section.status !== "PUBLISHED",
        items: sectionItems(course, section.id),
      })),
    {
      id: "",
      title: "No section",
      hidden: false,
      items: sectionItems(course, ""),
    },
  ];
}

// Request fields for a placement; the server puts items without a neighbour last.
export function placementBody(
  course: Pick<CourseRow, "learningItems">,
  { sectionId, slot }: Placement,
) {
  const items = sectionItems(course, sectionId);
  return {
    ...(sectionId ? { sectionId } : {}),
    ...(slot === null || slot >= items.length
      ? {}
      : { afterItemId: slot === 0 ? null : items[slot - 1].id }),
  };
}

export function moveItem(ids: string[], from: number, to: number): string[] {
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function itemKind(item: CourseItem): string {
  if (item.kind === "LESSON") return "Lesson";
  const area = item.practiceActivity?.skillArea;
  return area ? area[0] + area.slice(1).toLowerCase() : "Practice";
}
