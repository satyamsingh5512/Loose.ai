import { orgPolicySchema, zodIssuesToFieldErrors, type Mode, type OrgPolicy } from '@loose/shared';
import { useState, type FormEvent } from 'react';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Checkbox, Input, NativeSelect } from '@/components/ui/input';
import { usePolicy, useUpdatePolicy } from '@/hooks/api/orgs';

type LockValue = '' | Mode;

function PolicyForm({ orgId, initial }: { orgId: string; initial: OrgPolicy }) {
  const [memberLock, setMemberLock] = useState<LockValue>(initial.lockedModes.MEMBER ?? '');
  const [viewerLock, setViewerLock] = useState<LockValue>(initial.lockedModes.VIEWER ?? '');
  const [commitToMain, setCommitToMain] = useState(initial.commitToMainEnabled);
  const [requireApp, setRequireApp] = useState(initial.requireGithubApp);
  const [transcripts, setTranscripts] = useState(String(initial.retentionDays.transcripts));
  const [screenshots, setScreenshots] = useState(String(initial.retentionDays.screenshots));
  const [allowUserSkills, setAllowUserSkills] = useState(initial.extensions.allowUserSkills);
  const [allowUserMcp, setAllowUserMcp] = useState(initial.extensions.allowUserMcp);
  const [mcpAllowDocker, setMcpAllowDocker] = useState(initial.extensions.mcpAllowDocker);
  const [localErrors, setLocalErrors] = useState<Record<string, string[]>>({});
  const update = useUpdatePolicy(orgId);
  const handleError = useErrorHandler();

  const err = (path: string) => localErrors[path]?.[0] ?? fieldErrorOf(update.error, path);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const candidate = {
      // Keep fields this form doesn't edit (budgets, concurrency, timeouts) — PUT replaces the policy.
      ...initial,
      lockedModes: {
        ...(memberLock ? { MEMBER: memberLock } : {}),
        ...(viewerLock ? { VIEWER: viewerLock } : {}),
      },
      commitToMainEnabled: commitToMain,
      // Keep Phase 10 retention fields (rawToolOutput, auditLog) edited on the data settings page.
      retentionDays: {
        ...initial.retentionDays,
        transcripts: Number(transcripts),
        screenshots: Number(screenshots),
      },
      requireGithubApp: requireApp,
      extensions: {
        ...initial.extensions,
        allowUserSkills,
        allowUserMcp,
        mcpAllowDocker,
      },
    };
    const parsed = orgPolicySchema.safeParse(candidate);
    if (!parsed.success) {
      setLocalErrors(zodIssuesToFieldErrors(parsed.error.issues));
      return;
    }
    setLocalErrors({});
    update.mutate(parsed.data, {
      onSuccess: () => toastSuccess('Policy saved'),
      onError: (error) => handleError(error),
    });
  };

  return (
    <form className="grid max-w-xl gap-6" onSubmit={onSubmit} noValidate>
      <fieldset className="grid gap-3">
        <legend className="mb-1 font-medium">Mode lock</legend>
        <p className="text-sm text-muted-foreground">
          Force a mode for everyone with a given role. Admins always choose their own mode.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="lock-member" label="Members">
            {(aria) => (
              <NativeSelect
                {...aria}
                value={memberLock}
                onChange={(e) => setMemberLock(e.target.value as LockValue)}
              >
                <option value="">Their choice</option>
                <option value="SIMPLE">Always Simple</option>
                <option value="PRO">Always Pro</option>
              </NativeSelect>
            )}
          </Field>
          <Field id="lock-viewer" label="Viewers">
            {(aria) => (
              <NativeSelect
                {...aria}
                value={viewerLock}
                onChange={(e) => setViewerLock(e.target.value as LockValue)}
              >
                <option value="">Their choice</option>
                <option value="SIMPLE">Always Simple</option>
                <option value="PRO">Always Pro</option>
              </NativeSelect>
            )}
          </Field>
        </div>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-1 font-medium">Delivery</legend>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={commitToMain}
            onChange={(e) => setCommitToMain(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Allow admins to commit directly to the main branch
            <span className="block text-xs text-muted-foreground">
              When off, every change goes through a pull request.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={requireApp}
            onChange={(e) => setRequireApp(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Require the loose.ai GitHub App
            <span className="block text-xs text-muted-foreground">
              Uses least-privilege repository access instead of personal OAuth tokens.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-1 font-medium">Extensions</legend>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={allowUserSkills}
            onChange={(e) => setAllowUserSkills(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Members may add personal skills
            <span className="block text-xs text-muted-foreground">
              Personal skills are only loaded in that member&apos;s own sessions.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={allowUserMcp}
            onChange={(e) => setAllowUserMcp(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Members may connect personal tools (MCP servers)
            <span className="block text-xs text-muted-foreground">
              Their credentials stay encrypted and are never shared with the organization.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox
            checked={mcpAllowDocker}
            onChange={(e) => setMcpAllowDocker(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            Allow <code>docker</code> as an MCP command
            <span className="block text-xs text-muted-foreground">
              Off by default: stdio servers normally run through npx, uvx or bunx.
            </span>
          </span>
        </label>
        <p className="text-xs text-muted-foreground">
          Individual built-in skills are turned on and off on the Extensions page.
        </p>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-1 font-medium">Data retention</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="retention-transcripts"
            label="Keep transcripts (days)"
            error={err('retentionDays.transcripts')}
          >
            {(aria) => (
              <Input
                {...aria}
                type="number"
                inputMode="numeric"
                min={1}
                max={3650}
                value={transcripts}
                onChange={(e) => setTranscripts(e.target.value)}
              />
            )}
          </Field>
          <Field
            id="retention-screenshots"
            label="Keep screenshots (days)"
            error={err('retentionDays.screenshots')}
          >
            {(aria) => (
              <Input
                {...aria}
                type="number"
                inputMode="numeric"
                min={1}
                max={3650}
                value={screenshots}
                onChange={(e) => setScreenshots(e.target.value)}
              />
            )}
          </Field>
        </div>
      </fieldset>
      <MutationError error={update.error} />
      <div>
        <Button type="submit" loading={update.isPending}>
          Save policy
        </Button>
      </div>
    </form>
  );
}

export function PolicyEditor({ orgId }: { orgId: string }) {
  const policy = usePolicy(orgId);
  if (policy.isPending) return <LoadingBlock label="Loading policy…" rows={2} />;
  if (policy.isError)
    return <QueryError error={policy.error} onRetry={() => void policy.refetch()} />;
  return <PolicyForm orgId={orgId} initial={policy.data} />;
}
