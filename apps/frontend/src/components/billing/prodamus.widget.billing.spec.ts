// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { breakOutOfFrame, openWidget } from './prodamus.widget';

const ORIGIN = 'https://widget.payform.ru';
const widgetUrl = `${ORIGIN}/?orderId=0f8fad5b-d9cb-469f-a165-70867728950e`;

const frameOf = () => document.querySelector('iframe')!;

const open = () => {
  const handlers = { onLoad: vi.fn(), onClose: vi.fn(), onFail: vi.fn() };
  const close = openWidget({ widgetUrl, title: 'Payment', ...handlers });
  const frame = frameOf();
  const post = vi.fn();
  frame.contentWindow!.postMessage = post as any;
  return { ...handlers, close, frame, post };
};

const send = (
  name: string,
  source: Window | null = frameOf()?.contentWindow ?? null,
  origin = ORIGIN
) =>
  window.dispatchEvent(
    new MessageEvent('message', { data: { name }, source, origin })
  );

const escape = () =>
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

describe('the payment window', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
    document.body.style.overflow = '';
  });

  it('covers the page, takes the focus and locks the scroll', () => {
    const { frame, close } = open();
    expect(frame.src).toBe(widgetUrl);
    expect(frame.title).toBe('Payment');
    expect(frame.getAttribute('allow')).toBe('payment');
    expect(frame.style.position).toBe('fixed');
    expect(frame.style.width).toBe('100%');
    expect(frame.style.height).toBe('100%');
    expect(Number(frame.style.zIndex)).toBeGreaterThan(100000);
    expect(document.activeElement).toBe(frame);
    expect(document.body.style.overflow).toBe('hidden');
    close();
  });

  it('answers load with init', () => {
    const { post, onLoad, onFail, close } = open();
    send('load');
    expect(post).toHaveBeenCalledWith({ name: 'init', value: {} }, ORIGIN);
    expect(onLoad).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60000);
    expect(onFail).not.toHaveBeenCalled();
    expect(frameOf()).not.toBeNull();
    close();
  });

  it('listens only to its own frame at its own origin', () => {
    const { post, onClose, close } = open();
    for (const name of ['load', 'close']) {
      send(name, window);
      send(name, null);
      send(name, undefined, 'https://evil.com');
      send(name, undefined, 'https://widget.payform.ru.evil.com');
    }
    window.dispatchEvent(
      new MessageEvent('message', {
        data: null,
        source: frameOf().contentWindow,
        origin: ORIGIN,
      })
    );
    expect(post).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(frameOf()).not.toBeNull();
    close();
  });

  it('closes on its own button and gives everything back', () => {
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    document.body.style.overflow = 'scroll';
    const { onClose } = open();
    send('load');
    send('close');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(frameOf()).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(document.body.style.overflow).toBe('scroll');
  });

  it('closes on Escape, once', () => {
    const { onClose } = open();
    escape();
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(frameOf()).toBeNull();
  });

  it('gives up when the frame never says it has loaded', () => {
    const { onFail, onClose } = open();
    vi.advanceTimersByTime(7999);
    expect(onFail).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onFail).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(frameOf()).toBeNull();
    expect(document.body.style.overflow).toBe('');
  });

  it('leaves no listener or timer behind, however often closed', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { close, onClose, onFail } = open();
    close();
    close();
    expect(vi.getTimerCount()).toBe(0);
    expect(remove.mock.calls.map(([type]) => type).sort()).toEqual([
      'keydown',
      'message',
    ]);
    escape();
    expect(onClose).not.toHaveBeenCalled();
    expect(onFail).not.toHaveBeenCalled();
    remove.mockRestore();
  });
});

describe('our page inside the payment window', () => {
  const href = 'https://app.example.test/billing?order=1';
  const framed = (top: unknown) => {
    const win = { location: { href }, top } as any;
    win.self = win;
    return win;
  };

  it('moves to the top of a page of ours', () => {
    const replace = vi.fn();
    breakOutOfFrame(framed({ location: { href: 'same', replace } }));
    expect(replace).toHaveBeenCalledWith(href);
  });

  it('stays where the top is another origin', () => {
    const replace = vi.fn();
    const top = {
      location: {
        get href(): string {
          throw new DOMException('blocked', 'SecurityError');
        },
        replace,
      },
    };
    expect(() => breakOutOfFrame(framed(top))).not.toThrow();
    expect(replace).not.toHaveBeenCalled();
  });

  it('does nothing outside a frame', () => {
    const replace = vi.fn();
    const win = { location: { href, replace } } as any;
    win.self = win;
    win.top = win;
    breakOutOfFrame(win);
    expect(replace).not.toHaveBeenCalled();
  });
});
