import {
  logoutResponseSchema,
  userDtoSchema,
  type DevLoginBody,
  type PasswordLoginBody,
  type PasswordRegisterBody,
  type UpdateMeBody,
  type UserDto,
} from '@loose/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getData, postData, putData } from '@/lib/api';
import { isUnauthenticated } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';

/**
 * Current user, or `null` when signed out. `/auth/me` is called with
 * `skipAuthRedirect` because public pages use it to decide what to show; route
 * guards turn `null` into a redirect.
 */
export function useMeQuery() {
  return useQuery<UserDto | null>({
    queryKey: queryKeys.me,
    queryFn: async () => {
      try {
        return await getData('/auth/me', userDtoSchema, { skipAuthRedirect: true });
      } catch (err) {
        if (isUnauthenticated(err)) return null;
        throw err;
      }
    },
    staleTime: 5 * 60_000,
  });
}

/** DEV ONLY: POST /auth/dev-login (server mounts it only outside production). */
export function useDevLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DevLoginBody) =>
      postData('/auth/dev-login', body, userDtoSchema, { skipAuthRedirect: true }),
    onSuccess: (user) => {
      qc.setQueryData(queryKeys.me, user);
    },
  });
}

/** POST /auth/login — email/username + password. */
export function usePasswordLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PasswordLoginBody) =>
      postData('/auth/login', body, userDtoSchema, { skipAuthRedirect: true }),
    onSuccess: (user) => {
      qc.setQueryData(queryKeys.me, user);
    },
  });
}

/** POST /auth/register — create an account with email/username + password. */
export function usePasswordRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PasswordRegisterBody) =>
      postData('/auth/register', body, userDtoSchema, { skipAuthRedirect: true }),
    onSuccess: (user) => {
      qc.setQueryData(queryKeys.me, user);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opts: { everywhere?: boolean } = {}) =>
      postData(opts.everywhere ? '/auth/logout-all' : '/auth/logout', {}, logoutResponseSchema, {
        skipAuthRedirect: true,
      }),
    onSettled: () => {
      // Whatever the server said, forget everything we know locally.
      qc.clear();
      qc.setQueryData(queryKeys.me, null);
    },
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMeBody) => putData('/users/me', body, userDtoSchema),
    onSuccess: (user) => {
      qc.setQueryData(queryKeys.me, user);
    },
  });
}
