import { capitalize } from 'lodash';

interface Channel {
  name: string;
  providerIdentifier: string;
}

const COMMENT_PREVIEW = 300;

// the same text goes to the app as plain text and into an email as HTML: without
// angle brackets a name or a comment of a guest can be no tag in either
const plain = (value: string) => value.replace(/</g, '‹').replace(/>/g, '›');

const HOLD_REASONS: Record<string, string> = {
  PENDING: 'your client has not approved it yet',
  CHANGES: 'your client asked for changes',
  OUTDATED: 'it was changed after your client reviewed it',
};

export const heldMessage = (channel: Channel, status: string) => {
  const subject = plain(
    `We couldn't post to ${channel.providerIdentifier} for ${channel.name}`
  );
  return {
    subject,
    message: `${subject} because ${
      HOLD_REASONS[status] || 'it has no valid approval'
    }. It was moved to drafts. Once it is approved, choose a new time and schedule it again.`,
  };
};

export const decisionMessage = ({
  channel,
  decision,
  name,
  comment,
  late,
}: {
  channel: Channel;
  decision: 'APPROVED' | 'CHANGES';
  name: string;
  comment: string | null;
  late: boolean;
}) => {
  const approved = decision === 'APPROVED';
  const target = `${capitalize(channel.providerIdentifier)} for ${
    channel.name
  }`;
  const text = approved
    ? `${name} approved your post on ${target}.${
        late ? ' Its publish time has passed, choose a new time.' : ''
      }`
    : `${name} asked for changes to your post on ${target}: ${(
        comment || ''
      ).slice(0, COMMENT_PREVIEW)}`;

  return {
    subject: plain(
      approved
        ? `Your post on ${target} was approved`
        : `Changes requested for your post on ${target}`
    ),
    message: plain(text),
  };
};
