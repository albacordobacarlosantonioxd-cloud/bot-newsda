import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import ffmpegPath from 'ffmpeg-static'
import { addStickerMetadata, convertStickerToPng, sticker } from '../core/stickers.js'

function ffmpegBuffer(args) {
    const result = spawnSync(ffmpegPath || 'ffmpeg', args, { maxBuffer: 10 * 1024 * 1024 })
    assert.equal(result.status, 0, result.stderr.toString())
    return result.stdout
}

function assertCharlyMetadata(webp) {
    assert.equal(webp.subarray(0, 4).toString(), 'RIFF')
    assert.equal(webp.subarray(8, 12).toString(), 'WEBP')
    assert.ok(webp.includes(Buffer.from('EXIF')))
    assert.ok(webp.includes(Buffer.from('"sticker-pack-name":"Charly Bot"')))
    assert.ok(webp.includes(Buffer.from('"sticker-pack-publisher":"Charly Developer"')))
}

test('generated static and animated stickers include Charly pack metadata', async () => {
    const png = ffmpegBuffer([
        '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=16x16',
        '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1'
    ])
    const gif = ffmpegBuffer([
        '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=16x16:r=3:d=1',
        '-loop', '0', '-f', 'gif', 'pipe:1'
    ])

    assertCharlyMetadata(await sticker(png))
    assertCharlyMetadata(await sticker(gif))
})

test('stickers can be converted to PNG and relabeled with new metadata', async () => {
    const png = ffmpegBuffer([
        '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=blue:s=16x16',
        '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1'
    ])
    const webp = await sticker(png)
    const converted = await convertStickerToPng(webp)
    const relabeled = await addStickerMetadata(webp, 'Mi paquete', 'Mi autor')

    assert.equal(converted.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.ok(relabeled.includes(Buffer.from('"sticker-pack-name":"Mi paquete"')))
    assert.ok(relabeled.includes(Buffer.from('"sticker-pack-publisher":"Mi autor"')))
})
