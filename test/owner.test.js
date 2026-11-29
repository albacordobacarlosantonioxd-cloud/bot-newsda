import assert from 'node:assert/strict'
import test from 'node:test'
import { isOwnerJid } from '../core/owner.js'
import { getCommand } from '../core/loader.js'
import main from '../main.js'

test('owner matching accepts configured phone JIDs and WhatsApp device suffixes', () => {
    assert.equal(isOwnerJid('15551234567:4@s.whatsapp.net', 'bot@s.whatsapp.net', [['15551234567', 'Owner', true]]), true)
    assert.equal(isOwnerJid('15551234567@c.us', 'bot@s.whatsapp.net', [['15551234567', 'Owner', true]]), true)
})

test('owner matching accepts an alternate sender JID and rejects unrelated senders', () => {
    const owners = [['15551234567', 'Owner', true]]
    assert.equal(isOwnerJid(['15559999999@lid', '15551234567@s.whatsapp.net'], 'bot@s.whatsapp.net', owners), true)
    assert.equal(isOwnerJid('15559999999@s.whatsapp.net', 'bot@s.whatsapp.net', owners), false)
})

test('main grants owner commands when WhatsApp provides the owner phone as an alternate JID', async () => {
    const previousOwner = global.owner
    const previousDatabase = global.db
    global.owner = [['15551234567', 'Owner', true]]
    let reply

    try {
        await main(
            { user: { id: 'bot@s.whatsapp.net' }, sendMessage: async () => {} },
            {
                key: {
                    id: `owner-alt-${Date.now()}`,
                    remoteJid: '15559999999@lid',
                    participantLid: '15559999999@lid',
                    participantPn: '15551234567@s.whatsapp.net'
                },
                sender: '15559999999@lid',
                chat: '15559999999@lid',
                fromMe: false,
                isGroup: false,
                type: 'conversation',
                text: '.status',
                body: '.status',
                pushName: 'Owner',
                reply: async text => { reply = text }
            },
            {}
        )
    } finally {
        global.owner = previousOwner
        global.db = previousDatabase
    }

    assert.match(reply, /\*Estado de Charly Bot\*/)
})

test('main protects premium-token generation as an owner command', async () => {
    const previousOwner = global.owner
    const previousDatabase = global.db
    global.owner = [['15550000000', 'Owner', true]]
    global.db = { users: {}, chats: {}, stats: {}, settings: {} }
    let reply

    try {
        await main(
            { user: { id: 'bot@s.whatsapp.net' }, sendMessage: async () => {} },
            {
                key: { id: `not-owner-${Date.now()}`, remoteJid: '15559999999@s.whatsapp.net' },
                sender: '15559999999@s.whatsapp.net',
                chat: '15559999999@s.whatsapp.net',
                fromMe: false,
                isGroup: false,
                type: 'conversation',
                text: '.genpremium 6d',
                body: '.genpremium 6d',
                pushName: 'Non-owner',
                reply: async text => { reply = text }
            },
            {}
        )
    } finally {
        global.owner = previousOwner
        global.db = previousDatabase
    }

    assert.equal(reply, '❌ Solo el propietario puede usar este comando.')
})

test('new premium, ban, and subbot management commands require owner access', async () => {
    for (const commandName of ['genpremium', 'addpremium', 'delpremium', 'ban', 'unban', 'subbots', 'stopbot']) {
        const command = await getCommand(commandName)
        assert.equal(command?.owner, true, `${commandName} should be owner-only`)
    }

    const codeCommand = await getCommand('code')
    assert.notEqual(codeCommand?.owner, true)
})
