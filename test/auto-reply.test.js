import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../cmds/main/autoreply.js'
import {
    getAutoReplySettings,
    processAutoReply,
    resetAutoReplyState
} from '../core/auto-reply.js'
import { getCommand } from '../core/loader.js'

const groupId = 'group@g.us'
const userId = 'user@s.whatsapp.net'

function createDb() {
    return {
        chats: {
            [groupId]: {
                autoReplyEnabled: true,
                autoReplyRules: [{ keyword: 'buenos dias', response: '¡Buen día!' }]
            }
        }
    }
}

test('autoresponder matches normalized keywords and rate-limits each user per chat', async () => {
    resetAutoReplyState()
    const sent = []
    const sock = { sendMessage: async (...args) => sent.push(args) }
    const db = createDb()
    const message = {
        chat: groupId,
        sender: userId,
        text: '¡BUENOS DÍAS!',
        fromMe: false
    }

    assert.equal(await processAutoReply(sock, message, db), true)
    assert.equal(sent[0][1].text, '¡Buen día!')
    assert.equal(await processAutoReply(sock, message, db), false)
    assert.equal(sent.length, 1)
})

test('autoresponder ignores prefixed commands, disabled chats, and self messages', async () => {
    resetAutoReplyState()
    const sent = []
    const sock = { sendMessage: async (...args) => sent.push(args) }
    const db = createDb()

    assert.equal(await processAutoReply(sock, { chat: groupId, sender: userId, text: '.menu' }, db), false)
    assert.equal(await processAutoReply(sock, { chat: groupId, sender: userId, text: 'buenos dias', fromMe: true }, db), false)
    db.chats[groupId].autoReplyEnabled = false
    assert.equal(await processAutoReply(sock, { chat: groupId, sender: userId, text: 'buenos dias' }, db), false)
    assert.equal(sent.length, 0)
})

test('autoresponder rules are admin-managed and command aliases resolve', async () => {
    const db = { chats: {} }
    const replies = []
    const message = {
        chat: groupId,
        isGroup: true,
        reply: async text => replies.push(text)
    }

    await handler(message, { text: 'add hola => Qué tal', db, isAdmins: true, isOwner: false })
    assert.deepEqual(getAutoReplySettings(db, groupId).autoReplyRules, [{ keyword: 'hola', response: 'Qué tal' }])

    await handler(message, { text: 'on', db, isAdmins: false, isOwner: false })
    assert.equal(getAutoReplySettings(db, groupId).autoReplyEnabled, false)
    assert.match(replies.at(-1), /administrador/)

    await handler(message, { text: 'remove hola', db, isAdmins: true, isOwner: false })
    assert.equal(getAutoReplySettings(db, groupId).autoReplyRules.length, 0)

    for (const command of handler.command) assert.equal(await getCommand(command), handler)
})
