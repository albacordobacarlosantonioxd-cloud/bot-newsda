import assert from 'node:assert/strict'
import { test } from 'node:test'
import marryHandler from '../cmds/perfil/marry.js'
import { getCommand } from '../core/loader.js'

const group = 'group@g.us'
const proposer = 'proposer@lid'
const recipient = 'recipient@lid'
const recipientPhone = '5215551234567@s.whatsapp.net'

function createMessage(sender, mentionedJid = []) {
    const replies = []
    return {
        message: {
            chat: group,
            sender,
            mentionedJid,
            quoted: null,
            reply: async value => replies.push(value)
        },
        replies
    }
}

test('marriage proposal mentions both people and .acept marries the intended recipient', async () => {
    const db = {
        users: {
            [proposer]: {},
            [recipient]: {}
        },
        userAliases: { [recipientPhone]: recipient }
    }
    const sent = []
    const conn = { sendMessage: async (...args) => sent.push(args) }
    const proposal = createMessage(proposer, [recipientPhone])

    await marryHandler(proposal.message, {
        conn, db, user: db.users[proposer], command: 'marry'
    })

    assert.deepEqual(sent[0][1].mentions, [proposer, recipientPhone])
    assert.match(sent[0][1].text, /@proposer.*@5215551234567/)
    assert.match(sent[0][1].text, /\.acept/)

    const acceptance = createMessage(recipient)
    await marryHandler(acceptance.message, {
        conn, db, user: db.users[recipient], command: 'acept'
    })

    assert.equal(db.users[proposer].marry, recipient)
    assert.equal(db.users[recipient].marry, proposer)
    assert.deepEqual(sent[1][1].mentions, [recipient, proposer])
    assert.match(sent[1][1].text, /aceptó la propuesta/)
})

test('.acept rejects users without a pending proposal and is registered', async () => {
    const db = { users: {}, userAliases: {} }
    const user = {}
    const message = createMessage('stranger@lid')

    await marryHandler(message.message, {
        conn: { sendMessage: async () => {} }, db, user, command: 'acept'
    })

    assert.match(message.replies[0], /No tienes una propuesta pendiente/)
    assert.equal(await getCommand('acept'), marryHandler)
})
