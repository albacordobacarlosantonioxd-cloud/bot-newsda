function normalizeOwnerJid(value) {
    const jid = String(value || '').trim()
    if (!jid) return ''
    if (jid.includes('@')) {
        const normalizedJid = jid.replace(/:\d+@/, '@')
        return normalizedJid.replace(/@c\.us$/i, '@s.whatsapp.net')
    }
    const phone = jid.replace(/\D/g, '')
    return phone ? `${phone}@s.whatsapp.net` : ''
}

export function isOwnerJid(sender, botJid, owners = []) {
    const senderJids = (Array.isArray(sender) ? sender : [sender])
        .map(normalizeOwnerJid)
        .filter(Boolean)
    const ownerJids = (Array.isArray(owners) ? owners : [])
        .map(owner => normalizeOwnerJid(Array.isArray(owner) ? owner[0] : owner))
    return [botJid, ...ownerJids]
        .map(normalizeOwnerJid)
        .filter(Boolean)
        .some(owner => senderJids.includes(owner))
}
