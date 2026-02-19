import { useState } from 'react';
import { useChatStore } from '@/store/chat-store';
import { Chat } from '@/types/chat';
import { MessageSquare, Pencil, Trash2, Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

function groupChatsByDate(chats: Chat[]) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today.getTime() - 86400000);
  const weekAgo = new Date(today.getTime() - 86400000 * 7);

  const groups: { label: string; chats: Chat[] }[] = [
    { label: 'Today', chats: [] },
    { label: 'Yesterday', chats: [] },
    { label: 'Previous 7 Days', chats: [] },
    { label: 'Older', chats: [] },
  ];

  const sorted = [...chats].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

  for (const chat of sorted) {
    const d = chat.updatedAt;
    if (d >= today) groups[0].chats.push(chat);
    else if (d >= yesterday) groups[1].chats.push(chat);
    else if (d >= weekAgo) groups[2].chats.push(chat);
    else groups[3].chats.push(chat);
  }

  return groups.filter((g) => g.chats.length > 0);
}

export function ChatHistorySidebar() {
  const { chats, activeChatId, setActiveChat, deleteChat, renameChat } = useChatStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const groups = groupChatsByDate(chats);

  const startEdit = (chat: Chat) => {
    setEditingId(chat.id);
    setEditTitle(chat.title);
  };

  const confirmEdit = () => {
    if (editingId && editTitle.trim()) {
      renameChat(editingId, editTitle.trim());
    }
    setEditingId(null);
  };

  const handleDelete = (id: string) => {
    deleteChat(id);
    toast.success('Chat deleted');
  };

  return (
    <div className="flex flex-col h-full w-[280px] bg-sidebar">
      <div className="px-4 py-3 border-b border-sidebar-border">
        <h2 className="text-xs font-semibold text-sidebar-foreground/60 uppercase tracking-wider">History</h2>
      </div>
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-4">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="text-[11px] font-medium text-sidebar-foreground/40 uppercase tracking-wider px-2 mb-1">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.chats.map((chat) => (
                <div
                  key={chat.id}
                  className={cn(
                    'group flex items-center gap-2 rounded-lg px-2.5 py-2 cursor-pointer transition-colors',
                    activeChatId === chat.id
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent/50'
                  )}
                  onClick={() => setActiveChat(chat.id)}
                  role="button"
                  tabIndex={0}
                  aria-label={`Open chat: ${chat.title}`}
                  onKeyDown={(e) => e.key === 'Enter' && setActiveChat(chat.id)}
                >
                  <MessageSquare className="h-3.5 w-3.5 flex-shrink-0 opacity-50" />
                  {editingId === chat.id ? (
                    <div className="flex items-center gap-1 flex-1 min-w-0">
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') confirmEdit();
                          if (e.key === 'Escape') setEditingId(null);
                          e.stopPropagation();
                        }}
                        onClick={(e) => e.stopPropagation()}
                        className="flex-1 text-sm bg-background rounded px-1.5 py-0.5 outline-none ring-1 ring-ring min-w-0"
                        autoFocus
                        aria-label="Rename chat"
                      />
                      <button onClick={(e) => { e.stopPropagation(); confirmEdit(); }} className="p-0.5" aria-label="Confirm rename">
                        <Check className="h-3 w-3" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); setEditingId(null); }} className="p-0.5" aria-label="Cancel rename">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="flex-1 text-sm truncate">{chat.title}</span>
                      <div className="hidden group-hover:flex items-center gap-0.5">
                        <button
                          onClick={(e) => { e.stopPropagation(); startEdit(chat); }}
                          className="p-1 rounded hover:bg-sidebar-accent"
                          aria-label="Rename chat"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDelete(chat.id); }}
                          className="p-1 rounded hover:bg-destructive/20 hover:text-destructive"
                          aria-label="Delete chat"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        {chats.length === 0 && (
          <p className="text-xs text-sidebar-foreground/40 text-center py-8">No conversations yet</p>
        )}
      </div>
    </div>
  );
}
