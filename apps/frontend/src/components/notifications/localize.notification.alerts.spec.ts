import { readFileSync } from 'fs';
import { createInstance } from 'i18next';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { localizeNotification } from '@gitroom/react/translation/localize.notification';
import { NOTIFICATION_MESSAGES } from '@gitroom/react/translation/localize.notification.messages';
import {
  decisionMessage,
  heldMessage,
} from '@gitroom/nestjs-libraries/database/prisma/approvals/approval.messages';
import { TIKTOK_MESSAGES } from '@gitroom/nestjs-libraries/dtos/posts/providers-settings/tiktok.rules';
import en from '@gitroom/react/translation/locales/en/translation.json';
import ru from '@gitroom/react/translation/locales/ru/translation.json';

const translator = (lng: 'en' | 'ru') => {
  const i18n = createInstance();
  i18n.init({
    lng,
    fallbackLng: 'en',
    initImmediate: false,
    resources: { en: { translation: en }, ru: { translation: ru } },
  });
  return (key: string, fallback: string, params?: Record<string, unknown>) =>
    i18n.t(key, fallback, params) as string;
};
const inRu = translator('ru');
const inEn = translator('en');
const toRu = (text: string) => localizeNotification(inRu, text);
const toEn = (text: string) => localizeNotification(inEn, text);

const URL_ = 'https://www.youtube.com/watch?v=a_b-1&t=2';
const NAME = `Tom & Jerry's <"shop"> (.*)+ $1 {{url}} $t(notifications)\nfor you because`;
const UNCONFIRMED = (platform: string, name: string) =>
  `Your post was sent to ${platform}, but we couldn't confirm it was published. Please check your ${name} account before posting again to avoid duplicates.`;

describe('localizeNotification', () => {
  it('translates a published post and keeps the URL', () => {
    expect(toRu(`Your post has been published on Youtube at ${URL_}`)).toBe(
      `Пост опубликован в YouTube: ${URL_}`
    );
  });

  it.each([
    ['youtube', 'YouTube'],
    ['Tiktok', 'TikTok'],
    ['tiktok-business', 'TikTok'],
    ['threads', 'Threads'],
    ['Linkedin-page', 'LinkedIn'],
    ['linkedin', 'LinkedIn'],
    ['vk', 'VK'],
    ['Vk-community', 'VK'],
    ['Instagram-standalone', 'Instagram'],
    ['x', 'X'],
    ['somethingnew', 'somethingnew'],
    ['constructor', 'constructor'],
  ])('shows %s as %s', (id, name) => {
    expect(toRu(`An error occurred while posting on ${id}`)).toBe(
      `Не удалось опубликовать пост в ${name}`
    );
  });

  it('translates post and comment errors, with and without a message', () => {
    expect(
      toRu(
        'An error occurred while posting on tiktok: App not approved for public posting, contact support'
      )
    ).toBe(
      'Не удалось опубликовать пост в TikTok: Приложение не одобрено для публичных постов. Напишите в поддержку'
    );
    expect(toRu('An error occurred while posting comments on threads')).toBe(
      'Не удалось опубликовать комментарии в Threads'
    );
    expect(
      toRu('An error occurred while posting comments on vk: Unknown Error')
    ).toBe('Не удалось опубликовать комментарии в VK: Неизвестная ошибка');
  });

  it('translates the YouTube thumbnail message', () => {
    const message =
      "Your video was uploaded to YouTube successfully, but we could not set the thumbnail: custom thumbnails require a phone-verified YouTube channel. Verify your channel at youtube.com/verify, and set this video's thumbnail manually in YouTube Studio.";
    const result = toRu(
      `An error occurred while posting on youtube: ${message}`
    );
    expect(result).toContain('youtube.com/verify');
    expect(result).not.toContain('Your video');
  });

  it('keeps an unknown message tail as it came', () => {
    const tail = '{"error": "quota: 5"}\nsecond line';
    expect(toRu(`An error occurred while posting on x: ${tail}`)).toBe(
      `Не удалось опубликовать пост в X: ${tail}`
    );
  });

  it.each([
    ['you need to reconnect it', 'Переподключите'],
    ["it's disabled", 'отключён'],
  ])('translates "could not post because %s"', (why, word) => {
    const result = toRu(
      `We couldn't post to vk for ${NAME} because ${why}. Please enable it and try again.`
    );
    expect(result).toContain('VK');
    expect(result).toContain(`«${NAME}»`);
    expect(result).toContain(word);
  });

  it('translates an unconfirmed post with an awkward name', () => {
    const result = toRu(UNCONFIRMED('Facebook', NAME));
    expect(result).toContain('отправлен в Facebook');
    expect(result).toContain(`«${NAME}»`);
    expect(result).not.toMatch(/&amp;|&lt;|&#39;|&quot;/);
  });

  describe('a channel that could not be refreshed', () => {
    const app = 'https://app.example.com/launches';
    const source = (reason: string) =>
      `Could not refresh your threads channel ${reason}. Please go back to the system and connect it again ${app}`;

    it('has no reason', () => {
      expect(toRu(source(''))).toBe(
        `Не удалось обновить доступ к каналу Threads. Вернитесь в приложение и подключите его снова: ${app}`
      );
    });

    it('translates a known reason', () => {
      expect(toRu(source('Threads access token expired'))).toContain(
        'Threads. Токен доступа Threads истёк. Вернитесь'
      );
      expect(
        toRu(
          source(
            'Token expired or invalid, please reconnect your YouTube account.'
          )
        )
      ).toContain('YouTube. Вернитесь');
    });

    it('keeps an unknown reason', () => {
      expect(toRu(source('code 190 (x)'))).toContain('code 190 (x). Вернитесь');
    });
  });

  it.each(['PENDING', 'CHANGES', 'OUTDATED', 'OTHER'])(
    'translates a post held for approval: %s',
    (status) => {
      const { message } = heldMessage(
        { providerIdentifier: 'youtube', name: 'for because' },
        status
      );
      expect(toRu(message)).toMatch(/^Пост в YouTube для канала «for because»/);
      expect(toEn(message)).toBe(message.replace('youtube', 'YouTube'));
    }
  );

  it.each([
    ['APPROVED', false, null, 'одобряет'],
    ['APPROVED', true, null, 'выберите новое'],
    ['CHANGES', false, 'Fix: the title.\nfor Bob', 'Fix: the title.\nfor Bob'],
  ] as const)(
    'translates a client decision: %s %s',
    (decision, late, comment, part) => {
      const { message } = decisionMessage({
        channel: { providerIdentifier: 'tiktok', name: 'Shop: one.' },
        decision,
        name: 'Anna',
        comment,
        late,
      });
      expect(toRu(message)).toContain('Anna');
      // no quotes around the name before a comment: ": " may be part of either
      expect(toRu(message)).toContain(
        comment
          ? `в TikTok для канала Shop: one.: ${comment}`
          : 'в TikTok для канала «Shop: one.»'
      );
      expect(toRu(message)).toContain(part);
      expect(toEn(message)).toBe(message.replace('Tiktok', 'TikTok'));
    }
  );

  it('translates messages with a value inside', () => {
    expect(
      toRu(
        'An error occurred while posting on x: The monthly limit of X posts of your plan is used up, so this post was not sent. See the plans at https://a.example/billing'
      )
    ).toContain('Тарифы: https://a.example/billing');
    expect(
      toRu('Media server did not honor the range request (status 200)')
    ).toContain('(статус 200)');
    expect(toRu('LinkedIn video processing failed')).toBe(
      'LinkedIn не смог обработать видео'
    );
    expect(toRu('LinkedIn image processing failed: Bad <file>')).toBe(
      'LinkedIn не смог обработать изображение: Bad <file>'
    );
    expect(
      toRu('Telegram rejected the post: Bad Request: chat not found')
    ).toBe('Telegram отклонил пост: Bad Request: chat not found');
  });

  it('keeps English as the server wrote it', () => {
    for (const text of [
      `Your post has been published on YouTube at ${URL_}`,
      'An error occurred while posting comments on VK: VK forbids links in this post',
      `We couldn't post to X for ${NAME} because it's disabled. Please enable it and try again.`,
      UNCONFIRMED('Threads', NAME),
      'Could not refresh your Threads channel Threads access token expired. Please go back to the system and connect it again https://a.example/launches',
      ...Object.keys(NOTIFICATION_MESSAGES),
    ]) {
      expect(toEn(text)).toBe(text);
    }
  });

  it('keeps unknown and empty text', () => {
    for (const text of [
      '',
      'Не сработала автоматизация',
      'constructor',
      'Hi',
    ]) {
      expect(toRu(text)).toBe(text);
    }
  });
});

const ROOT = 'libraries/react-shared-libraries/src/translation';
const placeholders = (text: string) => (text.match(/{{\w+}}/g) || []).sort();

describe('notification translations', () => {
  const source =
    readFileSync(`${ROOT}/localize.notification.ts`, 'utf8') +
    readFileSync(`${ROOT}/localize.notification.messages.ts`, 'utf8');
  const keys = [...new Set(source.match(/notification_[a-z0-9_]+/g))];
  const enMap = en as Record<string, string>;
  const ruMap = ru as Record<string, string>;

  it('has every key in en and ru with the same placeholders', () => {
    expect(keys.length).toBeGreaterThan(100);
    for (const key of keys) {
      expect(enMap[key], key).toBeTruthy();
      expect(ruMap[key], key).toBeTruthy();
      expect(placeholders(ruMap[key]), key).toEqual(placeholders(enMap[key]));
    }
  });

  it('uses the server text as the en value of a message', () => {
    for (const [text, key] of Object.entries(NOTIFICATION_MESSAGES)) {
      expect(enMap[key], key).toBe(text);
    }
  });
});

// Guard: a new hand written error of these providers needs a translation
const PROVIDERS = [
  'social.abstract',
  ...[
    'tiktok',
    'tiktok.business',
    'youtube',
    'instagram',
    'instagram.standalone',
    'facebook',
    'threads',
    'pinterest',
    'vk',
    'vk.community',
    'linkedin',
    'linkedin.page',
    'telegram',
  ].map((name) => `social/${name}.provider`),
];
// position of the message in the constructor of each failure
const FAILURES: Record<string, number> = {
  BadBody: 3,
  RefreshToken: 3,
  Disconnect: 3,
};
// not a text for the user
const IGNORED = new Set(['Unknown Error', '']);

const errorTexts = (file: string) => {
  const path = `libraries/nestjs-libraries/src/integrations/${file}.ts`;
  const tree = ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true
  );
  const texts: string[] = [];
  // the literals an expression can evaluate to, comparisons are not among them
  const literals = (node: ts.Expression) => {
    if (ts.isStringLiteralLike(node)) {
      texts.push(node.text);
    } else if (ts.isConditionalExpression(node)) {
      literals(node.whenTrue);
      literals(node.whenFalse);
    } else if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.kind;
      if (operator === ts.SyntaxKind.BarBarToken) {
        literals(node.left);
        literals(node.right);
      }
    }
  };
  const walk = (node: ts.Node, inHandleErrors: boolean) => {
    const inside =
      inHandleErrors ||
      (ts.isMethodDeclaration(node) &&
        node.name.getText() === 'handleErrors') ||
      (ts.isVariableDeclaration(node) &&
        node.name.getText() === 'VK_ERROR_MESSAGES');
    if (ts.isPropertyAssignment(node) && inside) {
      const name = node.name.getText();
      if (name === 'value' || /^\d+$/.test(name)) literals(node.initializer);
    }
    if (ts.isVariableDeclaration(node) && node.initializer) {
      if (node.name.getText() === 'VK_NO_ACCESS') literals(node.initializer);
    }
    if (ts.isNewExpression(node)) {
      const at = FAILURES[node.expression.getText()];
      const message = at === undefined ? undefined : node.arguments?.[at];
      if (message) literals(message);
    }
    ts.forEachChild(node, (child) => walk(child, inside));
  };
  walk(tree, false);
  return texts;
};

describe('provider error texts', () => {
  it('have a translation', () => {
    const texts = [
      ...PROVIDERS.flatMap(errorTexts),
      TIKTOK_MESSAGES.privacy,
      TIKTOK_MESSAGES.businessVideo,
    ].filter((text) => !IGNORED.has(text));
    expect(texts.length).toBeGreaterThan(150);
    expect(texts.filter((text) => toRu(text) === text)).toEqual([]);
  });
});
