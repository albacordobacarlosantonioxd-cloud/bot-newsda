export function normalizeUserJid(value) {
    const jid = String(value || '').trim()
    if (!jid) return ''

    if (jid.includes('@')) {
        const normalized = jid.replace(/:\d+@/, '@')
        return normalized.replace(/@c\.us$/i, '@s.whatsapp.net')
    }

    const phone = jid.replace(/\D/g, '')
    return phone.length >= 7 && phone.length <= 15 ? `${phone}@s.whatsapp.net` : ''
}

export function getMessagePhoneJid(message) {
    const candidates = [
        message?.key?.participantPn,
        message?.key?.senderPn,
        message?.key?.remoteJidAlt,
        message?.sender,
        message?.key?.remoteJid
    ]

    return candidates
        .map(normalizeUserJid)
        .find(jid => jid.endsWith('@s.whatsapp.net')) || ''
}

export function getTargetUserJid(message, text = '') {
    const mentionedJid = message?.mentionedJid?.[0]
    if (mentionedJid) return resolveDatabaseUserJid(normalizeUserJid(mentionedJid))

    const [target] = String(text || '').trim().split(/\s+/)
    if (!target) return ''
    return resolveDatabaseUserJid(normalizeUserJid(target.replace(/^@/, '')))
}

export function getTargetPhoneJid(message, text = '') {
    const rawTarget = message?.mentionedJid?.[0] || String(text || '').trim().split(/\s+/)[0]
    const target = normalizeUserJid(rawTarget?.replace(/^@/, ''))
    if (target.endsWith('@s.whatsapp.net')) return target

    const aliases = global.db?.userAliases || {}
    const canonical = aliases[target] || target
    if (canonical.endsWith('@s.whatsapp.net')) return canonical
    return Object.entries(aliases)
        .find(([alias, userJid]) => userJid === canonical && alias.endsWith('@s.whatsapp.net'))?.[0] || ''
}

function resolveDatabaseUserJid(jid) {
    return global.db?.userAliases?.[jid] || jid
}
