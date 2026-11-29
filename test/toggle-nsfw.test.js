import assert from 'node:assert/strict'
import test from 'node:test'
import handler from '../cmds/main/toggle_nsfw.js'

async function runCommand(action, { isAdmins = true, isOwner = false, initial = false } = {}) {
    const replies = []
    const chat = { nsfw: initial }
    const message = {
        isGroup: true,
        reply: async text => replies.push(text)
    }

    await handler(message, { text: action, chat, isAdmins, isOwner })
    return { chat, replies }
}

test('.nsfw on/off toggles the per-group setting', async () => {
    const enabled = await runCommand(' ON ')
    assert.equal(enabled.chat.nsfw, true)
    assert.match(enabled.replies[0], /ACTIVADO/)

    const disabled = await runCommand('off', { initial: true })
    assert.equal(disabled.chat.nsfw, false)
    assert.match(disabled.replies[0], /DESACTIVADO/)
})

test('.nsfw requires admin permissions and rejects unknown actions', async () => {
    const denied = await runCommand('on', { isAdmins: false })
    assert.equal(denied.chat.nsfw, false)
    assert.match(denied.replies[0], /Solo los admins/)

    const invalid = await runCommand('maybe')
    assert.equal(invalid.chat.nsfw, false)
    assert.match(invalid.replies[0], /Opción no válida/)
})

test('.nsfw is registered as a group-admin command', () => {
    assert.deepEqual(handler.command, ['nsfw'])
    assert.equal(handler.group, true)
    assert.equal(handler.admin, true)
})
