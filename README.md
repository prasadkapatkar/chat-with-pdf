# Chat with PDF — Locally

A full-stack, privacy-first application that lets you have intelligent, voice-enabled conversations with your PDF documents using local LLMs (via Ollama) or cloud providers (SambaNova). No data leaves your machine unless you explicitly use a cloud provider.

---

## Table of Contents

- [Features](#features)
- [Architecture Overview](#architecture-overview)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Backend Deep Dive](#backend-deep-dive)
  - [PDF Processing Pipeline](#pdf-processing-pipeline)
  - [Embedding & Vector Storage](#embedding--vector-storage)
  - [RAG System](#rag-system)
  - [LLM Inference](#llm-inference)
  - [Chat Persistence](#chat-persistence)
  - [Voice Features (STT & TTS)](#voice-features-stt--tts)
  - [API Reference](#api-reference)
- [Frontend Deep Dive](#frontend-deep-dive)
  - [Application Layout](#application-layout)
  - [State Management](#state-management)
  - [Chat Components](#chat-components)
  - [Voice Integration (UI)](#voice-integration-ui)
  - [Mindmap Feature](#mindmap-feature)
- [Models & AI Components](#models--ai-components)
- [Setup & Installation](#setup--installation)
- [Configuration](#configuration)
- [Data Flow (End-to-End)](#data-flow-end-to-end)

---

## Features

| Feature | Description |
|---|---|
| **Multi-PDF Chat** | Upload and chat with one or multiple PDFs per session |
| **Hybrid RAG** | BM25 + semantic similarity re-ranking for accurate document retrieval |
| **Dual Processing Modes** | Simple (fast, pymupdf4llm) and Advanced (AI-powered layout, Marker) |
| **Dual LLM Providers** | Local (Ollama) or cloud (SambaNova AI) with model selection |
| **Mindmap Generation** | Auto-generates a visual Mermaid mindmap from your PDF content |
| **Speech-to-Text (STT)** | Record your question with a microphone; transcribed locally via Faster-Whisper |
| **Text-to-Speech (TTS)** | AI responses are read aloud using Microsoft Edge TTS neural voices |
| **Voice Selection** | Choose from 6 high-quality neural voices (male & female) |
| **Chat History** | All chats and messages are persisted in a local SQLite database |
| **Export Chat as PDF** | Download your entire conversation as a formatted PDF file |
| **Dark/Light Theme** | Responsive UI with full theme switching support |

---

## Architecture Overview

```
┌────────────────────────────────────────────────────────────────────────────┐
│                         React + Vite Frontend                              │
│  ┌───────────────┐  ┌────────────────────┐  ┌────────────────────────────┐│
│  │ Chat History  │  │   Chat Panel        │  │     PDF Panel              ││
│  │ Sidebar       │  │ (Messages + Input)  │  │ (Upload, Settings, Voice)  ││
│  └───────────────┘  └────────────────────┘  └────────────────────────────┘│
│              │               │ Zustand State              │                 │
│              └───────────────┴────────────────────────────┘                │
└───────────────────────────────────────┬────────────────────────────────────┘
                                        │ HTTP (REST API @ :5000)
┌───────────────────────────────────────▼────────────────────────────────────┐
│                       Flask Backend (Python)                               │
│                                                                             │
│  POST /api/upload-pdf     ─────►  PDF Parser (pymupdf4llm / Marker)        │
│                                        │                                   │
│                                        ▼                                   │
│                              Text Chunker (LangChain)                      │
│                                        │                                   │
│                                        ▼                                   │
│                            Embeddings (nomic-embed-text via Ollama)        │
│                                        │                                   │
│                                        ▼                                   │
│                           ChromaDB (Persistent Vector Store)               │
│                                                                             │
│  POST /api/chat           ─────►  Retrieve Chunks (ChromaDB)               │
│                                        │                                   │
│                                        ▼                                   │
│                            Re-rank (BM25 + Cosine Similarity)              │
│                                        │                                   │
│                                        ▼                                   │
│                          LLM Inference (Ollama or SambaNova)               │
│                                        │                                   │
│                                        ▼                                   │
│                            Response  ──► SQLite (ChatDatabase)             │
│                                                                             │
│  POST /api/stt            ─────►  Faster-Whisper (local speech-to-text)    │
│  POST /api/tts            ─────►  Edge-TTS (neural text-to-speech)         │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## Tech Stack

### Backend

| Library / Tool | Purpose |
|---|---|
| **Flask** | REST API web server |
| **Flask-CORS** | Cross-origin resource sharing |
| **ChromaDB** | Persistent local vector database |
| **LangChain** | Text splitting, embeddings interface, Chroma integration |
| **langchain-ollama** | Ollama embedding model integration |
| **Ollama** | Local LLM runner (models: Mistral, DeepSeek, Llama, etc.) |
| **pymupdf4llm** | Fast PDF-to-Markdown conversion (Simple mode) |
| **Marker** | High-quality AI-assisted PDF layout parsing (Advanced mode) |
| **rank_bm25** | BM25 sparse retrieval for hybrid re-ranking |
| **NumPy** | Cosine similarity computation for semantic re-ranking |
| **tiktoken** | Token counting for input/output cost awareness |
| **NLTK** | Word tokenization for BM25 |
| **faster-whisper** | Local Speech-to-Text transcription (Whisper base model) |
| **edge-tts** | Microsoft Edge neural Text-to-Speech (free, cloud-based) |
| **reportlab** | Generating PDF exports of chat history |
| **PyPDF2** | Reading PDF page counts |
| **SQLite** (via Python `sqlite3`) | Persistent storage for chats, messages, PDFs |
| **python-dotenv** | Environment variable management |

### Frontend

| Library / Tool | Purpose |
|---|---|
| **React 18** | UI framework |
| **Vite** | Build tool and development server |
| **TypeScript** | Type-safe JavaScript |
| **Zustand** | Lightweight global state management |
| **Tailwind CSS** | Utility-first styling |
| **Radix UI** | Accessible, unstyled UI component primitives |
| **shadcn/ui** | Pre-built component library on top of Radix |
| **Framer Motion** | Layout animations and transitions |
| **react-markdown + remark-gfm** | Markdown rendering with GFM support |
| **lucide-react** | Icon library |
| **MediaRecorder API** | Browser-native audio capture for voice input |

---

## Project Structure

```
Chat-with-PDF-Locally/
├── backend/
│   ├── app.py                # Main Flask application & all API routes
│   ├── rag.py                # RAG pipeline: retrieval, re-ranking, response gen
│   ├── llm_inference.py      # LLM abstraction for Ollama and SambaNova
│   ├── chat_persistence.py   # SQLite database layer for chats/messages/PDFs
│   ├── md_convertor.py       # PDF-to-Markdown conversion using Marker
│   ├── requirements.txt      # Python dependencies
│   ├── chat_env/             # Python virtual environment
│   ├── PDF_ChromaDB/         # Persisted ChromaDB vector store data
│   └── tmp/                  # Temporary uploads and TTS audio files
│
└── frontend/
    ├── src/
    │   ├── components/
    │   │   ├── chat/
    │   │   │   ├── ChatPanel.tsx       # Message list container
    │   │   │   ├── ChatMessage.tsx     # Individual message bubble + TTS button
    │   │   │   ├── ChatInput.tsx       # Text/voice input bar
    │   │   │   └── EmptyState.tsx      # Empty chat placeholder
    │   │   ├── sidebar/
    │   │   │   └── ChatHistorySidebar.tsx  # Chat list + creation/rename/delete
    │   │   ├── pdf/
    │   │   │   └── PdfPanel.tsx        # PDF upload, settings, mindmap trigger
    │   │   ├── mindmap/
    │   │   │   └── MindmapModal.tsx    # Mermaid mindmap preview modal
    │   │   ├── layout/
    │   │   │   └── AppLayout.tsx       # Three-panel responsive layout
    │   │   └── ui/                     # shadcn/ui reusable components
    │   ├── hooks/
    │   │   ├── use-speech-to-text.ts   # Voice recording → backend STT hook
    │   │   └── use-theme.ts            # Dark/light mode toggle
    │   ├── store/
    │   │   └── chat-store.ts           # Zustand global state store
    │   ├── types/
    │   │   └── chat.ts                 # TypeScript interfaces (Message, Chat, etc.)
    │   └── pages/
    │       └── Index.tsx               # App entry point
    ├── package.json
    └── vite.config.ts
```

---

## Backend Deep Dive

### PDF Processing Pipeline

When a PDF is uploaded via `POST /api/upload-pdf`, the backend processes it through the following stages:

#### Stage 1: Mode Selection

Two processing modes are available, selectable per-upload via the `processing_mode` field:

**Simple Processing** (default, fast)
- Uses `pymupdf4llm.to_markdown()` to extract the PDF content as clean Markdown.
- Does not require GPU. Very fast, suitable for most text-based PDFs.
- Drawback: may struggle with complex layouts, tables, or heavily formatted documents.

**Advanced Processing** (slower, higher quality)
- Uses the `Marker` library (`marker-pdf`) which employs a vision-language model pipeline.
- Performs layout analysis, OCR, table extraction, and figure captioning.
- The `PdfConverter` from Marker processes the file using `create_model_dict()` which loads neural models for layout and OCR.
- Results are saved as structured Markdown by `Convert2Markdown.pdf_to_markdown()`.
- Image references are stripped from the output for clean text processing.

#### Stage 2: Text Chunking

The extracted Markdown is split using LangChain's `RecursiveCharacterTextSplitter`:

```python
text_splitter = RecursiveCharacterTextSplitter(
    chunk_size=chunk_size,   # Default: 512 tokens (configurable per upload)
    chunk_overlap=100        # 100 token overlap to preserve context across chunks
)
```

Overlap ensures that information at chunk boundaries is not lost during retrieval.

#### Stage 3: Embedding & Indexing

Each text chunk is converted into a vector embedding using:
- **Model**: `nomic-embed-text:latest` running via Ollama locally.
- **Interface**: LangChain's `OllamaEmbeddings` wrapper.

The embeddings are stored in **ChromaDB** (a persistent local vector database) under a unique collection name derived from both the chat ID and the PDF ID:

```
collection_name = f"chat_{chat_id}_pdf_{pdf_id}".replace('-', '_')
```

This scoping ensures that each PDF's vectors are isolated per chat, allowing multiple PDFs per chat without cross-contamination.

---

### Embedding & Vector Storage

**Model**: `nomic-embed-text:latest` by Nomic AI
- Dimensionality: 768
- A high-quality embedding model optimized for retrieval tasks
- Runs entirely locally via Ollama

**ChromaDB**:
- All collections are persisted in the `./PDF_ChromaDB/` directory
- Uses `chromadb.PersistentClient` for durability across server restarts
- Each PDF gets its own named collection for isolated retrieval

---

### RAG System

The `RAGSystem` class in `rag.py` implements the full retrieval-augmented generation pipeline.

#### Retrieval (`_retrieve`)

1. The user's query is first embedded using `nomic-embed-text`.
2. ChromaDB performs an approximate nearest-neighbor (ANN) search over the stored PDF chunks.
3. Returns a configurable number of results (`n_results`, default 5, adjustable up to 15 via UI).
4. For multi-PDF chats, retrieval is done across **all** associated collections, and results are aggregated before re-ranking.

#### Hybrid Re-ranking (`_rerank_docs`)

Raw retrieved chunks are re-ranked using a **hybrid scoring strategy**, combining:

1. **BM25 (sparse lexical matching)** — Tokenizes both chunks and the query, then scores keyword overlap using `rank_bm25.BM25Okapi`. Weight: **30%**
2. **Semantic Similarity (dense vector matching)** — Computes cosine similarity between the query embedding and each chunk's embedding using NumPy dot products and norms. Weight: **70%**

```python
combined_scores = (0.7 * semantic_scores) + (0.3 * bm25_scores)
```

This hybrid approach delivers better precision than pure vector search and better recall than pure BM25, reducing hallucinations and irrelevant responses.

#### Prompt Construction (`_get_prompt`)

The top-k re-ranked chunks are formatted into a structured prompt with clear instructions:

```
You are an AI assistant specialized in answering questions based ONLY on the
provided context. The context is structured with sections separated by `########`.

Context: [top-k retrieved chunks]
Question: [user query]
Instructions:
  - Answer concisely and accurately using only the given context.
  - Combine information from multiple sections if needed.
  - Answer directly and concisely.
Answer:
```

The strict grounding instruction minimizes hallucinations by forcing the model to rely only on retrieved document content.

#### Mindmap Generation (`generate_mindmap`)

When a mindmap is requested, the RAG system retrieves a broad set of chunks (all available) and asks the LLM to produce a **Mermaid.js mindmap diagram** in its specific syntax. The LLM output is validated and returned as a string rendered by the frontend's `MindmapModal`.

---

### LLM Inference

The `LLMInference` class in `llm_inference.py` provides a unified interface for two providers:

#### Ollama (Local)

```python
response = ollama.chat(
    model=model_name,
    messages=[{"role": "user", "content": prompt}]
)
```

- Runs entirely on local hardware (CPU or GPU depending on Ollama configuration).
- Supported models include Mistral, Llama, DeepSeek, Qwen, and any model pulled via `ollama pull`.
- The Ollama executable path is configured via environment variable.

#### SambaNova (Cloud)

```python
response = requests.post(
    url="https://api.sambanova.ai/v1/chat/completions",
    headers={"Authorization": f"Bearer {API_KEY}"},
    data=json.dumps({"model": model_name, "messages": [...]})
)
```

Supported SambaNova models:
- `DeepSeek-R1-Distill-Llama-70B`
- `DeepSeek-V3-0324`
- `DeepSeek-R1`
- `Qwen3-32B`
- `QwQ-32B`

Requires a `API_KEY` environment variable set in a `.env` file.

#### Response Post-Processing

Thinking-model outputs (e.g., DeepSeek-R1) may include internal `<think>` reasoning traces. The `remove_tags()` function in `app.py` uses a regex to strip these, returning only the final clean answer to the user.

---

### Chat Persistence

`chat_persistence.py` implements a full SQLite-based storage layer using Python's built-in `sqlite3` module.

#### Database Schema

```
chats
  ├── id (TEXT PRIMARY KEY)
  ├── title (TEXT)
  ├── created_at (TEXT)
  └── updated_at (TEXT)

messages
  ├── id (INTEGER PRIMARY KEY)
  ├── chat_id (TEXT → chats.id, CASCADE DELETE)
  ├── role (TEXT: 'user' | 'ai')
  ├── content (TEXT)
  ├── metadata (TEXT JSON)
  └── timestamp (TEXT)

pdfs
  ├── id (TEXT PRIMARY KEY)
  ├── chat_id (TEXT → chats.id, CASCADE DELETE)
  ├── name (TEXT)
  ├── file_path (TEXT)
  ├── pages (INTEGER)
  ├── collection_name (TEXT)
  ├── mindmap (TEXT, nullable)
  └── created_at (TEXT)
```

`CASCADE DELETE` ensures that when a chat is deleted, all its messages and PDFs are automatically cleaned up. ChromaDB collections are also deleted by `app.py`'s delete endpoint.

---

### Voice Features (STT & TTS)

#### Speech-to-Text — Faster Whisper

**Library**: `faster-whisper`
**Model**: `base` (multilingual, ~150MB)
**Execution**: CPU (`compute_type="int8"` for memory efficiency)

The model is **lazily initialized** on the first request to avoid startup overhead. It is kept in memory as a global singleton for subsequent requests.

**Endpoint**: `POST /api/stt`
- Accepts a `multipart/form-data` request with an `audio` field (WebM format from browser `MediaRecorder`).
- Saves the file to `./tmp/temp_stt_<uuid>.webm`.
- Transcribes using `model.transcribe(path, beam_size=5)`.
- Deletes the temp file after transcription.
- Returns: `{"text": "transcribed string"}`

The Whisper `base` model can be upgraded to `small`, `medium`, or `large-v3` by changing the model name in `app.py` for higher accuracy at the cost of more memory and compute.

#### Text-to-Speech — Edge TTS

**Library**: `edge-tts`
**Engine**: Microsoft Edge neural TTS (free; requires internet)

**Endpoint**: `POST /api/tts`
- Accepts JSON `{"text": "...", "voice": "en-US-AndrewNeural"}`.
- Generates the audio asynchronously using `edge_tts.Communicate` and saves to `./tmp/tts_response_<uuid>.mp3`.
- Returns the `.mp3` audio file as a binary response (`audio/mpeg`).

**Available Voices**:

| Voice ID | Gender | Description |
|---|---|---|
| `en-US-AndrewNeural` | Male | **Default** — Natural, conversational tone |
| `en-US-BrianNeural` | Male | Deep, professional tone |
| `en-US-GuyNeural` | Male | Warm, friendly voice |
| `en-US-JennyNeural` | Female | Natural, expressive voice |
| `en-US-AriaNeural` | Female | Professional, clear delivery |
| `en-US-AvaNeural` | Female | Soft, engaging tone |

---

### API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/models` | List available Ollama + SambaNova models |
| `POST` | `/api/ensure-chat` | Create or verify a chat session exists |
| `POST` | `/api/upload-pdf` | Upload and process a PDF into vector DB |
| `POST` | `/api/chat` | Send a message and retrieve a RAG-powered response |
| `GET` | `/api/chats` | Get all chats (metadata only) |
| `GET` | `/api/chats/<id>` | Get a chat with full message history |
| `POST` | `/api/chats` | Create a new chat |
| `PUT` | `/api/chats/<id>` | Update chat title or messages |
| `DELETE` | `/api/chats/<id>` | Delete a chat and all its resources |
| `GET` | `/api/download-pdf/<id>` | Export a chat's conversation as PDF |
| `POST` | `/api/generate-mindmap` | Generate a Mermaid mindmap for a PDF |
| `POST` | `/api/delete-collection` | Wipe the ChromaDB collection |
| `POST` | `/api/stt` | Speech-to-Text: audio file → text transcript |
| `POST` | `/api/tts` | Text-to-Speech: text → MP3 audio stream |

---

## Frontend Deep Dive

### Application Layout

The app uses a **three-panel layout** managed via `AppLayout.tsx`:

```
┌─────────────────────┬──────────────────────────┬──────────────────┐
│  Chat History       │      Chat Panel           │   PDF Panel      │
│  Sidebar (280px)    │    (flex-grow)            │    (380px)       │
│  - Chat list        │    - Message feed         │    - Upload area │
│  - Create/Delete    │    - Input bar            │    - LLM settings│
│  - Rename           │    - STT mic button       │    - Voice picker│
│                     │    - TTS read-aloud        │    - Mindmap btn │
└─────────────────────┴──────────────────────────┴──────────────────┘
```

Both sidebars are animated (Framer Motion) and can be toggled via header buttons. The layout is fully responsive.

### State Management

All application state is managed in a single **Zustand store** (`chat-store.ts`):

| State Field | Type | Purpose |
|---|---|---|
| `chats` | `Chat[]` | All chat sessions including messages |
| `activeChatId` | `string \| null` | Currently open chat |
| `pdfs` | `PdfFile[]` | In-memory PDF file state with upload progress |
| `streamingMessageId` | `string \| null` | ID of currently streaming AI message |
| `analysisMode` | `'simple' \| 'advanced'` | Query/RAG mode selection |
| `llmProvider` | `string` | `'Ollama'` or `'Sambanova'` |
| `selectedModel` | `string` | Active LLM model name |
| `sambanovaApiKey` | `string` | API key for cloud provider (not persisted) |
| `nResults` | `number` | Number of document chunks to retrieve (5–15) |
| `ttsVoice` | `string` | Active TTS neural voice ID |
| `sidebarOpen` | `boolean` | Left sidebar visibility |
| `pdfPanelOpen` | `boolean` | Right PDF panel visibility |

**Persistence strategy**:
- Chat history (messages, titles) is synced with both **localStorage** (for instant load) and the **backend SQLite database** (for cross-session persistence).
- On app load, `loadChatsFromBackend()` fetches all chats from the API; message bodies are loaded lazily when a chat is opened via `loadChatMessages()`.

### Chat Components

#### `ChatMessage.tsx`

- Renders user messages in a right-aligned primary-colored bubble.
- Renders AI responses in a left-aligned secondary bubble with full **Markdown rendering** (using `react-markdown` + `remark-gfm`), supporting tables, code blocks, headers, and lists.
- Shows a pulsing dot indicator during streaming.
- Includes a **"Read Aloud"** button (Volume icon) that appears on hover for AI messages:
  - Lazily fetches TTS audio from `/api/tts` on first play.
  - Caches the audio URL for replays without re-fetching.
  - Shows a stop button during playback.
  - Shows a loading spinner while audio is being generated.

#### `ChatInput.tsx`

- Auto-resizing textarea with keyboard submission (`Enter` to send, `Shift+Enter` for new line).
- **Analysis mode toggle**: switches between `Simple` (fast) and `Advanced` (deep reasoning) modes.
- **Mic button**: triggers the `useSpeechToText` hook to start/stop recording.
- Input is disabled while a message is streaming or while transcription is in progress.
- Placeholder text dynamically changes: `"Ask anything..."` → `"Listening..."` → `"Transcribing..."`.

### Voice Integration (UI)

The `use-speech-to-text.ts` custom React hook manages the full microphone-to-text pipeline:

1. **`startListening()`**: Requests microphone access via `navigator.mediaDevices.getUserMedia()`, starts `MediaRecorder` in `audio/webm` format.
2. **`stopListening()`**: Stops recording and triggers `mediaRecorder.onstop`.
3. **On stop callback**: Assembles recorded `Blob` chunks, POSTs to `/api/stt` as `FormData`, awaits the transcript JSON, and updates the `transcript` state.
4. The `ChatInput` component syncs the `transcript` into the input box via `useEffect`.
5. On send, the transcript is included in the message like any typed query.

### Mindmap Feature

- Triggered via a button in `PdfPanel.tsx`.
- Calls `POST /api/generate-mindmap` with the current chat and PDF ID.
- The backend's `RAGSystem.generate_mindmap()` retrieves all document chunks and prompts the LLM to generate **Mermaid.js mindmap syntax**.
- `MindmapModal.tsx` opens a modal that renders the Mermaid code as an interactive visual graph.
- Generated mindmaps are saved to the SQLite `pdfs` table and can be reloaded without regeneration.

---

## Models & AI Components

### Embedding Model

| Property | Value |
|---|---|
| Model | `nomic-embed-text:latest` |
| Provider | Ollama (local) |
| Output Dimensions | 768 |
| Purpose | Convert text chunks and user queries into dense vectors for semantic search |

### Speech-to-Text Model

| Property | Value |
|---|---|
| Model | Whisper `base` |
| Library | `faster-whisper` (CTranslate2-optimized Whisper) |
| Execution | CPU, `int8` quantization |
| Languages | Multilingual |
| Accuracy | ~75-80% WER on English speech (upgradeable to `small`, `medium`, `large`) |

### Text-to-Speech Engine

| Property | Value |
|---|---|
| Engine | Microsoft Edge TTS Neural |
| Library | `edge-tts` (Python) |
| Quality | State-of-the-art neural synthesis, near human-quality |
| Voices | 6 English neural voices (3M / 3F) |
| Latency | ~1-3 seconds for a typical response |
| Cost | Free (uses Microsoft's cloud service) |

### LLM Options

| Provider | Models | Notes |
|---|---|---|
| **Ollama** (local) | Any pulled model (Mistral, Llama, DeepSeek, Qwen, etc.) | Fully offline, privacy-preserving |
| **SambaNova** (cloud) | DeepSeek-R1, DeepSeek-V3, Qwen3-32B, QwQ-32B | Requires API key; fast inference on specialized hardware |

---

## Setup & Installation

### Prerequisites

- Python 3.11+
- Node.js 18+ and npm/bun
- [Ollama](https://ollama.com/) installed and running
- `nomic-embed-text:latest` pulled: `ollama pull nomic-embed-text:latest`
- At least one LLM pulled, e.g.: `ollama pull mistral:latest`

### Backend Setup

```bash
cd backend

# Create and activate the virtual environment
python -m venv chat_env
.\chat_env\Scripts\activate       # Windows
# source chat_env/bin/activate    # Linux/macOS

# Install dependencies
pip install -r requirements.txt

# (Optional) For Advanced PDF processing - PyTorch CPU build
pip install --index-url https://download.pytorch.org/whl/cpu torch==2.10.0 torchvision==0.25.0

# Create .env file for SambaNova (optional)
echo API_KEY=your_sambanova_key > .env

# Start the backend
python app.py
# Server runs at http://localhost:5000
```

### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install
# or: bun install

# Start the development server
npm run dev
# or: bun dev
# App runs at http://localhost:8080
```

---

## Configuration

### Backend (`app.py`)

| Config Key | Default | Description |
|---|---|---|
| `UPLOAD_FOLDER` | `./tmp` | Temporary file storage for uploads and TTS audio |
| `MAX_CONTENT_LENGTH` | 500 MB | Maximum PDF upload size |
| `TIMEOUT` | 1800s | Request timeout for long processing jobs |
| Socket timeout | 600s | TCP socket timeout for embedding calls |
| Whisper model | `base` | Change to `small`, `medium`, or `large-v3` for higher accuracy |
| ChromaDB path | `./PDF_ChromaDB` | Persistent vector store location |
| SQLite DB | `./chats.db` | Chat and message persistence |

### Frontend (`chat-store.ts`)

| Setting | Default | Configurable Via |
|---|---|---|
| LLM Provider | `Ollama` | UI dropdown in PDF Panel |
| LLM Model | First available Ollama model | UI dropdown in PDF Panel |
| Retrieved Documents (k) | `5` | Slider in PDF Panel (5–15) |
| TTS Voice | `en-US-AndrewNeural` | Voice dropdown in PDF Panel |
| Analysis Mode | `simple` | Toggle in Chat Input |

---

## Data Flow (End-to-End)

### Uploading a PDF

```
User selects PDF
    → Frontend POSTs file to /api/upload-pdf (with chat_id, mode, chunk_size)
    → Backend saves file to ./tmp/
    → PDF parsed to Markdown (pymupdf4llm or Marker)
    → Text split into overlapping chunks (LangChain RecursiveCharacterTextSplitter)
    → Each chunk embedded via nomic-embed-text (Ollama)
    → Vectors stored in ChromaDB under collection: chat_{chat_id}_pdf_{pdf_id}
    → PDF metadata (id, name, pages, collection_name) saved to SQLite
    → Frontend receives { pdf_id, chunks, pages }
    → PDF shows as "processed" in the UI
```

### Sending a Chat Message

```
User types (or speaks) a message
    → (If voice) MediaRecorder captures audio
    → Audio POSTed to /api/stt → Faster-Whisper transcribes → text returned
    → Text inserted into chat input
    → User submits → Frontend POSTs to /api/chat with { query, chat_id, model, provider, n_results }
    → Backend retrieves all configured ChromaDB collections for this chat
    → Vector similarity search returns top N chunks per collection
    → All chunks aggregated and hybrid re-ranked (BM25 + cosine similarity)
    → Top-k chunks formatted into a RAG prompt
    → Prompt sent to chosen LLM (Ollama or SambaNova)
    → Thinking tags stripped from response
    → Response + metadata saved to SQLite
    → Response returned to frontend
    → Frontend simulates streaming by revealing characters progressively
    → AI message bubble displayed with Markdown rendering
```

### Playing a TTS Response

```
User hovers over AI message → Volume icon appears
    → User clicks icon
    → Frontend POSTs { text, voice } to /api/tts
    → Backend calls edge_tts.Communicate(text, voice).save(path) asynchronously
    → MP3 file returned as binary response
    → Frontend creates Blob URL, plays via Web Audio API
    → Audio URL cached for instant replay
    → Stop button available during playback
```
