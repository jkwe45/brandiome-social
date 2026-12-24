const LISTED = 20;
const QUOTED = 300;

// Names and comments are written by strangers: never markup in an email
const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const inboxLeadEmail = (
  leads: {
    authorName: string;
    text: string;
    postTitle: string | null;
    integration: { name: string };
  }[]
) => {
  const rows = leads.slice(0, LISTED).map((lead) => {
    const where = [lead.integration.name, lead.postTitle?.slice(0, 100)]
      .filter(Boolean)
      .join(' · ');
    return `<p><strong>${escapeHtml(lead.authorName)}</strong> (${escapeHtml(
      where
    )}):<br />${escapeHtml(lead.text.slice(0, QUOTED))}</p>`;
  });
  const more = leads.length - rows.length;

  return {
    subject:
      leads.length === 1
        ? 'A comment looks like a buying question'
        : `${leads.length} comments look like buying questions`,
    html: `${rows.join('')}${
      more > 0 ? `<p>And ${more} more.</p>` : ''
    }<p><a href="${process.env.FRONTEND_URL}/inbox">Open the inbox</a></p>`,
  };
};
