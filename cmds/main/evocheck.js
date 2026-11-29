import { apiSucceeded, evoGet } from '../../core/evogb.js'

function mediaFormat(buffer) {
    if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'PNG'
    if (['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) return 'GIF'
    if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'JPEG'
    return 'binario'
}

const handler = async (m, { isOwner }) => {
    if (!isOwner) return m.reply('Solo el propietario puede comprobar Evo.')

    const start = Date.now()
    try {
        const response = await evoGet('/tools/brat', {
            text: 'Evo health check',
            animated: 'false'
        }, { responseType: 'auto', timeout: 15000 })

        if (Buffer.isBuffer(response)) {
            if (!response.length) throw new Error('Evo devolvió un archivo vacío.')
            return m.reply(`✅ Evo responde · /tools/brat · ${mediaFormat(response)} · ${Date.now() - start} ms`)
        }
        if (!apiSucceeded(response)) throw new Error('Evo respondió con un error.')

        return m.reply(`✅ Evo responde · /tools/brat · JSON · ${Date.now() - start} ms`)
    } catch (error) {
        const message = String(error.message || error).replace(/([?&]apikey=)[^&\s]+/gi, '$1[oculta]')
        console.error('[EVO CHECK]', message)
        return m.reply(`❌ No se pudo comprobar Evo: ${message}`)
    }
}

handler.help = ['evocheck']
handler.tags = ['owner']
handler.command = ['evocheck', 'evohealth']
handler.owner = true

export default handler
