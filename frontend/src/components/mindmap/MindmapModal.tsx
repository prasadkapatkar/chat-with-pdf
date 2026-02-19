import { useEffect, useRef, useState, useCallback } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download, Image, FileJson, ZoomIn, ZoomOut, RotateCcw, Loader2, RefreshCw, LayoutTemplate, Maximize2, Minimize2, ArrowRight, ArrowDown } from 'lucide-react';
import { toast } from 'sonner';
import { useChatStore } from '@/store/chat-store';
import { cn } from '@/lib/utils'; // Assuming this exists, if not I'll remove it or use simple string concat

// Add global mermaid definition
declare global {
  interface Window {
    mermaid: any;
  }
}

interface MindmapModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pdfName: string;
  chatId?: string;
  pdfId?: string;
  initialMindmapCode?: string;
  onUpdateMindmap?: (code: string) => void;
}

// Helper to convert indented mindmap text to Mermaid Graph syntax
const convertMindmapToGraph = (mindmapCode: string, direction: 'LR' | 'TD') => {
  if (!mindmapCode) return '';

  const lines = mindmapCode.split('\n').filter(l => l.trim());
  let graph = `%%{init: {'theme': 'base', 'themeVariables': { 'lineColor': '#F3F4F6'}}}%%\n`; // Light gray line for dark mode
  graph += `graph ${direction}\n`;

  // Style definitions
  graph += `  classDef root fill:#f9f,stroke:#333,stroke-width:2px,color:black,font-size:16px;\n`;
  graph += `  classDef topic fill:#bbf,stroke:#333,stroke-width:1px,color:black;\n`;
  graph += `  classDef detail fill:#dfd,stroke:#333,stroke-width:1px,color:black;\n`;

  const stack: { indent: number; id: string }[] = [];
  let nodeIdCounter = 0;

  lines.forEach((line) => {
    if (line.trim() === 'mindmap') return;

    // Calculate indentation
    const indent = line.search(/\S/);
    const content = line.trim();

    // Clean content
    let label = content;
    let isRoot = false;

    // Check for root ((...))
    const rootMatch = content.match(/^\s*root\(\((.*)\)\)\s*$/);
    if (rootMatch) {
      label = rootMatch[1];
      isRoot = true;
    } else {
      // Handle other shapes if LLM outputted them, otherwise just text
      // Remove existing parens if any to avoid syntax error
      label = label.replace(/[\[\]\(\)]/g, '');
    }

    const nodeId = `node${nodeIdCounter++}`;

    // Determine parent
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }

    const parent = stack.length > 0 ? stack[stack.length - 1] : null;

    // Add Node
    if (isRoot) {
      graph += `  ${nodeId}(("${label}")):::root\n`;
    } else {
      // Determine style based on depth roughly
      const depth = stack.length;
      const styleClass = depth === 1 ? 'topic' : 'detail';
      graph += `  ${nodeId}["${label}"]:::${styleClass}\n`;
    }

    // Add Edge
    if (parent) {
      graph += `  ${parent.id} --> ${nodeId}\n`;
    }

    stack.push({ indent, id: nodeId });
  });

  return graph;
};

export function MindmapModal({
  open,
  onOpenChange,
  pdfName,
  chatId,
  pdfId,
  initialMindmapCode,
  onUpdateMindmap
}: MindmapModalProps) {
  const { llmProvider, selectedModel } = useChatStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mindmapCode, setMindmapCode] = useState<string>('');
  const [mermaidLoaded, setMermaidLoaded] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const lastPos = useRef({ x: 0, y: 0 });

  // View Controls
  const [layout, setLayout] = useState<'LR' | 'TD'>('LR');
  const [isFullScreen, setIsFullScreen] = useState(false);

  // Load Mermaid from CDN
  useEffect(() => {
    if (window.mermaid) {
      setMermaidLoaded(true);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js';
    script.onload = () => {
      window.mermaid.initialize({
        startOnLoad: false,
        theme: 'base',
        securityLevel: 'loose',
        // flowcharts config
        flowchart: { curve: 'basis' }
      });
      setMermaidLoaded(true);
    };
    document.body.appendChild(script);
  }, []);

  const generateMindmap = async () => {
    console.log('[MindmapModal] Generate called. ChatID:', chatId, 'Open:', open);
    if (!chatId) {
      console.error('[MindmapModal] Missing chatId');
      setError('Missing chat context');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setMindmapCode('');

      const response = await fetch('http://localhost:5000/api/generate-mindmap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          pdf_id: pdfId,
          selected_model: selectedModel,
          llm_provider: llmProvider
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to generate mindmap');
      }

      let code = data.mindmap;
      // Cleanup common markdown artifacts
      code = code.replace(/```mermaid/g, '').replace(/```/g, '').trim();
      setMindmapCode(code);

      // Update store/persistence
      if (onUpdateMindmap) {
        onUpdateMindmap(code);
      }

    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Generate on open if empty and no initial code
  useEffect(() => {
    if (open && chatId && !mindmapCode && !initialMindmapCode && !loading && !error) {
      generateMindmap();
    }
  }, [open, chatId]);

  // Sync with prop when it changes
  useEffect(() => {
    if (initialMindmapCode && initialMindmapCode !== mindmapCode) {
      setMindmapCode(initialMindmapCode);
    }
  }, [initialMindmapCode]);

  // Render mermaid when code changes use a ref callback to ensure node exists
  const renderMermaid = useCallback(async (node: HTMLDivElement | null) => {
    if (node && open && mermaidLoaded && mindmapCode) {
      containerRef.current = node; // Update ref for other usages
      try {
        node.innerHTML = '';
        const id = `mermaid-${Date.now()}`;

        // Convert to Graph syntax
        const graphCode = convertMindmapToGraph(mindmapCode, layout);

        const { svg } = await window.mermaid.render(id, graphCode);
        node.innerHTML = svg;
        const svgElement = node.querySelector('svg');
        if (svgElement) {
          svgElement.style.height = '100%';
          svgElement.style.width = '100%';
        }
      } catch (err) {
        console.error('Mermaid render error:', err);
        setError('Failed to render visual. Syntax error.');
        if (!node.innerHTML) {
          node.innerHTML = '<div class="text-red-500 text-sm p-4">Failed to render visual. Try Regenerating.</div>';
        }
      }
    }
  }, [open, mermaidLoaded, mindmapCode, layout]); // Re-render on layout change

  // Trigger re-render if dependencies change
  useEffect(() => {
    if (containerRef.current) {
      renderMermaid(containerRef.current);
    }
  }, [renderMermaid]);

  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.2, 3));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 0.2, 0.3));
  const handleReset = () => { setZoom(1); setPan({ x: 0, y: 0 }); };

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    setIsPanning(true);
    lastPos.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isPanning) return;
    setPan((p) => ({
      x: p.x + (e.clientX - lastPos.current.x),
      y: p.y + (e.clientY - lastPos.current.y),
    }));
    lastPos.current = { x: e.clientX, y: e.clientY };
  }, [isPanning]);

  const handleMouseUp = useCallback(() => setIsPanning(false), []);

  const exportPng = () => {
    const svg = containerRef.current?.querySelector('svg');
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement('canvas');
    const bbox = svg.getBBox();

    canvas.width = bbox.width + 100;
    canvas.height = bbox.height + 100;
    const ctx = canvas.getContext('2d')!;

    const img = new window.Image();
    img.onload = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 50, 50);
      const a = document.createElement('a');
      a.download = `mindmap-${pdfName.replace('.pdf', '')}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
      toast.success('PNG exported');
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
  };

  const exportJson = () => {
    const blob = new Blob([mindmapCode], { type: 'text/plain' });
    const a = document.createElement('a');
    a.download = `mindmap-${pdfName.replace('.pdf', '')}.mermaid`;
    a.href = URL.createObjectURL(blob);
    a.click();
    toast.success('Mermaid source exported');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={isFullScreen ? "max-w-[100vw] w-screen h-screen flex flex-col p-0 gap-0 border-0 rounded-none" : "max-w-4xl h-[80vh] flex flex-col p-0 gap-0"}>
        <DialogHeader className="px-5 pr-14 py-3 border-b border-border flex-shrink-0 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-base font-display flex items-center gap-2">
              Mindmap — {pdfName}
              {loading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
            </DialogTitle>
            <div className="flex items-center gap-1">

              {/* Layout Toggles */}
              <div className="flex items-center border rounded-md mr-2">
                <Button
                  variant={layout === 'LR' ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setLayout('LR')}
                  className="h-7 w-8 p-0 rounded-r-none"
                  title="Horizontal"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant={layout === 'TD' ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setLayout('TD')}
                  className="h-7 w-8 p-0 rounded-l-none"
                  title="Vertical"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
              </div>

              <Button variant="outline" size="sm" onClick={() => generateMindmap()} disabled={loading} className="h-7 gap-1.5" aria-label="Regenerate">
                <RefreshCw className={loading ? "animate-spin h-3.5 w-3.5" : "h-3.5 w-3.5"} />
                <span className="hidden sm:inline text-xs">Regenerate</span>
              </Button>
              <div className="w-px h-5 bg-border mx-1" />
              <Button variant="outline" size="sm" onClick={handleZoomOut} className="h-7 w-7 p-0" aria-label="Zoom out">
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <span className="text-xs text-muted-foreground w-10 text-center">{Math.round(zoom * 100)}%</span>
              <Button variant="outline" size="sm" onClick={handleZoomIn} className="h-7 w-7 p-0" aria-label="Zoom in">
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              <Button variant="outline" size="sm" onClick={handleReset} className="h-7 w-7 p-0" aria-label="Reset view">
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>

              <div className="w-px h-5 bg-border mx-1" />

              {/* Export Buttons */}
              <Button variant="outline" size="sm" onClick={exportPng} className="h-7 text-xs gap-1" aria-label="Export PNG">
                <Image className="h-3 w-3" /> PNG
              </Button>

              {/* Full Screen Toggle */}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsFullScreen(!isFullScreen)}
                className="h-7 w-7 p-0 ml-1"
                title={isFullScreen ? "Exit Fullscreen" : "Fullscreen"}
              >
                {isFullScreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </Button>

            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-hidden relative bg-secondary/10">
          {loading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/50 backdrop-blur-sm z-10">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground font-medium animate-pulse">Generating mindmap with {llmProvider}...</p>
            </div>
          ) : error ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="h-10 w-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <RefreshCw className="h-5 w-5 text-destructive" />
              </div>
              <p className="text-sm font-medium text-destructive">{error}</p>
              <Button variant="outline" onClick={() => generateMindmap()}>Try Again</Button>
            </div>
          ) : (
            <div
              className="w-full h-full cursor-grab active:cursor-grabbing overflow-hidden flex items-center justify-center"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              <div
                ref={renderMermaid}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transition: isPanning ? 'none' : 'transform 0.2s ease-out'
                }}
                className="origin-center"
              />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
