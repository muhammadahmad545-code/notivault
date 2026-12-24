import { SlotTabs } from '@basalt/core';
import FolderHeart from 'lucide-react-native/icons/folder-heart';
import Inbox from 'lucide-react-native/icons/inbox';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Settings from 'lucide-react-native/icons/settings';
import Trash from 'lucide-react-native/icons/trash';
import React from 'react';

const TABS = [
  { href: '/', label: 'Chats', icon: MessageCircle },
  { href: '/deleted', label: 'Deleted', icon: Trash },
  { href: '/files', label: 'Files', icon: FolderHeart },
  { href: '/all', label: 'All', icon: Inbox },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export default function TabsLayout() {
  return <SlotTabs tabs={TABS} />;
}
