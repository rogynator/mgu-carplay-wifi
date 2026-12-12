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

function signedDistRoundedRect(px, py, cx, cy, halfW, halfH, radius) {
    var qx = Math.abs(px - cx) - (halfW - radius);
    var qy = Math.abs(py - cy) - (halfH - radius);
    var ox = Math.max(qx, 0);
    var oy = Math.max(qy, 0);
    return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - radius;
}

function samplePixel(sx, sy, W, H) {
    // 140x140 canvas with transparent outer margin (12px per side -> 116x116 rounded badge)
    // so BMW iDrive 7 tile selection frame remains clearly visible around the icon.
    var cx = W * 0.5;
    var cy = H * 0.5;
    var half = 58;
    var radius = 20;
    var sd = signedDistRoundedRect(sx, sy, cx, cy, half, half, radius);
    if (sd > 0) {
        return [0, 0, 0, 0];
    }

    // Dark BMW-style gradient inside the rounded badge
    var ty = Math.max(0, Math.min(1, (sy - (cy - half)) / (half * 2)));
    var r = 18 + ty * 14;
    var g = 24 + ty * 18;
    var b = 38 + ty * 26;

    // Subtle light rim on the inner edge of the badge
    if (sd > -1.4) {
        r = 56;
        g = 72;
        b = 98;
    }

    // Scaled Wi-Fi symbol (~15% smaller than full-bleed version) centered inside the badge
    var wcx = 70;
    var wcy = 91;
    var dx = sx - wcx;
    var dy = sy - wcy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var inArcAngle = dy < -Math.abs(dx) * 0.72;

    if (dist <= 6.4) {
        r = 64; g = 196; b = 255;
    } else if (inArcAngle) {
        if ((dist >= 15.5 && dist <= 21.5) || (dist >= 29.0 && dist <= 35.0) || (dist >= 42.5 && dist <= 48.5)) {
            r = 64; g = 196; b = 255;
        }
    }

    return [r, g, b, 255];
}

function generateIcon(outPath) {
    var W = 140;
    var H = 140;
    var SS = 4; // 4x4 supersampling for crisp anti-aliased edges
    var raw = Buffer.alloc(H * (1 + W * 4));
    var y;
    var x;
    var sy;
    var sx;

    for (y = 0; y < H; y += 1) {
        var rowOff = y * (1 + W * 4);
        raw[rowOff] = 0; // filter None
        for (x = 0; x < W; x += 1) {
            var p = rowOff + 1 + x * 4;
            var rSum = 0;
            var gSum = 0;
            var bSum = 0;
            var aSum = 0;
            for (sy = 0; sy < SS; sy += 1) {
                for (sx = 0; sx < SS; sx += 1) {
                    var c = samplePixel(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS, W, H);
                    var wa = c[3] / 255;
                    rSum += c[0] * wa;
                    gSum += c[1] * wa;
                    bSum += c[2] * wa;
                    aSum += c[3];
                }
            }
            var n = SS * SS;
            var alpha = aSum / n;
            if (alpha > 0.5) {
                var aNorm = aSum / 255;
                raw[p] = Math.min(255, Math.round(rSum / aNorm));
                raw[p + 1] = Math.min(255, Math.round(gSum / aNorm));
                raw[p + 2] = Math.min(255, Math.round(bSum / aNorm));
                raw[p + 3] = Math.min(255, Math.round(alpha));
            } else {
                raw[p] = 0;
                raw[p + 1] = 0;
                raw[p + 2] = 0;
                raw[p + 3] = 0;
            }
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
