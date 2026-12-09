import { isAdminRole, type ProjectDto, type Role, type TemplateStatus } from '@loose/shared';
import { GitBranch, Play, Settings2, Users } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { MutationError } from '@/components/errors/MutationError';
import { useErrorHandler } from '@/components/errors/notify';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { DisabledReason } from '@/components/ui/tooltip';
import { useMeQuery } from '@/hooks/api/auth';
import { useActiveSessions, useStartSession } from '@/hooks/api/sessions';

const STATUS: Record<TemplateStatus, { label: string; variant: BadgeProps['variant'] }> = {
  PENDING: { label: 'Setup needed', variant: 'warning' },
  BUILDING: { label: 'Building', variant: 'secondary' },
  READY: { label: 'Ready', variant: 'success' },
  FAILED: { label: 'Setup failed', variant: 'destructive' },
};

export function TemplateStatusBadge({ status }: { status: TemplateStatus }) {
  const s = STATUS[status];
  return (
    <Badge variant={s.variant}>
      <span className="sr-only">Template status: </span>
      {s.label}
    </Badge>
  );
}

/**
 * Why "Start new session" is disabled, or `null` when it can be started. The server
 * re-checks everything in its preflight (key, template, budget, concurrency).
 */
export function startSessionBlockedReason(opts: {
  hasActiveKey: boolean;
  templateStatus: TemplateStatus;
  role?: Role | null;
}): string | null {
  if (opts.role === 'VIEWER') return "Viewers can watch sessions but can't start them.";
  if (!opts.hasActiveKey) return 'Add your API key in Account settings to start sessions.';
  if (opts.templateStatus === 'BUILDING')
    return 'This project is being set up. Try again when the build finishes.';
  if (opts.templateStatus !== 'READY')
    return "This project isn't ready yet. An admin needs to finish setup.";
  return null;
}

function ActiveSessions({ project, isAdmin }: { project: ProjectDto; isAdmin: boolean }) {
  const active = useActiveSessions(project.orgId, project.id);
  const me = useMeQuery();
  const list = active.data ?? [];
  if (list.length === 0) return null;
  return (
    <div className="mt-3 grid gap-1" data-testid="active-sessions">
      <p className="flex items-center gap-1 text-xs font-medium text-foreground">
        <Users className="size-3" aria-hidden="true" />
        {list.length === 1 ? '1 active session' : `${list.length} active sessions`}
      </p>
      <ul className="grid gap-1 text-xs">
        {list.slice(0, 5).map((s) => {
          const mine = me.data?.id === s.userId;
          const label = mine ? 'You' : (s.userName ?? 'A teammate');
          return (
            <li key={s.id} className="flex items-center justify-between gap-2">
              <span className="truncate">
                {label} · {s.status.toLowerCase()}
              </span>
              {mine || isAdmin ? (
                <Link
                  to={`/session/${encodeURIComponent(s.id)}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  Open<span className="sr-only"> session of {label}</span>
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ProjectCard({
  project,
  isAdmin,
  hasActiveKey,
  role,
}: {
  project: ProjectDto;
  isAdmin: boolean;
  hasActiveKey: boolean;
  role?: Role | null;
}) {
  const navigate = useNavigate();
  const start = useStartSession();
  const handleError = useErrorHandler();
  const setupHref = `/orgs/${encodeURIComponent(project.orgId)}/projects/${encodeURIComponent(project.id)}/setup`;
  const reason = startSessionBlockedReason({
    hasActiveKey,
    templateStatus: project.templateStatus,
    role: role ?? null,
  });
  const titleId = `project-${project.id}-title`;
  return (
    <Card className="flex flex-col" aria-labelledby={titleId} role="article">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle id={titleId} className="truncate">
            {project.name}
          </CardTitle>
          <TemplateStatusBadge status={project.templateStatus} />
        </div>
        <CardDescription className="truncate">{project.githubRepoFullName}</CardDescription>
      </CardHeader>
      <CardContent className="flex-1 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <GitBranch className="size-4" aria-hidden="true" />
          {project.defaultBranch}
        </span>
        {project.templateStatus === 'FAILED' && project.templateError && isAdmin ? (
          <p className="mt-2 text-destructive">{project.templateError}</p>
        ) : null}
        <ActiveSessions project={project} isAdmin={isAdmin || isAdminRole(role)} />
        <MutationError error={start.error} className="mt-3" />
      </CardContent>
      <CardFooter className="flex-wrap">
        <DisabledReason reason={reason}>
          <Button
            disabled={reason !== null}
            aria-disabled={reason !== null || undefined}
            loading={start.isPending}
            onClick={() =>
              start.mutate(
                { projectId: project.id },
                {
                  onSuccess: (s) => navigate(`/session/${encodeURIComponent(s.id)}`),
                  onError: (err) => handleError(err),
                },
              )
            }
          >
            <Play aria-hidden="true" />
            Start new session
          </Button>
        </DisabledReason>
        {isAdmin ? (
          <Button variant="outline" asChild>
            <Link to={setupHref}>
              <Settings2 aria-hidden="true" />
              Re-configure
            </Link>
          </Button>
        ) : null}
      </CardFooter>
    </Card>
  );
}
