import { useTheme } from '@/hooks/use-theme';
import { useChatStore } from '@/store/chat-store';
import { ChatHistorySidebar } from '@/components/sidebar/ChatHistorySidebar';
import { ChatPanel } from '@/components/chat/ChatPanel';
import { PdfPanel } from '@/components/pdf/PdfPanel';
import { Moon, Sun, PanelLeft, FileText, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { motion, AnimatePresence } from 'framer-motion';
import { useEffect } from 'react';

export function AppLayout() {
  const { isDark, toggle } = useTheme();
  const { sidebarOpen, pdfPanelOpen, toggleSidebar, togglePdfPanel, createChat, loadChatsFromBackend } = useChatStore();

  // Load chats from backend on mount
  useEffect(() => {
    loadChatsFromBackend();
  }, [loadChatsFromBackend]);

  return (
    <div className="flex h-screen flex-col bg-background text-foreground overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between h-13 px-4 border-b border-border bg-card/80 backdrop-blur-xl z-10 flex-shrink-0">
        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={toggleSidebar} aria-label="Toggle sidebar" className="h-9 w-9">
                <PanelLeft className="h-[18px] w-[18px]" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Toggle sidebar</TooltipContent>
          </Tooltip>
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-primary flex items-center justify-center">
              <FileText className="h-4 w-4 text-primary-foreground" />
            </div>
            <h1 className="text-base font-display font-semibold tracking-tight hidden sm:block">Chat with PDF</h1>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={() => createChat()} aria-label="New chat" className="h-9 w-9">
                <Plus className="h-[18px] w-[18px]" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">New chat</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={togglePdfPanel} aria-label="Toggle PDF panel" className="h-9 w-9">
                <FileText className="h-[18px] w-[18px]" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">PDF documents</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle theme" className="h-9 w-9">
                {isDark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">{isDark ? 'Light mode' : 'Dark mode'}</TooltipContent>
          </Tooltip>
        </div>
      </header>

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        <AnimatePresence initial={false}>
          {sidebarOpen && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 280, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeInOut' }}
              className="border-r border-border overflow-hidden flex-shrink-0"
            >
              <ChatHistorySidebar />
            </motion.div>
          )}
        </AnimatePresence>

        <ChatPanel />

        <AnimatePresence initial={false}>
          {pdfPanelOpen && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 380, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeInOut' }}
              className="border-l border-border overflow-hidden flex-shrink-0"
            >
              <PdfPanel />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
