import React, { FC, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { ModalWrapperComponent } from '@gitroom/frontend/components/new-launch/modal.wrapper.component';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export const PreConditionComponentModal: FC = () => {
  const t = useT();
  const modal = useModals();
  return (
    <div className="flex flex-col gap-[16px]">
      <div className="whitespace-pre-line">
        {t('ui_this_social_channel_was_previously_connected_to_', 'This social channel was previously connected to another Brandiome Social account.')}
        {'\n'}
        {t('ui_to_connect_it_during_your_trial_you_can_end_the_', 'To connect it during your trial, you can end the trial now: your plan\'s first payment is charged today instead of at the end of the trial, and nothing extra is added.')}{'\n'}
        {'\n'}
        {t('ui_please_note_this_payment_is_final_and_not_refund', '** Please note this payment is final and not refundable.')}{'\n'}
        {t('ui_only_an_admin_or_the_super_admin_of_the_organiza', 'Only an admin or the super admin of the organization can end the trial and pay.')}
      </div>
      <div className="flex gap-[2px] justify-center">
        <Button
          onClick={() => (window.location.href = '/billing?finishTrial=true')}
        >
          {t('finish_trial_charge_me_now', 'End trial and pay now')}
        </Button>
        <Button onClick={modal.closeCurrent} secondary={true}>{t('cancel', 'Cancel')}</Button>
      </div>
    </div>
  );
};
export const PreConditionComponent: FC = () => {
  const t = useT();
  const modal = useModals();
  const query = useSearchParams();
  useEffect(() => {
    if (query.get('precondition')) {
      modal.openModal({
        title: t('ui_suspicious_activity_detected', 'Suspicious activity detected'),
        withCloseButton: true,
        classNames: {
          modal: 'text-textColor',
        },
        children: <PreConditionComponentModal />,
      });
    }
  }, []);
  return null;
};
