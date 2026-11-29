import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import claudeHandler from '../cmds/ia/claude.js'
import bratHandler from '../cmds/stickers/brat.js'
import bratvHandler from '../cmds/stickers/bratv.js'
import evoHandler, { evoEndpoints } from '../cmds/evo_catalog.js'
import { getCommand } from '../core/loader.js'
import { fetchBratMedia } from '../core/brat.js'

const originalFetch = global.fetch
const originalApiKey = process.env.EVO_API_KEY

afterEach(() => {
    global.fetch = originalFetch
    if (originalApiKey === undefined) delete process.env.EVO_API_KEY
    else process.env.EVO_API_KEY = originalApiKey
})

function commandContext(command, text, overrides = {}) {
    const replies = []
    const m = {
        chat: 'group@g.us',
        sender: 'alice@s.whatsapp.net',
        isGroup: true,
        quoted: null,
        reply: async value => replies.push(value),
        ...overrides
    }
    return {
        m,
        replies,
        context: {
            conn: {},
            command,
            text,
            usedPrefix: '.',
            user: { name: 'Alice', level: 1, exp: 0 },
            chat: {},
            ...overrides.context
        }
    }
}

function mockEvo(response, requests) {
    process.env.EVO_API_KEY = 'test-key'
    global.fetch = async input => {
        const url = new URL(input)
        requests.push(url)
        return new Response(JSON.stringify(response), {
            status: 200,
            headers: { 'content-type': 'application/json' }
        })
    }
}

test('AI Free supplies its defaults and supports optional tuning values', async () => {
    const requests = []
    mockEvo({ status: true, result: 'Respuesta de prueba' }, requests)
    const command = commandContext('aifree', JSON.stringify({
        text: 'Explica qué es una nebulosa',
        max_tokens: 300,
        temperature: 0.4,
        top_p: 0.9
    }))

    await evoHandler(command.m, command.context)

    assert.equal(requests.length, 1)
    assert.equal(requests[0].pathname, '/ai/free')
    assert.equal(requests[0].searchParams.get('text'), 'Explica qué es una nebulosa')
    assert.equal(requests[0].searchParams.get('role'), 'Eres un asistente útil, claro y preciso. Responde en español.')
    assert.equal(requests[0].searchParams.get('model'), 'pro')
    assert.equal(requests[0].searchParams.get('json'), 'false')
    assert.equal(requests[0].searchParams.get('max_tokens'), '300')
    assert.equal(requests[0].searchParams.get('temperature'), '0.4')
    assert.equal(requests[0].searchParams.get('top_p'), '0.9')
    assert.equal(requests[0].searchParams.has('apikey'), false)
    assert.match(command.replies[0], /Respuesta de prueba/)
    assert.ok(evoHandler.help.some(entry => entry.includes('aifree text | [max_tokens]')))
})

test('ChatGPT has chatgpt and gpt aliases while preserving evogpt', async () => {
    for (const name of ['chatgpt', 'gpt', 'evogpt']) {
        const requests = []
        mockEvo({ status: true, result: 'Respuesta ChatGPT' }, requests)
        const command = commandContext(name, 'Hola')

        await evoHandler(command.m, command.context)

        assert.equal(requests[0].pathname, '/ai/chatgpt')
        assert.match(command.replies[0], /Respuesta ChatGPT/)
    }

    assert.ok(evoHandler.help.some(entry => entry.includes('.chatgpt / .gpt / .evogpt text')))
})

test('Claude sends only the model response without added labels or footer', async () => {
    const requests = []
    mockEvo({ status: true, result: 'Claro 😊\nLa respuesta exacta.' }, requests)
    const command = commandContext('claude', 'Explícame esto')
    const sent = []
    command.context.conn.sendMessage = async (...args) => sent.push(args)

    await claudeHandler(command.m, command.context)

    assert.equal(requests[0].pathname, '/ai/claude')
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0][1], { text: 'Claro 😊\nLa respuesta exacta.' })
    assert.deepEqual(sent[0][2], { quoted: command.m })
    assert.equal(command.replies.length, 0)
})

test('GPT session gets a private session key and the AI endpoints resolve as explicit commands', async () => {
    const requests = []
    mockEvo({ status: true, result: 'Respuesta de sesión' }, requests)
    const command = commandContext('gptsession', 'Recuerda que prefiero respuestas cortas')

    await evoHandler(command.m, command.context)

    assert.equal(requests[0].pathname, '/ai/gpt4-session')
    assert.equal(requests[0].searchParams.get('session'), 'group@g.us:alice@s.whatsapp.net')
    assert.match(command.replies[0], /Respuesta de sesión/)

    for (const name of [
        'aifree', 'chatgpt', 'gpt', 'evogpt', 'gptprompt', 'copilot', 'gemini', 'gptsession',
        'imageprompt', 'qwen', 'nanoedit', 'toreal'
    ]) {
        assert.equal(await getCommand(name), evoHandler, `missing explicit command ${name}`)
    }
    assert.equal(await getCommand('claude'), claudeHandler)
    assert.equal(await getCommand('tts'), null)
    assert.ok(evoEndpoints.some(endpoint => endpoint.path === '/ai/claude'))
})

test('private YouTube Play sends the requested audio or video through its endpoint', async () => {
    const requests = []
    process.env.EVO_API_KEY = 'test-key'
    global.fetch = async input => {
        const url = new URL(input)
        requests.push(url)
        return new Response(JSON.stringify({
            status: true,
            result: { url: `https://cdn.example/${url.searchParams.get('type')}`, title: 'Test media' }
        }), { headers: { 'content-type': 'application/json' } })
    }

    for (const type of ['audio', 'video']) {
        const command = commandContext('playprivate', `Shape of You | ${type}`)
        const messages = []
        command.context.conn.sendMessage = async (...args) => messages.push(args)

        await evoHandler(command.m, command.context)

        assert.equal(requests.at(-1).pathname, '/dl/youtubeplay-private')
        assert.equal(requests.at(-1).searchParams.get('query'), 'Shape of You')
        assert.equal(requests.at(-1).searchParams.get('type'), type)
        assert.equal(requests.at(-1).searchParams.get('quality'), 'auto')
        assert.equal(requests.at(-1).searchParams.get('apikey'), 'test-key')
        assert.deepEqual(messages[0][1][type], { url: `https://cdn.example/${type}` })
    }
})

test('Anime Interaction uses the SFW endpoint and allows its type to be omitted', async () => {
    const requests = []
    mockEvo({
        status: true,
        result: { url: 'https://cdn.example/anime.gif', mimetype: 'image/gif' }
    }, requests)
    const command = commandContext('animeinteraction', '')
    const messages = []
    command.context.conn.sendMessage = async (...args) => messages.push(args)

    await evoHandler(command.m, command.context)

    assert.equal(requests[0].pathname, '/sfw/interaction')
    assert.equal(requests[0].searchParams.has('type'), false)
    assert.equal(requests[0].searchParams.get('apikey'), 'test-key')
    assert.deepEqual(messages[0][1].image, { url: 'https://cdn.example/anime.gif' })
})

test('new Evo endpoint aliases resolve through the command loader', async () => {
    for (const name of ['youtubeplayprivate', 'playprivate', 'playprivado', 'animeinteraction', 'animeinteraccion', 'whatmusic', 'quemusica', 'quemusicaes']) {
        assert.equal(await getCommand(name), evoHandler, `missing Evo command ${name}`)
    }
    assert.ok(evoEndpoints.some(endpoint => endpoint.path === '/dl/youtubeplay-private'))
    assert.ok(evoEndpoints.some(endpoint => endpoint.path === '/sfw/interaction'))
    assert.ok(evoEndpoints.some(endpoint => endpoint.path === '/tools/whatmusic-shazam'))
})

test('BRAT sends static and animated binary responses, and animated CDN results as GIFs', async () => {
    const requests = []
    const messages = []
    const responses = [
        { body: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), contentType: 'application/json' },
        { body: Buffer.from('GIF89a'), contentType: 'application/json' },
        {
            body: JSON.stringify({ status: true, result: 'https://cdn.example/brat.gif' }),
            contentType: 'application/json'
        }
    ]
    process.env.EVO_API_KEY = 'test-key'
    global.fetch = async input => {
        requests.push(new URL(input))
        const response = responses.shift()
        return new Response(response.body, {
            status: 200,
            headers: { 'content-type': response.contentType }
        })
    }

    for (const [text, expectedMedia] of [
        ['Hola mundo', 'image'],
        ['Hola mundo | true', 'video'],
        ['Hola mundo | true', 'video']
    ]) {
        const command = commandContext('bratimage', text)
        command.context.conn.sendMessage = async (...args) => messages.push(args)

        await evoHandler(command.m, command.context)

        assert.ok(expectedMedia in messages.at(-1)[1])
        assert.equal(messages.at(-1)[2].quoted, command.m)
    }

    assert.deepEqual(requests.map(url => url.pathname), ['/tools/brat', '/tools/brat', '/tools/brat'])
    assert.deepEqual(requests.map(url => url.searchParams.get('animated')), ['false', 'true', 'true'])
    assert.ok(requests.every(url => url.searchParams.get('apikey') === 'test-key'))
    assert.equal(messages[0][1].mimetype, 'image/png')
    assert.equal(messages[1][1].mimetype, 'image/gif')
    assert.equal(messages[1][1].gifPlayback, true)
    assert.deepEqual(messages[2][1].video, { url: 'https://cdn.example/brat.gif' })
    assert.equal(messages[2][1].gifPlayback, true)
})

test('BRAT accepts raw PNG bytes even when Evo labels them as JSON and uses the shared key', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    let requestUrl
    process.env.EVO_API_KEY = 'test-key'
    global.fetch = async input => {
        requestUrl = new URL(input)
        return new Response(png, {
            status: 200,
            headers: { 'content-type': 'application/json' }
        })
    }

    const result = await fetchBratMedia('texto', false)

    assert.deepEqual(result, png)
    assert.equal(requestUrl.pathname, '/tools/brat')
    assert.equal(requestUrl.searchParams.get('animated'), 'false')
    assert.equal(requestUrl.searchParams.get('apikey'), 'test-key')
})

test('BRAT sticker commands are registered for static and animated stickers', async () => {
    assert.equal(await getCommand('brat'), bratHandler)
    assert.equal(await getCommand('btrat'), bratHandler)
    assert.equal(await getCommand('bratv'), bratvHandler)
})
