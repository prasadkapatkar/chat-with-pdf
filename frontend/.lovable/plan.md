

# Chat-with-PDF AI Application

A modern, responsive web frontend for a Chat-with-PDF AI application with Apple/Notion/Perplexity-inspired design aesthetics. Starting as a polished UI prototype with mock data, structured for easy backend integration later. Includes working speech-to-text via browser API and an AI-generated mindmap feature.

---

## 1. Layout & Navigation

- **Three-panel layout**: collapsible chat history sidebar (left), central chat panel (center), and optional PDF/mindmap panel (right)
- **Dark/light mode toggle** in the top header bar
- **Soft shadows, rounded corners, glass-morphism accents** throughout
- **Smooth transitions** on panel open/close, message appearance, and mode switches
- **Fully responsive**: desktop-first with mobile-friendly stacked layout

## 2. Chat Interface (Central Panel)

- Clean, centered chat area with clear visual distinction between user and AI messages (avatar, alignment, color)
- **Markdown rendering** for AI responses: headings, bullet points, code blocks with syntax highlighting
- **Streaming text animation** simulating token-by-token AI response delivery
- **Text input bar** at the bottom with send button and **working microphone button** using the browser's Web Speech API for real speech-to-text transcription
- Empty state with suggested prompt cards when no conversation is active

## 3. PDF Upload Module

- **Drag-and-drop upload zone** with visual feedback (border highlight, icon animation)
- **Upload progress indicator** with animated progress bar
- **File preview cards** displaying filename, file size, page count, and status (processing/processed)
- Support for **multiple PDFs** with a document switcher (tabs or dropdown) to set the active document
- Mock processing simulation with realistic timing

## 4. Analysis Mode Selector

- **Segmented control toggle** between:
  - ⚡ **Simple Mode** — fast, lightweight answers
  - 🧠 **Advanced Mode** — deep reasoning with detailed context
- Tooltip on hover explaining the difference between modes
- Visual indicator of current mode in the chat input area

## 5. Chat History Sidebar

- Collapsible left sidebar showing previous conversations **grouped by date** (Today, Yesterday, Previous 7 Days, etc.)
- **Rename chats** via inline edit on double-click or context menu
- **Delete chat** with confirmation
- Click to load/switch conversation context
- Mock conversation data for prototype demonstration

## 6. Mindmap Generator

- **"Generate Mindmap" button** appears on processed PDF file cards
- Opens in a **modal or slide-out panel** with a visual concept map generated from mock PDF content
- Interactive, zoomable mindmap visualization using a tree/graph layout
- **Export options**: PNG image download, PDF export, and JSON structure download
- Smooth entrance animation when the mindmap panel opens

## 7. Design & Accessibility

- Minimalistic Apple/Notion-inspired design system with custom color palette
- Micro-interactions: button hover effects, message fade-ins, typing indicators
- **ARIA labels** on all interactive elements
- **Keyboard navigation** support throughout
- Focus management for modals and panels

