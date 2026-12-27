'use client';

// CopilotKit is only mounted on a server that has AI configured. Components use
// these instead of CopilotKit's own hooks and textarea, which need its
// provider. `aiEnabled` comes from the server environment and never changes
// while the app runs, so calling a hook depending on it keeps the hook order.
import { ComponentProps, FC, ReactNode } from 'react';
import { UPSTREAM_AI_OPEN } from '@gitroom/helpers/utils/ai.closed';
import {
  CopilotKit,
  useCopilotAction,
  useCopilotReadable,
} from '@copilotkit/react-core';
import { CopilotTextarea } from '@copilotkit/react-textarea';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { useLimited } from '@gitroom/frontend/components/client-access/use.limited';

// the assistant is refused to a limited member. The limit is loaded with the
// user, so the hook order stays as it is for aiEnabled
export const useAiOn = () => {
  const { aiEnabled } = useVariables();
  const limited = useLimited();
  // the copilot cannot be metered, so it is closed
  return UPSTREAM_AI_OPEN && aiEnabled && !limited;
};

export const AiProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const { backendUrl } = useVariables();
  const aiOn = useAiOn();
  if (!aiOn) {
    return <>{children}</>;
  }

  return (
    <CopilotKit
      credentials="include"
      runtimeUrl={backendUrl + '/copilot/chat'}
      useSingleEndpoint={true}
      showDevConsole={false}
      // the inspector loads fonts and announcements from other servers
      enableInspector={false}
    >
      {children}
    </CopilotKit>
  );
};

export const useAiReadable: typeof useCopilotReadable = (...args) => {
  const aiOn = useAiOn();
  if (aiOn) {
    return useCopilotReadable(...args);
  }
  return undefined;
};

export const useAiAction = ((...args: Parameters<typeof useCopilotAction>) => {
  const aiOn = useAiOn();
  if (aiOn) {
    useCopilotAction(...args);
  }
}) as typeof useCopilotAction;

export const AiTextarea: FC<ComponentProps<typeof CopilotTextarea>> = (
  props
) => {
  const aiOn = useAiOn();
  if (aiOn) {
    return <CopilotTextarea {...props} />;
  }

  const { className, value, placeholder, onChange } = props;
  return (
    <textarea
      className={`w-full resize-y ${className || ''}`}
      value={value}
      placeholder={placeholder}
      onChange={onChange}
    />
  );
};
