import { execFile, spawn } from 'child_process'
import { createRequire } from 'module'
import path from 'path'
import fs from 'fs'
import { randomUUID } from 'crypto'
import { fileURLToPath } from 'url'
import { promisify } from 'util'
import ffmpegPath from 'ffmpeg-static'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const execFileAsync = promisify(execFile)
const require = createRequire(import.meta.url)
const webpmuxPath = require('webp-converter/src/webpmux.js')()

async function addStickerMetadata(buffer, packname = 'Charly Bot', author = 'Charly Developer') {
    const tempDirectory = path.join(__dirname, '../tmp')
    const tempId = `${Date.now()}-${randomUUID()}`
    const tmpFileIn = path.join(tempDirectory, `${tempId}-metadata-in.webp`)
    const tmpFileOut = path.join(tempDirectory, `${tempId}-metadata-out.webp`)
    const tmpFileExif = path.join(tempDirectory, `${tempId}.exif`)
    const metadata = Buffer.from(JSON.stringify({
        'sticker-pack-id': 'com.charly.bot',
        'sticker-pack-name': packname,
        'sticker-pack-publisher': author,
        emojis: ['🤖']
    }))
    const exifHeader = Buffer.from([
        0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
        0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
        0x00, 0x00, 0x16, 0x00, 0x00, 0x00
    ])
    const exif = Buffer.concat([exifHeader, metadata])
    exif.writeUIntLE(metadata.length, 14, 4)
    const cleanup = () => {
        for (const file of [tmpFileIn, tmpFileOut, tmpFileExif]) {
            try {
                if (fs.existsSync(file)) fs.unlinkSync(file)
            } catch {}
        }
    }

    try {
        fs.mkdirSync(tempDirectory, { recursive: true })
        fs.writeFileSync(tmpFileIn, buffer)
        fs.writeFileSync(tmpFileExif, exif)
        await execFileAsync(webpmuxPath, [
            '-set', 'exif', tmpFileExif, tmpFileIn, '-o', tmpFileOut
        ], { timeout: 30000, windowsHide: true })
        const result = fs.readFileSync(tmpFileOut)
        if (!result.length) throw new Error('webpmux generó un sticker vacío.')
        return result
    } finally {
        cleanup()
    }
}

async function sticker(buffer, packname = 'Charly Bot', author = 'Charly Developer') {
    return new Promise((resolve, reject) => {
        const tempDirectory = path.join(__dirname, '../tmp')
        const tempId = `${Date.now()}-${randomUUID()}`
        const tmpFileIn = path.join(tempDirectory, `${tempId}.tmp`)
        const tmpFileOut = path.join(tempDirectory, `${tempId}.webp`)

        const cleanup = () => {
            for (const file of [tmpFileIn, tmpFileOut]) {
                try {
                    if (fs.existsSync(file)) fs.unlinkSync(file)
                } catch {}
            }
        }

        try {
            fs.mkdirSync(tempDirectory, { recursive: true })
            fs.writeFileSync(tmpFileIn, Buffer.from(buffer))

            const ffmpeg = spawn(ffmpegPath || 'ffmpeg', [
                '-y',
                '-i', tmpFileIn,
                '-vf', 'fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000',
                '-c:v', 'libwebp_anim',
                '-lossless', '1',
                '-loop', '0',
                '-preset', 'default',
                '-an',
                '-vsync', '0',
                '-t', '10',
                '-f', 'webp',
                tmpFileOut
            ])

            let stderr = ''
            let settled = false
            ffmpeg.stderr.on('data', chunk => { stderr += chunk.toString() })
            ffmpeg.on('error', error => {
                if (settled) return
                settled = true
                cleanup()
                reject(error)
            })
            ffmpeg.on('close', async code => {
                if (settled) return
                settled = true
                if (code !== 0) {
                    cleanup()
                    return reject(new Error(stderr.trim() || `FFmpeg terminó con código ${code}.`))
                }
                try {
                    const converted = fs.readFileSync(tmpFileOut)
                    const result = await addStickerMetadata(converted, packname, author)
                    cleanup()
                    resolve(result)
                } catch (error) {
                    cleanup()
                    reject(error)
                }
            })
        } catch (e) {
            cleanup()
            reject(e)
        }
    })
}

function convertStickerToPng(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        return Promise.reject(new Error('El sticker no contiene datos para convertir.'))
    }

    return new Promise((resolve, reject) => {
        const ffmpeg = spawn(ffmpegPath || 'ffmpeg', [
            '-hide_banner', '-loglevel', 'error',
            '-i', 'pipe:0',
            '-frames:v', '1',
            '-f', 'image2pipe',
            '-vcodec', 'png',
            'pipe:1'
        ])
        const output = []
        let outputSize = 0
        let stderr = ''
        let settled = false

        const fail = error => {
            if (settled) return
            settled = true
            reject(error)
        }

        ffmpeg.stdout.on('data', chunk => {
            outputSize += chunk.length
            if (outputSize > 32 * 1024 * 1024) {
                ffmpeg.kill()
                return fail(new Error('La imagen convertida supera el límite permitido.'))
            }
            output.push(chunk)
        })
        ffmpeg.stderr.on('data', chunk => {
            stderr += chunk.toString()
            if (stderr.length > 4000) stderr = stderr.slice(-4000)
        })
        ffmpeg.stdin.on('error', error => {
            if (error.code !== 'EPIPE') fail(error)
        })
        ffmpeg.on('error', fail)
        ffmpeg.on('close', code => {
            if (settled) return
            if (code !== 0) return fail(new Error(stderr.trim() || `FFmpeg terminó con código ${code}.`))
            const image = Buffer.concat(output)
            if (!image.length) return fail(new Error('FFmpeg no generó una imagen.'))
            settled = true
            resolve(image)
        })
        ffmpeg.stdin.end(buffer)
    })
}

export { sticker, addStickerMetadata, convertStickerToPng }
