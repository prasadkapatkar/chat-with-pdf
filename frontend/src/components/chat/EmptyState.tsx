import { useChatStore } from '@/store/chat-store';
import { suggestedPrompts } from '@/data/mock-data';
import { FileText } from 'lucide-react';
import { motion } from 'framer-motion';

export function EmptyState() {
  const { sendMessage, createChat } = useChatStore();

  const handlePromptClick = (text: string) => {
    createChat();
    setTimeout(() => sendMessage(text), 50);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full px-4 py-12">
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4 }}
        className="text-center max-w-lg"
      >
        <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-5">
          <FileText className="h-7 w-7 text-primary" />
        </div>
        <h2 className="text-2xl font-display font-semibold mb-2">Chat with your PDFs</h2>
        <p className="text-muted-foreground text-sm mb-8">
          Upload a document and ask questions. Get instant insights powered by AI.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {suggestedPrompts.map((prompt, i) => (
            <motion.button
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: 0.1 + i * 0.05 }}
              onClick={() => handlePromptClick(prompt.text)}
              className="flex items-start gap-3 p-3.5 rounded-xl border border-border bg-card hover:bg-secondary/50 hover:border-primary/20 transition-all text-left group"
              aria-label={prompt.text}
            >
              <span className="text-lg mt-0.5">{prompt.icon}</span>
              <div>
                <p className="text-sm font-medium group-hover:text-primary transition-colors">{prompt.text}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{prompt.description}</p>
              </div>
            </motion.button>
          ))}
        </div>
      </motion.div>
    </div>
  );
}
