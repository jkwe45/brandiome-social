export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'CHANGES' | 'OUTDATED';
export type ApprovalDecision = 'APPROVED' | 'CHANGES';

export interface ApprovalInfo {
  status: ApprovalStatus;
  decidedByName: string | null;
  decidedAt: string | null;
  comment: string | null;
}

// the limits of the API
export const MAX_LINK_POSTS = 50;
export const MAX_NAME = 80;
export const MAX_COMMENT = 3000;
// ids of one badges request: the API takes 200, a shorter address is safer
export const IDS_PER_REQUEST = 150;

const labels: Record<
  ApprovalStatus,
  { key: string; fallback: string; className: string }
> = {
  PENDING: {
    key: 'approval_status_pending',
    fallback: 'Waiting for approval',
    className: 'bg-[#5a6272]',
  },
  APPROVED: {
    key: 'approval_status_approved',
    fallback: 'Approved',
    className: 'bg-green-700',
  },
  CHANGES: {
    key: 'approval_status_changes',
    fallback: 'Changes requested',
    className: 'bg-red-700',
  },
  OUTDATED: {
    key: 'approval_status_outdated',
    fallback: 'Changed after approval',
    className: 'bg-amber-700',
  },
};

export const statusLabel = (status?: ApprovalStatus | 'NONE' | null) =>
  (status && status !== 'NONE' && labels[status]) || null;

export const isUnpublished = (state: string) =>
  state === 'QUEUE' || state === 'DRAFT';

export const approvalIds = (posts: { id: string; state: string }[]) =>
  [
    ...new Set(
      posts.filter((post) => isUnpublished(post.state)).map((post) => post.id)
    ),
  ].sort();

export const chunkIds = (ids: string[], size = IDS_PER_REQUEST) =>
  Array.from({ length: Math.ceil(ids.length / size) }, (_, index) =>
    ids.slice(index * size, (index + 1) * size)
  );

export const toggleSelected = (
  selected: string[],
  id: string,
  max = MAX_LINK_POSTS
) => {
  if (selected.includes(id)) {
    return selected.filter((current) => current !== id);
  }
  return selected.length >= max ? selected : [...selected, id];
};

// an API date in the language and the timezone of the person reading it
export const formatVisitorDate = (
  value: string,
  language: string,
  timeZone?: string
) => {
  const date = new Date(
    /(Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`
  );
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat(language, {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
};

export type DecisionProblem = 'gone' | 'changed' | 'closed' | 'busy' | 'failed';

export const decisionProblem = (status: number): DecisionProblem => {
  if (status === 404) {
    return 'gone';
  }
  if (status === 409) {
    return 'changed';
  }
  if (status === 400) {
    return 'closed';
  }
  return status === 429 ? 'busy' : 'failed';
};

export const validateDecision = (
  decision: ApprovalDecision,
  name: string,
  comment: string
) => {
  if (!name.trim()) {
    return 'name' as const;
  }
  if (decision === 'CHANGES' && !comment.trim()) {
    return 'comment' as const;
  }
  return null;
};

const NAME_KEY = 'preview-reviewer-name';
type NameStorage = () => Pick<Storage, 'getItem' | 'setItem'>;
const browserStorage: NameStorage = () => window.localStorage;

// storage can be blocked (private mode, embedded browsers): the name is then
// asked again after a reload, nothing else breaks
export const readName = (storage: NameStorage = browserStorage) => {
  try {
    return (storage().getItem(NAME_KEY) || '').trim().slice(0, MAX_NAME);
  } catch (err) {
    return '';
  }
};

export const writeName = (
  name: string,
  storage: NameStorage = browserStorage
) => {
  try {
    storage().setItem(NAME_KEY, name.trim().slice(0, MAX_NAME));
  } catch (err) {
    return;
  }
};
