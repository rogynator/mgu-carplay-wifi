'use strict';

var fs = require('fs');
var path = require('path');
var zlib = require('zlib');

var OUT = path.join(__dirname, '..', 'package', 'rhmiData', 'variantGroups', 'Common', 'images', 'cpwifi_icon.png');

function mkdirp(dirPath) {
    var parts = path.resolve(dirPath).split(path.sep);
    var cur = parts[0] === '' ? path.sep : parts[0];
    var i;
    for (i = 1; i < parts.length; i += 1) {
        if (!parts[i]) {
            continue;
        }
        cur = path.join(cur, parts[i]);
        if (!fs.existsSync(cur)) {
            fs.mkdirSync(cur);
        }
    }
}

function crc32(buf) {
    var c = 0xffffffff;
    var i;
    var j;
    for (i = 0; i < buf.length; i += 1) {
        c ^= buf[i];
        for (j = 0; j < 8; j += 1) {
            c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
        }
    }
    return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    var len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    var t = Buffer.from(type, 'ascii');
    var crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crcBuf]);
}

function generateIcon(outPath) {
    var W = 140;
    var H = 140;
    var raw = Buffer.alloc(H * (1 + W * 4));
    var cx = 70;
    var cy = 94;
    var y;
    var x;

    for (y = 0; y < H; y += 1) {
        var rowOff = y * (1 + W * 4);
        raw[rowOff] = 0; // filter None
        for (x = 0; x < W; x += 1) {
            var p = rowOff + 1 + x * 4;
            // Dark BMW-style gradient background
            var r = 18 + Math.floor((y / H) * 14);
            var g = 24 + Math.floor((y / H) * 18);
            var b = 38 + Math.floor((y / H) * 26);
            var a = 255;

            var dx = x - cx;
            var dy = y - cy;
            var dist = Math.sqrt(dx * dx + dy * dy);
            var inArcAngle = dy < -Math.abs(dx) * 0.72;

            // Center dot
            if (dist <= 7.5) {
                r = 64; g = 196; b = 255;
            } else if (inArcAngle) {
                // Three Wi-Fi arcs
                if ((dist >= 18 && dist <= 25) || (dist >= 34 && dist <= 41) || (dist >= 50 && dist <= 57)) {
                    r = 64; g = 196; b = 255;
                }
            }

            raw[p] = r;
            raw[p + 1] = g;
            raw[p + 2] = b;
            raw[p + 3] = a;
        }
    }

    var ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(W, 0);
    ihdr.writeUInt32BE(H, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 6; // RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    var png = Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr),
        chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
        chunk('IEND', Buffer.alloc(0))
    ]);

    mkdirp(path.dirname(outPath));
    fs.writeFileSync(outPath, png);
    return png.length;
}

if (require.main === module) {
    var bytes = generateIcon(OUT);
    console.log('wrote ' + OUT + ' (' + bytes + ' bytes)');
}

module.exports = { generateIcon: generateIcon };
