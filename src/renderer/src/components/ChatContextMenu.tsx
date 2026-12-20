import { useEffect, useRef, useState } from 'react'

export interface ChatFolderOption {
  id: string
  name: string
}

export type ContextMenuTarget =
  | { type: 'chat'; chatId: string; currentFolderId?: string; isPinned?: boolean }
  | { type: 'folder'; folderId: string }

interface ChatContextMenuProps {
  target: ContextMenuTarget | null
  position: { x: number; y: number }
  folders: ChatFolderOption[]
  onClose: () => void
  onTogglePinChat: (chatId: string) => void
  onRename: (target: ContextMenuTarget) => void
  onDuplicateChat: (chatId: string) => void
  onMoveChatToFolder: (chatId: string, folderId: string | undefined) => void
  onExportChat: (chatId: string, format: 'md' | 'txt' | 'pdf') => void
  onNewChatInFolder: (folderId: string) => void
  onRequestDelete: (target: ContextMenuTarget) => void
}

export function ChatContextMenu({
  target,
  position,
  folders,
  onClose,
  onTogglePinChat,
  onRename,
  onDuplicateChat,
  onMoveChatToFolder,
  onExportChat,
  onNewChatInFolder,
  onRequestDelete
}: ChatContextMenuProps): React.JSX.Element | null {
  const menuRef = useRef<HTMLDivElement | null>(null)
  const [openSubmenu, setOpenSubmenu] = useState<'export' | 'move' | null>(null)

  useEffect(() => {
    if (!target) return
    const handleClickOutside = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [target, onClose])

  if (!target) return null

  const left = Math.min(position.x, Math.max(8, window.innerWidth - 210))
  const top = Math.min(position.y, Math.max(8, window.innerHeight - 230))
  const submenuOnLeft = left + 195 + 220 > window.innerWidth

  return (
    <div
      ref={menuRef}
      style={{ left, top }}
      className="fixed z-50 w-[190px] rounded-xl bg-[#15181d] border border-[#2e3440] shadow-2xl py-1 text-[13px] text-[#eceef2] select-none"
      role="menu"
    >
      {target.type === 'folder' ? (
        <>
          <button
            type="button"
            className="w-full flex items-center justify-between px-3 py-1.5 text-left hover:bg-[#222730] hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              onNewChatInFolder(target.folderId)
              onClose()
            }}
          >
            <span>New Chat</span>
          </button>
          <button
            type="button"
            className="w-full flex items-center justify-between px-3 py-1.5 text-left hover:bg-[#222730] hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              onRename(target)
              onClose()
            }}
          >
            <span>Rename</span>
          </button>
          <div className="my-1 border-t border-[#2b2f39]" />
          <button
            type="button"
            className="w-full flex items-center justify-between px-3 py-1.5 text-left text-gray-200 hover:bg-red-600/20 hover:text-red-300 cursor-pointer transition-colors"
            onClick={() => {
              onRequestDelete(target)
              onClose()
            }}
          >
            <span>Delete</span>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onMouseEnter={() => setOpenSubmenu(null)}
            className="w-full flex items-center justify-between px-3 py-1.5 text-left hover:bg-[#222730] hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              onTogglePinChat(target.chatId)
              onClose()
            }}
          >
            <span>{target.isPinned ? 'Unpin' : 'Pin'}</span>
            <svg
              viewBox="0 0 24 24"
              width="13"
              height="13"
              fill={target.isPinned ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.9"
              className="opacity-80"
            >
              <path d="M12 17v5" />
              <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
            </svg>
          </button>

          <button
            type="button"
            onMouseEnter={() => setOpenSubmenu(null)}
            className="w-full flex items-center justify-between px-3 py-1.5 text-left hover:bg-[#222730] hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              onRename(target)
              onClose()
            }}
          >
            <span>Rename</span>
          </button>

          <button
            type="button"
            onMouseEnter={() => setOpenSubmenu(null)}
            className="w-full flex items-center justify-between px-3 py-1.5 text-left hover:bg-[#222730] hover:text-white cursor-pointer transition-colors"
            onClick={() => {
              onDuplicateChat(target.chatId)
              onClose()
            }}
          >
            <span>Duplicate</span>
          </button>

          {/* Move to Folder Submenu */}
          <div
            className="relative"
            onMouseEnter={() => setOpenSubmenu('move')}
          >
            <button
              type="button"
              onClick={() => setOpenSubmenu((prev) => (prev === 'move' ? null : 'move'))}
              className={`w-full flex items-center justify-between px-3 py-1.5 text-left cursor-pointer transition-colors ${
                openSubmenu === 'move'
                  ? 'bg-[#222730] text-white'
                  : 'hover:bg-[#222730] hover:text-white'
              }`}
            >
              <span>Move to Folder</span>
              <span className="text-xs opacity-80">›</span>
            </button>

            {openSubmenu === 'move' && (
              <div
                className={`absolute top-0 ${
                  submenuOnLeft ? 'right-[calc(100%+4px)]' : 'left-[calc(100%+4px)]'
                } w-[195px] rounded-xl bg-[#15181d] border border-[#2e3440] shadow-2xl py-1 max-h-56 overflow-y-auto`}
              >
                {target.currentFolderId && (
                  <button
                    type="button"
                    className="w-full px-3 py-1.5 text-left text-gray-300 hover:bg-[#3b49df] hover:text-white cursor-pointer transition-colors truncate"
                    onClick={() => {
                      onMoveChatToFolder(target.chatId, undefined)
                      onClose()
                    }}
                  >
                    Remove from folder
                  </button>
                )}
                {folders.length === 0 ? (
                  <div className="px-3 py-1.5 text-xs text-gray-500">No folders yet</div>
                ) : (
                  folders.map((folder) => {
                    const isCurrent = folder.id === target.currentFolderId
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        disabled={isCurrent}
                        className={`w-full flex items-center justify-between px-3 py-1.5 text-left transition-colors ${
                          isCurrent
                            ? 'text-gray-500 cursor-default'
                            : 'text-gray-200 hover:bg-[#3b49df] hover:text-white cursor-pointer'
                        }`}
                        onClick={() => {
                          onMoveChatToFolder(target.chatId, folder.id)
                          onClose()
                        }}
                      >
                        <span className="truncate">{folder.name}</span>
                        {isCurrent && <span className="text-[11px] text-blue-400">✓</span>}
                      </button>
                    )
                  })
                )}
              </div>
            )}
          </div>

          {/* Export Submenu */}
          <div
            className="relative"
            onMouseEnter={() => setOpenSubmenu('export')}
          >
            <button
              type="button"
              onClick={() => setOpenSubmenu((prev) => (prev === 'export' ? null : 'export'))}
              className={`w-full flex items-center justify-between px-3 py-1.5 text-left cursor-pointer transition-colors ${
                openSubmenu === 'export'
                  ? 'bg-[#222730] text-white'
                  : 'hover:bg-[#222730] hover:text-white'
              }`}
            >
              <span>Export</span>
              <span className="text-xs opacity-80">›</span>
            </button>

            {openSubmenu === 'export' && (
              <div
                className={`absolute top-0 ${
                  submenuOnLeft ? 'right-[calc(100%+4px)]' : 'left-[calc(100%+4px)]'
                } w-[225px] rounded-xl bg-[#15181d] border border-[#2e3440] shadow-2xl py-1`}
              >
                <button
                  type="button"
                  className="w-full px-3 py-1.5 text-left hover:bg-[#3b49df] hover:text-white cursor-pointer transition-colors"
                  onClick={() => {
                    onExportChat(target.chatId, 'md')
                    onClose()
                  }}
                >
                  Export as Markdown (.md)
                </button>
                <button
                  type="button"
                  className="w-full px-3 py-1.5 text-left hover:bg-[#3b49df] hover:text-white cursor-pointer transition-colors"
                  onClick={() => {
                    onExportChat(target.chatId, 'txt')
                    onClose()
                  }}
                >
                  Export formatted prompt (.txt)
                </button>
                <button
                  type="button"
                  className="w-full px-3 py-1.5 text-left hover:bg-[#3b49df] hover:text-white cursor-pointer transition-colors"
                  onClick={() => {
                    onExportChat(target.chatId, 'pdf')
                    onClose()
                  }}
                >
                  Export as PDF (.pdf)
                </button>
              </div>
            )}
          </div>

          <div className="my-1 border-t border-[#2b2f39]" />

          <button
            type="button"
            onMouseEnter={() => setOpenSubmenu(null)}
            className="w-full flex items-center justify-between px-3 py-1.5 text-left text-gray-200 hover:bg-red-600/20 hover:text-red-300 cursor-pointer transition-colors"
            onClick={() => {
              onRequestDelete(target)
              onClose()
            }}
          >
            <span>Delete</span>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
        </>
      )}
    </div>
  )
}

