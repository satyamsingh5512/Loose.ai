/** Org usage & cost analytics (spec §8.19, `GET /orgs/:orgId/usage`, Admin). */
import { API_PREFIX, usageSummaryDtoSchema } from '@loose/shared';
import { useQuery } from '@tanstack/react-query';
import { getData, qs } from '@/lib/api';
import { queryKeys } from '@/lib/queryKeys';

const enc = encodeURIComponent;

export function useUsage(orgId: string, range: { from: string; to: string }) {
  return useQuery({
    queryKey: queryKeys.orgs.usage(orgId, range.from, range.to),
    queryFn: () =>
      getData(
        `/orgs/${enc(orgId)}/usage${qs({ from: range.from, to: range.to })}`,
        usageSummaryDtoSchema,
      ),
  });
}

/** Direct download link for the CSV export (cookie-authenticated GET). */
export function usageCsvUrl(orgId: string, range: { from: string; to: string }): string {
  return `${API_PREFIX}/orgs/${enc(orgId)}/usage${qs({ format: 'csv', from: range.from, to: range.to })}`;
}
