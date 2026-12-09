import type { GithubRepoDto } from '@loose/shared';
import { Github, Lock, Search } from 'lucide-react';
import { useState } from 'react';
import { ErrorBanner } from '@/components/errors/ErrorBanner';
import { LoadingBlock } from '@/components/errors/QueryError';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useGithubRepos } from '@/hooks/api/projects';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { oauthStartUrl } from '@/lib/api';
import { ApiError } from '@/lib/errors';
import { cn, currentPath } from '@/lib/utils';

/** Codes meaning "GitHub isn't connected / token no longer valid". */
const RECONNECT_CODES = new Set(['LSE-GH-001', 'LSE-GH-002']);

export function ConnectGithubCard({ message, returnTo }: { message: string; returnTo?: string }) {
  return (
    <div
      className="flex flex-col items-start gap-3 rounded-lg border p-4"
      data-testid="connect-github"
    >
      <p className="text-sm">{message}</p>
      <Button asChild>
        <a href={oauthStartUrl('github', { link: true, returnTo: returnTo ?? currentPath() })}>
          <Github aria-hidden="true" />
          Connect GitHub
        </a>
      </Button>
    </div>
  );
}

/** Searchable, paginated list of the user's GitHub repositories (radio group). */
export function RepoSelector({
  value,
  onChange,
  returnTo,
}: {
  value: GithubRepoDto | null;
  onChange: (repo: GithubRepoDto) => void;
  returnTo?: string;
}) {
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim(), 300);
  const repos = useGithubRepos(q);

  const all = repos.data?.pages.flatMap((p) => p.data) ?? [];
  // Client-side filter too, so typing feels instant while the server query catches up.
  const needle = search.trim().toLowerCase();
  const list = needle ? all.filter((r) => r.fullName.toLowerCase().includes(needle)) : all;

  if (repos.isError) {
    const e = ApiError.from(repos.error);
    if (RECONNECT_CODES.has(e.code)) {
      return <ConnectGithubCard message={e.userMessage} returnTo={returnTo} />;
    }
    return <ErrorBanner error={e} onRetry={() => void repos.refetch()} />;
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="repo-search">Search repositories</Label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="repo-search"
            type="search"
            className="pl-8"
            placeholder="owner/repository"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      {repos.isPending ? (
        <LoadingBlock label="Loading repositories…" rows={3} />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">No repositories found.</p>
      ) : (
        <fieldset>
          <legend className="sr-only">Repository</legend>
          <ul className="grid max-h-64 gap-1 overflow-y-auto rounded-md border p-1">
            {list.map((repo) => {
              const selected = value?.fullName === repo.fullName;
              return (
                <li key={repo.fullName}>
                  <label
                    className={cn(
                      'flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
                      selected && 'bg-accent',
                    )}
                  >
                    <input
                      type="radio"
                      name="github-repo"
                      value={repo.fullName}
                      checked={selected}
                      onChange={() => onChange(repo)}
                      className="mt-1 accent-primary"
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 font-medium">
                        {repo.fullName}
                        {repo.private ? (
                          <Lock className="size-3 text-muted-foreground" aria-label="Private" />
                        ) : null}
                      </span>
                      {repo.description ? (
                        <span className="block truncate text-xs text-muted-foreground">
                          {repo.description}
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      )}
      {repos.hasNextPage ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void repos.fetchNextPage()}
            loading={repos.isFetchingNextPage}
          >
            Load more repositories
          </Button>
        </div>
      ) : null}
    </div>
  );
}
