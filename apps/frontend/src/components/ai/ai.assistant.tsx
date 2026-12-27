'use client';

import { FC, useCallback, useState } from 'react';
import clsx from 'clsx';
import i18next from 'i18next';
import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import {
  AI_ACTIONS,
  AI_TONE_OPTIONS,
  AI_TRANSLATE_OPTIONS,
  AiAction,
  aiErrorText,
  buildAiRequest,
  textToNodes,
} from './ai.assistant.logic';
import { AiQuotaLine } from './ai.quota';
import { useAiStatus } from './use.ai.status';

const boxClass =
  'border border-newTableBorder rounded-[8px] p-[12px] text-[14px] whitespace-pre-wrap break-words max-h-[260px] overflow-y-auto';

const inputClass =
  'bg-input min-h-[80px] p-[12px] outline-none border-fifth border rounded-[4px] text-inputText placeholder-inputText';

const Chips: FC<{
  options: ReadonlyArray<{ key: string; label: readonly [string, string] }>;
  value: string;
  onChange: (key: any) => void;
}> = ({ options, value, onChange }) => {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-[8px]">
      {options.map((option) => (
        <button
          type="button"
          key={option.key}
          onClick={() => onChange(option.key)}
          className={clsx(
            'rounded-[4px] px-[10px] h-[30px] flex items-center text-[12px] border',
            value === option.key
              ? 'bg-[#3a36f0] border-[#3a36f0] text-white'
              : 'bg-newColColor border-newBgLineColor'
          )}
        >
          {t(option.label[0], option.label[1])}
        </button>
      ))}
    </div>
  );
};

interface PanelProps {
  editor: any;
  platform?: string;
  maxLength?: number;
  close: () => void;
}

const AiAssistantPanel: FC<PanelProps> = ({
  editor,
  platform,
  maxLength,
  close,
}) => {
  const t = useT();
  const fetch = useFetch();
  const { texts, mutate } = useAiStatus();
  const [source] = useState<string>(
    () => editor?.getText({ blockSeparator: '\n' }) || ''
  );
  const [action, setAction] = useState<AiAction>(
    source.trim() ? 'improve' : 'write'
  );
  const [topic, setTopic] = useState('');
  const [instruction, setInstruction] = useState('');
  const [tone, setTone] = useState('friendly');
  const [language, setLanguage] = useState('en');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const ready =
    action === 'write'
      ? !!topic.trim()
      : !!source.trim() && (action !== 'custom' || !!instruction.trim());

  const generate = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/ai/text', {
        method: 'POST',
        body: JSON.stringify(
          buildAiRequest({
            action,
            source,
            topic,
            instruction,
            tone,
            language,
            platform,
            maxLength,
            interfaceLanguage: i18next.resolvedLanguage || 'en',
          })
        ),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body?.code || 'failed');
        return;
      }
      setResult(body.text);
    } catch (err) {
      setError('failed');
    } finally {
      setLoading(false);
      mutate();
    }
  }, [action, source, topic, instruction, tone, language, platform, maxLength]);

  // both are steps of the editor's history, so undo brings the post back
  const insert = () => {
    editor.chain().focus('end').insertContent(textToNodes(result)).run();
    close();
  };
  const replace = () => {
    editor.chain().focus().selectAll().insertContent(textToNodes(result)).run();
    close();
  };

  return (
    <div className="flex flex-col gap-[12px]">
      <Chips options={AI_ACTIONS} value={action} onChange={setAction} />
      {action === 'tone' && (
        <Chips options={AI_TONE_OPTIONS} value={tone} onChange={setTone} />
      )}
      {action === 'translate' && (
        <Chips
          options={AI_TRANSLATE_OPTIONS}
          value={language}
          onChange={setLanguage}
        />
      )}
      {action === 'write' && (
        <textarea
          value={topic}
          maxLength={10000}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={t('ai_topic', 'What should the post be about?')}
          className={inputClass}
        />
      )}
      {action === 'custom' && (
        <textarea
          value={instruction}
          maxLength={500}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder={t(
            'ai_instruction',
            'What should be done with the text?'
          )}
          className={inputClass}
        />
      )}
      {(!!source.trim() || !!result) && (
        <div className="grid grid-cols-2 mobile:grid-cols-1 gap-[12px]">
          <div className="flex flex-col gap-[4px] min-w-0">
            <div className="text-[12px] text-textItemBlur">
              {t('ai_original', 'Your text')}
            </div>
            <div className={boxClass}>{source}</div>
          </div>
          <div className="flex flex-col gap-[4px] min-w-0">
            <div className="text-[12px] text-textItemBlur">
              {t('ai_result', 'Suggestion')}
              {!!result && !!maxLength && ` · ${result.length}/${maxLength}`}
            </div>
            <div className={boxClass}>{result}</div>
          </div>
        </div>
      )}
      {!!error && (
        <div className="text-[13px] text-[#c4241a]">
          {t(...aiErrorText(error))}
          {error === 'AI_LIMIT' && (
            <>
              {' '}
              <a href="/billing" target="_blank" className="underline">
                {t('ai_see_plans', 'See plans')}
              </a>
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-[8px]">
        <Button
          type="button"
          onClick={generate}
          loading={loading}
          disabled={!ready || loading}
        >
          {result
            ? t('ai_another', 'Another option')
            : t('generate', 'Generate')}
        </Button>
        {!!result && (
          <>
            <Button type="button" onClick={insert}>
              {t('ai_insert', 'Insert')}
            </Button>
            <Button type="button" onClick={replace}>
              {t('ai_replace', 'Replace')}
            </Button>
          </>
        )}
      </div>
      <AiQuotaLine quota={texts} />
      <div className="text-[12px] text-textItemBlur">
        {t(
          'ai_external_service',
          'The text is sent to an external AI service.'
        )}
      </div>
    </div>
  );
};

export const AiAssistant: FC<Omit<PanelProps, 'close'>> = (props) => {
  const t = useT();
  const modals = useModals();
  const { enabled } = useAiStatus();

  if (!enabled) {
    return null;
  }

  const open = () =>
    modals.openModal({
      title: t('ai_assistant', 'AI assistant'),
      children: (close) => <AiAssistantPanel {...props} close={close} />,
    });

  return (
    <button
      type="button"
      onClick={open}
      className="select-none whitespace-nowrap cursor-pointer rounded-[6px] mobile:rounded-[8px] h-[30px] mobile:h-[40px] px-[8px] bg-newColColor mobile:bg-newSettings flex justify-center items-center text-[12px] font-[600]"
    >
      {t('ai_assistant', 'AI assistant')}
    </button>
  );
};
