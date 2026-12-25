'use client';

// CopilotKit is only mounted on a server that has AI configured. Components use
// these instead of CopilotKit's own hooks and textarea, which need its
// provider. `aiEnabled` comes from the server environment and never changes
// while the app runs, so calling a hook depending on it keeps the hook order.
import { ComponentProps, FC, ReactNode } from 'react';
import {
  CopilotKit,
  useCopilotAction,
  useCopilotReadable,
} from '@copilotkit/react-core';
import { CopilotTextarea } from '@copilotkit/react-textarea';
import { useVariables } from '@gitroom/react/helpers/variable.context';

export const AiProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const { aiEnabled, backendUrl } = useVariables();
  if (!aiEnabled) {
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
  const { aiEnabled } = useVariables();
  if (aiEnabled) {
    return useCopilotReadable(...args);
  }
  return undefined;
};

export const useAiAction = ((...args: Parameters<typeof useCopilotAction>) => {
  const { aiEnabled } = useVariables();
  if (aiEnabled) {
    useCopilotAction(...args);
  }
}) as typeof useCopilotAction;

export const AiTextarea: FC<ComponentProps<typeof CopilotTextarea>> = (
  props
) => {
  const { aiEnabled } = useVariables();
  if (aiEnabled) {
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
