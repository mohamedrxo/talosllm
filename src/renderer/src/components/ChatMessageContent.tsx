import { isValidElement, useMemo, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import hljs from 'highlight.js'
import 'highlight.js/styles/atom-one-dark.css'

interface CodeBlockProps {
  language: string
  code: string
}

function resolveHighlightLanguage(rawLabel: string): string | null {
  const cleaned = rawLabel.trim().toLowerCase()
  if (!cleaned) return null
  if (hljs.getLanguage(cleaned)) return cleaned

  // Handle labels like "ts:app.ts" or filenames like "script.py"
  const colonPart = cleaned.split(':')[0]
  if (colonPart && hljs.getLanguage(colonPart)) return colonPart

  const ext = cleaned.split('.').pop()
  if (ext && hljs.getLanguage(ext)) return ext

  return null
}

function CodeBlock({ language, code }: CodeBlockProps): React.JSX.Element {
  const [copied, setCopied] = useState(false)

  const highlightedHtml = useMemo(() => {
    if (!code) return ''
    try {
      const resolvedLang = resolveHighlightLanguage(language)
      if (resolvedLang) {
        return hljs.highlight(code, { language: resolvedLang, ignoreIllegals: true }).value
      }
      return hljs.highlightAuto(code).value
    } catch {
      return ''
    }
  }, [code, language])

  const handleCopy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Ignore clipboard errors
    }
  }

  return (
    <div className="my-3 rounded-xl border border-[#2a2f3a] bg-[#0e1015] overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#171a22] border-b border-[#252a34]">
        <span className="text-xs font-mono text-gray-400 select-none">{language || 'code'}</span>
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs cursor-pointer transition-colors ${
            copied
              ? 'text-green-400 bg-green-500/10'
              : 'text-gray-400 hover:text-gray-100 hover:bg-[#252a36]'
          }`}
          onClick={() => void handleCopy()}
          title={copied ? 'Copied!' : 'Copy code'}
          aria-label={copied ? 'Copied code' : 'Copy code'}
        >
          {copied ? (
            <>
              <svg
                viewBox="0 0 24 24"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <span>Copied</span>
            </>
          ) : (
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          )}
        </button>
      </div>
      <pre className="p-4 m-0 overflow-x-auto text-[13px] leading-relaxed font-mono text-[#e6e8ee]">
        {highlightedHtml ? (
          <code
            className="hljs !bg-transparent !p-0"
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
        ) : (
          <code>{code}</code>
        )}
      </pre>
    </div>
  )
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('')
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children)
  }
  return ''
}

interface ChatMessageContentProps {
  content: string
  isStreaming?: boolean
}

export function ChatMessageContent({
  content,
  isStreaming = false
}: ChatMessageContentProps): React.JSX.Element {
  return (
    <div className="chat-markdown w-full text-[14.5px] leading-7 text-[#e6e8ee] break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre({ children }) {
            const child = Array.isArray(children) ? children[0] : children
            let language = ''
            // eslint-disable-next-line no-useless-assignment
            let code = ''

            if (isValidElement<{ className?: string; children?: ReactNode }>(child)) {
              const match = /language-([^\s]+)/.exec(child.props.className ?? '')
              language = match ? match[1] : ''
              code = extractText(child.props.children).replace(/\n$/, '')
            } else {
              code = extractText(children).replace(/\n$/, '')
            }

            return <CodeBlock language={language} code={code} />
          },
          code({ children }) {
            return (
              <code className="px-1.5 py-0.5 rounded bg-[#232732] text-[#e6e8ee] font-mono text-[13px]">
                {children}
              </code>
            )
          },
          p({ children }) {
            return <p className="mb-3 last:mb-0 whitespace-pre-wrap">{children}</p>
          },
          h1({ children }) {
            return <h1 className="text-xl font-semibold text-gray-100 mt-5 mb-2 first:mt-0">{children}</h1>
          },
          h2({ children }) {
            return <h2 className="text-lg font-semibold text-gray-100 mt-4 mb-2 first:mt-0">{children}</h2>
          },
          h3({ children }) {
            return <h3 className="text-base font-semibold text-gray-100 mt-3.5 mb-1.5 first:mt-0">{children}</h3>
          },
          ul({ children }) {
            return <ul className="list-disc pl-6 mb-3 space-y-1">{children}</ul>
          },
          ol({ children }) {
            return <ol className="list-decimal pl-6 mb-3 space-y-1">{children}</ol>
          },
          li({ children }) {
            return <li className="leading-7">{children}</li>
          },
          blockquote({ children }) {
            return (
              <blockquote className="my-3 pl-3.5 border-l-2 border-[#474e5e] text-gray-300 italic">
                {children}
              </blockquote>
            )
          },
          a({ href, children }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                className="text-blue-400 hover:underline"
              >
                {children}
              </a>
            )
          },
          table({ children }) {
            return (
              <div className="my-3 overflow-x-auto rounded-lg border border-[#2a2f3a]">
                <table className="w-full border-collapse text-sm">{children}</table>
              </div>
            )
          },
          th({ children }) {
            return (
              <th className="border-b border-[#2a2f3a] bg-[#171a22] px-3 py-2 text-left font-semibold text-gray-200">
                {children}
              </th>
            )
          },
          td({ children }) {
            return <td className="border-b border-[#222630] px-3 py-2 text-gray-300">{children}</td>
          },
          hr() {
            return <hr className="my-4 border-[#2a2f3a]" />
          }
        }}
      >
        {content}
      </ReactMarkdown>
      {isStreaming && (
        <span className="inline-block w-1.5 h-4 ml-0.5 align-text-bottom bg-gray-400 animate-pulse" />
      )}
    </div>
  )
}

