import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../cmds/interaccion/trivia.js'
import {
    processTriviaAnswer,
    resetTriviaState,
    startTrivia
} from '../core/trivia.js'
import { getCommand } from '../core/loader.js'

const groupId = 'group@g.us'
const userId = 'alice@s.whatsapp.net'

test('trivia starts one round per chat and awards coins and XP to the first correct answer', async () => {
    resetTriviaState()
    const sent = []
    const sock = { sendMessage: async (...args) => sent.push(args) }
    const message = { chat: groupId, sender: userId, reply: async text => sent.push([groupId, { text }]) }
    const db = { users: { [userId]: { money: 25, exp: 0, level: 0 } } }

    await startTrivia(sock, message, { random: () => 0, now: 1000 })
    assert.match(sent[0][1].text, /planeta más grande/)
    await startTrivia(sock, message, { random: () => 0.5, now: 2000 })
    assert.match(sent[1][1].text, /Ya hay una trivia activa/)

    assert.equal(await processTriviaAnswer(sock, {
        chat: groupId, sender: userId, text: 'JÚPITER', fromMe: false
    }, db, { now: 3000 }), true)
    assert.equal(db.users[userId].money, 225)
    assert.equal(db.users[userId].exp, 30)
    assert.deepEqual(sent[2][1].mentions, [userId])
})

test('trivia ignores wrong, command, and expired answers', async () => {
    resetTriviaState()
    const sent = []
    const sock = { sendMessage: async (...args) => sent.push(args) }
    const message = { chat: groupId, reply: async () => {} }
    const db = { users: {} }

    await startTrivia(sock, message, { random: () => 0, now: 1000 })
    assert.equal(await processTriviaAnswer(sock, { chat: groupId, sender: userId, text: 'Saturno' }, db, { now: 2000 }), false)
    assert.equal(await processTriviaAnswer(sock, { chat: groupId, sender: userId, text: '.menu' }, db, { now: 2000 }), false)
    assert.equal(await processTriviaAnswer(sock, { chat: groupId, sender: userId, text: 'Jupiter' }, db, { now: 62_000 }), false)
    assert.equal(db.users[userId], undefined)
    assert.equal(sent.length, 1)
})

test('trivia command is registered', async () => {
    for (const command of handler.command) assert.equal(await getCommand(command), handler)
})
