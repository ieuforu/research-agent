import 'dotenv/config'
import OpenAI from 'openai'
import { createDemoAiClient, DEMO_MODEL_ID, shouldUseDemoAi } from './demo.js'

export interface ChatCompletionClient {
  chat: {
    completions: {
      create: OpenAI['chat']['completions']['create']
    }
  }
}

export function createAiConfig(
  env: NodeJS.ProcessEnv = process.env,
  demoOptions?: { chunkDelayMs?: number },
): {
  ai: ChatCompletionClient
  model: string
  demo: boolean
} {
  if (shouldUseDemoAi(env)) {
    return {
      ai: createDemoAiClient(demoOptions) as unknown as ChatCompletionClient,
      model: env.DEEPSEEK_MODEL?.trim() || DEMO_MODEL_ID,
      demo: true,
    }
  }

  const apiKey = env.DEEPSEEK_API_KEY?.trim()

  if (!apiKey) {
    throw new Error('DEEPSEEK_API_KEY is not configured')
  }

  return {
    ai: new OpenAI({
      apiKey,
      baseURL: 'https://api.deepseek.com',
      // Bound the request so a stuck upstream cannot leave a task "running" for
      // the SDK default of ten minutes. One retry covers transient 5xx.
      timeout: 120_000,
      maxRetries: 1,
    }),
    // `deepseek-chat` / `deepseek-reasoner` are the model ids the DeepSeek API
    // accepts; client-side aliases such as `deepseek-flash` would be rejected.
    model: env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat',
    demo: false,
  }
}

export const { ai, model } = createAiConfig()
