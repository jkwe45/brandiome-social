export const postUrl = (postId: string) =>
  `${process.env.FRONTEND_URL}/p/${encodeURIComponent(postId)}?share=true`;

export const channelHealthUrl = () =>
  `${process.env.FRONTEND_URL}/channel-health`;
