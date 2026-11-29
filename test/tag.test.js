import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../cmds/grupo/tag.js'
import { getCommand } from '../core/loader.js'

const participantList = [
    { id: 'alice:4@s.whatsapp.net' },
    { jid: 'bob@s.whatsapp.net' },
    { lid: 'alice@s.whatsapp.net' }
]

function createMessage(overrides = {}) {
    const replies = []
    return {
        chat: 'group@g.us',
        quoted: null,
        reply: async text => replies.push(text),
        replies,
        ...overrides
    }
}

test('tag sends typed text and mentions unique group participants', async () => {
    const sent = []
    const message = createMessage()

    await handler(message, {
        conn: { sendMessage: async (...args) => sent.push(args) },
        text: 'hola',
        participants: participantList
    })

    assert.equal(sent[0][1].text, 'hola')
    assert.deepEqual(sent[0][1].mentions, ['alice@s.whatsapp.net', 'bob@s.whatsapp.net'])
    assert.equal(sent[0][2].quoted, message)
})

test('tag uses the replied message when no replacement text is given', async () => {
    const sent = []
    const original = {
        key: { remoteJid: 'group@g.us', id: 'quoted-1', participant: 'alice@s.whatsapp.net' },
        message: { conversation: 'mensaje original' }
    }
    const message = createMessage({
        quoted: {
            key: original.key,
            message: original.message,
            text: 'mensaje original'
        }
    })

    await handler(message, {
        conn: { sendMessage: async (...args) => sent.push(args) },
        text: '',
        participants: participantList
    })

    assert.equal(sent[0][1].text, 'mensaje original')
    assert.deepEqual(sent[0][2].quoted, original)
})

test('tag can reply to media without a caption and reports unavailable participants', async () => {
    const sent = []
    const message = createMessage({
        quoted: {
            key: { id: 'quoted-media' },
            message: { imageMessage: {} },
            text: ''
        }
    })

    await handler(message, {
        conn: { sendMessage: async (...args) => sent.push(args) },
        text: '',
        participants: participantList
    })
    assert.equal(sent[0][1].text, '👥 Atención a todos.')

    const noParticipants = createMessage()
    await handler(noParticipants, {
        conn: { sendMessage: async () => assert.fail('must not send without participants') },
        text: 'hola',
        participants: []
    })
    assert.match(noParticipants.replies[0], /No pude obtener los participantes/)
})

test('tag requires text or a replied message and stays registered as a group command', async () => {
    const message = createMessage()
    await handler(message, { conn: {}, text: '', participants: participantList })
    assert.match(message.replies[0], /responde a un mensaje/)

    assert.equal(await getCommand('tag'), handler)
    assert.equal(await getCommand('hidetag'), handler)
    assert.equal(await getCommand('h'), handler)
    assert.equal(handler.group, true)
    assert.equal(handler.admin, true)
})
