'use strict';

var fs = require('fs');
var path = require('path');
var channels = require('./channels.js');

var DEFAULT_CONFIG = {
    mode: 'auto',
    band: '5ghz',
    channel: 0,
    applyOnBoot: false,
    backend: 'auto'
};

function mkdirp(dirPath, mode) {
    var parts = path.resolve(dirPath).split(path.sep);
    var cur = parts[0] === '' ? path.sep : parts[0];
    var i;
    for (i = 1; i < parts.length; i += 1) {
        if (!parts[i]) {
            continue;
        }
        cur = path.join(cur, parts[i]);
        if (!fs.existsSync(cur)) {
            try {
                fs.mkdirSync(cur, mode || 493); // 0755
            } catch (e) {
                if (e.code !== 'EEXIST') {
                    throw e;
                }
            }
        }
    }
}

function normalizeConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var band = (src.band === 'auto' || src.band === '5ghz' || src.band === '2.4ghz') ? src.band : DEFAULT_CONFIG.band;
    var ch = Number(src.channel) || 0;
    if (!channels.isValidSelection(band, ch)) {
        ch = 0;
    }
    var mode = (band === 'auto' && ch === 0) ? 'auto' : 'fixed';
    return {
        mode: mode,
        band: band,
        channel: ch,
        applyOnBoot: typeof src.applyOnBoot === 'boolean' ? src.applyOnBoot : DEFAULT_CONFIG.applyOnBoot,
        backend: (src.backend === 'auto' || src.backend === 'dbus' || src.backend === 'wpa_cli' || src.backend === 'iw') ? src.backend : 'auto'
    };
}

function loadConfig(filePath) {
    try {
        var raw = fs.readFileSync(filePath, 'utf8');
        return normalizeConfig(JSON.parse(raw));
    } catch (e) {
        return normalizeConfig(DEFAULT_CONFIG);
    }
}

function saveConfig(filePath, cfg) {
    var normalized = normalizeConfig(cfg);
    var dir = path.dirname(filePath);
    mkdirp(dir, 493);
    var tmp = filePath + '.tmp.' + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(normalized, null, 2) + '\n', { encoding: 'utf8', mode: 420 }); // 0644
    fs.renameSync(tmp, filePath);
    return normalized;
}

module.exports = {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    mkdirp: mkdirp,
    normalizeConfig: normalizeConfig,
    loadConfig: loadConfig,
    saveConfig: saveConfig
};
