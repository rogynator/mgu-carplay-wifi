'use strict';

var fs = require('fs');
var os = require('os');
var path = require('path');
var configMod = require('./config.js');
var wifiInspect = require('./wifi_inspect.js');

function redactProcessArgs(text) {
    return String(text || '')
        .replace(/(-p\s+)\S+/g, '$1[REDACTED]')
        .replace(/(psk[=:]\s*)\S+/gi, '$1[REDACTED]');
}

function collectDiagnostics(opts) {
    var o = opts || {};
    var execFn = o.execFn || wifiInspect.defaultExec;
    var outFile = o.outFile || '/var/opt/carplay-wifi-daemon/diag-latest.json';
    var wifiState = o.wifiState || {};
    var lastResult = o.lastResult || null;

    return Promise.all([
        execFn('uname', ['-a'], 1500),
        execFn('iw', ['dev'], 2500),
        execFn('iw', ['reg', 'get'], 2500),
        execFn('ps', ['-eo', 'pid,comm,args'], 2500)
    ]).then(function (res) {
        var psLines = (res[3].stdout || '').split(/\r?\n/).filter(function (l) {
            return /wpa_supplicant|hostapd|connmand|carplay|aapd/i.test(l);
        }).map(redactProcessArgs);

        var snapshot = {
            timestamp: new Date().toISOString(),
            platform: os.platform(),
            arch: os.arch(),
            uname: (res[0].stdout || '').trim(),
            wifi: {
                p2pIface: wifiState.p2pIface || '',
                parentIface: wifiState.parentIface || '',
                driver: wifiState.driver || '',
                country: wifiState.country || 'UNKNOWN',
                currentChannel: wifiState.currentChannel || 0,
                currentFreq: wifiState.currentFreq || 0,
                currentBand: wifiState.currentBand || 'unknown',
                carplayActive: !!wifiState.carplayActive,
                tools: wifiState.tools || {}
            },
            iwDev: (res[1].stdout || '').trim(),
            iwReg: (res[2].stdout || '').trim(),
            processes: psLines,
            lastResult: lastResult
        };

        try {
            configMod.mkdirp(path.dirname(outFile), 493);
            fs.writeFileSync(outFile, JSON.stringify(snapshot, null, 2) + '\n', { encoding: 'utf8', mode: 420 });
        } catch (e) {
            // ignore write error on read-only test environments
        }

        return {
            file: outFile,
            summary: {
                driver: snapshot.wifi.driver || 'unknown',
                country: snapshot.wifi.country,
                p2pIface: snapshot.wifi.p2pIface || 'none',
                tools: Object.keys(snapshot.wifi.tools).filter(function (k) { return snapshot.wifi.tools[k]; }),
                processCount: psLines.length
            }
        };
    });
}

module.exports = {
    redactProcessArgs: redactProcessArgs,
    collectDiagnostics: collectDiagnostics
};
