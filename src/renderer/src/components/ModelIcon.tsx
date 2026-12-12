import { createElement } from 'react'
import type { IconType } from '@lobe-icons/types/index.mjs'
import Ai2 from '@lobe-icons/Ai2/components/Color.mjs'
import Anthropic from '@lobe-icons/Anthropic/components/Mono.mjs'
import Apple from '@lobe-icons/Apple/components/Mono.mjs'
import Arcee from '@lobe-icons/Arcee/components/Color.mjs'
import Aya from '@lobe-icons/Aya/components/Color.mjs'
import Baichuan from '@lobe-icons/Baichuan/components/Color.mjs'
import Baidu from '@lobe-icons/Baidu/components/Color.mjs'
import ByteDance from '@lobe-icons/ByteDance/components/Color.mjs'
import ChatGLM from '@lobe-icons/ChatGLM/components/Color.mjs'
import Claude from '@lobe-icons/Claude/components/Color.mjs'
import Cohere from '@lobe-icons/Cohere/components/Color.mjs'
import Dbrx from '@lobe-icons/Dbrx/components/Color.mjs'
import DeepCogito from '@lobe-icons/DeepCogito/components/Color.mjs'
import DeepSeek from '@lobe-icons/DeepSeek/components/Color.mjs'
import Dolphin from '@lobe-icons/Dolphin/components/Mono.mjs'
import Gemini from '@lobe-icons/Gemini/components/Color.mjs'
import Gemma from '@lobe-icons/Gemma/components/Color.mjs'
import Google from '@lobe-icons/Google/components/Color.mjs'
import Grok from '@lobe-icons/Grok/components/Mono.mjs'
import HuggingFace from '@lobe-icons/HuggingFace/components/Color.mjs'
import Hunyuan from '@lobe-icons/Hunyuan/components/Color.mjs'
import IBM from '@lobe-icons/IBM/components/Mono.mjs'
import InternLM from '@lobe-icons/InternLM/components/Color.mjs'
import Jina from '@lobe-icons/Jina/components/Mono.mjs'
import Kimi from '@lobe-icons/Kimi/components/Color.mjs'
import Liquid from '@lobe-icons/Liquid/components/Mono.mjs'
import LLaVA from '@lobe-icons/LLaVA/components/Color.mjs'
import Meta from '@lobe-icons/Meta/components/Color.mjs'
import Microsoft from '@lobe-icons/Microsoft/components/Color.mjs'
import Minimax from '@lobe-icons/Minimax/components/Color.mjs'
import Mistral from '@lobe-icons/Mistral/components/Color.mjs'
import Moonshot from '@lobe-icons/Moonshot/components/Mono.mjs'
import NousResearch from '@lobe-icons/NousResearch/components/Mono.mjs'
import Nvidia from '@lobe-icons/Nvidia/components/Color.mjs'
import Ollama from '@lobe-icons/Ollama/components/Mono.mjs'
import OpenAI from '@lobe-icons/OpenAI/components/Mono.mjs'
import Perplexity from '@lobe-icons/Perplexity/components/Color.mjs'
import Qwen from '@lobe-icons/Qwen/components/Color.mjs'
import Rwkv from '@lobe-icons/Rwkv/components/Color.mjs'
import Snowflake from '@lobe-icons/Snowflake/components/Color.mjs'
import Spark from '@lobe-icons/Spark/components/Color.mjs'
import Stability from '@lobe-icons/Stability/components/Color.mjs'
import Stepfun from '@lobe-icons/Stepfun/components/Mono.mjs'
import Unsloth from '@lobe-icons/Unsloth/components/Color.mjs'
import Upstage from '@lobe-icons/Upstage/components/Color.mjs'
import Yi from '@lobe-icons/Yi/components/Color.mjs'
import Zhipu from '@lobe-icons/Zhipu/components/Color.mjs'

interface ModelIconProps {
  modelId: string
  size?: number
}

const MODEL_ICON_RULES: Array<{ pattern: RegExp; Icon: IconType }> = [
  { pattern: /unsloth/, Icon: Unsloth },
  { pattern: /deepseek/, Icon: DeepSeek },
  { pattern: /dolphin/, Icon: Dolphin },
  { pattern: /hermes|nous/, Icon: NousResearch },
  { pattern: /llava/, Icon: LLaVA },
  { pattern: /gemma/, Icon: Gemma },
  { pattern: /gemini/, Icon: Gemini },
  { pattern: /google|palm/, Icon: Google },
  { pattern: /qwen|qwq|qvq/, Icon: Qwen },
  { pattern: /llama|codellama|\bmeta\b/, Icon: Meta },
  { pattern: /mistral|mixtral|codestral|mathstral|ministral|pixtral|devstral/, Icon: Mistral },
  { pattern: /\bphi[-_.\d]|microsoft|orca|wizardlm/, Icon: Microsoft },
  { pattern: /gpt[-_]?oss|\bgpt[-_\d]|openai|\bo[134][-_]/, Icon: OpenAI },
  { pattern: /claude/, Icon: Claude },
  { pattern: /anthropic/, Icon: Anthropic },
  { pattern: /\baya[-_.\d]/, Icon: Aya },
  { pattern: /cohere|command[-_]?r/, Icon: Cohere },
  { pattern: /grok|\bxai\b/, Icon: Grok },
  { pattern: /nvidia|nemotron/, Icon: Nvidia },
  { pattern: /\bibm\b|granite/, Icon: IBM },
  { pattern: /apple|openelm/, Icon: Apple },
  { pattern: /chatglm|\bglm[-_.\d]|codegeex/, Icon: ChatGLM },
  { pattern: /zhipu/, Icon: Zhipu },
  { pattern: /baichuan/, Icon: Baichuan },
  { pattern: /internlm/, Icon: InternLM },
  { pattern: /\byi[-_.\d]|01[-_.]?ai/, Icon: Yi },
  { pattern: /kimi/, Icon: Kimi },
  { pattern: /moonshot/, Icon: Moonshot },
  { pattern: /minimax/, Icon: Minimax },
  { pattern: /hunyuan/, Icon: Hunyuan },
  { pattern: /ernie|baidu/, Icon: Baidu },
  { pattern: /doubao|bytedance/, Icon: ByteDance },
  { pattern: /olmo|molmo|tulu|\bai2\b/, Icon: Ai2 },
  { pattern: /liquid|\blfm[-_.\d]/, Icon: Liquid },
  { pattern: /arcee/, Icon: Arcee },
  { pattern: /cogito/, Icon: DeepCogito },
  { pattern: /rwkv/, Icon: Rwkv },
  { pattern: /arctic|snowflake/, Icon: Snowflake },
  { pattern: /solar|upstage/, Icon: Upstage },
  { pattern: /stablelm|stability/, Icon: Stability },
  { pattern: /perplexity|r1[-_]?1776/, Icon: Perplexity },
  { pattern: /dbrx|databricks/, Icon: Dbrx },
  { pattern: /jina/, Icon: Jina },
  { pattern: /step[-_.\d]|stepfun/, Icon: Stepfun },
  { pattern: /spark/, Icon: Spark },
  { pattern: /ollama/, Icon: Ollama },
  { pattern: /huggingface/, Icon: HuggingFace }
]

function renderMatchedIcon(modelId: string, iconSize: number): React.JSX.Element | null {
  const lower = modelId.toLowerCase()
  for (const rule of MODEL_ICON_RULES) {
    if (rule.pattern.test(lower)) {
      return createElement(rule.Icon, { size: iconSize })
    }
  }
  return null
}

export function ModelIcon({ modelId, size = 40 }: ModelIconProps): React.JSX.Element {
  const iconSize = Math.round(size * 0.7)
  const matchedIcon = renderMatchedIcon(modelId, iconSize)

  return (
    <div
      className="inline-flex items-center justify-center rounded-lg bg-[#111318] border border-[#2a303d] text-[#eceef2] shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {matchedIcon ?? (
        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none">
          <path
            d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4L12 3z"
            stroke="#9CA3AF"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  )
}
