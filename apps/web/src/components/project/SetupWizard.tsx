/**
 * Project setup wizard (spec §7.2): 9 steps. Steps 1–6 save their slice of the project
 * with a partial `PUT …/projects/:projectId` (validated client-side with the shared
 * schema first); step 7 turns organization extensions on or off for the project; 8 builds
 * the template with a live SSE log; 9 runs the optional smoke test.
 */
import {
  MAX_LOOSE_MD_LENGTH,
  MODELS,
  SMOKE_TEST_STEPS,
  updateProjectBodySchema,
  zodIssuesToFieldErrors,
  type ProjectDto,
  type SupportedService,
  type TemplateStatus,
  type UpdateProjectBody,
} from '@loose/shared';
import { CheckCircle2, Circle, Hammer, Plus, Trash2, Upload, XCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ErrorBanner } from '@/components/errors/ErrorBanner';
import { MutationError } from '@/components/errors/MutationError';
import { toastSuccess, useErrorHandler } from '@/components/errors/notify';
import { LoadingBlock, QueryError } from '@/components/errors/QueryError';
import { ProjectExtensionToggles } from '@/components/extensions/ProjectExtensionToggles';
import {
  envPatchFromRows,
  EnvEditor,
  mergeDotEnv,
  rowsFromEntries,
  validateEnvRows,
  type EnvRow,
} from '@/components/project/EnvEditor';
import { fromLines, LinesField, toLines } from '@/components/project/LinesField';
import {
  newPortRow,
  PortMapEditor,
  portMapFromRows,
  type PortRow,
} from '@/components/project/PortMapEditor';
import { TemplateStatusBadge } from '@/components/project/ProjectCard';
import { ServiceChecklist } from '@/components/project/ServiceChecklist';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Checkbox, Input, NativeSelect } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useProjectMemory, useUpdateProject, useUpdateProjectMemory } from '@/hooks/api/projects';
import {
  useBuildTemplate,
  useSmokeTest,
  useTemplateLogs,
  useTemplateStatus,
} from '@/hooks/api/templates';
import { ApiError } from '@/lib/errors';
import { cn, formatDateTime } from '@/lib/utils';

export const SETUP_STEPS = [
  'repository',
  'environment',
  'services',
  'startup',
  'context',
  'guardrails',
  'extensions',
  'build',
  'smoke',
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export function isSetupStep(v: string | null): v is SetupStep {
  return v !== null && (SETUP_STEPS as readonly string[]).includes(v);
}

interface StepProps {
  orgId: string;
  project: ProjectDto;
  onNext: () => void;
  onBack: (() => void) | undefined;
  goTo: (s: SetupStep) => void;
}

// ---- shared step chrome -----------------------------------------------------------------

function StepCard({
  step,
  description,
  children,
  footer,
  onSubmit,
}: {
  step: SetupStep;
  description?: ReactNode;
  children: ReactNode;
  footer: ReactNode;
  onSubmit?: (e: FormEvent) => void;
}) {
  const { t } = useTranslation();
  const titleId = `setup-${step}-title`;
  const body = (
    <>
      <CardHeader>
        <CardTitle id={titleId} as="h2">
          {t(`setup.steps.${step}`)}
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="grid gap-4">{children}</CardContent>
      <CardFooter className="flex flex-wrap justify-between gap-2">{footer}</CardFooter>
    </>
  );
  return (
    <Card aria-labelledby={titleId} data-testid={`setup-step-${step}`}>
      {onSubmit ? (
        <form onSubmit={onSubmit} noValidate aria-labelledby={titleId}>
          {body}
        </form>
      ) : (
        body
      )}
    </Card>
  );
}

function StepFooter({
  onBack,
  saving,
  submitLabel,
  extra,
}: {
  onBack: (() => void) | undefined;
  saving?: boolean;
  submitLabel?: string;
  extra?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div>
        {onBack ? (
          <Button type="button" variant="outline" onClick={onBack}>
            {t('common.back')}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {extra}
        <Button type="submit" loading={saving}>
          {submitLabel ?? t('common.saveContinue')}
        </Button>
      </div>
    </>
  );
}

/** Validate a partial project update with the shared schema, then PUT it. */
function useStepSave(orgId: string, project: ProjectDto, onNext: () => void) {
  const update = useUpdateProject(orgId, project.id);
  const handleError = useErrorHandler();
  const { t } = useTranslation();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const serverFields = update.error ? ApiError.from(update.error).fields : undefined;

  const errorFor = (path: string): string | undefined => {
    for (const src of [errors, serverFields ?? {}]) {
      if (src[path]?.[0]) return src[path][0];
      const k = Object.keys(src).find((key) => key.startsWith(`${path}.`));
      if (k) return src[k]?.[0];
    }
    return undefined;
  };

  const save = (body: Partial<UpdateProjectBody>) => {
    if (Object.keys(body).length === 0) {
      onNext();
      return;
    }
    const parsed = updateProjectBodySchema.safeParse(body);
    if (!parsed.success) {
      setErrors(zodIssuesToFieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    update.mutate(parsed.data, {
      onSuccess: () => {
        toastSuccess(t('setup.saved'));
        onNext();
      },
      onError: (err) => handleError(err),
    });
  };

  const hasErrors = Object.keys(errors).length > 0;
  return { save, errorFor, update, hasErrors };
}

function FormProblems({ show, error }: { show: boolean; error: unknown }) {
  const { t } = useTranslation();
  return (
    <>
      <MutationError error={error} />
      {show ? (
        <p className="text-sm text-destructive" role="alert">
          {t('setup.fixErrors')}
        </p>
      ) : null}
    </>
  );
}

// ---- 1. repository ----------------------------------------------------------------------

function RepositoryStep({ orgId, project, onNext, onBack }: StepProps) {
  const { t } = useTranslation();
  const { save, errorFor, update, hasErrors } = useStepSave(orgId, project, onNext);
  const [name, setName] = useState(project.name);
  const [branch, setBranch] = useState(project.defaultBranch);
  return (
    <StepCard
      step="repository"
      onSubmit={(e) => {
        e.preventDefault();
        const body: Partial<UpdateProjectBody> = {};
        if (name !== project.name) body.name = name;
        if (branch !== project.defaultBranch) body.defaultBranch = branch;
        save(body);
      }}
      footer={<StepFooter onBack={onBack} saving={update.isPending} />}
    >
      <p className="text-sm">
        <span className="text-muted-foreground">{t('setup.repository.repo')}: </span>
        <a
          href={project.githubRepoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium underline-offset-4 hover:underline"
        >
          {project.githubRepoFullName}
        </a>
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="setup-name" label={t('setup.repository.name')} error={errorFor('name')} required>
          {(aria) => <Input {...aria} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field
          id="setup-branch"
          label={t('setup.repository.branch')}
          error={errorFor('defaultBranch')}
          required
        >
          {(aria) => <Input {...aria} value={branch} onChange={(e) => setBranch(e.target.value)} />}
        </Field>
      </div>
      <FormProblems show={hasErrors} error={update.error} />
    </StepCard>
  );
}

// ---- 2. environment ------------------------------------------------------------------------

/** `Blob.text()` with a FileReader fallback (older browsers / jsdom). */
function readFileText(file: Blob): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsText(file);
  });
}

function EnvironmentStep({ orgId, project, onNext, onBack }: StepProps) {
  const { t } = useTranslation();
  const { save, errorFor, update, hasErrors } = useStepSave(orgId, project, onNext);
  const [rows, setRows] = useState<EnvRow[]>(() => rowsFromEntries(project.envVarNames));
  const [envError, setEnvError] = useState<string | undefined>();
  const fileRef = useRef<HTMLInputElement>(null);
  const fileId = useId();
  return (
    <StepCard
      step="environment"
      description={t('setup.environment.description')}
      onSubmit={(e) => {
        e.preventDefault();
        const problem = validateEnvRows(rows);
        setEnvError(problem ?? undefined);
        if (problem) return;
        save(envPatchFromRows(rows, project.envVarNames));
      }}
      footer={<StepFooter onBack={onBack} saving={update.isPending} />}
    >
      <div>
        <input
          ref={fileRef}
          id={fileId}
          type="file"
          accept=".env,text/plain"
          className="sr-only"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const text = await readFileText(file);
            setRows((prev) => mergeDotEnv(prev, text));
          }}
        />
        <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
          <Upload aria-hidden="true" />
          {t('setup.environment.upload')}
        </Button>
      </div>
      <EnvEditor
        rows={rows}
        onChange={setRows}
        error={envError ?? errorFor('envVars') ?? errorFor('secretEnvVars')}
      />
      <FormProblems show={hasErrors} error={update.error} />
    </StepCard>
  );
}

// ---- 3. services ------------------------------------------------------------------------------

function ServicesStep({ orgId, project, onNext, onBack }: StepProps) {
  const { t } = useTranslation();
  const { save, update, hasErrors } = useStepSave(orgId, project, onNext);
  const [services, setServices] = useState<SupportedService[]>(project.requiredServices);
  return (
    <StepCard
      step="services"
      description={t('setup.services.description')}
      onSubmit={(e) => {
        e.preventDefault();
        const same =
          services.length === project.requiredServices.length &&
          services.every((s) => project.requiredServices.includes(s));
        save(same ? {} : { requiredServices: services });
      }}
      footer={<StepFooter onBack={onBack} saving={update.isPending} />}
    >
      <ServiceChecklist value={services} onChange={setServices} />
      <FormProblems show={hasErrors} error={update.error} />
    </StepCard>
  );
}

// ---- 4. startup ---------------------------------------------------------------------------------

function StartupStep({ orgId, project, onNext, onBack }: StepProps) {
  const { t } = useTranslation();
  const { save, errorFor, update, hasErrors } = useStepSave(orgId, project, onNext);
  const [startup, setStartup] = useState(fromLines(project.startupCommands));
  const [ports, setPorts] = useState<PortRow[]>(() =>
    project.portMap.map((p) =>
      newPortRow({ name: p.name, port: String(p.port), public: p.public, envVar: p.envVar ?? '' }),
    ),
  );
  const [hcEnabled, setHcEnabled] = useState(project.healthCheck !== null);
  const [hcPath, setHcPath] = useState(project.healthCheck?.path ?? '/');
  const [hcPort, setHcPort] = useState(String(project.healthCheck?.port ?? ''));
  const [hcTimeout, setHcTimeout] = useState(String(project.healthCheck?.timeoutSec ?? 60));
  return (
    <StepCard
      step="startup"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          startupCommands: toLines(startup),
          portMap: portMapFromRows(ports),
          healthCheck: hcEnabled
            ? { path: hcPath.trim(), port: Number(hcPort), timeoutSec: Number(hcTimeout) }
            : null,
        });
      }}
      footer={<StepFooter onBack={onBack} saving={update.isPending} />}
    >
      <LinesField
        id="setup-startup"
        label={t('setup.startup.commands')}
        description={t('setup.startup.commandsHelp')}
        value={startup}
        onChange={setStartup}
        error={errorFor('startupCommands')}
        placeholder={'npm ci\nnpm run db:migrate\nnpm run dev'}
      />
      <PortMapEditor rows={ports} onChange={setPorts} errorFor={errorFor} />
      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-medium">{t('setup.startup.healthCheck')}</legend>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={hcEnabled} onChange={(e) => setHcEnabled(e.target.checked)} />
          {t('setup.startup.healthEnabled')}
        </label>
        {hcEnabled ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              id="setup-hc-path"
              label={t('setup.startup.path')}
              error={errorFor('healthCheck.path')}
            >
              {(aria) => (
                <Input {...aria} value={hcPath} onChange={(e) => setHcPath(e.target.value)} />
              )}
            </Field>
            <Field
              id="setup-hc-port"
              label={t('setup.startup.port')}
              error={errorFor('healthCheck.port')}
            >
              {(aria) => (
                <Input
                  {...aria}
                  type="number"
                  inputMode="numeric"
                  value={hcPort}
                  onChange={(e) => setHcPort(e.target.value)}
                />
              )}
            </Field>
            <Field
              id="setup-hc-timeout"
              label={t('setup.startup.timeout')}
              error={errorFor('healthCheck.timeoutSec')}
            >
              {(aria) => (
                <Input
                  {...aria}
                  type="number"
                  inputMode="numeric"
                  value={hcTimeout}
                  onChange={(e) => setHcTimeout(e.target.value)}
                />
              )}
            </Field>
          </div>
        ) : null}
      </fieldset>
      <FormProblems show={hasErrors} error={update.error} />
    </StepCard>
  );
}

// ---- 5. agent context ----------------------------------------------------------------------------

interface LabelRow {
  key: string;
  glob: string;
  label: string;
}
let labelSeq = 0;
const labelRow = (glob = '', label = ''): LabelRow => ({ key: `label-${++labelSeq}`, glob, label });

export function labelsFromRows(rows: readonly LabelRow[]): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const r of rows) {
    const g = r.glob.trim();
    const l = r.label.trim();
    if (!g && !l) continue;
    if (!g || !l) return null;
    out[g] = l;
  }
  return out;
}

function ContextStep({ orgId, project, onNext, onBack }: StepProps) {
  const memory = useProjectMemory(orgId, project.id);
  if (memory.isPending) return <LoadingBlock rows={3} />;
  if (memory.isError)
    return <QueryError error={memory.error} onRetry={() => void memory.refetch()} />;
  return (
    <ContextForm
      orgId={orgId}
      project={project}
      onNext={onNext}
      onBack={onBack}
      looseMd={memory.data.looseMd ?? ''}
      labels={memory.data.componentLabels}
    />
  );
}

function ContextForm({
  orgId,
  project,
  onNext,
  onBack,
  looseMd: initialMd,
  labels: initialLabels,
}: Omit<StepProps, 'goTo'> & { looseMd: string; labels: Record<string, string> }) {
  const { t } = useTranslation();
  const memoryUpdate = useUpdateProjectMemory(orgId, project.id);
  const handleError = useErrorHandler();
  const [labelError, setLabelError] = useState<string | undefined>();
  const [md, setMd] = useState(initialMd);
  const [rows, setRows] = useState<LabelRow[]>(() =>
    Object.entries(initialLabels).map(([g, l]) => labelRow(g, l)),
  );
  const [instructions, setInstructions] = useState(project.contextInstructions);
  const [model, setModel] = useState(project.defaultModel ?? '');
  // Memory saves first, then the project fields (which advance to the next step).
  const { save, errorFor, update, hasErrors } = useStepSave(orgId, project, onNext);
  const tooLong = md.length > MAX_LOOSE_MD_LENGTH;

  const saveProject = () => {
    const body: Partial<UpdateProjectBody> = {};
    if (instructions !== project.contextInstructions) body.contextInstructions = instructions;
    const nextModel = model.trim() ? model.trim() : null;
    if (nextModel !== project.defaultModel) body.defaultModel = nextModel;
    save(body);
  };

  return (
    <StepCard
      step="context"
      onSubmit={(e) => {
        e.preventDefault();
        const labels = labelsFromRows(rows);
        setLabelError(labels ? undefined : t('setup.context.labelErrors'));
        if (!labels || tooLong) return;
        const mdChanged = md !== initialMd;
        const labelsChanged = JSON.stringify(labels) !== JSON.stringify(initialLabels);
        if (!mdChanged && !labelsChanged) {
          saveProject();
          return;
        }
        memoryUpdate.mutate(
          {
            ...(mdChanged ? { looseMd: md.trim() ? md : null } : {}),
            ...(labelsChanged ? { componentLabels: labels } : {}),
          },
          { onSuccess: saveProject, onError: (err) => handleError(err) },
        );
      }}
      footer={<StepFooter onBack={onBack} saving={update.isPending || memoryUpdate.isPending} />}
    >
      <Field
        id="setup-instructions"
        label={t('setup.context.instructions')}
        description={t('setup.context.instructionsHelp')}
        error={errorFor('contextInstructions')}
      >
        {(aria) => (
          <Textarea
            {...aria}
            rows={5}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        )}
      </Field>
      <Field id="setup-model" label={t('setup.context.model')} error={errorFor('defaultModel')}>
        {(aria) => (
          <NativeSelect {...aria} value={model} onChange={(e) => setModel(e.target.value)}>
            <option value="">{t('setup.context.orgDefault')}</option>
            {model && !MODELS.some((m) => m.id === model) ? (
              <option value={model}>{model}</option>
            ) : null}
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.displayName}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field
        id="setup-loose-md"
        label={t('setup.context.looseMd')}
        description={t('setup.context.looseMdHelp', {
          count: md.length.toLocaleString(),
          max: MAX_LOOSE_MD_LENGTH.toLocaleString(),
        })}
        error={tooLong ? 'LOOSE.md is too long.' : undefined}
      >
        {(aria) => (
          <Textarea
            {...aria}
            rows={10}
            className="font-mono text-xs"
            value={md}
            onChange={(e) => setMd(e.target.value)}
          />
        )}
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t('setup.context.labels')}</legend>
        <p className="text-xs text-muted-foreground">{t('setup.context.labelsHelp')}</p>
        <ul className="grid gap-2" aria-label={t('setup.context.labels')}>
          {rows.map((r, i) => (
            <li key={r.key} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <Field
                id={`label-glob-${r.key}`}
                label={t('setup.context.glob')}
                className={i > 0 ? '[&>label]:sr-only' : undefined}
              >
                {(aria) => (
                  <Input
                    {...aria}
                    className="font-mono text-xs"
                    value={r.glob}
                    placeholder="src/components/Header/**"
                    onChange={(e) =>
                      setRows(
                        rows.map((x) => (x.key === r.key ? { ...x, glob: e.target.value } : x)),
                      )
                    }
                  />
                )}
              </Field>
              <Field
                id={`label-name-${r.key}`}
                label={t('setup.context.label')}
                className={i > 0 ? '[&>label]:sr-only' : undefined}
              >
                {(aria) => (
                  <Input
                    {...aria}
                    value={r.label}
                    placeholder="the header"
                    onChange={(e) =>
                      setRows(
                        rows.map((x) => (x.key === r.key ? { ...x, label: e.target.value } : x)),
                      )
                    }
                  />
                )}
              </Field>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t('setup.context.removeLabel', { glob: r.glob || i + 1 })}
                onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRows([...rows, labelRow()])}
          >
            <Plus aria-hidden="true" />
            {t('setup.context.addLabel')}
          </Button>
        </div>
        {labelError ? (
          <p className="text-xs font-medium text-destructive" role="alert">
            {labelError}
          </p>
        ) : null}
      </fieldset>
      <MutationError error={memoryUpdate.error} />
      <FormProblems show={hasErrors} error={update.error} />
    </StepCard>
  );
}

// ---- 6. guardrails ------------------------------------------------------------------------------

function GuardrailsStep({ orgId, project, onNext, onBack }: StepProps) {
  const { t } = useTranslation();
  const { save, errorFor, update, hasErrors } = useStepSave(orgId, project, onNext);
  const [allowed, setAllowed] = useState(fromLines(project.allowedFilePatterns));
  const [denied, setDenied] = useState(fromLines(project.deniedFilePatterns));
  const [cmdAllow, setCmdAllow] = useState(fromLines(project.commandPolicy.allow));
  const [cmdDeny, setCmdDeny] = useState(fromLines(project.commandPolicy.deny));
  const [gates, setGates] = useState(project.approvalGates);
  const [network, setNetwork] = useState(fromLines(project.networkAllowlist));
  const [duration, setDuration] = useState(String(project.maxSessionDurationMin));
  const [budget, setBudget] = useState(String(project.maxBudgetUsd));
  return (
    <StepCard
      step="guardrails"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          allowedFilePatterns: toLines(allowed),
          deniedFilePatterns: toLines(denied),
          commandPolicy: { allow: toLines(cmdAllow), deny: toLines(cmdDeny) },
          approvalGates: gates,
          networkAllowlist: toLines(network),
          maxSessionDurationMin: Number(duration),
          maxBudgetUsd: Number(budget),
        });
      }}
      footer={<StepFooter onBack={onBack} saving={update.isPending} />}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <LinesField
          id="setup-allowed"
          label={t('setup.guardrails.allowed')}
          description={t('setup.guardrails.allowedHelp')}
          value={allowed}
          onChange={setAllowed}
          error={errorFor('allowedFilePatterns')}
          placeholder="src/**"
        />
        <LinesField
          id="setup-denied"
          label={t('setup.guardrails.denied')}
          value={denied}
          onChange={setDenied}
          error={errorFor('deniedFilePatterns')}
          placeholder={'.github/**\ninfra/**'}
        />
        <LinesField
          id="setup-cmd-allow"
          label={t('setup.guardrails.cmdAllow')}
          value={cmdAllow}
          onChange={setCmdAllow}
          error={errorFor('commandPolicy.allow')}
          placeholder="npm test"
        />
        <LinesField
          id="setup-cmd-deny"
          label={t('setup.guardrails.cmdDeny')}
          value={cmdDeny}
          onChange={setCmdDeny}
          error={errorFor('commandPolicy.deny')}
          placeholder="rm -rf"
        />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t('setup.guardrails.gates')}</legend>
        {(['dependencies', 'migrations', 'deletes'] as const).map((k) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={gates[k]}
              onChange={(e) => setGates({ ...gates, [k]: e.target.checked })}
            />
            {t(`setup.guardrails.gate.${k}`)}
          </label>
        ))}
      </fieldset>
      <LinesField
        id="setup-network"
        label={t('setup.guardrails.network')}
        description={t('setup.guardrails.networkHelp')}
        value={network}
        onChange={setNetwork}
        error={errorFor('networkAllowlist')}
        placeholder="api.stripe.com"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="setup-duration"
          label={t('setup.guardrails.duration')}
          error={errorFor('maxSessionDurationMin')}
        >
          {(aria) => (
            <Input
              {...aria}
              type="number"
              inputMode="numeric"
              min={5}
              max={480}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
            />
          )}
        </Field>
        <Field
          id="setup-budget"
          label={t('setup.guardrails.budget')}
          error={errorFor('maxBudgetUsd')}
        >
          {(aria) => (
            <Input
              {...aria}
              type="number"
              inputMode="decimal"
              step="0.5"
              min={0}
              max={1000}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          )}
        </Field>
      </div>
      <FormProblems show={hasErrors} error={update.error} />
    </StepCard>
  );
}

// ---- 7. extensions --------------------------------------------------------------------------------

function ExtensionsStep({ orgId, project, onNext, onBack }: StepProps) {
  const { t } = useTranslation();
  return (
    <StepCard
      step="extensions"
      description="Organization skills and tools are on by default. Turn off anything this project should not use."
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
      footer={<StepFooter onBack={onBack} submitLabel={t('common.next')} />}
    >
      <ProjectExtensionToggles orgId={orgId} projectId={project.id} />
    </StepCard>
  );
}

// ---- 8. build -------------------------------------------------------------------------------------

export function BuildLog({
  lines,
  state,
  onReconnect,
}: {
  lines: { ts: string; stream: string; line: string }[];
  state: string;
  onReconnect: () => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">{t('setup.build.log')}</h3>
        {state === 'error' ? (
          <span className="flex items-center gap-2 text-xs text-destructive">
            {t('setup.build.logDisconnected')}
            <Button size="sm" variant="link" className="h-auto p-0 text-xs" onClick={onReconnect}>
              {t('common.reconnect')}
            </Button>
          </span>
        ) : null}
      </div>
      <pre
        ref={ref}
        role="log"
        aria-label={t('setup.build.log')}
        className="max-h-80 min-h-32 overflow-auto rounded-md bg-black p-3 font-mono text-xs leading-5 text-zinc-100"
        data-testid="build-log"
      >
        {lines.length === 0 ? (
          <span className="text-zinc-400">{t('setup.build.logEmpty')}</span>
        ) : (
          lines.map((l, i) => (
            <div
              key={i}
              className={cn(
                l.stream === 'stderr' && 'text-red-300',
                l.stream === 'system' && 'text-sky-300',
              )}
            >
              {l.line}
            </div>
          ))
        )}
      </pre>
    </div>
  );
}

function BuildStep({ orgId, project, onNext, onBack, goTo }: StepProps) {
  const { t } = useTranslation();
  const status = useTemplateStatus(orgId, project.id);
  const build = useBuildTemplate(orgId, project.id);
  const handleError = useErrorHandler();
  const [follow, setFollow] = useState(false);
  const current: TemplateStatus = status.data?.status ?? project.templateStatus;
  useEffect(() => {
    if (current === 'BUILDING') setFollow(true);
  }, [current]);
  const logs = useTemplateLogs(orgId, project.id, { enabled: follow });
  const d = status.data;

  return (
    <StepCard
      step="build"
      description={t('setup.build.description')}
      onSubmit={(e) => {
        e.preventDefault();
        onNext();
      }}
      footer={
        <StepFooter
          onBack={onBack}
          submitLabel={t('common.next')}
          extra={
            <Button
              type="button"
              variant={current === 'READY' ? 'outline' : 'default'}
              loading={build.isPending}
              disabled={current === 'BUILDING'}
              onClick={() =>
                build.mutate(undefined, {
                  onSuccess: () => {
                    setFollow(true);
                    logs.reconnect();
                  },
                  onError: (err) => {
                    if (ApiError.from(err).code === 'LSE-TPL-007') setFollow(true);
                    else handleError(err);
                  },
                })
              }
            >
              <Hammer aria-hidden="true" />
              {current === 'PENDING' ? t('setup.build.start') : t('setup.build.rebuild')}
            </Button>
          }
        />
      }
    >
      {status.isError ? (
        <QueryError error={status.error} onRetry={() => void status.refetch()} />
      ) : null}
      <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="template-status">
        <span className="text-muted-foreground">{t('setup.build.status')}:</span>
        <TemplateStatusBadge status={current} />
        {d ? (
          <span className="text-muted-foreground">
            {t('setup.build.version', { version: d.version })}
          </span>
        ) : null}
        {d?.buildStartedAt ? (
          <span className="text-xs text-muted-foreground">
            {t('setup.build.startedAt', { when: formatDateTime(d.buildStartedAt) })}
          </span>
        ) : null}
        {d?.buildFinishedAt ? (
          <span className="text-xs text-muted-foreground">
            {t('setup.build.finishedAt', { when: formatDateTime(d.buildFinishedAt) })}
          </span>
        ) : null}
      </div>
      {current === 'BUILDING' && d?.templateId ? (
        <p className="text-xs text-muted-foreground">{t('setup.build.previousActive')}</p>
      ) : null}
      {build.error && ApiError.from(build.error).code !== 'LSE-TPL-007' ? (
        <MutationError error={build.error} />
      ) : null}
      {current === 'FAILED' ? (
        <div className="grid gap-2" data-testid="template-error">
          <ErrorBanner
            error={ApiError.fromCode(
              d?.error?.code ?? 'LSE-TPL-002',
              d?.error?.message ? { userMessage: d.error.message } : {},
            )}
          />
          {d?.error?.logTail.length ? (
            <pre className="max-h-48 overflow-auto rounded-md bg-muted p-2 font-mono text-xs">
              {d.error.logTail.join('\n')}
            </pre>
          ) : null}
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => goTo('environment')}>
              {t('setup.build.editRebuild')}
            </Button>
          </div>
        </div>
      ) : null}
      {follow || logs.lines.length > 0 ? (
        <BuildLog lines={logs.lines} state={logs.state} onReconnect={logs.reconnect} />
      ) : null}
    </StepCard>
  );
}

// ---- 9. smoke test -----------------------------------------------------------------------------------

function SmokeStep({ orgId, project, onBack }: StepProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const status = useTemplateStatus(orgId, project.id);
  const smoke = useSmokeTest(orgId, project.id);
  const handleError = useErrorHandler();
  const ready = (status.data?.status ?? project.templateStatus) === 'READY';
  const result = smoke.data;
  const last = status.data?.smokeTest;
  const shownStatus = smoke.isPending ? 'RUNNING' : (result?.status ?? last?.status ?? null);
  const failedStep = result?.failedStep ?? last?.failedStep ?? null;

  return (
    <StepCard
      step="smoke"
      description={t('setup.smoke.description')}
      onSubmit={(e) => {
        e.preventDefault();
        navigate(`/orgs/${encodeURIComponent(orgId)}`);
      }}
      footer={
        <StepFooter
          onBack={onBack}
          submitLabel={t('setup.smoke.done')}
          extra={
            <Button
              type="button"
              variant="outline"
              disabled={!ready}
              loading={smoke.isPending}
              onClick={() => smoke.mutate(undefined, { onError: (err) => handleError(err) })}
            >
              {t('setup.smoke.run')}
            </Button>
          }
        />
      }
    >
      {!ready ? <p className="text-sm text-muted-foreground">{t('setup.smoke.notReady')}</p> : null}
      {shownStatus ? (
        <div className="grid gap-2" data-testid="smoke-result" data-status={shownStatus}>
          <p className="flex items-center gap-2 text-sm font-medium" role="status">
            {shownStatus === 'PASSED' ? (
              <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
            ) : shownStatus === 'FAILED' ? (
              <XCircle className="size-4 text-destructive" aria-hidden="true" />
            ) : (
              <Circle className="size-4 motion-safe:animate-pulse" aria-hidden="true" />
            )}
            {shownStatus === 'PASSED'
              ? t('setup.smoke.passed')
              : shownStatus === 'FAILED'
                ? t('setup.smoke.failed')
                : t('setup.smoke.running')}
          </p>
          <ol className="grid gap-1 text-sm">
            {SMOKE_TEST_STEPS.map((s) => {
              const failedIdx = failedStep
                ? SMOKE_TEST_STEPS.indexOf(failedStep as (typeof SMOKE_TEST_STEPS)[number])
                : -1;
              const idx = SMOKE_TEST_STEPS.indexOf(s);
              const state =
                shownStatus === 'PASSED' || (failedIdx >= 0 && idx < failedIdx)
                  ? 'ok'
                  : failedIdx === idx
                    ? 'failed'
                    : 'todo';
              return (
                <li key={s} className="flex items-center gap-2" data-state={state}>
                  {state === 'ok' ? (
                    <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                  ) : state === 'failed' ? (
                    <XCircle className="size-4 text-destructive" aria-hidden="true" />
                  ) : (
                    <Circle className="size-4 text-muted-foreground" aria-hidden="true" />
                  )}
                  {t(`setup.smoke.stepNames.${s}`)}
                </li>
              );
            })}
          </ol>
          {failedStep ? (
            <Badge variant="destructive" className="w-fit">
              {t('setup.smoke.failedStep', {
                step: (SMOKE_TEST_STEPS as readonly string[]).includes(failedStep)
                  ? t(`setup.smoke.stepNames.${failedStep}`)
                  : failedStep,
              })}
            </Badge>
          ) : null}
          {result?.message ? (
            <p className="text-sm text-muted-foreground">{result.message}</p>
          ) : null}
          {result?.logTail.length ? (
            <pre className="max-h-48 overflow-auto rounded-md bg-muted p-2 font-mono text-xs">
              {result.logTail.join('\n')}
            </pre>
          ) : null}
        </div>
      ) : null}
      {smoke.error ? <MutationError error={smoke.error} /> : null}
    </StepCard>
  );
}

// ---- wizard --------------------------------------------------------------------------------------------

const STEP_COMPONENTS: Record<SetupStep, (p: StepProps) => ReactNode> = {
  repository: RepositoryStep,
  environment: EnvironmentStep,
  services: ServicesStep,
  startup: StartupStep,
  context: ContextStep,
  guardrails: GuardrailsStep,
  extensions: ExtensionsStep,
  build: BuildStep,
  smoke: SmokeStep,
};

export function SetupWizard({
  orgId,
  project,
  step,
  onStepChange,
}: {
  orgId: string;
  project: ProjectDto;
  step: SetupStep;
  onStepChange: (s: SetupStep) => void;
}) {
  const { t } = useTranslation();
  const idx = SETUP_STEPS.indexOf(step);
  const Step = STEP_COMPONENTS[step];
  const headingRef = useRef<HTMLParagraphElement>(null);

  // Move focus to the new step's position text for screen-reader users.
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <nav aria-label={t('setup.stepsNav')}>
        <ol className="grid gap-1">
          {SETUP_STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => onStepChange(s)}
                aria-current={s === step ? 'step' : undefined}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
                  s === step ? 'bg-accent font-medium' : 'text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full border text-xs',
                    i < idx && 'border-primary bg-primary text-primary-foreground',
                  )}
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                {t(`setup.steps.${s}`)}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <div className="grid gap-3">
        <p ref={headingRef} tabIndex={-1} className="text-sm text-muted-foreground outline-none">
          {t('setup.stepOf', { n: idx + 1, total: SETUP_STEPS.length })}
        </p>
        <Step
          key={`${step}:${project.id}`}
          orgId={orgId}
          project={project}
          goTo={onStepChange}
          onNext={() => {
            const next = SETUP_STEPS[idx + 1];
            if (next) onStepChange(next);
          }}
          onBack={idx > 0 ? () => onStepChange(SETUP_STEPS[idx - 1] ?? 'repository') : undefined}
        />
      </div>
    </div>
  );
}
