import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../cmds/main/status-saver.js'
import { forwardStatus, resetStatusSaverState } from '../core/status-saver.js'
import { getCommand } from '../core/loader.js'

const ownerJid = 'owner@s.whatsapp.net'
const senderJid = 'contact@s.whatsapp.net'

async function withGlobals(values, callback) {
    const previous = Object.fromEntries(Object.keys(values).map(key => [key, global[key]]))
    Object.assign(global, values)
    try {
        await callback()
    } finally {
        for (const [key, value] of Object.entries(previous)) {
            if (value === undefined) delete global[key]
            else global[key] = value
        }
    }
}

test('status saver forwards received text statuses to the owner only when enabled', async () => {
    resetStatusSaverState()
    const sent = []
    const sock = {
        user: { id: ownerJid },
        sendMessage: async (...args) => sent.push(args)
    }
    const status = {
        key: { remoteJid: 'status@broadcast', id: 'status-1', participant: senderJid },
        message: { conversation: 'Mi estado de prueba' }
    }

    await withGlobals({ client: sock, db: { settings: { statusSaver: true } } }, async () => {
        assert.equal(await forwardStatus(sock, status), true)
        assert.equal(sent[0][0], ownerJid)
        assert.match(sent[0][1].text, /contact/)
        assert.match(sent[0][1].text, /Mi estado de prueba/)
        assert.equal(await forwardStatus(sock, status), false)
    })
    assert.equal(sent.length, 1)
})

test('status saver downloads media only for the main socket and stays disabled by default', async () => {
    resetStatusSaverState()
    const sent = []
    let downloadCalls = 0
    const sock = {
        user: { id: ownerJid },
        sendMessage: async (...args) => sent.push(args),
        updateMediaMessage: async () => {}
    }
    const status = {
        key: { remoteJid: 'status@broadcast', id: 'status-image', participant: senderJid },
        message: { viewOnceMessageV2: { message: { imageMessage: { caption: 'foto' } } } }
    }

    await withGlobals({ client: sock, db: { settings: { statusSaver: false } } }, async () => {
        assert.equal(await forwardStatus(sock, status, { download: async () => { downloadCalls++; return Buffer.from('image') } }), false)
    })
    await withGlobals({ client: {}, db: { settings: { statusSaver: true } } }, async () => {
        assert.equal(await forwardStatus(sock, status, { download: async () => { downloadCalls++; return Buffer.from('image') } }), false)
    })
    await withGlobals({ client: sock, db: { settings: { statusSaver: true } } }, async () => {
        assert.equal(await forwardStatus(sock, status, { download: async () => { downloadCalls++; return Buffer.from('image') } }), true)
    })

    assert.equal(downloadCalls, 1)
    assert.equal(sent[0][0], ownerJid)
    assert.deepEqual(sent[0][1].image, Buffer.from('image'))
    assert.match(sent[0][1].caption, /foto/)
})

test('status saver is owner-controlled and configured off by default', async () => {
    const replies = []
    const db = { settings: {} }
    const message = { reply: async text => replies.push(text) }

    await handler(message, { text: 'on', db, isOwner: false })
    assert.equal(db.settings.statusSaver, undefined)
    await handler(message, { text: 'on', db, isOwner: true })
    assert.equal(db.settings.statusSaver, true)
    await handler(message, { text: 'off', db, isOwner: true })
    assert.equal(db.settings.statusSaver, false)

    assert.equal(await getCommand('statussaver'), handler)
    assert.equal(await getCommand('estadosaver'), handler)
})
