import { useRef, useEffect } from 'react';
import { useChatStore } from '@/store/chat-store';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { EmptyState } from './EmptyState';
import { motion } from 'framer-motion';

export function ChatPanel() {
  const { chats, activeChatId } = useChatStore();
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeChat = chats.find((c) => c.id === activeChatId);
  const messages = activeChat?.messages ?? [];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, messages[messages.length - 1]?.content]);

  return (
    <div className="flex flex-1 flex-col min-w-0">
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="max-w-3xl mx-auto px-4 py-6 space-y-1">
            {messages.map((msg, i) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: i === messages.length - 1 ? 0.05 : 0 }}
              >
                <ChatMessage message={msg} />
              </motion.div>
            ))}
          </div>
        )}
      </div>
      <ChatInput />
    </div>
  );
}
