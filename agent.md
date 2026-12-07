# TalosLLM — Architecture & Overview

## General Idea

**TalosLLM** is a local, offline-first desktop AI chat application built with **Electron**, **React**, **TypeScript**, and **Tailwind CSS**. It runs open-weights `.gguf` language models locally on the user's machine via **`node-llama-cpp`**, while also providing built-in Hugging Face model discovery, concurrent model downloading, local library management, and chat organization.

---

## High-Level Architecture

The app follows Electron's three-layer process model:

1. **Main Process (`src/main/`)** — Runs Node.js, manages application windows, executes local LLM inference, handles Hugging Face API requests and file downloads, collects system stats, and exports chats to disk.
2. **Preload Bridge (`src/preload/`)** — Exposes a typed, context-isolated `window.api` interface (`LocalLLMAPI`) to the renderer over `ipcRenderer` / `ipcMain`.
3. **Renderer (`src/renderer/src/`)** — React UI for chatting, organizing conversations/folders, searching/downloading models, managing the local model library, and monitoring system resources.

---

## Most Important Parts

### 1. Local LLM Inference (`src/main/llm.ts`)
- Loads `.gguf` models using `node-llama-cpp` (`getLlama`, `model.createContext`, `LlamaChatSession`).
- Streams generated tokens in real time to the renderer (`onTextChunk` -> `llm:token`).
- Calculates **tokens per second (`tok/s`)** and total **token count** per response using `onToken` (with `model.tokenize` fallback) and emits them via `llm:done`.
- Supports stopping generation mid-stream (`AbortController`), resetting sessions, and syncing chat history when switching between saved conversations.

### 2. IPC & Preload Bridge (`src/main/index.ts`, `src/preload/index.ts`, `src/preload/index.d.ts`)
- Centralizes all main-renderer communication:
  - **LLM**: `llm:load-model`, `llm:send-message`, `llm:stop-generation`, `llm:reset-chat`, `llm:sync-history`, `llm:token`, `llm:done`.
  - **Hugging Face & Library**: `hf:search-models`, `hf:get-model-details`, `hf:list-downloaded`, `hf:delete-model`, `hf:download-model`, `hf:pause-download`, `hf:cancel-download`, `hf:download-progress`.
  - **Chat Export**: `chat:export` saves conversations as **Markdown (`.md`)**, **formatted text (`.txt`)**, or **PDF (`.pdf`)** using Electron's save dialog and `printToPDF`.
  - **System**: `system:get-stats`.

### 3. Hugging Face Discovery & Concurrent Downloads (`src/main/huggingface.ts`, `src/renderer/src/components/DownloadManager.tsx`, `src/renderer/src/components/ModelSearchView.tsx`)
- Searches Hugging Face for GGUF repositories, parses quantization tags (`Q4_K_M`, `Q8_0`, etc.), parameter counts, architecture, and RAM fit estimates.
- Supports **multiple concurrent `.gguf` downloads** tracked per filename in `activeDownloads`.
- Supports **Pause / Resume** (preserving `.part` files and resuming with HTTP `Range` headers) and **Delete / Cancel** (cleaning up `.part` files).
- All active, paused, completed, and failed downloads are managed from the top-right **Download Manager** popover (`DownloadManager.tsx`).

### 4. Chat Workspace, Folders & Context Menu (`src/renderer/src/App.tsx`, `src/renderer/src/components/ChatContextMenu.tsx`, `src/renderer/src/components/ChatMessageContent.tsx`)
- **Persistence**: Saves chats (`talosllm-chats-v1`), folders (`talosllm-folders-v1`), and model recency (`talosllm-model-recency-v1`) in `localStorage`.
- **Folders & Drag-and-Drop**: Create collapsible folders, drag chats into or out of folders, or move them via the context menu.
- **Chat & Folder Actions**: Right-click or `⋯` menu (`ChatContextMenu.tsx`) with **Rename**, **Duplicate**, **Move to Folder**, **Export** (`.md`, `.txt`, `.pdf`), and **Delete** (guarded by a confirmation modal).
- **Smart Auto-Scroll & Rendering**: Auto-scrolls during generation only when the user is near the bottom (with a **Scroll to bottom** button when scrolled up), and renders Markdown + syntax-highlighted code blocks via `ChatMessageContent.tsx`.

### 5. Model Selector Popup (`src/renderer/src/components/ModelSelectorModal.tsx`)
- Command-palette style modal for quickly filtering local `.gguf` models by name, publisher, architecture, or quantization.
- Supports keyboard navigation (`↑`/`↓`, `Enter`, `Esc`), sorting by **Recency**, **Size**, or **Downloaded**, and quick links to browse files, open the Library, or download models.

### 6. System Resource Monitoring (`src/main/systemStats.ts`, `src/renderer/src/components/ResourceGraph.tsx`)
- Polls CPU and RAM usage every 1.5s and renders live sparkline graphs in the sidebar.

---

## Useful Commands

- `npm run dev` — Start Electron + Vite in development mode.
- `npm run typecheck` — Type-check both Node (`tsconfig.node.json`) and Web (`tsconfig.web.json`) projects.
- `npm run lint` — Run ESLint across the repository.
- `npm run build` — Run typecheck and build the production bundle.

