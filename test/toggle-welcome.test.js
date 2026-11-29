import assert from 'node:assert/strict'
import test from 'node:test'
import events from '../cmds/events.js'
import handler from '../cmds/grupo/welcome.js'

async function runCommand(command, text, chat, { isAdmins = true, isOwner = false } = {}) {
    const replies = []
    await handler({ reply: async message => replies.push(message) }, {
        command, text, chat, isAdmins, isOwner
    })
    return replies
}

test('welcome and goodbye can be enabled and disabled independently per group', async () => {
    const previousDb = global.db
    global.db = { chats: { 'group@g.us': { welcome: true, goodbye: true } } }
    const listeners = new Map()
    const sentMessages = []
    const client = {
        ev: { on: (event, listener) => listeners.set(event, listener) },
        groupMetadata: async () => ({ participants: [], subject: 'Test group' }),
        profilePictureUrl: async () => 'https://example.test/avatar.jpg',
        sendMessage: async (jid, message) => sentMessages.push({ jid, message })
    }

    try {
        await events(client)
        const participantUpdate = listeners.get('group-participants.update')

        await runCommand('welcome', 'disable', global.db.chats['group@g.us'])
        await participantUpdate({ id: 'group@g.us', action: 'add', participants: ['user@s.whatsapp.net'] })
        assert.equal(sentMessages.length, 0)

        await runCommand('bienvenida', 'enable', global.db.chats['group@g.us'])
        await participantUpdate({ id: 'group@g.us', action: 'add', participants: ['user@s.whatsapp.net'] })
        assert.equal(sentMessages.length, 1)

        await runCommand('goodbye', 'disable', global.db.chats['group@g.us'])
        await participantUpdate({ id: 'group@g.us', action: 'remove', participants: ['user@s.whatsapp.net'] })
        assert.equal(sentMessages.length, 1)

        await runCommand('despedida', 'enable', global.db.chats['group@g.us'])
        await participantUpdate({ id: 'group@g.us', action: 'leave', participants: ['user@s.whatsapp.net'] })
        assert.equal(sentMessages.length, 2)
    } finally {
        if (previousDb === undefined) delete global.db
        else global.db = previousDb
    }
})

test('welcome and goodbye controls require a group admin', async () => {
    const chat = { welcome: true, goodbye: true }
    const replies = await runCommand('welcome', 'disable', chat, { isAdmins: false })

    assert.deepEqual(chat, { welcome: true, goodbye: true })
    assert.match(replies[0], /Solo administradores/)
})
