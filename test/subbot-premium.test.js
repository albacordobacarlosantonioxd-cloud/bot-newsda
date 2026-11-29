import assert from 'node:assert/strict'
import test from 'node:test'
import codeHandler, { formatPairingCode } from '../cmds/herramientas/code.js'
import qrHandler from '../cmds/herramientas/qr.js'
import { getCommand } from '../core/loader.js'
import main from '../main.js'

test('premium subbot tokens require a token and private redemption', async () => {
    const database = { premiumTokens: {} }
    let reply
    const message = {
        sender: '15551234567@s.whatsapp.net',
        key: { remoteJid: '15551234567@s.whatsapp.net' },
        isGroup: false,
        reply: async text => { reply = text },
        react: async () => {}
    }

    await codeHandler(message, {
        conn: { user: { id: 'bot@s.whatsapp.net' } },
        text: 'premium',
        user: { premium: false },
        db: database
    })
    assert.equal(reply, 'Uso: `.code premium <token>` o `.codeprem <token>`')

    await codeHandler({ ...message, isGroup: true }, {
        conn: { user: { id: 'bot@s.whatsapp.net' } },
        text: 'premium ABC123',
        user: { premium: false },
        db: database
    })
    assert.match(reply, /chat privado/)
    assert.deepEqual(database.premiumTokens, {})
})

test('premium QR requires a token and private redemption without asking for a phone number', async () => {
    const database = { premiumTokens: {} }
    let reply
    const message = {
        sender: '15551234567@s.whatsapp.net',
        key: { remoteJid: '15551234567@s.whatsapp.net' },
        isGroup: false,
        reply: async text => { reply = text },
        react: async () => {}
    }

    await qrHandler(message, {
        conn: { user: { id: 'bot@s.whatsapp.net' } },
        command: 'qrprem',
        text: '',
        user: { premium: false },
        db: database
    })
    assert.equal(reply, 'Uso: `.qrprem <token>`')

    await qrHandler({ ...message, isGroup: true }, {
        conn: { user: { id: 'bot@s.whatsapp.net' } },
        command: 'qrprem',
        text: 'CHARLY-ABCDEFG123',
        user: { premium: false },
        db: database
    })
    assert.match(reply, /chat privado/)
    assert.deepEqual(database.premiumTokens, {})
})

test('premium code aliases and QR premium alias are registered', async () => {
    for (const commandName of ['codeprem', 'cancelprem', 'qrprem']) {
        assert.ok(await getCommand(commandName), `${commandName} should be registered`)
    }
})

test('pairing code is displayed in WhatsApp 4-4 format', () => {
    assert.equal(formatPairingCode('ABCD1234'), 'ABCD-1234')
    assert.equal(formatPairingCode('ABCD-1234'), 'ABCD-1234')
})

test('premium pairing rejects a phone number that differs from the requester JID', async () => {
    const previousPending = global.pendingPremiumPhoneRequests
    const sender = '15551234567@lid'
    const chat = '15551234567@lid'
    const pending = new Map([[
        sender,
        { token: 'CHARLY-TEST000001', chat, expiresAt: Date.now() + 60_000 }
    ]])
    global.pendingPremiumPhoneRequests = pending
    let reply

    try {
        await codeHandler({
            sender,
            chat,
            isGroup: false,
            key: { participantPn: '15551234567@s.whatsapp.net' },
            reply: async text => { reply = text }
        }, {
            conn: { user: { id: 'bot@s.whatsapp.net' } },
            command: 'codepremreply',
            text: '15557654321',
            user: { premium: false },
            db: { premiumTokens: {} }
        })
    } finally {
        global.pendingPremiumPhoneRequests = previousPending
    }

    assert.match(reply, /debe coincidir/)
    assert.equal(pending.has(sender), true)
})

test('main routes a pending premium phone reply without requiring a command prefix', async () => {
    const previousDatabase = global.db
    const previousPending = global.pendingPremiumPhoneRequests
    const sender = '15551234567@s.whatsapp.net'
    const chat = sender
    global.db = {
        users: { [sender]: { premium: false } },
        chats: {},
        stats: {},
        settings: {}
    }
    global.pendingPremiumPhoneRequests = new Map([[
        sender,
        { token: 'CHARLY-TEST000001', chat, expiresAt: Date.now() + 60_000 }
    ]])
    let reply

    try {
        await main(
            { user: { id: 'bot@s.whatsapp.net' }, sendMessage: async () => {} },
            {
                key: { id: `premium-phone-${Date.now()}`, remoteJid: chat },
                sender,
                chat,
                fromMe: false,
                isGroup: false,
                type: 'conversation',
                text: 'not a phone number',
                body: 'not a phone number',
                pushName: 'Premium user',
                reply: async text => { reply = text }
            },
            {}
        )
    } finally {
        global.db = previousDatabase
        global.pendingPremiumPhoneRequests = previousPending
    }

    assert.match(reply, /Número no válido/)
})
