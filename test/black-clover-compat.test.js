import assert from 'node:assert/strict'
import test from 'node:test'
import pollHandler from '../cmds/grupo/poll.js'
import groupInfoHandler from '../cmds/grupo/info.js'
import warnHandler from '../cmds/grupo/warn.js'
import mathHandler from '../cmds/interaccion/math.js'
import { processMathAnswer, resetMathGameState } from '../core/math-game.js'
import pptHandler, { playPpt } from '../cmds/interaccion/ppt.js'
import socialHandler, { getZodiacSign } from '../cmds/interaccion/social.js'
import rpgHandler from '../cmds/perfil/rpg.js'
import { getCommand } from '../core/loader.js'

const groupId = 'group@g.us'
const userId = 'user@s.whatsapp.net'
const targetId = 'target@s.whatsapp.net'

function createMessage(overrides = {}) {
    const replies = []
    return {
        message: {
            chat: groupId,
            isGroup: true,
            sender: userId,
            mentionedJid: [targetId],
            reply: async text => replies.push(text),
            ...overrides
        },
        replies
    }
}

test('poll command validates options and creates a single-choice group poll', async () => {
    const context = createMessage()
    const sent = []
    const conn = { sendMessage: async (...args) => sent.push(args) }

    await pollHandler(context.message, {
        conn, text: '¿Qué prefieres? | Café | Té', isAdmins: true, isOwner: false
    })
    assert.deepEqual(sent[0][1].poll, {
        name: '¿Qué prefieres?', values: ['Café', 'Té'], selectableCount: 1
    })

    await pollHandler(context.message, {
        conn, text: '¿Qué prefieres? | Café | Café', isAdmins: true, isOwner: false
    })
    assert.equal(sent.length, 1)
    assert.match(context.replies.at(-1), /diferentes/)
})

test('group info and warning commands expose useful group administration tools', async () => {
    const context = createMessage()
    const sent = []
    const conn = {
        groupMetadata: async () => ({
            subject: 'Grupo de prueba',
            desc: 'Descripción',
            participants: [{ admin: 'admin' }, {}, { admin: 'superadmin' }]
        }),
        sendMessage: async (...args) => sent.push(args)
    }
    await groupInfoHandler(context.message, { conn })
    assert.match(context.replies[0], /Grupo de prueba/)
    assert.match(context.replies[0], /Miembros: \*3\*/)

    const chat = {}
    await warnHandler(context.message, {
        conn, text: 'faltó al respeto', chat, command: 'warn', isAdmins: true, isOwner: false
    })
    assert.equal(chat.warnings[targetId], 1)
    assert.deepEqual(sent[0][1].mentions, [targetId])
    await warnHandler(context.message, {
        conn, text: '', chat, command: 'unwarn', isAdmins: true, isOwner: false
    })
    assert.equal(chat.warnings[targetId], undefined)
})

test('math challenge starts, ignores wrong answers, and rewards a correct answer', async () => {
    resetMathGameState()
    const context = createMessage()
    const sent = []
    const conn = { sendMessage: async (...args) => sent.push(args) }
    await mathHandler(context.message, { conn })
    const [, left, operator, right] = sent[0][1].text.match(/(\d+) ([+×-]) (\d+)/)
    const answer = operator === '+'
        ? Number(left) + Number(right)
        : operator === '-'
            ? Number(left) - Number(right)
            : Number(left) * Number(right)

    const db = { users: {} }
    const message = { chat: groupId, sender: userId, text: String(answer + 1), fromMe: false }
    assert.equal(await processMathAnswer(conn, message, db), false)
    assert.equal(await processMathAnswer(conn, { ...message, text: String(answer) }, db), true)
    assert.equal(db.users[userId].money, 100)
})

test('PPT accepts localized choices and RPG commands move funds safely', async () => {
    assert.deepEqual(playPpt('papel', () => 0), {
        player: 'papel', bot: 'piedra', result: 'ganaste'
    })
    assert.equal(playPpt('unknown'), null)

    const context = createMessage()
    const user = { money: 1000, inventory: {}, rpgHealth: 65 }
    const replies = []
    context.message.reply = async text => replies.push(text)
    await rpgHandler(context.message, { user, command: 'bank', text: 'depositar 250' })
    await rpgHandler(context.message, { user, command: 'bank', text: 'retirar 50' })
    assert.equal(user.money, 800)
    assert.equal(user.bank, 200)

    await rpgHandler(context.message, { user, command: 'comprarpocion', text: '' })
    await rpgHandler(context.message, { user, command: 'curar', text: '' })
    assert.equal(user.money, 500)
    assert.equal(user.rpgHealth, 95)
    assert.equal(user.inventory.tonico, undefined)
    assert.ok(replies.some(reply => reply.includes('Recuperaste salud')))
})

test('social commands mention their target and parse Spanish birth dates', async () => {
    assert.equal(getZodiacSign('15 de Octubre'), 'Libra')
    assert.equal(getZodiacSign('15/10'), 'Libra')
    assert.equal(getZodiacSign('31/13'), null)

    const context = createMessage()
    const sent = []
    const conn = { sendMessage: async (...args) => sent.push(args) }
    await socialHandler(context.message, { conn, command: 'hug', text: '' })
    assert.deepEqual(sent[0][1].mentions, [userId, targetId])
    assert.equal(await getCommand('zodiac'), socialHandler)
})

test('new safe Black Clover-compatible command names resolve through the loader', async () => {
    for (const handler of [pollHandler, groupInfoHandler, warnHandler, mathHandler, rpgHandler, socialHandler]) {
        for (const command of handler.command) assert.equal(await getCommand(command), handler)
    }
    assert.equal(await getCommand('ppt'), pptHandler)
})
