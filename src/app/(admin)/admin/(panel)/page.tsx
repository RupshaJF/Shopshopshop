import type { Metadata } from 'next';
import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { ROLES } from '@/constants/roles';
import { getAdminLocale } from '@/features/admin/locale';
import { summarizePermissions } from '@/features/admin/permission-summary';
import { readSetupStatus, type ImageSetup, type SetupState } from '@/features/admin/setup-status';
import { requireStaff } from '@/lib/auth/guards';
import { getDictionary } from '@/lib/i18n';
import { staffCan } from '@/lib/permissions';
import { createFormatter } from '@/lib/utilities/format';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(await getAdminLocale()).admin.title };
}

const stateTone = (s: SetupState): 'success' | 'warning' | 'danger' =>
  s === 'ok' ? 'success' : s === 'missing' ? 'warning' : 'danger';
const imageTone = (s: ImageSetup): 'success' | 'neutral' | 'warning' =>
  s === 'ok' ? 'success' : s === 'none' ? 'neutral' : 'warning';

export default async function AdminDashboardPage() {
  const staff = await requireStaff(); // every page authorises itself — a layout's check is not enough
  const locale = await getAdminLocale();
  const dict = getDictionary(locale);
  const t = dict.admin.dashboard;
  const fmt = createFormatter({ language: locale, banglaDigits: locale === 'bn' });

  const role = ROLES[staff.role];
  const summary = summarizePermissions(staff.role);
  const setup = staffCan(staff, 'settings.read') ? readSetupStatus(process.env) : null;
  const imageLabel =
    setup?.imageUploads === 'ok'
      ? t.imagesReady
      : setup?.imageUploads === 'incomplete'
        ? t.imagesIncomplete
        : t.imagesNone;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold text-ink">
          {t.welcome}
          {staff.name ? `, ${staff.name}` : ''}
        </h1>
        <p className="text-sm text-ink-2">
          {t.yourRole}:{' '}
          <span className="font-medium text-ink">{locale === 'bn' ? role.bn : role.label}</span> —{' '}
          {locale === 'bn' ? role.aboutBn : role.about}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <CardTitle>{t.yourAccess}</CardTitle>
            <Badge tone="info">
              {fmt.num(summary.total)} {t.permissionsCount}
            </Badge>
          </div>
          <ul className="grid grid-cols-2 gap-2 text-sm">
            {summary.groups.map(({ group, count }) => (
              <li
                key={group}
                className="flex items-center justify-between rounded-md bg-surface-2 px-3 py-2"
              >
                <span className="text-ink-2">{dict.admin.groups[group]}</span>
                <span className="font-medium text-ink">{fmt.num(count)}</span>
              </li>
            ))}
          </ul>
        </Card>

        {setup ? (
          <Card className="space-y-4">
            <CardTitle>{t.setupTitle}</CardTitle>
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-2">{t.firebaseAdmin}</dt>
                <dd>
                  <Badge tone={stateTone(setup.firebaseAdmin)}>
                    {t.state[setup.firebaseAdmin]}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-2">{t.sessions}</dt>
                <dd>
                  <Badge tone={stateTone(setup.sessions)}>{t.state[setup.sessions]}</Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-ink-2">{t.imageUploads}</dt>
                <dd>
                  <Badge tone={imageTone(setup.imageUploads)}>{imageLabel}</Badge>
                </dd>
              </div>
            </dl>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
