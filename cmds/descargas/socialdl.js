import { apiSucceeded, evoGet, extractMediaItem, extractMediaUrl } from '../../core/evogb.js'

const endpoints = {
    ig: '/dl/instagram',
    instagram: '/dl/instagram',
    fb: '/dl/facebookv2',
    facebook: '/dl/facebookv2',
    facebookv1: '/dl/facebook',
    fbv1: '/dl/facebook',
    twitter: '/dl/twitter',
    x: '/dl/twitter',
    threads: '/dl/threads',
    dropbox: '/dl/dropbox',
    soundcloud: '/dl/soundcloud',
    sc: '/dl/soundcloud',
    terabox: '/dl/terabox',
    deezer: '/dl/deezer'
}

const audioEndpoints = new Set(['/dl/soundcloud', '/dl/deezer'])
const documentEndpoints = new Set(['/dl/dropbox', '/dl/terabox'])
const FACEBOOK_V2_TIMEOUT = 60000

function getDirectMediaType(buffer) {
    if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') return { field: 'video', mimetype: 'video/mp4' }
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { field: 'image', mimetype: 'image/jpeg' }
    if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return { field: 'image', mimetype: 'image/png' }
    }
    if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
        return { field: 'image', mimetype: 'image/webp' }
    }
    return null
}

var handler = async (m, { conn, text, usedPrefix, command }) => {
    let query = text ? text.trim() : (m.quoted?.text || null)
    if (!query) return m.reply(`✨ *Ingresa el enlace para descargar*\n\n> *Ejemplo:* ${usedPrefix + command} https://...`)

    const endpoint = endpoints[command]
    if (!endpoint) return m.reply('⚠️ Este comando de descarga no está configurado.')

    try {
        let data = await evoGet(endpoint, { url: query }, {
            includeApiKey: endpoint !== '/dl/deezer',
            ...(endpoint === '/dl/facebookv2' ? { responseType: 'arrayBuffer', timeout: FACEBOOK_V2_TIMEOUT } : {})
        })

        if (Buffer.isBuffer(data)) {
            let firstByte = 0
            while ([0x09, 0x0a, 0x0d, 0x20].includes(data[firstByte])) firstByte++

            if (data[firstByte] === 0x7b || data[firstByte] === 0x5b) {
                data = JSON.parse(data.toString('utf8'))
            } else {
                const directMedia = getDirectMediaType(data)
                if (!directMedia) throw new Error('Evo devolvió un archivo multimedia con formato no compatible')
                const title = command
                const caption = `📥 *${title}*\n\n⚡ *Charly Developer*`
                const extension = directMedia.mimetype.split('/')[1]
                await conn.sendMessage(m.chat, {
                    [directMedia.field]: data,
                    mimetype: directMedia.mimetype,
                    ...(directMedia.field === 'video' ? { fileName: `${title}.${extension}` } : {}),
                    caption
                }, { quoted: m })
                return
            }
        }

        if (!apiSucceeded(data)) return m.reply('⚠️ *La API no devolvió un resultado válido.*')

        const media = extractMediaItem(data)
        const downloadUrl = extractMediaUrl(data)
        if (!downloadUrl) return m.reply('⚠️ *No se encontró el enlace de descarga.*')

        const title = media.title || media.name || media.fileName || command
        const mediaType = `${media.type || media.mimetype || media.mimeType || ''}`.toLowerCase()
        const caption = `📥 *${title}*\n\n⚡ *Charly Developer*`
        let message

        if (audioEndpoints.has(endpoint) || /audio/i.test(mediaType)) {
            message = { audio: { url: downloadUrl }, mimetype: media.mimetype || 'audio/mpeg', fileName: `${title}.mp3` }
        } else if (/image/i.test(mediaType) || /\.(jpe?g|png|webp)(\?|$)/i.test(downloadUrl)) {
            message = { image: { url: downloadUrl }, caption }
        } else if (documentEndpoints.has(endpoint)) {
            message = { document: { url: downloadUrl }, fileName: media.fileName || media.filename || `${title}`, mimetype: media.mimetype || media.mimeType || 'application/octet-stream', caption }
        } else {
            message = { video: { url: downloadUrl }, caption, mimetype: media.mimetype || 'video/mp4' }
        }

        await conn.sendMessage(m.chat, message, { quoted: m })
    } catch (e) {
        console.error(`[SOCIALDL ${command}]`, e.message)
        const timeout = e.name === 'TimeoutError' || e.name === 'AbortError'
        const message = timeout
            ? endpoint === '/dl/facebookv2'
                ? '⚠️ *Evo tardó demasiado en procesar el enlace de Facebook. Intenta de nuevo o usa .fbv1.*'
                : '⚠️ *La API tardó demasiado en procesar el enlace. Intenta de nuevo.*'
            : '⚠️ *Ocurrió un error al conectar con la API de Evo.*'
        return m.reply(message)
    }
}

handler.help = Object.keys(endpoints)
handler.tags = ['downloader']
handler.command = Object.keys(endpoints)

export default handler
