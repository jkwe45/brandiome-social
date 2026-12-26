'use client';

import { FC } from 'react';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const HealthLoadError: FC<{ retry: () => void }> = ({ retry }) => {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-start gap-[8px]">
      <div className="text-[14px] text-red-700">
        {t('health_could_not_load', 'Could not load, try again')}
      </div>
      <Button
        secondary={true}
        className="whitespace-nowrap"
        onClick={() => retry()}
      >
        {t('health_load_again', 'Try again')}
      </Button>
    </div>
  );
};
