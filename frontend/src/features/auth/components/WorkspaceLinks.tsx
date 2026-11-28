import { Link } from "react-router-dom";
import Icon from "../../../components/ui/Icon";
import { WORKSPACES } from "../workspaceAccess";

const ROLE_DOT_CLASS: Record<(typeof WORKSPACES)[number]["role"], string> = {
  ADMIN: "bg-slate-600",
  INSTRUCTOR: "bg-teal-700",
  LEARNER: "bg-blue-600",
};

export default function WorkspaceLinks({
  roles,
  currentRole,
  onNavigate,
}: {
  roles: readonly string[];
  currentRole: "ADMIN" | "INSTRUCTOR" | "LEARNER";
  onNavigate?: () => void;
}) {
  const available = WORKSPACES.filter(({ role }) => roles.includes(role));
  const hasOther = available.some(({ role }) => role !== currentRole);
  if (!hasOther) return null;

  return (
    <div
      className="border-t border-slate-100 p-1.5"
      role="group"
      aria-label="Switch workspace"
    >
      <p className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">
        Switch workspace
      </p>
      {available.map(({ role, name, home }) => {
        const isCurrent = role === currentRole;
        const dot = (
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${ROLE_DOT_CLASS[role]}`}
          />
        );

        if (isCurrent) {
          return (
            <div
              key={role}
              aria-current="true"
              className="flex min-h-10 items-center justify-between gap-2.5 rounded-lg bg-brand-50/70 px-3 py-2 text-sm font-semibold text-brand-900"
            >
              <span className="flex items-center gap-2.5">
                {dot}
                <span>{name}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                <Icon name="check" size={14} />
                Current
              </span>
            </div>
          );
        }

        return (
          <Link
            key={role}
            to={home}
            onClick={onNavigate}
            className="ui-menu-item justify-between"
          >
            <span className="flex items-center gap-2.5">
              {dot}
              <span>{name}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}
