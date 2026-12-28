// Prodamus' own payment window: their page in a frame over ours. It says when
// it has loaded and when its X is pressed, never that the order is paid
const ORIGIN = 'https://widget.payform.ru';
const LOAD_TIMEOUT = 8000;

interface Widget {
  widgetUrl: string;
  title: string;
  onLoad?: () => void;
  // the buyer closed it
  onClose: () => void;
  // it never loaded
  onFail: () => void;
}

const createFrame = (src: string, title: string) => {
  const frame = document.createElement('iframe');
  frame.src = src;
  frame.title = title;
  frame.setAttribute('allow', 'payment');
  Object.assign(frame.style, {
    position: 'fixed',
    inset: '0',
    width: '100%',
    height: '100%',
    border: 'none',
    background: 'rgb(0 0 0 / 50%)',
    // or a dark page gets an opaque frame
    colorScheme: 'normal',
    zIndex: '2147483647',
  });
  return frame;
};

// returns a close() for the page itself, it calls no handler
export const openWidget = ({
  widgetUrl,
  title,
  onLoad,
  onClose,
  onFail,
}: Widget) => {
  const frame = createFrame(widgetUrl, title);
  const focused = document.activeElement as HTMLElement | null;
  const { overflow } = document.body.style;
  let closed = false;

  const close = () => {
    if (closed) {
      return;
    }
    closed = true;
    clearTimeout(timer);
    window.removeEventListener('message', onMessage);
    window.removeEventListener('keydown', onKey);
    frame.remove();
    document.body.style.overflow = overflow;
    focused?.focus();
  };
  const dismiss = () => {
    close();
    onClose();
  };
  const onMessage = ({ source, origin, data }: MessageEvent) => {
    if (source !== frame.contentWindow || origin !== ORIGIN) {
      return;
    }
    if (data?.name === 'load') {
      clearTimeout(timer);
      frame.contentWindow!.postMessage({ name: 'init', value: {} }, ORIGIN);
      frame.focus();
      onLoad?.();
    } else if (data?.name === 'close') {
      dismiss();
    }
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      dismiss();
    }
  };
  const timer = setTimeout(() => {
    close();
    onFail();
  }, LOAD_TIMEOUT);

  window.addEventListener('message', onMessage);
  window.addEventListener('keydown', onKey);
  document.body.appendChild(frame);
  document.body.style.overflow = 'hidden';
  frame.focus();
  return close;
};

// Our page loaded inside the payment window takes over the whole tab. Only
// where the top is ours: another origin's address cannot be read
export const breakOutOfFrame = (win: Window = window) => {
  if (win.self === win.top) {
    return;
  }
  try {
    if (win.top!.location.href) {
      win.top!.location.replace(win.location.href);
    }
  } catch {
    // framed by another origin: stay as it is
  }
};
