export interface Message {
  id: string;
  role: 'user' | 'ai';
  content: string;
  timestamp: Date;
  isStreaming?: boolean;
}

export interface Chat {
  id: string;
  title: string;
  messages: Message[];
  createdAt: Date;
  updatedAt: Date;
  pdfIds?: string[];
}

export interface PdfFile {
  id: string;
  name: string;
  size: number;
  pages: number;
  status: 'uploading' | 'processing' | 'processed' | 'error';
  progress: number;
  mindmap?: string; // Stored mindmap code
  chatId?: string;
}

export type AnalysisMode = 'simple' | 'advanced';

export interface MindmapNode {
  id: string;
  label: string;
  children?: MindmapNode[];
}
