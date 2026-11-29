import { deflateSync } from 'node:zlib'

const SIZE = 320
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    let crc = value
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
    return crc >>> 0
})

function setPixel(pixels, x, y, color) {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return
    const offset = (y * SIZE + x) * 4
    pixels[offset] = color[0]
    pixels[offset + 1] = color[1]
    pixels[offset + 2] = color[2]
    pixels[offset + 3] = 255
}

function fillRect(pixels, x, y, width, height, color) {
    for (let row = y; row < y + height; row++) {
        for (let column = x; column < x + width; column++) setPixel(pixels, column, row, color)
    }
}

function fillEllipse(pixels, centerX, centerY, radiusX, radiusY, color) {
    for (let y = -radiusY; y <= radiusY; y++) {
        for (let x = -radiusX; x <= radiusX; x++) {
            if ((x * x) / (radiusX * radiusX) + (y * y) / (radiusY * radiusY) <= 1) {
                setPixel(pixels, centerX + x, centerY + y, color)
            }
        }
    }
}

function fillPolygon(pixels, points, color) {
    const minY = Math.max(0, Math.min(...points.map(point => point[1])))
    const maxY = Math.min(SIZE - 1, Math.max(...points.map(point => point[1])))
    for (let y = minY; y <= maxY; y++) {
        const intersections = []
        for (let index = 0; index < points.length; index++) {
            const [x1, y1] = points[index]
            const [x2, y2] = points[(index + 1) % points.length]
            if (y1 === y2 || y < Math.min(y1, y2) || y >= Math.max(y1, y2)) continue
            intersections.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1))
        }
        intersections.sort((a, b) => a - b)
        for (let index = 0; index < intersections.length; index += 2) {
            for (let x = Math.ceil(intersections[index]); x <= intersections[index + 1]; x++) setPixel(pixels, x, y, color)
        }
    }
}

function makeChunk(type, data) {
    const typeBuffer = Buffer.from(type)
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const checksumInput = Buffer.concat([typeBuffer, data])
    let checksum = 0xffffffff
    for (const byte of checksumInput) checksum = crcTable[(checksum ^ byte) & 0xff] ^ (checksum >>> 8)
    const checksumBuffer = Buffer.alloc(4)
    checksumBuffer.writeUInt32BE((checksum ^ 0xffffffff) >>> 0)
    return Buffer.concat([length, typeBuffer, data, checksumBuffer])
}

export function createCharacterPortrait(character) {
    const pixels = Buffer.alloc(SIZE * SIZE * 4)
    const bottom = character.background.map(channel => Math.max(0, channel - 35))

    for (let y = 0; y < SIZE; y++) {
        const blend = y / (SIZE - 1)
        const color = character.background.map((channel, index) => Math.round(channel * (1 - blend) + bottom[index] * blend))
        fillRect(pixels, 0, y, SIZE, 1, color)
    }

    fillEllipse(pixels, 160, 120, 104, 104, character.accent)
    for (let index = 0; index < 12; index++) {
        const x = (index * 73 + 19) % SIZE
        const y = (index * 47 + 23) % 180
        fillRect(pixels, x, y, 3, 3, [255, 247, 211])
    }

    fillPolygon(pixels, [[24, 320], [51, 238], [100, 205], [220, 205], [269, 238], [296, 320]], character.outfit)
    fillPolygon(pixels, [[115, 218], [160, 248], [205, 218], [227, 320], [93, 320]], character.accent)
    fillRect(pixels, 141, 193, 38, 42, character.skin)
    fillEllipse(pixels, 105, 166, 12, 19, character.skin)
    fillEllipse(pixels, 215, 166, 12, 19, character.skin)
    fillEllipse(pixels, 160, 146, 62, 65, character.hair)
    fillEllipse(pixels, 160, 166, 49, 62, character.skin)
    fillPolygon(pixels, [[107, 145], [109, 105], [131, 79], [161, 67], [192, 78], [214, 109], [211, 145], [188, 126], [170, 143], [152, 124], [131, 148]], character.hair)
    fillEllipse(pixels, 140, 164, 10, 6, [248, 248, 240])
    fillEllipse(pixels, 180, 164, 10, 6, [248, 248, 240])
    fillEllipse(pixels, 142, 165, 3, 4, [35, 38, 53])
    fillEllipse(pixels, 182, 165, 3, 4, [35, 38, 53])
    fillRect(pixels, 132, 153, 17, 3, character.hair)
    fillRect(pixels, 172, 153, 17, 3, character.hair)
    fillRect(pixels, 154, 195, 13, 3, [116, 56, 67])
    fillEllipse(pixels, 160, 235, 8, 8, [255, 236, 150])

    const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE)
    for (let y = 0; y < SIZE; y++) pixels.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
    const header = Buffer.alloc(13)
    header.writeUInt32BE(SIZE, 0)
    header.writeUInt32BE(SIZE, 4)
    header[8] = 8
    header[9] = 6

    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        makeChunk('IHDR', header),
        makeChunk('IDAT', deflateSync(raw)),
        makeChunk('IEND', Buffer.alloc(0))
    ])
}
