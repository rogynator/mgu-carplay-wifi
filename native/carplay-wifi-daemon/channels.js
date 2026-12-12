'use strict';

/**
 * Wi-Fi channel and regulatory class tables for BMW MGU (2.4 GHz & 5 GHz).
 * Node.js 8.9.4 compatible.
 */

var CHANNELS_24 = [
    { channel: 1, freq: 2412, regClass: 81, dfs: false, recommended: true },
    { channel: 2, freq: 2417, regClass: 81, dfs: false, recommended: false },
    { channel: 3, freq: 2422, regClass: 81, dfs: false, recommended: false },
    { channel: 4, freq: 2427, regClass: 81, dfs: false, recommended: false },
    { channel: 5, freq: 2432, regClass: 81, dfs: false, recommended: false },
    { channel: 6, freq: 2437, regClass: 81, dfs: false, recommended: true },
    { channel: 7, freq: 2442, regClass: 81, dfs: false, recommended: false },
    { channel: 8, freq: 2447, regClass: 81, dfs: false, recommended: false },
    { channel: 9, freq: 2452, regClass: 81, dfs: false, recommended: false },
    { channel: 10, freq: 2457, regClass: 81, dfs: false, recommended: false },
    { channel: 11, freq: 2462, regClass: 81, dfs: false, recommended: true },
    { channel: 12, freq: 2467, regClass: 81, dfs: false, recommended: false },
    { channel: 13, freq: 2472, regClass: 81, dfs: false, recommended: false }
];

var CHANNELS_5 = [
    // UNII-1 (non-DFS)
    { channel: 36, freq: 5180, regClass: 115, dfs: false, unii: 'UNII-1', recommended: true },
    { channel: 40, freq: 5200, regClass: 115, dfs: false, unii: 'UNII-1', recommended: true },
    { channel: 44, freq: 5220, regClass: 115, dfs: false, unii: 'UNII-1', recommended: true },
    { channel: 48, freq: 5240, regClass: 115, dfs: false, unii: 'UNII-1', recommended: true },
    // UNII-2A (DFS)
    { channel: 52, freq: 5260, regClass: 118, dfs: true, unii: 'UNII-2A', recommended: false },
    { channel: 56, freq: 5280, regClass: 118, dfs: true, unii: 'UNII-2A', recommended: false },
    { channel: 60, freq: 5300, regClass: 118, dfs: true, unii: 'UNII-2A', recommended: false },
    { channel: 64, freq: 5320, regClass: 118, dfs: true, unii: 'UNII-2A', recommended: false },
    // UNII-2C (DFS)
    { channel: 100, freq: 5500, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 104, freq: 5520, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 108, freq: 5540, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 112, freq: 5560, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 116, freq: 5580, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 120, freq: 5600, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 124, freq: 5620, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 128, freq: 5640, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 132, freq: 5660, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 136, freq: 5680, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 140, freq: 5700, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    { channel: 144, freq: 5720, regClass: 121, dfs: true, unii: 'UNII-2C', recommended: false },
    // UNII-3 (non-DFS)
    { channel: 149, freq: 5745, regClass: 124, dfs: false, unii: 'UNII-3', recommended: true },
    { channel: 153, freq: 5765, regClass: 124, dfs: false, unii: 'UNII-3', recommended: true },
    { channel: 157, freq: 5785, regClass: 124, dfs: false, unii: 'UNII-3', recommended: true },
    { channel: 161, freq: 5805, regClass: 124, dfs: false, unii: 'UNII-3', recommended: true },
    { channel: 165, freq: 5825, regClass: 125, dfs: false, unii: 'UNII-3', recommended: true }
];

var RECOMMENDED_5 = CHANNELS_5.filter(function (c) { return c.recommended; });

function channelByNumber(ch) {
    var num = Number(ch);
    var i;
    for (i = 0; i < CHANNELS_24.length; i += 1) {
        if (CHANNELS_24[i].channel === num) {
            return Object.assign({ band: '2.4ghz' }, CHANNELS_24[i]);
        }
    }
    for (i = 0; i < CHANNELS_5.length; i += 1) {
        if (CHANNELS_5[i].channel === num) {
            return Object.assign({ band: '5ghz' }, CHANNELS_5[i]);
        }
    }
    return null;
}

function channelByFreq(mhz) {
    var f = Number(mhz);
    var i;
    for (i = 0; i < CHANNELS_24.length; i += 1) {
        if (CHANNELS_24[i].freq === f) {
            return Object.assign({ band: '2.4ghz' }, CHANNELS_24[i]);
        }
    }
    for (i = 0; i < CHANNELS_5.length; i += 1) {
        if (CHANNELS_5[i].freq === f) {
            return Object.assign({ band: '5ghz' }, CHANNELS_5[i]);
        }
    }
    return null;
}

function bandOfFreq(mhz) {
    var f = Number(mhz);
    if (f >= 2400 && f < 2500) {
        return '2.4ghz';
    }
    if (f >= 4900 && f < 5900) {
        return '5ghz';
    }
    return 'unknown';
}

function regClassForChannel(ch) {
    var info = channelByNumber(ch);
    return info ? info.regClass : 0;
}

function isValidSelection(band, channel) {
    if (band !== 'auto' && band !== '5ghz' && band !== '2.4ghz') {
        return false;
    }
    var ch = Number(channel);
    if (ch === 0) {
        return true;
    }
    var info = channelByNumber(ch);
    if (!info) {
        return false;
    }
    if (band === '5ghz' && info.band !== '5ghz') {
        return false;
    }
    if (band === '2.4ghz' && info.band !== '2.4ghz') {
        return false;
    }
    return true;
}

/**
 * Builds wpa_supplicant `disallow_freq` range string so P2P-GO only uses
 * the requested band or exact channel.
 * Returns "" when band === 'auto' and channel === 0.
 */
function buildDisallowFreqRanges(targetBand, targetChannel) {
    var ch = Number(targetChannel) || 0;
    if (targetBand === 'auto' && ch === 0) {
        return '';
    }
    if (ch > 0) {
        var info = channelByNumber(ch);
        if (!info) {
            return '';
        }
        var ranges = [];
        if (info.freq > 2412) {
            ranges.push('2412-' + (info.freq - 5));
        }
        if (info.freq < 5825) {
            ranges.push((info.freq + 5) + '-5825');
        }
        return ranges.join(',');
    }
    if (targetBand === '5ghz') {
        return '2412-2484';
    }
    if (targetBand === '2.4ghz') {
        return '4900-5895';
    }
    return '';
}

module.exports = {
    CHANNELS_24: CHANNELS_24,
    CHANNELS_5: CHANNELS_5,
    RECOMMENDED_5: RECOMMENDED_5,
    channelByNumber: channelByNumber,
    channelByFreq: channelByFreq,
    bandOfFreq: bandOfFreq,
    regClassForChannel: regClassForChannel,
    isValidSelection: isValidSelection,
    buildDisallowFreqRanges: buildDisallowFreqRanges
};
