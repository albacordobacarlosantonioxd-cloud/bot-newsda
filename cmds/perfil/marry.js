import { normalizeUserJid } from '../../core/user-jid.js'

const proposals = new Map()

function resolveUserId(jid, db) {
    const normalized = normalizeUserJid(jid)
    return db.userAliases?.[normalized] || normalized
}

function getPendingProposal(recipientId, chat) {
    for (const proposal of proposals.values()) {
        if (proposal.recipientId === recipientId && proposal.chat === chat) {
            return proposal
        }
    }
    return null
}

async function acceptProposal(m, { conn, user, db }, proposal) {
    const recipientId = resolveUserId(m.sender, db)
    const proposer = db.users[proposal.proposerId]
    if (!proposer) return m.reply('No encontré el perfil de quien te hizo la propuesta.')
    if (user.marry) return m.reply('Ya estás casado.')
    if (proposer.marry) {
        proposals.delete(proposal.proposerId)
        return m.reply('Quien te hizo la propuesta ya está casado.')
    }

    user.marry = proposal.proposerId
    proposer.marry = recipientId
    proposals.delete(proposal.proposerId)
    await conn.sendMessage(m.chat, {
        text: `💍 ¡@${m.sender.split('@')[0]} aceptó la propuesta de @${proposal.proposerJid.split('@')[0]}! Ahora están casados.`,
        mentions: [m.sender, proposal.proposerJid]
    }, { quoted: m })
}

const handler = async (m, { conn, user, db, command }) => {
    const senderId = resolveUserId(m.sender, db)
    if (command === 'acept') {
        const proposal = getPendingProposal(senderId, m.chat)
        if (!proposal) return m.reply('No tienes una propuesta pendiente para aceptar en este chat.')
        return acceptProposal(m, { conn, user, db }, proposal)
    }

    const mentionedId = m.mentionedJid?.[0] || m.quoted?.sender
    if (!mentionedId) return m.reply('💍 Menciona a la persona con la que te quieres casar.')
    const recipientId = resolveUserId(mentionedId, db)
    if (!recipientId) return m.reply('No pude identificar a esa persona.')
    if (recipientId === senderId) return m.reply('No puedes proponerte matrimonio a ti mismo.')
    if (user.marry) return m.reply('¡Ya estás casado! No seas infiel.')
    if (db.users[recipientId]?.marry) return m.reply('Esa persona ya está comprometida.')

    const proposal = getPendingProposal(senderId, m.chat)
    if (proposal?.proposerId === recipientId) {
        return acceptProposal(m, { conn, user, db }, proposal)
    }
    if (getPendingProposal(recipientId, m.chat)) {
        return m.reply('Esa persona ya tiene una propuesta pendiente.')
    }

    proposals.set(senderId, {
        proposerId: senderId,
        proposerJid: m.sender,
        recipientId,
        chat: m.chat
    })
    await conn.sendMessage(m.chat, {
        text: `💍 @${m.sender.split('@')[0]} le ha propuesto matrimonio a @${mentionedId.split('@')[0]}.\n\nPara aceptar, la otra persona debe escribir .acept.`,
        mentions: [m.sender, mentionedId]
    }, { quoted: m })
}

handler.help = ['marry @usuario', 'acept']
handler.command = ['marry', 'casarse', 'acept']

export default handler
