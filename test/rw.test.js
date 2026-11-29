import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../cmds/perfil/rw.js'
import { inflateSync } from 'node:zlib'
import { getCommand } from '../core/loader.js'

const sender = 'alice@s.whatsapp.net'

function createContext() {
    const user = { lastRw: 0, claimedCharacters: [] }
    const chat = {}
    const sentMessages = []
    const replies = []
    const message = {
        sender,
        chat: 'group@g.us',
        reply: async text => replies.push(text)
    }
    const conn = { sendMessage: async (...args) => sentMessages.push(args) }
    return { user, chat, sentMessages, replies, message, conn }
}

test('.rw sends an original PNG character portrait and .claim adds it to the collection', async () => {
    const context = createContext()
    await handler(context.message, {
        conn: context.conn, user: context.user, chat: context.chat, command: 'rw', text: ''
    })

    const [destination, payload] = context.sentMessages[0]
    assert.equal(destination, context.message.chat)
    assert.equal(payload.image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(payload.image.readUInt32BE(16), 320)
    assert.equal(payload.image.readUInt32BE(20), 320)
    let offset = 8
    const imageData = []
    while (offset < payload.image.length) {
        const length = payload.image.readUInt32BE(offset)
        const type = payload.image.toString('ascii', offset + 4, offset + 8)
        if (type === 'IDAT') imageData.push(payload.image.subarray(offset + 8, offset + 8 + length))
        offset += length + 12
    }
    assert.equal(inflateSync(Buffer.concat(imageData)).length, 320 * (320 * 4 + 1))
    assert.match(payload.caption, /PERSONAJE ENCONTRADO/)
    assert.ok(context.chat.rwCurrent)

    await handler(context.message, {
        conn: context.conn,
        user: context.user,
        chat: context.chat,
        command: 'claim',
        text: context.chat.rwCurrent.name
    })

    assert.equal(context.user.claimedCharacters.length, 1)
    assert.equal(context.chat.rwCurrent, null)
    assert.match(context.replies[0], /Reclamaste a/)
})

test('.rw does not replace an active roll and claims require its exact name', async () => {
    const context = createContext()
    await handler(context.message, {
        conn: context.conn, user: context.user, chat: context.chat, command: 'rw', text: ''
    })

    const characterName = context.chat.rwCurrent.name
    await handler(context.message, {
        conn: context.conn, user: context.user, chat: context.chat, command: 'rw', text: ''
    })
    assert.equal(context.sentMessages.length, 1)

    await handler(context.message, {
        conn: context.conn, user: context.user, chat: context.chat, command: 'claim', text: 'not this character'
    })
    assert.equal(context.user.claimedCharacters.length, 0)
    assert.equal(context.chat.rwCurrent.name, characterName)
})

test('the rw, claim, and collection commands are registered for groups', () => {
    assert.deepEqual(handler.command, [
        'rw', 'rollwaifu', 'claim', 'reclamar',
        'myclaims', 'coleccion', 'mywaifus', 'miswaifus',
        'listawaifus', 'topwaifus', 'waifustop', 'waifusboard'
    ])
    assert.equal(handler.group, true)
})

test('rw-related commands resolve through the command registry', async () => {
    for (const command of handler.command) assert.equal(await getCommand(command), handler)
})
