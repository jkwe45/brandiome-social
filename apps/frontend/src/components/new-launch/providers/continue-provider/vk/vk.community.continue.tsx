'use client';

import { withContinueProvider } from '../with-continue-provider';

interface VkCommunityItem {
  id: string;
  username: string;
  name: string;
  picture: string;
}

export const VkCommunityContinue = withContinueProvider<
  VkCommunityItem,
  string
>({
  endpoint: 'pages',
  swrKey: 'load-vk-communities',
  titleKey: 'select_vk_community',
  titleDefault: 'Select VK community:',
  emptyStateMessages: [
    {
      key: 'we_couldn_t_find_any_vk_community_you_manage',
      text: "We couldn't find a VK community you manage.",
    },
    {
      key: 'you_need_to_be_an_admin_of_the_vk_community',
      text: 'You need to be an administrator or editor of the community. Close this dialog and add the channel again.',
    },
  ],
  getItemId: (item) => item.id,
  getSelectionValue: (item) => item.id,
  transformSaveData: (selection) => ({ page: selection }),
  isSelected: (item, selection) => selection === item.id,
  renderItem: (item) => (
    <>
      <div>
        <img className="w-full" src={item.picture} alt="profile" />
      </div>
      <div>{item.name}</div>
    </>
  ),
});
