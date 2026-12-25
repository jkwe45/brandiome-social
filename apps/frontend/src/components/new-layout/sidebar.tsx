'use client';

import { FC } from 'react';
import clsx from 'clsx';
import { Logo } from '@gitroom/frontend/components/new-layout/logo';
import { LogoTextComponent } from '@gitroom/frontend/components/ui/logo-text.component';
import { TopMenu } from '@gitroom/frontend/components/layout/top.menu';

// The left menu: full on desktops, narrow on medium widths (`compact`), a
// drawer on phones (`mobile`)
export const Sidebar: FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => (
  <>
    {open && (
      <div
        className="hidden mobile:block fixed inset-0 bg-newBackdrop opacity-40 z-[490]"
        onClick={onClose}
      />
    )}
    <aside
      id="left-menu"
      className={clsx(
        'shrink-0 w-[232px] compact:w-[80px] bg-newBgColorInner border border-newBorder rounded-[16px]',
        'mobile:fixed mobile:top-0 mobile:bottom-0 mobile:start-0 mobile:z-[491] mobile:w-[264px] mobile:max-w-[85vw] mobile:rounded-none',
        !open && 'mobile:hidden'
      )}
      onClick={onClose}
    >
      {/* follows the scroll, and fills the column when the page is short */}
      <div className="sticky top-[12px] mobile:static flex flex-col gap-[16px] h-full max-h-[calc(100vh-24px)] mobile:max-h-full overflow-y-auto overflow-x-hidden p-[12px] compact:px-[6px]">
        <div className="shrink-0 h-[44px] flex items-center px-[12px] compact:px-0 compact:justify-center">
          <div className="compact:hidden">
            <LogoTextComponent />
          </div>
          <div className="hidden compact:block">
            <Logo />
          </div>
        </div>
        <TopMenu />
      </div>
    </aside>
  </>
);
