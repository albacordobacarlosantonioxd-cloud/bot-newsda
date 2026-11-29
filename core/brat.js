import { apiSucceeded, evoGet, extractMediaUrl } from './evogb.js'
import { sticker as createSticker } from './stickers.js'

const MAX_MEDIA_SIZE = 15 * 1024 * 1024

async function downloadGeneratedMedia(url) {
    const mediaUrl = new URL(url)
    if (mediaUrl.protocol !== 'https:') throw new Error('El enlace generado no es seguro.')

    const response = await fetch(mediaUrl, { signal: AbortSignal.timeout(30000) })
    if (!response.ok) throw new Error(`El archivo generado respondió con HTTP ${response.status}.`)

    const contentLength = Number(response.headers.get('content-length') || 0)
    if (contentLength > MAX_MEDIA_SIZE) throw new Error('El archivo generado supera el tamaño permitido.')

    return Buffer.from(await response.arrayBuffer())
}

export async function fetchBratMedia(text, animated) {
    const response = await evoGet('/tools/brat', {
        text,
        animated: String(animated)
    }, { responseType: 'auto' })

    let media
    if (Buffer.isBuffer(response)) {
        media = response
    } else {
        if (!apiSucceeded(response)) throw new Error('Evo no pudo generar la imagen Brat.')
        const mediaUrl = extractMediaUrl(response)
        if (!mediaUrl) throw new Error('La respuesta de Evo no incluyó el archivo generado.')
        media = await downloadGeneratedMedia(mediaUrl)
    }

    if (!media.length || media.length > MAX_MEDIA_SIZE) {
        throw new Error('El archivo generado está vacío o supera el tamaño permitido.')
    }
    return media
}

export async function generateBratSticker(text, animated) {
    return createSticker(await fetchBratMedia(text, animated))
}
