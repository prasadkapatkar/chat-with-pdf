import { Message } from '@/types/chat';
import { Bot, User, Volume2, Square } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { cn } from '@/lib/utils';
import { useState, useRef, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useChatStore } from '@/store/chat-store';

interface ChatMessageProps {
  message: Message;
}

export function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === 'user';
  const { ttsVoice } = useChatStore();
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingTTS, setIsLoadingTTS] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const toggleTTS = async () => {
    if (isPlaying) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsPlaying(false);
      return;
    }

    if (audioRef.current?.src) {
      // If we already have the audio, just play it
      try {
        await audioRef.current.play();
        setIsPlaying(true);
      } catch (e) {
        console.error("Audio playback failed", e);
      }
      return;
    }

    // Otherwise, fetch from the backend
    try {
      setIsLoadingTTS(true);
      const response = await fetch('http://localhost:5000/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: message.content, voice: ttsVoice || 'en-US-AndrewNeural' }),
      });

      if (!response.ok) throw new Error('Failed to generate speech');

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      
      const audio = new Audio(url);
      audio.onended = () => setIsPlaying(false);
      audioRef.current = audio;
      
      await audio.play();
      setIsPlaying(true);
    } catch (err) {
      console.error('Error generating TTS:', err);
    } finally {
      setIsLoadingTTS(false);
    }
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        URL.revokeObjectURL(audioRef.current.src);
      }
    };
  }, []);

  return (
    <div className={cn('flex gap-3 py-4 group', isUser ? 'justify-end' : 'justify-start')}>
      {!isUser && (
        <div className="flex-shrink-0 h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center mt-0.5">
          <Bot className="h-4 w-4 text-primary" />
        </div>
      )}
      <div
        className={cn(
          'max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed relative',
          isUser
            ? 'bg-primary text-primary-foreground rounded-br-md'
            : 'bg-secondary/60 text-foreground rounded-bl-md'
        )}
      >
        {!isUser && !message.isStreaming && (
          <div className="absolute right-2 -top-3 opacity-0 group-hover:opacity-100 transition-opacity">
            <Button 
              size="icon" 
              variant="secondary" 
              className={cn("h-7 w-7 rounded-full shadow-sm", isPlaying || isLoadingTTS ? "opacity-100" : "")} 
              onClick={toggleTTS} 
              disabled={isLoadingTTS}
              aria-label={isPlaying ? 'Stop reading' : 'Read aloud'}
            >
              {isLoadingTTS ? (
                <span className="h-3 w-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
              ) : isPlaying ? (
                <Square className="h-3 w-3 fill-current" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        )}
        {isUser ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : (
          <div className="prose prose-sm dark:prose-invert max-w-none prose-p:my-1.5 prose-headings:my-2 prose-li:my-0.5 prose-pre:my-2 prose-blockquote:my-2 prose-table:my-2">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                pre: ({ children }) => (
                  <pre className="bg-background/60 border border-border rounded-lg p-3 overflow-x-auto text-xs font-mono">
                    {children}
                  </pre>
                ),
                code: ({ className, children, ...props }) =>
                  className ? (
                    <code className="font-mono" {...props}>{children}</code>
                  ) : (
                    <code className="bg-primary/10 text-primary px-1.5 py-0.5 rounded text-xs font-mono" {...props}>
                      {children}
                    </code>
                  ),
                table: ({ children }) => (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-xs">{children}</table>
                  </div>
                ),
                th: ({ children }) => (
                  <th className="bg-muted px-3 py-1.5 text-left font-medium border-b border-border">{children}</th>
                ),
                td: ({ children }) => (
                  <td className="px-3 py-1.5 border-b border-border/50">{children}</td>
                ),
              }}
            >
              {message.content}
            </ReactMarkdown>
            {message.isStreaming && (
              <span className="inline-flex gap-1 ml-1 items-center">
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse [animation-delay:300ms]" />
              </span>
            )}
          </div>
        )}
      </div>
      {isUser && (
        <div className="flex-shrink-0 h-8 w-8 rounded-full bg-primary flex items-center justify-center mt-0.5">
          <User className="h-4 w-4 text-primary-foreground" />
        </div>
      )}
    </div>
  );
}
