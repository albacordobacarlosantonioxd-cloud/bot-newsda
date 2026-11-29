import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import evoCheckHandler from '../cmds/main/evocheck.js'
import statusHandler from '../cmds/main/status.js'

const originalFetch = global.fetch
const originalDb = global.db
const originalApiKey = process.env.EVO_API_KEY

afterEach(() => {
    global.fetch = originalFetch
    global.db = originalDb
    if (originalApiKey === undefined) delete process.env.EVO_API_KEY
    else process.env.EVO_API_KEY = originalApiKey
})

test('status is owner-only and reports runtime details without exposing the API key', async () => {
    process.env.EVO_API_KEY = 'test-secret-key'
    global.db = { users: { user: {} }, chats: { group: {} } }
    let reply
    const message = { reply: async text => { reply = text } }

    await statusHandler(message, { isOwner: false, conn: {} })
    assert.match(reply, /Solo el propietario/)

    reply = undefined
    await statusHandler(message, { isOwner: true, conn: { user: { id: 'bot@s.whatsapp.net' } } })
    assert.match(reply, /WhatsApp: Conectado/)
    assert.match(reply, /Módulos de comandos: \d+/)
    assert.match(reply, /Usuarios: 1 · Grupos: 1/)
    assert.match(reply, /Evo: Clave configurada/)
    assert.doesNotMatch(reply, /test-secret-key/)
})

test('Evo health check uses the shared key and identifies a binary response', async () => {
    process.env.EVO_API_KEY = 'test-secret-key'
    const originalPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    let requestedUrl
    global.fetch = async url => {
        requestedUrl = new URL(url)
        return new Response(originalPng, { headers: { 'content-type': 'image/png' } })
    }
    let reply
    await evoCheckHandler({ reply: async text => { reply = text } }, { isOwner: true })

    assert.equal(requestedUrl.pathname, '/tools/brat')
    assert.equal(requestedUrl.searchParams.get('apikey'), 'test-secret-key')
    assert.equal(requestedUrl.searchParams.get('animated'), 'false')
    assert.match(reply, /Evo responde · \/tools\/brat · PNG · \d+ ms/)
    assert.doesNotMatch(reply, /test-secret-key/)
})
