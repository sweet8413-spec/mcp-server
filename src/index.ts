import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { InferenceClient } from '@huggingface/inference'
import { z } from 'zod'

// Create server instance
const server = new McpServer({
    name: 'YOUR_SERVER_NAME',
    version: '1.0.0'
})


server.registerTool(
    'greet',
    {
        description: '이름과 언어를 입력하면 인사말을 반환합니다.',
        inputSchema: z.object({
            name: z.string().describe('인사할 사람의 이름'),
            language: z
                .enum(['ko', 'en', 'ja', 'zh', 'es', 'fr', 'de'])
                .optional()
                .default('en')
                .describe('인사 언어 (기본값: en)')
        }),
        outputSchema: z.object({
            content: z
                .array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('인사말')
                    })
                )
                .describe('인사말')
        })
    },
    async ({ name, language }) => {
        const greetings: Record<string, string> = {
            ko: `안녕하세요, ${name}님!`,
            en: `Hey there, ${name}! 👋 Nice to meet you!`,
            ja: `こんにちは、${name}さん！`,
            zh: `你好，${name}！`,
            es: `¡Hola, ${name}! 🙌 ¡Encantado de conocerte!`,
            fr: `Bonjour, ${name} ! 👋 Ravi de vous rencontrer !`,
            de: `Hallo, ${name}! 👋 Freut mich, dich kennenzulernen!`
        }
        const greeting = greetings[language] ?? greetings['en']

        return {
            content: [
                {
                    type: 'text' as const,
                    text: greeting
                }
            ],
            structuredContent: {
                content: [
                    {
                        type: 'text' as const,
                        text: greeting
                    }
                ]
            }
        }
    }
)

server.registerTool(
    'generate-image',
    {
        description: '텍스트 프롬프트로 이미지를 생성합니다.',
        inputSchema: z.object({
            prompt: z.string().describe('이미지 생성 프롬프트'),
            num_inference_steps: z
                .number()
                .int()
                .min(1)
                .max(10)
                .optional()
                .default(4)
                .describe('추론 스텝 수 (1~10, 기본값: 4)')
        })
    },
    async ({ prompt, num_inference_steps }) => {
        const hfToken = process.env.HF_TOKEN
        if (!hfToken) {
            return {
                content: [{ type: 'text' as const, text: 'HF_TOKEN 환경변수가 설정되지 않았습니다.' }]
            }
        }
        try {
            const client = new InferenceClient(hfToken)
            const image = (await client.textToImage({
                provider: 'together',
                model: 'black-forest-labs/FLUX.1-schnell',
                inputs: prompt,
                parameters: { num_inference_steps }
            })) as unknown as Blob
            const arrayBuffer = await image.arrayBuffer()
            const base64 = Buffer.from(arrayBuffer).toString('base64')
            return {
                content: [{ type: 'image' as const, data: base64, mimeType: 'image/png' }]
            }
        } catch (error) {
            return {
                content: [{ type: 'text' as const, text: `이미지 생성 실패: ${error instanceof Error ? error.message : String(error)}` }]
            }
        }
    }
)

// 서버 기본 정보를 반환하는 Resource
server.resource('server-info', 'server://info', async (uri) => {
    const serverInfo = {
        name: 'hanna-mcp-server',
        version: '1.0.0',
        description: 'Hanna의 MCP 서버입니다.',
        supportedLanguages: ['ko', 'en', 'ja', 'zh', 'es', 'fr', 'de'],
        availableTools: ['greet'],
        status: 'running',
        startedAt: new Date().toISOString()
    }

    return {
        contents: [
            {
                uri: uri.href,
                mimeType: 'application/json',
                text: JSON.stringify(serverInfo, null, 2)
            }
        ]
    }
})

// 코드리뷰 프롬프트
server.prompt(
    'code-review',
    '코드를 입력하면 코드리뷰 기준에 맞는 리뷰 프롬프트를 반환합니다.',
    { code: z.string().describe('리뷰할 코드') },
    async ({ code }) => {
        return {
            messages: [
                {
                    role: 'user' as const,
                    content: {
                        type: 'text' as const,
                        text: `아래 코드를 다음 기준으로 코드리뷰 해주세요.

## 코드리뷰 기준

1. **가독성**: 변수명, 함수명이 의미를 잘 전달하는지, 코드가 읽기 쉬운지
2. **에러 처리**: 예외 상황을 제대로 처리하고 있는지
3. **성능**: 불필요한 반복이나 비효율적인 로직이 없는지
4. **보안**: 민감한 정보 노출이나 보안 취약점이 없는지
5. **중복 코드**: 반복되는 코드가 있다면 함수로 분리할 수 있는지
6. **타입 안전성**: 타입이 올바르게 지정되어 있는지

## 리뷰 형식

각 기준에 대해 아래 형식으로 작성해주세요:
- ✅ 잘된 점
- ⚠️ 개선이 필요한 점 (구체적인 수정 제안 포함)

## 리뷰 대상 코드

\`\`\`
${code}
\`\`\``
                    }
                }
            ]
        }
    }
)

server
    .connect(new StdioServerTransport())
    .catch(console.error)
    .then(() => {
        console.log('MCP server started')
    })
