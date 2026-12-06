import { Outlet } from "react-router-dom";
import WorkspaceShell, {
  type ShellNavGroup,
} from "../../components/layout/WorkspaceShell";
import { useSession } from "../auth/session";

const GROUPS: ShellNavGroup[] = [
  {
    label: "Administration",
    items: [
      { to: "/admin", label: "Accounts", icon: "users", end: true },
      { to: "/admin/instructor-approvals", label: "Instructor approvals", icon: "checkSquare" },
      { to: "/admin/course-assignments", label: "Course assignments", icon: "book" },
      { to: "/admin/discussions", label: "Discussions", icon: "messageSquare" },
      { to: "/admin/moderation", label: "Moderation", icon: "shield" },
      { to: "/admin/analytics", label: "Analytics", icon: "gauge" },
      { to: "/admin/audit", label: "Audit log", icon: "history" },
    ],
  },
  {
    label: "Curriculum & grading",
    items: [
      { to: "/admin/skills", label: "Skill catalog", icon: "layers" },
      { to: "/admin/authoring", label: "Grading setup", icon: "settings" },
      { to: "/admin/reports", label: "Grading reports", icon: "barChart" },
    ],
  },
];

export default function AdminLayout() {
  const { session } = useSession();
  const roles = session?.user.roles ?? [];

  return (
    <WorkspaceShell
      workspace="admin"
      caption="Admin console"
      homeTo="/admin"
      accountBase="/admin"
      currentRole="ADMIN"
      roleLabel={roles.includes("INSTRUCTOR") ? "Admin · Instructor" : "Administrator"}
      groups={GROUPS}
      labels={{
        nav: "Administration",
        openMenu: "Open administration menu",
        closeMenu: "Close administration menu",
        accountMenu: "Open admin account menu",
      }}
    >
      <Outlet />
    </WorkspaceShell>
  );
}
