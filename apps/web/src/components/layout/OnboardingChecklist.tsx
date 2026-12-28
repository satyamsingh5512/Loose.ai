import { CheckCircle2, Circle, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useApiKeys } from '@/hooks/api/keys';
import { useFeatureFlags } from '@/hooks/api/featureFlags';
import { useOrgs } from '@/hooks/api/orgs';
import { useUiStore } from '@/stores/uiStore';

interface Step {
  id: string;
  label: string;
  done: boolean;
  href?: string;
  cta?: string;
  note?: string;
}

/** Onboarding checklist (spec §12 UX): add key → join/create org → start first session. */
export function OnboardingChecklist() {
  const keys = useApiKeys();
  const { runnerMock } = useFeatureFlags();
  const orgs = useOrgs();
  const dismissed = useUiStore((s) => s.onboardingDismissed);
  const setDismissed = useUiStore((s) => s.setOnboardingDismissed);

  if (dismissed || keys.isPending || orgs.isPending) return null;

  // Mock-agent servers need no key at all — the step counts as done there.
  const hasKey = runnerMock || (keys.data ?? []).some((k) => k.status === 'ACTIVE');
  const hasOrg = (orgs.data ?? []).length > 0;
  const steps: Step[] = [
    {
      id: 'key',
      label: 'Add your Anthropic API key',
      done: hasKey,
      href: '/settings#api-keys',
      cta: 'Add key',
    },
    {
      id: 'org',
      label: 'Join or create an organization',
      done: hasOrg,
      href: '/orgs/new',
      cta: 'Create organization',
      note: 'Have an invite? Open the link you were sent.',
    },
    {
      id: 'session',
      label: 'Start your first session',
      done: false,
      note: 'Available in a later release.',
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <Card className="mb-6" aria-labelledby="onboarding-title">
      <CardHeader className="flex-row items-start justify-between">
        <div className="grid gap-1.5">
          <CardTitle id="onboarding-title" as="h2">
            Set up your workspace
          </CardTitle>
          <CardDescription>
            {doneCount} of {steps.length} done
          </CardDescription>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setDismissed(true)}
          aria-label="Hide getting started checklist"
        >
          <X aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-3">
          {steps.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3">
              {s.done ? (
                <CheckCircle2 className="size-5 text-success" aria-hidden="true" />
              ) : (
                <Circle className="size-5 text-muted-foreground" aria-hidden="true" />
              )}
              <span className={s.done ? 'text-muted-foreground line-through' : ''}>
                {s.label}
                <span className="sr-only">{s.done ? ' (done)' : ' (to do)'}</span>
              </span>
              {!s.done && s.href && s.cta ? (
                <Button size="sm" variant="outline" asChild>
                  <Link to={s.href}>{s.cta}</Link>
                </Button>
              ) : null}
              {!s.done && s.note ? (
                <span className="text-xs text-muted-foreground">{s.note}</span>
              ) : null}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
