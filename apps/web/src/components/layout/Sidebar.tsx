import { isAdminRole, type Role } from '@loose/shared';
import {
  Building2,
  ChevronsUpDown,
  History,
  LayoutDashboard,
  Plus,
  Puzzle,
  ScrollText,
  Settings,
  ShieldCheck,
  ShieldHalf,
  Database,
  UserCog,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useOrgQuery, useOrgs } from '@/hooks/api/orgs';
import i18n from '@/i18n';
import { cn } from '@/lib/utils';
import { useUiStore } from '@/stores/uiStore';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Minimum: 'admin' = OWNER/ADMIN; 'member' = any org member. */
  access: 'member' | 'admin';
  end?: boolean;
}

export function orgNavItems(orgId: string): NavItem[] {
  const base = `/orgs/${encodeURIComponent(orgId)}`;
  const t = (key: string) => i18n.t(key);
  return [
    {
      to: base,
      label: t('shell.nav.dashboard'),
      icon: LayoutDashboard,
      access: 'member',
      end: true,
    },
    { to: `${base}/sessions`, label: t('shell.nav.sessions'), icon: History, access: 'member' },
    { to: `${base}/extensions`, label: t('shell.nav.extensions'), icon: Puzzle, access: 'member' },
    { to: `${base}/usage`, label: t('shell.nav.usage'), icon: Wallet, access: 'admin' },
    { to: `${base}/audit`, label: t('shell.nav.audit'), icon: ScrollText, access: 'admin' },
    {
      to: `${base}/policy-packs`,
      label: t('shell.nav.policyPacks'),
      icon: ShieldHalf,
      access: 'admin',
    },
    {
      to: `${base}/settings/security`,
      label: t('shell.nav.security'),
      icon: ShieldCheck,
      access: 'admin',
    },
    { to: `${base}/settings/data`, label: t('shell.nav.data'), icon: Database, access: 'admin' },
    {
      to: `${base}/settings`,
      label: t('shell.nav.settings'),
      icon: Settings,
      access: 'admin',
      end: true,
    },
  ];
}

/** Nav filtered by role — admin-only pages are hidden from MEMBER/VIEWER. */
export function visibleNavItems(orgId: string, role: Role | null | undefined): NavItem[] {
  return orgNavItems(orgId).filter((i) => i.access === 'member' || isAdminRole(role));
}

function navClass({ isActive }: { isActive: boolean }) {
  return cn(
    'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent hover:text-accent-foreground [&_svg]:size-4',
    isActive ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground',
  );
}

export function OrgSwitcher({ orgId }: { orgId: string | null }) {
  const { t } = useTranslation();
  const orgs = useOrgs();
  const navigate = useNavigate();
  const current = orgs.data?.find((o) => o.id === orgId);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          className="w-full justify-between"
          aria-label={t('shell.switchOrg')}
        >
          <span className="flex min-w-0 items-center gap-2">
            <Building2 aria-hidden="true" />
            <span className="truncate">{current?.name ?? t('shell.selectOrg')}</span>
          </span>
          <ChevronsUpDown className="opacity-60" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>{t('shell.orgsHeading')}</DropdownMenuLabel>
        {(orgs.data ?? []).map((o) => (
          <DropdownMenuItem
            key={o.id}
            onSelect={() => navigate(`/orgs/${encodeURIComponent(o.id)}`)}
          >
            <span className="truncate">{o.name}</span>
            <span className="ml-auto text-xs text-muted-foreground">{o.role.toLowerCase()}</span>
          </DropdownMenuItem>
        ))}
        {orgs.data?.length === 0 ? (
          <DropdownMenuItem disabled>{t('shell.noOrgs')}</DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/orgs')}>{t('shell.allOrgs')}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/orgs/new')}>
          <Plus aria-hidden="true" />
          {t('shell.createOrg')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Sidebar({ orgId }: { orgId: string | null }) {
  const { t } = useTranslation();
  const org = useOrgQuery(orgId ?? undefined);
  const setMobileNavOpen = useUiStore((s) => s.setMobileNavOpen);
  const items = orgId && org.data ? visibleNavItems(orgId, org.data.role) : [];
  const close = () => setMobileNavOpen(false);
  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <Link to="/" className="flex items-center gap-2 px-2 text-lg font-semibold" onClick={close}>
        <span
          className="flex size-7 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground"
          aria-hidden="true"
        >
          L
        </span>
        loose.ai
      </Link>
      <OrgSwitcher orgId={orgId} />
      <nav aria-label={t('shell.nav.main')} className="flex flex-1 flex-col gap-1">
        {items.length > 0 ? (
          <ul className="grid gap-0.5">
            {items.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end ?? false} className={navClass} onClick={close}>
                  <item.icon aria-hidden="true" />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="grid gap-0.5">
            <li>
              <NavLink to="/orgs" end className={navClass} onClick={close}>
                <Building2 aria-hidden="true" />
                {t('shell.nav.organizations')}
              </NavLink>
            </li>
          </ul>
        )}
        <div className="mt-auto border-t pt-2">
          <NavLink to="/settings" className={navClass} onClick={close}>
            <UserCog aria-hidden="true" />
            {t('shell.nav.account')}
          </NavLink>
        </div>
      </nav>
    </div>
  );
}
