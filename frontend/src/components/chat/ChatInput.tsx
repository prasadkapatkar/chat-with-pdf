import { useState, useRef, useEffect, useCallback, KeyboardEvent } from 'react';
import { useChatStore } from '@/store/chat-store';
import { useSpeechToText } from '@/hooks/use-speech-to-text';
import { Send, Mic, MicOff, Zap, Brain } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

export function ChatInput() {
  const [input, setInput] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { sendMessage, streamingMessageId, analysisMode, setAnalysisMode } = useChatStore();
  const { isListening, isProcessing, transcript, startListening, stopListening, resetTranscript, isSupported } = useSpeechToText();

  const isStreaming = !!streamingMessageId;

  // Sync speech transcript to input
  useEffect(() => {
    if (transcript) {
      setInput(transcript);
    }
  }, [transcript]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 160) + 'px';
    }
  }, [input]);

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text || isStreaming) return;
    sendMessage(text);
    setInput('');
    resetTranscript();
    if (isListening) stopListening();
  }, [input, isStreaming, sendMessage, resetTranscript, isListening, stopListening]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleMic = () => {
    if (isListening) {
      stopListening();
    } else {
      setInput('');
      resetTranscript();
      startListening();
    }
  };

  return (
    <div className="border-t border-border bg-card/50 backdrop-blur-sm px-4 py-3">
      <div className="max-w-3xl mx-auto space-y-2">
        {/* Mode selector */}
        <div className="flex items-center gap-1">
          <div className="inline-flex rounded-lg bg-secondary/80 p-0.5 text-xs">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => setAnalysisMode('simple')}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-all',
                    analysisMode === 'simple'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  aria-label="Simple mode"
                >
                  <Zap className="h-3.5 w-3.5" />
                  Simple
                </button>
              </TooltipTrigger>
              <TooltipContent>Fast, lightweight answers — great for quick lookups</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => setAnalysisMode('advanced')}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-all',
                    analysisMode === 'advanced'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  aria-label="Advanced mode"
                >
                  <Brain className="h-3.5 w-3.5" />
                  Advanced
                </button>
              </TooltipTrigger>
              <TooltipContent>Deep reasoning with detailed context analysis</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Input area */}
        <div className="relative flex items-end gap-2 rounded-xl border border-border bg-background p-2 shadow-sm focus-within:ring-2 focus-within:ring-ring/20 focus-within:border-primary/50 transition-all">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={isListening ? 'Listening...' : isProcessing ? 'Transcribing...' : 'Ask anything about your PDF...'}
            rows={1}
            className="flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground min-h-[36px] max-h-[160px] py-2 px-2"
            aria-label="Chat message input"
            disabled={isStreaming || isProcessing}
          />
          <div className="flex items-center gap-1 flex-shrink-0 pb-0.5">
            {isSupported && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggleMic}
                    className={cn(
                      'h-8 w-8 rounded-lg transition-all',
                      isListening && 'bg-destructive/10 text-destructive animate-pulse'
                    )}
                    aria-label={isListening ? 'Stop recording' : 'Start recording'}
                  >
                    {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{isListening ? 'Stop recording' : 'Voice input'}</TooltipContent>
              </Tooltip>
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  onClick={handleSend}
                  disabled={!input.trim() || isStreaming}
                  className="h-8 w-8 rounded-lg"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Send message</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground text-center">
          AI responses are simulated. Press Shift+Enter for new line.
        </p>
      </div>
    </div>
  );
}
