import {
  FEATURE_FLAG_DEFINITIONS,
  featureFlagsDtoSchema,
  type FeatureFlag,
  type FeatureFlagsDto,
} from '@loose/shared';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { getData } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

/**
 * Feature flags (spec §19). Without `orgId` the env-level flags are read (public endpoint, also
 * usable on the sign-in page); with it, the flags effective for that org.
 *
 * The UI only *hides or labels* things: the server answers 503 `LSE-SYS-007` for a flag that is
 * off, so a stale or failed flag read never grants anything. While the flags load (or if the read
 * fails) a flag falls back to its catalog default.
 */
export function useFeatureFlags(orgId?: string) {
  const query = useQuery<FeatureFlagsDto>({
    queryKey: queryKeys.featureFlags(orgId),
    queryFn: () =>
      getData(
        orgId ? `/orgs/${encodeURIComponent(orgId)}/feature-flags` : '/feature-flags',
        featureFlagsDtoSchema,
        { skipAuthRedirect: true, skipMfaRedirect: true },
      ),
    staleTime: 60_000,
    retry: 1,
  });
  const flags = query.data?.flags;
  const isEnabled = useCallback(
    (flag: FeatureFlag): boolean => flags?.[flag] ?? FEATURE_FLAG_DEFINITIONS[flag].default,
    [flags],
  );
  /** Mock-agent server (no Anthropic calls): no API key is required anywhere. */
  const runnerMock = query.data?.runnerMock ?? false;
  return { ...query, isEnabled, isReady: Boolean(flags), runnerMock };
}
