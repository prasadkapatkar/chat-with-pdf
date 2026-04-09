import { useState, useCallback, DragEvent, useEffect } from 'react';
import { useChatStore } from '@/store/chat-store';
import { PdfFile } from '@/types/chat';
import { Upload, FileText, X, Network, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { MindmapModal } from '@/components/mindmap/MindmapModal';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';

function formatFileSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(1) + ' MB';
}

function PdfFileCard({ pdf, isActive }: { pdf: PdfFile; isActive: boolean }) {
  const { setActivePdf, removePdf } = useChatStore();
  const [mindmapOpen, setMindmapOpen] = useState(false);
  console.log('[PdfFileCard] Render. PDF:', pdf.id, 'Mindmap len:', pdf.mindmap?.length);

  return (
    <>
      <motion.div
        layout
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, x: -20 }}
        className={cn(
          'rounded-xl border p-3 transition-all cursor-pointer group',
          isActive ? 'border-primary/40 bg-primary/5 shadow-sm' : 'border-border bg-card hover:border-primary/20'
        )}
        onClick={() => setActivePdf(pdf.id)}
        role="button"
        tabIndex={0}
        aria-label={`Select ${pdf.name}`}
      >
        <div className="flex items-start gap-3">
          <div className={cn(
            'h-9 w-9 rounded-lg flex items-center justify-center flex-shrink-0',
            pdf.status === 'processed' ? 'bg-primary/10' : 'bg-muted'
          )}>
            <FileText className={cn('h-4 w-4', pdf.status === 'processed' ? 'text-primary' : 'text-muted-foreground')} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{pdf.name}</p>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xs text-muted-foreground">{formatFileSize(pdf.size)}</span>
              <span className="text-xs text-muted-foreground">·</span>
              <span className="text-xs text-muted-foreground">{pdf.pages} pages</span>
            </div>
          </div>
          <button
            onClick={(e) => { e.stopPropagation(); removePdf(pdf.id); }}
            className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/10 hover:text-destructive transition-all"
            aria-label="Remove file"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {pdf.status === 'uploading' && (
          <div className="mt-2.5">
            <Progress value={pdf.progress} className="h-1.5" />
            <p className="text-[11px] text-muted-foreground mt-1">Uploading... {Math.round(pdf.progress)}%</p>
          </div>
        )}

        {pdf.status === 'processing' && (
          <div className="mt-2.5 flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 text-primary animate-spin" />
            <p className="text-[11px] text-primary font-medium">Processing document...</p>
          </div>
        )}

        {pdf.status === 'processed' && (
          <div className="mt-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Check className="h-3.5 w-3.5 text-primary" />
              <p className="text-[11px] text-primary font-medium">Ready</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => { e.stopPropagation(); setMindmapOpen(true); }}
              className="h-7 text-xs gap-1.5 rounded-lg"
              aria-label="Generate mindmap"
            >
              <Network className="h-3 w-3" />
              Mindmap
            </Button>
          </div>
        )}

        {pdf.status === 'error' && (
          <div className="mt-2.5 flex items-center gap-2">
            <div className="h-3.5 w-3.5 rounded-full bg-destructive/20 flex items-center justify-center flex-shrink-0">
              <X className="h-2 w-2 text-destructive" />
            </div>
            <p className="text-[11px] text-destructive font-medium">Upload failed</p>
          </div>
        )}
      </motion.div>
      <MindmapModal
        open={mindmapOpen}
        onOpenChange={setMindmapOpen}
        pdfName={pdf.name}
        chatId={pdf.chatId}
        pdfId={pdf.id}
        initialMindmapCode={pdf.mindmap}
        onUpdateMindmap={(code) => {
          // Update store (and thus UI) immediately
          // Backend is already updated by the generation API call
          // But we need to update the local store to reflect the new state so if reopened it shows
          useChatStore.getState().updatePdf(pdf.id, { mindmap: code });
        }}
      />
    </>
  );
}

export function PdfPanel() {
  const {
    pdfs,
    activePdfId,
    addPdf,
    activeChatId,
    llmProvider,
    setLlmProvider,
    selectedModel,
    setSelectedModel,
    sambanovaApiKey,
    setSambanovaApiKey,
    nResults,
    setNResults,
    ttsVoice,
    setTtsVoice,
    updatePdf
  } = useChatStore();

  const displayPdfs = activeChatId ? pdfs.filter(p => p.chatId === activeChatId) : [];
  const [isDragging, setIsDragging] = useState(false);
  const [models, setModels] = useState<any>({ ollama_models: [], providers: [], sambanova_models: [] });
  const [loading, setLoading] = useState(false);

  // Fetch available models on mount
  useEffect(() => {
    const fetchModels = async () => {
      try {
        setLoading(true);
        const response = await fetch('http://localhost:5000/api/models');
        const data = await response.json();
        setModels(data);
        // Set first Ollama model as default
        if (data.ollama_models.length > 0 && llmProvider === 'Ollama') {
          setSelectedModel(data.ollama_models[0]);
        }
      } catch (error) {
        console.error('Failed to fetch models:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchModels();
  }, []);

  // Update selected model when provider changes
  useEffect(() => {
    if (llmProvider === 'Ollama' && models.ollama_models.length > 0) {
      setSelectedModel(models.ollama_models[0]);
    } else if (llmProvider === 'Sambanova' && models.sambanova_models.length > 0) {
      setSelectedModel(models.sambanova_models[0]);
    }
  }, [llmProvider, models]);

  const handleDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      const files = Array.from(e.dataTransfer.files).filter((f) => f.type === 'application/pdf');
      files.forEach((f) => addPdf(f));
    },
    [addPdf]
  );

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    files.forEach((f) => addPdf(f));
    e.target.value = '';
  };

  return (
    <div className="flex flex-col h-full w-[380px] bg-sidebar">
      <div className="px-4 py-3 border-b border-sidebar-border">
        <h2 className="text-xs font-semibold text-sidebar-foreground/60 uppercase tracking-wider">Documents & Settings</h2>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* Upload zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragEnter={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'rounded-xl border-2 border-dashed p-6 text-center transition-all cursor-pointer',
            isDragging
              ? 'border-primary bg-primary/5 scale-[1.02]'
              : 'border-border hover:border-primary/30 hover:bg-secondary/30'
          )}
          role="button"
          tabIndex={0}
          aria-label="Upload PDF files"
        >
          <label className="cursor-pointer flex flex-col items-center gap-2">
            <div className={cn(
              'h-10 w-10 rounded-xl flex items-center justify-center transition-colors',
              isDragging ? 'bg-primary/10' : 'bg-muted'
            )}>
              <Upload className={cn('h-5 w-5', isDragging ? 'text-primary' : 'text-muted-foreground')} />
            </div>
            <div>
              <p className="text-sm font-medium">Drop PDFs here</p>
              <p className="text-xs text-muted-foreground mt-0.5">or click to browse</p>
            </div>
            <input type="file" accept=".pdf" multiple onChange={handleFileInput} className="hidden" aria-label="File upload input" />
          </label>
        </div>

        {/* File list */}
        <div>
          <h3 className="text-xs font-semibold text-sidebar-foreground/70 mb-2">Uploaded PDFs</h3>
          <AnimatePresence>
            {displayPdfs.length > 0 ? (
              displayPdfs.map((pdf) => (
                <PdfFileCard key={pdf.id} pdf={pdf} isActive={activePdfId === pdf.id} />
              ))
            ) : (
              <p className="text-xs text-muted-foreground">No PDFs uploaded for this chat</p>
            )}
          </AnimatePresence>
        </div>

        {/* LLM Settings */}
        <div className="border-t border-sidebar-border pt-4 space-y-3">
          <h3 className="text-xs font-semibold text-sidebar-foreground/70">LLM Settings</h3>

          <div className="space-y-1.5">
            <Label className="text-xs">Provider</Label>
            <Select value={llmProvider} onValueChange={setLlmProvider}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue placeholder="Select a provider" />
              </SelectTrigger>
              <SelectContent>
                {models.providers && models.providers.length > 0 ? (
                  models.providers.map((provider: string) => (
                    <SelectItem key={provider} value={provider}>{provider}</SelectItem>
                  ))
                ) : (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">No providers available</div>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Model</Label>
            <Select value={selectedModel} onValueChange={setSelectedModel} disabled={loading}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue placeholder={loading ? "Loading models..." : "Select a model"} />
              </SelectTrigger>
              <SelectContent>
                {(llmProvider === 'Ollama' ? models.ollama_models : models.sambanova_models)?.length > 0 ? (
                  (llmProvider === 'Ollama' ? models.ollama_models : models.sambanova_models).map((model: string) => (
                    <SelectItem key={model} value={model}>{model}</SelectItem>
                  ))
                ) : (
                  <div className="px-2 py-1.5 text-xs text-muted-foreground">No models available</div>
                )}
              </SelectContent>
            </Select>
          </div>

          {llmProvider === 'Sambanova' && (
            <div className="space-y-1.5">
              <Label className="text-xs">API Key</Label>
              <Input
                type="password"
                placeholder="Enter Sambanova API key"
                value={sambanovaApiKey}
                onChange={(e) => setSambanovaApiKey(e.target.value)}
                className="h-9 text-sm"
              />
            </div>
          )}

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <Label className="text-xs">Retrieved Documents</Label>
              <span className="text-xs font-medium text-primary">{nResults}</span>
            </div>
            <Slider
              value={[nResults]}
              onValueChange={(value) => setNResults(value[0])}
              min={5}
              max={15}
              step={1}
              className="w-full"
            />
          </div>
          <div className="space-y-1.5 pt-2 border-t border-sidebar-border">
            <Label className="text-xs">Voice (Text-to-Speech)</Label>
            <Select value={ttsVoice || 'en-US-AndrewNeural'} onValueChange={setTtsVoice}>
              <SelectTrigger className="h-9 text-sm">
                <SelectValue placeholder="Select a voice" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="en-US-JennyNeural">Female (Jenny)</SelectItem>
                <SelectItem value="en-US-AriaNeural">Female (Aria)</SelectItem>
                <SelectItem value="en-US-AvaNeural">Female (Ava)</SelectItem>
                <SelectItem value="en-US-GuyNeural">Male (Guy)</SelectItem>
                <SelectItem value="en-US-BrianNeural">Male (Brian)</SelectItem>
                <SelectItem value="en-US-AndrewNeural">Male (Andrew)</SelectItem>
              </SelectContent>
            </Select>
          </div>        </div>
      </div>
    </div>
  );
}
