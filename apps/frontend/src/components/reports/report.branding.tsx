'use client';

import { FC, useId, useRef } from 'react';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { LoadingComponent } from '@gitroom/frontend/components/layout/loading';
import { logoMessage } from '@gitroom/frontend/components/reports/report.messages';
import {
  control,
  pill,
} from '@gitroom/frontend/components/reports/report.styles';
import {
  LOGO_TYPES,
  MAX_NAME_LENGTH,
  isLogoData,
} from '@gitroom/frontend/components/reports/report.utils';
import type { BrandingForm } from '@gitroom/frontend/components/reports/use.branding.form';

const Logo: FC<{ form: BrandingForm }> = ({ form }) => {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const logo = form.data?.logo;
  const canEdit = !!form.data?.canEdit;

  return (
    <div className="flex flex-col gap-[8px]">
      <div className="text-[13px]">{t('report_logo', 'Logo')}</div>
      <div className="flex items-center gap-[12px] flex-wrap">
        {isLogoData(logo) ? (
          <img
            src={logo}
            alt={t('report_logo_preview', 'Your logo')}
            className="max-w-[200px] max-h-[80px] object-contain rounded-[8px] border border-newTableBorder bg-white p-[8px]"
          />
        ) : (
          <div className="text-[13px] text-textItemBlur">
            {t('report_no_logo', 'No logo: the report shows the agency name.')}
          </div>
        )}
        {canEdit && (
          <>
            <input
              ref={input}
              type="file"
              className="hidden"
              accept={LOGO_TYPES.join(',')}
              onChange={(event) => {
                const file = event.target.files?.[0];
                // the same file can be chosen again
                event.target.value = '';
                if (file) {
                  form.uploadLogo(file);
                }
              }}
            />
            <Button
              secondary={true}
              className={pill}
              loading={form.saving === 'logo'}
              disabled={!!form.saving}
              onClick={() => input.current?.click()}
            >
              {isLogoData(logo)
                ? t('report_change_logo', 'Change logo')
                : t('report_upload_logo', 'Upload logo')}
            </Button>
            {isLogoData(logo) && (
              <Button
                secondary={true}
                className={pill}
                disabled={!!form.saving}
                onClick={form.removeLogo}
              >
                {t('report_remove_logo', 'Remove logo')}
              </Button>
            )}
          </>
        )}
      </div>
      {canEdit && (
        <div className="text-[12px] text-textItemBlur">
          {t('report_logo_hint', 'PNG, JPEG or WebP, up to 2 MB.')}
        </div>
      )}
    </div>
  );
};

const AgencyName: FC<{ form: BrandingForm }> = ({ form }) => {
  const t = useT();
  const id = useId();
  const data = form.data!;
  const label = t('report_agency_name', 'Agency name');

  if (!data.canEdit) {
    return (
      <div className="flex flex-col gap-[4px]">
        <div className="text-[13px]">{label}</div>
        <div className="text-[14px] break-words">
          {data.name || data.defaultName}
        </div>
        <div className="text-[12px] text-textItemBlur">
          {t(
            'report_branding_admins',
            'An administrator can change the logo and the name.'
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[6px]">
      <label htmlFor={id} className="text-[13px]">
        {label}
      </label>
      <div className="flex gap-[8px] mobile:flex-col">
        <input
          id={id}
          className={control}
          value={form.name}
          maxLength={MAX_NAME_LENGTH}
          placeholder={data.defaultName}
          onChange={(event) => form.setName(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && form.saveName()}
        />
        {form.dirty && (
          <Button
            secondary={true}
            className={pill}
            loading={form.saving === 'name'}
            disabled={!!form.saving}
            onClick={form.saveName}
          >
            {t('save', 'Save')}
          </Button>
        )}
      </div>
    </div>
  );
};

export const ReportBranding: FC<{ form: BrandingForm }> = ({ form }) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-[12px] rounded-[16px] border border-newTableBorder p-[12px]">
      <h3 className="text-[14px] font-[600]">
        {t('report_branding', 'Your brand in the report')}
      </h3>
      {form.data ? (
        <>
          <Logo form={form} />
          <AgencyName form={form} />
        </>
      ) : form.error ? (
        <div role="alert" className="flex flex-col items-start gap-[8px]">
          <div className="text-[14px] text-red-700">
            {t('report_could_not_load', 'Could not load. Try again.')}
          </div>
          <Button
            secondary={true}
            className={pill}
            onClick={() => form.reload()}
          >
            {t('report_retry', 'Try again')}
          </Button>
        </div>
      ) : (
        <LoadingComponent width={40} height={40} />
      )}
      <div role="alert" className="empty:hidden text-[14px] text-red-700">
        {!!form.problem && t(...logoMessage(form.problem))}
      </div>
    </div>
  );
};
