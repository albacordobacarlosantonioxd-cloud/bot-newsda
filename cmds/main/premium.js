import { getPremiumStatus } from '../../core/premium.js'

const handler = async (m, { user }) => {
    const status = getPremiumStatus(user)
    if (!status.active) return m.reply('No tienes premium activo. Si tienes un token, canjéalo con .code premium <token>.')
    if (status.permanent) return m.reply('✅ Tu cuenta tiene premium permanente.')
    return m.reply(`✅ Tu premium vence el ${new Date(status.premiumUntil).toLocaleString('es-MX')}.`)
}

handler.help = ['premium']
handler.tags = ['main']
handler.command = ['premium']

export default handler
