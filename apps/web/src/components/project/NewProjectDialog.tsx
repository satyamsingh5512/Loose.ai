import { createProjectBodySchema, zodIssuesToFieldErrors, type GithubRepoDto } from '@loose/shared';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { fieldErrorOf, MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { RepoSelector } from '@/components/org/RepoSelector';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useCreateProject } from '@/hooks/api/projects';

function NewProjectForm({ orgId, onCreated }: { orgId: string; onCreated: () => void }) {
  const [repo, setRepo] = useState<GithubRepoDto | null>(null);
  const [name, setName] = useState('');
  const [branch, setBranch] = useState('');
  const [nameTouched, setNameTouched] = useState(false);
  const [branchTouched, setBranchTouched] = useState(false);
  const [localErrors, setLocalErrors] = useState<Record<string, string[]>>({});
  const create = useCreateProject(orgId);
  const handleError = useErrorHandler();
  const navigate = useNavigate();

  const err = (p: string) => localErrors[p]?.[0] ?? fieldErrorOf(create.error, p);

  const pickRepo = (r: GithubRepoDto) => {
    setRepo(r);
    if (!nameTouched) setName(r.name);
    if (!branchTouched) setBranch(r.defaultBranch);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!repo) {
      setLocalErrors({ githubRepoFullName: ['Choose a repository'] });
      return;
    }
    const body = {
      name,
      githubRepoFullName: repo.fullName,
      ...(branch.trim() ? { defaultBranch: branch.trim() } : {}),
    };
    const parsed = createProjectBodySchema.safeParse(body);
    if (!parsed.success) {
      setLocalErrors(zodIssuesToFieldErrors(parsed.error.issues));
      return;
    }
    setLocalErrors({});
    // Send only what the user chose; the server applies the same defaults.
    create.mutate(body, {
      onSuccess: (project) => {
        toastSuccess(
          `${project.name} created`,
          'Next: configure environment, services and guardrails.',
        );
        onCreated();
        navigate(
          `/orgs/${encodeURIComponent(orgId)}/projects/${encodeURIComponent(project.id)}/settings`,
        );
      },
      onError: (error) => handleError(error),
    });
  };

  const returnTo = `/orgs/${encodeURIComponent(orgId)}?newProject=1`;

  return (
    <form className="grid gap-4" onSubmit={onSubmit} noValidate>
      <div className="grid gap-1.5">
        <RepoSelector value={repo} onChange={pickRepo} returnTo={returnTo} />
        {err('githubRepoFullName') ? (
          <p className="text-xs font-medium text-destructive" role="alert">
            {err('githubRepoFullName')}
          </p>
        ) : null}
      </div>
      <Field id="project-name" label="Project name" error={err('name')} required>
        {(aria) => (
          <Input
            {...aria}
            value={name}
            onChange={(e) => {
              setNameTouched(true);
              setName(e.target.value);
            }}
          />
        )}
      </Field>
      <Field
        id="project-branch"
        label="Default branch"
        description="Sessions start from this branch. Defaults to the repository's default branch."
        error={err('defaultBranch')}
      >
        {(aria) => (
          <Input
            {...aria}
            value={branch}
            onChange={(e) => {
              setBranchTouched(true);
              setBranch(e.target.value);
            }}
            placeholder="main"
          />
        )}
      </Field>
      <MutationError error={create.error} />
      <DialogFooter>
        <Button type="submit" loading={create.isPending}>
          Create project
        </Button>
      </DialogFooter>
    </form>
  );
}

export function NewProjectDialog({
  orgId,
  defaultOpen = false,
}: {
  orgId: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden="true" />
          New project
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            Link a GitHub repository. You&apos;ll configure environment, services and guardrails
            next.
          </DialogDescription>
        </DialogHeader>
        {open ? <NewProjectForm orgId={orgId} onCreated={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
