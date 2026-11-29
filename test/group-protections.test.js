import assert from 'node:assert/strict'
import test from 'node:test'
import { proto } from '@whiskeysockets/baileys'
import antiHandler from '../cmds/grupo/anti.js'
import privateHandler from '../cmds/main/antiprivado.js'
import { getCommand } from '../core/loader.js'
import { loadDatabase, normalizeDatabase } from '../core/system/initdb.js'
import {
    moderateGroupMessage,
    resetProtectionState,
    restoreDeletedGroupMessage,
    restrictPrivateMessages
} from '../core/group-protections.js'

const groupId = 'group@g.us'
const userId = 'user@s.whatsapp.net'

function createSocket(participants = []) {
    const sentMessages = []
    return {
        sentMessages,
        user: { id: 'bot@s.whatsapp.net' },
        groupMetadata: async () => ({ participants }),
        sendMessage: async (...args) => sentMessages.push(args)
    }
}

function createMessage(id, text = 'hello') {
    return {
        isGroup: true,
        fromMe: false,
        sender: userId,
        chat: groupId,
        text,
        body: text,
        type: 'conversation',
        msg: text,
        download: async () => Buffer.from('media')
    }
}

function createRawMessage(id, text = 'hello') {
    return {
        key: { remoteJid: groupId, id, participant: userId },
        message: { conversation: text }
    }
}

async function withDatabase(database, callback) {
    const previousDb = global.db
    global.db = database
    try {
        await callback()
    } finally {
        if (previousDb === undefined) delete global.db
        else global.db = previousDb
    }
}

test('antilink deletes links from regular members but exempts group admins', async () => {
    resetProtectionState()
    await withDatabase({ chats: { [groupId]: { antiLink: true } } }, async () => {
        const memberSocket = createSocket()
        const linkText = 'visita https://example.com'
        const message = createMessage('link', linkText)
        assert.equal(await moderateGroupMessage(memberSocket, message, createRawMessage('link', linkText)), true)
        assert.deepEqual(memberSocket.sentMessages[0][1].delete, { remoteJid: groupId, id: 'link', participant: userId })

        resetProtectionState()
        const adminSocket = createSocket([{ id: userId, admin: 'admin' }])
        assert.equal(await moderateGroupMessage(adminSocket, message, createRawMessage('admin-link', 'https://example.com')), false)
        assert.equal(adminSocket.sentMessages.length, 0)
    })
})

test('antispam removes a burst without repeatedly warning', async () => {
    resetProtectionState()
    await withDatabase({ chats: { [groupId]: { antiSpam: true } } }, async () => {
        const socket = createSocket()
        for (let index = 0; index < 5; index++) {
            assert.equal(await moderateGroupMessage(socket, createMessage(`spam-${index}`), createRawMessage(`spam-${index}`)), false)
        }
        assert.equal(await moderateGroupMessage(socket, createMessage('spam-5'), createRawMessage('spam-5')), true)
        assert.equal(socket.sentMessages.length, 2)
    })
})

test('antisubbots filters pairing promotions and antiviewonce blocks view-once messages', async () => {
    resetProtectionState()
    await withDatabase({ chats: { [groupId]: { antiSubBots: true, antiViewOnce: true } } }, async () => {
        const socket = createSocket()
        const promotion = 'Activa mi subbot aquí https://example.com'
        assert.equal(await moderateGroupMessage(socket, createMessage('subbot', promotion), createRawMessage('subbot', promotion)), true)

        const viewOnce = {
            key: { remoteJid: groupId, id: 'once', participant: userId },
            message: { viewOnceMessageV2: { message: { imageMessage: {} } } }
        }
        assert.equal(await moderateGroupMessage(socket, createMessage('once'), viewOnce), true)
        assert.equal(socket.sentMessages.length, 3)
    })
})

test('antidelete restores recent group text, including messages deleted by admins', async () => {
    resetProtectionState()
    await withDatabase({ chats: { [groupId]: { antiDelete: true } } }, async () => {
        const socket = createSocket()
        const message = createMessage('original', 'este mensaje fue borrado')
        await moderateGroupMessage(socket, message, createRawMessage('original', message.text))

        const revoke = {
            key: { remoteJid: groupId, participant: userId },
            message: { protocolMessage: { type: proto.Message.ProtocolMessage.Type.REVOKE, key: { id: 'original' } } }
        }
        assert.equal(await restoreDeletedGroupMessage(socket, revoke), true)
        assert.match(socket.sentMessages[0][1].text, /este mensaje fue borrado/)

        const adminMessage = createMessage('admin-deleted', 'admin text')
        await moderateGroupMessage(socket, adminMessage, createRawMessage('admin-deleted', 'admin text'))
        const adminSocket = createSocket([{ id: 'admin@s.whatsapp.net', admin: 'admin' }])
        const adminRevoke = {
            key: { remoteJid: groupId, participant: 'admin@s.whatsapp.net' },
            message: { protocolMessage: { type: proto.Message.ProtocolMessage.Type.REVOKE, key: { id: 'admin-deleted' } } }
        }
        assert.equal(await restoreDeletedGroupMessage(adminSocket, adminRevoke), true)
        assert.equal(adminSocket.sentMessages.length, 1)
        assert.match(adminSocket.sentMessages[0][1].text, /admin text/)
    })
})

test('antidelete restores stickers deleted by an admin', async () => {
    resetProtectionState()
    await withDatabase({ chats: { [groupId]: { antiDelete: true } } }, async () => {
        const socket = createSocket([{ id: userId, admin: 'admin' }])
        const sticker = {
            ...createMessage('sticker', ''),
            type: 'stickerMessage',
            msg: { mimetype: 'image/webp' },
            download: async () => Buffer.from('sticker bytes')
        }
        await moderateGroupMessage(socket, sticker, {
            key: { remoteJid: groupId, id: 'sticker', participant: userId },
            message: { stickerMessage: { mimetype: 'image/webp' } }
        })

        await restoreDeletedGroupMessage(socket, {
            key: { remoteJid: groupId, participant: userId },
            message: { protocolMessage: { type: proto.Message.ProtocolMessage.Type.REVOKE, key: { id: 'sticker' } } }
        })
        assert.match(socket.sentMessages[0][1].text, /Mensaje eliminado/)
        assert.deepEqual(socket.sentMessages[1][1].sticker, Buffer.from('sticker bytes'))
    })
})

test('antidelete restores cached image content and caption', async () => {
    resetProtectionState()
    await withDatabase({ chats: { [groupId]: { antiDelete: true } } }, async () => {
        const socket = createSocket()
        const image = {
            ...createMessage('image', 'imagen eliminada'),
            type: 'imageMessage',
            msg: { caption: 'imagen eliminada', mimetype: 'image/jpeg' },
            download: async () => Buffer.from('image bytes')
        }
        await moderateGroupMessage(socket, image, {
            key: { remoteJid: groupId, id: 'image', participant: userId },
            message: { imageMessage: { caption: 'imagen eliminada' } }
        })

        await restoreDeletedGroupMessage(socket, {
            key: { remoteJid: groupId, participant: userId },
            message: { protocolMessage: { type: proto.Message.ProtocolMessage.Type.REVOKE, key: { id: 'image' } } }
        })
        assert.deepEqual(socket.sentMessages[0][1].image, Buffer.from('image bytes'))
        assert.match(socket.sentMessages[0][1].caption, /imagen eliminada/)
    })
})

test('antifake prefix setup and private-message restriction are controlled', async () => {
    const chat = {}
    const replies = []
    await antiHandler({ reply: async text => replies.push(text) }, {
        text: 'prefix +52,+1', chat, command: 'antifake', isAdmins: true, isOwner: false
    })
    assert.deepEqual(chat.antiFakePrefixes, ['52', '1'])

    await antiHandler({ reply: async text => replies.push(text) }, {
        text: 'on', chat, command: 'antifake', isAdmins: true, isOwner: false
    })
    assert.equal(chat.antiFake, true)

    resetProtectionState()
    await withDatabase({ settings: { antiPrivate: true } }, async () => {
        const socket = createSocket()
        assert.equal(await restrictPrivateMessages(socket, {
            isGroup: false, fromMe: false, sender: userId, chat: userId
        }), true)
        assert.equal(socket.sentMessages.length, 1)
        assert.equal(await restrictPrivateMessages(socket, {
            isGroup: false, fromMe: false, sender: 'bot@s.whatsapp.net', chat: 'bot@s.whatsapp.net'
        }), false)
    })
})

test('protection controls and owner-only private setting resolve from the command registry', async () => {
    for (const command of antiHandler.command) assert.equal(await getCommand(command), antiHandler)
    assert.equal(await getCommand('antiprivado'), privateHandler)
    assert.equal(privateHandler.owner, true)
})

test('protection settings are added to existing group and bot records', () => {
    const previousDb = global.db
    global.db = normalizeDatabase({ users: { [userId]: {} }, chats: { [groupId]: {} } })
    try {
        loadDatabase({ sender: userId, isGroup: true, chat: groupId, pushName: 'Usuario' })
        assert.equal(global.db.chats[groupId].antiLink, false)
        assert.equal(global.db.chats[groupId].antiDelete, true)
        assert.deepEqual(global.db.chats[groupId].antiFakePrefixes, [])
        assert.equal(global.db.chats[groupId].autoReplyEnabled, false)
        assert.deepEqual(global.db.chats[groupId].autoReplyRules, [])
        assert.equal(global.db.settings.antiPrivate, false)
        assert.equal(global.db.settings.statusSaver, false)
    } finally {
        if (previousDb === undefined) delete global.db
        else global.db = previousDb
    }
})
