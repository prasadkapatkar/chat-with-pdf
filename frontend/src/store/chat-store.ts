import { create } from 'zustand';
import { Chat, Message, PdfFile, AnalysisMode } from '@/types/chat';

const API_URL = 'http://localhost:5000/api';

// Utility functions for localStorage persistence
const CHAT_STORAGE_KEY = 'chat_history';
const SETTINGS_STORAGE_KEY = 'app_settings';

const loadChatsFromStorage = (): Chat[] => {
  try {
    const stored = localStorage.getItem(CHAT_STORAGE_KEY);
    if (!stored) return [];
    const chats = JSON.parse(stored);
    // Convert date strings back to Date objects, ensure no lingering streaming state
    return chats.map((chat: any) => ({
      ...chat,
      createdAt: new Date(chat.createdAt),
      updatedAt: new Date(chat.updatedAt),
      messages: chat.messages.map((msg: any) => ({
        ...msg,
        timestamp: new Date(msg.timestamp),
        isStreaming: false, // Override any stuck streaming state
      })),
    }));
  } catch (error) {
    console.error('Error loading chats from storage:', error);
    return [];
  }
};

const saveChatsToStorage = (chats: Chat[]) => {
  try {
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chats));
  } catch (error) {
    console.error('Error saving chats to storage:', error);
  }
};

interface ChatStore {
  chats: Chat[];
  activeChatId: string | null;
  pdfs: PdfFile[];
  activePdfId: string | null;
  analysisMode: AnalysisMode;
  sidebarOpen: boolean;
  pdfPanelOpen: boolean;
  streamingMessageId: string | null;
  llmProvider: string;
  selectedModel: string;
  sambanovaApiKey: string;
  nResults: number;
  ttsVoice: string;

  createChat: () => string;
  deleteChat: (id: string) => Promise<void>;
  renameChat: (id: string, title: string) => void;
  setActiveChat: (id: string) => Promise<void>;
  loadChatMessages: (id: string) => Promise<void>;
  sendMessage: (content: string) => Promise<void>;
  addPdf: (file: File) => void;
  removePdf: (id: string) => void;
  setActivePdf: (id: string) => void;
  setAnalysisMode: (mode: AnalysisMode) => void;
  setLlmProvider: (provider: string) => void;
  setSelectedModel: (model: string) => void;
  setSambanovaApiKey: (key: string) => void;
  setNResults: (n: number) => void;
  setTtsVoice: (voice: string) => void;
  toggleSidebar: () => void;
  togglePdfPanel: () => void;
  loadChatsFromBackend: () => Promise<void>;
  updatePdf: (id: string, updates: Partial<PdfFile>) => void;
}

export const useChatStore = create<ChatStore>((set, get) => ({
  chats: loadChatsFromStorage(),
  activeChatId: null,
  pdfs: [],
  activePdfId: null,
  analysisMode: 'simple',
  sidebarOpen: true,
  pdfPanelOpen: true,
  streamingMessageId: null,
  llmProvider: 'Ollama',
  selectedModel: '',
  sambanovaApiKey: '',
  nResults: 5,
  ttsVoice: 'en-US-AndrewNeural',

  updatePdf: (id, updates) => {
    console.log('[Store] updatePdf called for', id, 'updates:', Object.keys(updates));
    set((s) => ({
      pdfs: s.pdfs.map((p) => {
        if (p.id === id) {
          console.log('[Store] Updating PDF', id, 'New mindmap length:', (updates.mindmap || '').length);
          return { ...p, ...updates };
        }
        return p;
      }),
    }));
  },

  createChat: () => {
    const id = `chat-${Date.now()}`;
    const chat: Chat = {
      id,
      title: 'New conversation',
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      pdfIds: [],
    };
    set((s) => {
      const newChats = [chat, ...s.chats];
      saveChatsToStorage(newChats);
      return { chats: newChats, activeChatId: id, pdfPanelOpen: true };
    });
    return id;
  },

  deleteChat: async (id) => {
    // Delete from backend in the background
    try {
      await fetch(`${API_URL}/chats/${id}`, { method: 'DELETE' });
    } catch (error) {
      console.error('Error deleting chat from backend:', error);
    }

    set((s) => {
      const newChats = s.chats.filter((c) => c.id !== id);
      saveChatsToStorage(newChats);
      return {
        chats: newChats,
        activeChatId: s.activeChatId === id ? null : s.activeChatId,
      };
    });
  },

  renameChat: (id, title) => {
    set((s) => {
      const newChats = s.chats.map((c) =>
        c.id === id ? { ...c, title, updatedAt: new Date() } : c
      );
      saveChatsToStorage(newChats);

      // Update backend in the background
      fetch(`${API_URL}/chats/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      }).catch((error) => console.error('Error updating chat on backend:', error));

      return { chats: newChats };
    });
  },

  setActiveChat: async (id) => {
    set({ activeChatId: id, pdfPanelOpen: true });
    await get().loadChatMessages(id);
  },

  loadChatMessages: async (id) => {
    try {
      const response = await fetch(`${API_URL}/chats/${id}`);
      if (response.ok) {
        const data = await response.json();
        const chat = data.chat;

        // Update the chat in the store with full messages and PDFs
        set((s) => {
          const updatedChats = s.chats.map((c) =>
            c.id === id
              ? {
                ...c,
                messages: chat.messages.map((msg: any) => ({
                  ...msg,
                  timestamp: new Date(msg.timestamp),
                  isStreaming: false,
                })),
                pdfIds: chat.pdf_ids || c.pdfIds,
              }
              : c
          );
          saveChatsToStorage(updatedChats);
          return { chats: updatedChats };
        });

        // Load PDFs for this chat
        if (data.pdfs && data.pdfs.length > 0) {
          set((s) => {
            const pdfIds = new Set(s.pdfs.map((p) => p.id));
            const newPdfs = data.pdfs.map((pdf: any) => ({
              id: pdf.id,
              name: pdf.name,
              size: 0,
              pages: pdf.pages || 0,
              status: 'processed' as const,
              progress: 100,
              chatId: id,
              mindmap: pdf.mindmap,
            })).filter((p: PdfFile) => !pdfIds.has(p.id));

            return { pdfs: [...s.pdfs, ...newPdfs] };
          });
        }
      }
    } catch (error) {
      console.error('Error loading chat messages:', error);
    }
  },

  sendMessage: async (content) => {
    const state = get();
    let chatId = state.activeChatId;

    if (!chatId) {
      chatId = get().createChat();
      // Explicitly ensure the new chat is set as active
      set({ activeChatId: chatId });
    }

    const userMsg: Message = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content,
      timestamp: new Date(),
    };
    const aiMsg: Message = {
      id: `msg-${Date.now() + 1}`,
      role: 'ai',
      content: '',
      timestamp: new Date(),
      isStreaming: true,
    };

    // Update chat with user message
    set((s) => {
      const chat = s.chats.find((c) => c.id === chatId);
      const isFirst = chat && chat.messages.length === 0;
      const newChats = s.chats.map((c) =>
        c.id === chatId
          ? {
            ...c,
            title: isFirst ? content.slice(0, 40) + (content.length > 40 ? '...' : '') : c.title,
            messages: [...c.messages, userMsg, aiMsg],
            updatedAt: new Date(),
          }
          : c
      );
      saveChatsToStorage(newChats);
      return {
        chats: newChats,
        streamingMessageId: aiMsg.id,
      };
    });

    // Call backend API
    try {
      const currentChats = get().chats;
      const currentChat = currentChats.find((c) => c.id === chatId);
      const messages = currentChat?.messages || [];

      const response = await fetch(`${API_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: content,
          chat_id: chatId,
          messages: messages,
          llm_provider: state.llmProvider,
          selected_model: state.selectedModel,
          n_results: state.nResults,
          api_key: state.llmProvider === 'Sambanova' ? state.sambanovaApiKey : '',
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to get response');
      }

      const data = await response.json();
      const aiResponse = data.response;
      const metadata = data.metadata;

      // Ensure we just use the raw response without the appended footprint metadata text
      const formattedResponse = aiResponse;

      // Stream the response character by character
      let i = 0;
      const speed = state.analysisMode === 'simple' ? 12 : 25;
      const chunkSize = state.analysisMode === 'simple' ? 3 : 2;

      const interval = setInterval(() => {
        i += chunkSize;
        if (i >= formattedResponse.length) {
          clearInterval(interval);
          set((s) => {
            const newChats = s.chats.map((c) =>
              c.id === chatId
                ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === aiMsg.id ? { ...m, content: formattedResponse, isStreaming: false } : m
                  ),
                  updatedAt: new Date(),
                }
                : c
            );
            saveChatsToStorage(newChats);
            return {
              chats: newChats,
              streamingMessageId: null,
            };
          });
        } else {
          set((s) => ({
            chats: s.chats.map((c) =>
              c.id === chatId
                ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === aiMsg.id ? { ...m, content: formattedResponse.slice(0, i) } : m
                  ),
                }
                : c
            ),
          }));
        }
      }, speed);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'An error occurred';
      set((s) => {
        const newChats = s.chats.map((c) =>
          c.id === chatId
            ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === aiMsg.id
                  ? { ...m, content: `Error: ${errorMsg}`, isStreaming: false }
                  : m
              ),
              updatedAt: new Date(),
            }
            : c
        );
        saveChatsToStorage(newChats);
        return {
          chats: newChats,
          streamingMessageId: null,
        };
      });
    }
  },

  addPdf: async (file) => {
    const state = get();
    let chatId = state.activeChatId;

    if (!chatId) {
      chatId = get().createChat();
      // Explicitly ensure the new chat is set as active
      set({ activeChatId: chatId });
    }

    // Ensure the chat exists on the backend before uploading PDF
    try {
      console.log(`[addPdf] Ensuring chat ${chatId} exists on server...`);
      const ensureResponse = await fetch(`${API_URL}/ensure-chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          chat_id: chatId,
          title: 'New Chat',
        }),
      });

      if (!ensureResponse.ok) {
        const error = await ensureResponse.json();
        const errorMsg = error.error || 'Failed to create chat on server';
        console.error(`[addPdf] ✗ ensure-chat failed: ${errorMsg}`);
        throw new Error(errorMsg);
      }

      const ensureData = await ensureResponse.json();
      console.log(`[addPdf] ✓ Chat confirmed on server: ${ensureData.chat_id}`);
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.error(`[addPdf] ✗ Error ensuring chat on server: ${errorMsg}`);
      // Don't continue - chat creation failed and this is critical
      set((s) => ({
        pdfs: s.pdfs.map((p) => (p.id === id ? { ...p, status: 'error' as const } : p)),
      }));
      return;
    }

    const id = `pdf-${Date.now()}`;
    const pdf: PdfFile = {
      id,
      name: file.name,
      size: file.size,
      pages: 0,
      status: 'uploading',
      progress: 0,
      chatId,
    };
    set((s) => ({
      pdfs: [...s.pdfs, pdf],
      activePdfId: id,
    }));

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('chat_id', chatId);
      formData.append('processing_mode', 'Simple Processing');
      formData.append('chunk_size', '512');

      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
          const progress = (e.loaded / e.total) * 100;
          set((s) => ({
            pdfs: s.pdfs.map((p) => (p.id === id ? { ...p, progress: Math.min(progress, 99) } : p)),
          }));
        }
      });

      xhr.addEventListener('load', () => {
        if (xhr.status === 200) {
          const response = JSON.parse(xhr.responseText);
          set((s) => {
            const updatedPdfs = s.pdfs.map((p) =>
              p.id === id
                ? {
                  ...p,
                  status: 'processed' as const,
                  progress: 100,
                  pages: response.pages || 0,
                }
                : p
            );
            // Update chat with PDF ID
            const updatedChats = s.chats.map((c) =>
              c.id === chatId
                ? {
                  ...c,
                  pdfIds: [...(c.pdfIds || []), response.pdf_id],
                  updatedAt: new Date(),
                }
                : c
            );
            saveChatsToStorage(updatedChats);
            return { pdfs: updatedPdfs, chats: updatedChats };
          });
        } else {
          set((s) => ({
            pdfs: s.pdfs.map((p) => (p.id === id ? { ...p, status: 'error' as const } : p)),
          }));
        }
      });

      xhr.addEventListener('error', () => {
        set((s) => ({
          pdfs: s.pdfs.map((p) => (p.id === id ? { ...p, status: 'error' as const } : p)),
        }));
      });

      xhr.open('POST', `${API_URL}/upload-pdf`);
      xhr.send(formData);
    } catch (error) {
      set((s) => ({
        pdfs: s.pdfs.map((p) => (p.id === id ? { ...p, status: 'error' as const } : p)),
      }));
    }
  },

  removePdf: (id) => {
    set((s) => ({
      pdfs: s.pdfs.filter((p) => p.id !== id),
      activePdfId: s.activePdfId === id ? (s.pdfs[0]?.id ?? null) : s.activePdfId,
    }));
  },

  setActivePdf: (id) => set({ activePdfId: id }),
  setAnalysisMode: (mode) => set({ analysisMode: mode }),
  setLlmProvider: (provider) => set({ llmProvider: provider }),
  setSelectedModel: (model) => set({ selectedModel: model }),
  setSambanovaApiKey: (key) => set({ sambanovaApiKey: key }),
  setNResults: (n) => set({ nResults: n }),
  setTtsVoice: (voice) => set({ ttsVoice: voice }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  togglePdfPanel: () => set((s) => ({ pdfPanelOpen: !s.pdfPanelOpen })),

  loadChatsFromBackend: async () => {
    try {
      const response = await fetch(`${API_URL}/chats`);
      if (response.ok) {
        const data = await response.json();
        const chats = data.chats.map((chat: any) => ({
          ...chat,
          createdAt: new Date(chat.created_at),
          updatedAt: new Date(chat.updated_at),
          messages: [], // Messages loaded when opening a specific chat
          pdfIds: chat.pdf_ids,
        }));
        set((s) => {
          const existingIds = new Set(s.chats.map((c) => c.id));
          const newChats = chats.filter((c: Chat) => !existingIds.has(c.id));
          const mergedChats = [...newChats, ...s.chats];
          saveChatsToStorage(mergedChats);
          return { chats: mergedChats };
        });
      }
    } catch (error) {
      console.error('Error loading chats from backend:', error);
    }
  },
}));
