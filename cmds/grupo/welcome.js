const welcomeCommands = new Set(['welcome', 'bienvenida'])

const handler = async (m, { text, chat, command, isAdmins, isOwner }) => {
    if (!isAdmins && !isOwner) return m.reply('✨ *Solo administradores del grupo.*')

    const isWelcome = welcomeCommands.has(String(command || '').toLowerCase())
    const setting = isWelcome ? 'welcome' : 'goodbye'
    const label = isWelcome ? 'bienvenida' : 'despedida'
    const action = String(text || '').trim().toLowerCase()

    if (action === 'on' || action === 'enable') {
        chat[setting] = true
        return m.reply(`✅ *La ${label} quedó activada en este grupo.*`)
    }

    if (action === 'off' || action === 'disable') {
        chat[setting] = false
        return m.reply(`🛡️ *La ${label} quedó desactivada en este grupo.*`)
    }

    return m.reply(`Usa *.${command} enable* o *.${command} disable*.`)
}

handler.help = [
    'welcome enable/disable',
    'bienvenida enable/disable',
    'goodbye enable/disable',
    'despedida enable/disable'
]
handler.tags = ['group']
handler.command = ['welcome', 'bienvenida', 'goodbye', 'despedida']
handler.group = true
handler.admin = true

export default handler
