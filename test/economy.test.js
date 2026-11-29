import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../cmds/perfil/work.js'
import { getCommand } from '../core/loader.js'

const sender = 'alice@s.whatsapp.net'
const createUser = overrides => ({
    money: 0,
    lastwork: 0,
    lastDaily: 0,
    level: 0,
    exp: 0,
    inventory: {},
    economyOrder: '',
    ...overrides
})

async function runCommand(command, text = '', { user = createUser(), mentionedJid = [] } = {}) {
    const replies = []
    const sentMessages = []
    const db = { users: { [sender]: user } }
    const message = {
        sender,
        chat: 'group@g.us',
        mentionedJid,
        reply: async reply => replies.push(reply)
    }
    const args = text.trim() ? text.trim().split(/\s+/) : []
    const conn = { sendMessage: async (...messageArgs) => sentMessages.push(messageArgs) }

    await handler(message, { conn, user, db, command, text, args })
    return { user, db, replies, sentMessages }
}

test('daily reward observes its cooldown and applies the selected order bonus', async () => {
    const waiting = await runCommand('daily', '', { user: createUser({ lastDaily: Date.now() }) })
    assert.equal(waiting.user.money, 0)
    assert.match(waiting.replies[0], /Ya reclamaste/)

    const user = createUser({ economyOrder: 'alba' })
    const claimed = await runCommand('daily', '', { user })
    assert.equal(claimed.user.money, 550)
    assert.ok(claimed.user.lastDaily > 0)
    assert.match(claimed.replies[0], /550 coronas/)
})

test('shop purchases and sales update both the wallet and inventory', async () => {
    const user = createUser({ money: 1000 })
    const bought = await runCommand('buy', 'tonico 2', { user })
    assert.equal(bought.user.money, 400)
    assert.equal(bought.user.inventory.tonico, 2)

    const sold = await runCommand('sell', 'tonico 1', { user })
    assert.equal(sold.user.money, 520)
    assert.equal(sold.user.inventory.tonico, 1)

    const invalid = await runCommand('buy', 'tonico 0', { user })
    assert.equal(invalid.user.money, 520)
    assert.match(invalid.replies[0], /cantidad debe ser/)
})

test('transfers require a valid recipient and sufficient funds', async () => {
    const user = createUser({ money: 250 })
    const target = 'bob@s.whatsapp.net'
    const transfer = await runCommand('pay', '100', { user, mentionedJid: [target] })

    assert.equal(user.money, 150)
    assert.equal(transfer.db.users[target].money, 100)
    assert.deepEqual(transfer.sentMessages[0][1].mentions, [target])

    const rejected = await runCommand('pay', '500', { user, mentionedJid: [target] })
    assert.equal(user.money, 150)
    assert.match(rejected.replies[0], /No tienes suficientes/)
})

test('work cooldown prevents repeated payouts and economy aliases are registered', async () => {
    const user = createUser({ money: 100, lastwork: Date.now() })
    const result = await runCommand('work', '', { user })
    assert.equal(user.money, 100)
    assert.match(result.replies[0], /Ya trabajaste/)

    for (const command of ['balance', 'daily', 'work', 'order', 'shop', 'buy', 'inventory', 'sell', 'pay', 'richest', 'economy']) {
        assert.ok(handler.command.includes(command), `missing command ${command}`)
    }
})

test('economy commands resolve through the command registry', async () => {
    for (const command of ['balance', 'daily', 'work', 'order', 'shop', 'buy', 'inventory', 'sell', 'pay', 'richest', 'economy']) {
        assert.equal(await getCommand(command), handler)
    }
})
