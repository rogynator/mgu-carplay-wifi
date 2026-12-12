'use strict';

var fs = require('fs');
var path = require('path');
var cp = require('child_process');
var channels = require('./channels.js');

var UID_CARPLAY = 13002;
var UID_ANDROID_AUTO = 13006;

function defaultExec(bin, args, timeoutMs) {
    return new Promise(function (resolve) {
        cp.execFile(bin, args || [], { timeout: timeoutMs || 3000, encoding: 'utf8' }, function (err, stdout, stderr) {
            resolve({
                ok: !err,
                code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0),
                stdout: stdout || '',
                stderr: stderr || (err ? err.message : '')
            });
        });
    });
}

function parseIwDev(text) {
    var ifaces = [];
    var curPhy = '';
    var cur = null;
    var lines = String(text || '').split(/\r?\n/);
    var i;
    for (i = 0; i < lines.length; i += 1) {
        var line = lines[i];
        var phyMatch = line.match(/^phy#(\d+)/);
        if (phyMatch) {
            curPhy = 'phy' + phyMatch[1];
            continue;
        }
        var ifaceMatch = line.match(/^\s*Interface\s+(\S+)/);
        if (ifaceMatch) {
            cur = {
                phy: curPhy,
                name: ifaceMatch[1],
                type: '',
                ssid: '',
                channel: 0,
                freq: 0,
                width: '',
                txpower: ''
            };
            ifaces.push(cur);
            continue;
        }
        if (!cur) {
            continue;
        }
        var m;
        if ((m = line.match(/^\s*type\s+(.+)$/))) {
            cur.type = m[1].trim();
        } else if ((m = line.match(/^\s*ssid\s+(.+)$/))) {
            cur.ssid = m[1].trim();
        } else if ((m = line.match(/^\s*channel\s+(\d+)\s+\((\d+)\s+MHz\)(?:,\s*width:\s*([^,]+))?/))) {
            cur.channel = Number(m[1]);
            cur.freq = Number(m[2]);
            cur.width = m[3] ? m[3].trim() : '';
        } else if ((m = line.match(/^\s*txpower\s+(.+)$/))) {
            cur.txpower = m[1].trim();
        }
    }
    return ifaces;
}

function parseIwReg(text) {
    var m = String(text || '').match(/country\s+([A-Z0-9]{2}):/i);
    return {
        country: m ? m[1].toUpperCase() : 'UNKNOWN'
    };
}

function parseIwPhyChannels(text) {
    var ch5 = [];
    var ch24 = [];
    var lines = String(text || '').split(/\r?\n/);
    var i;
    for (i = 0; i < lines.length; i += 1) {
        var m = lines[i].match(/\*\s+(\d+)\s+MHz\s+\[(\d+)\](.*)/);
        if (!m) {
            continue;
        }
        var freq = Number(m[1]);
        var ch = Number(m[2]);
        var rest = m[3] || '';
        var disabled = /disabled/i.test(rest);
        var noIr = /no IR|passive scanning/i.test(rest);
        var radar = /radar detection/i.test(rest);
        var entry = {
            channel: ch,
            freq: freq,
            disabled: disabled,
            noIr: noIr,
            dfs: radar
        };
        if (freq >= 2400 && freq < 2500) {
            ch24.push(entry);
        } else if (freq >= 4900 && freq < 5900) {
            ch5.push(entry);
        }
    }
    return { ch24: ch24, ch5: ch5 };
}

function parseIwStationDump(text) {
    var stations = [];
    var cur = null;
    var lines = String(text || '').split(/\r?\n/);
    var i;
    for (i = 0; i < lines.length; i += 1) {
        var m = lines[i].match(/^Station\s+([0-9a-f:]+)/i);
        if (m) {
            cur = { mac: m[1].toLowerCase(), signalDbm: null };
            stations.push(cur);
            continue;
        }
        if (cur) {
            var sig = lines[i].match(/^\s*signal:\s*(-?\d+)/);
            if (sig) {
                cur.signalDbm = Number(sig[1]);
            }
        }
    }
    return stations;
}

function parseProcNetDev(text) {
    var out = {};
    var lines = String(text || '').split(/\r?\n/);
    var i;
    for (i = 0; i < lines.length; i += 1) {
        var idx = lines[i].indexOf(':');
        if (idx < 0) {
            continue;
        }
        var name = lines[i].slice(0, idx).trim();
        if (name.indexOf('p2p-') !== 0) {
            continue;
        }
        var fields = lines[i].slice(idx + 1).trim().split(/\s+/);
        if (fields.length > 0) {
            var rx = Number(fields[0]);
            if (!isNaN(rx)) {
                out[name] = rx;
            }
        }
    }
    return out;
}

function isLoopbackOrZeroHex(hexIp) {
    if (!hexIp) {
        return true;
    }
    if (hexIp.length === 8) {
        // Little-endian IPv4 on x86-64: 127.0.0.1 -> 0100007F, 0.0.0.0 -> 00000000
        return hexIp === '00000000' || hexIp.slice(6, 8).toUpperCase() === '7F';
    }
    if (hexIp.length === 32) {
        return hexIp === '00000000000000000000000000000000' ||
            hexIp === '00000000000000000000000001000000';
    }
    return true;
}

function parseProcNetTcp(text) {
    var uids = {};
    var lines = String(text || '').split(/\r?\n/);
    var i;
    for (i = 0; i < lines.length; i += 1) {
        var f = lines[i].trim().split(/\s+/);
        if (f.length < 8 || f[3] !== '01') {
            continue;
        }
        var remAddr = f[2].split(':')[0];
        if (isLoopbackOrZeroHex(remAddr)) {
            continue;
        }
        var uid = parseInt(f[7], 10);
        if (!isNaN(uid)) {
            uids[uid] = true;
        }
    }
    return uids;
}

function readTextSafe(fsOps, filePath) {
    try {
        return fsOps.readFileSync(filePath, 'utf8');
    } catch (e) {
        return '';
    }
}

function inspectWifi(opts) {
    var o = opts || {};
    var execFn = o.execFn || defaultExec;
    var fsOps = o.fsOps || fs;
    var procDir = o.procDir || '/proc';
    var sysNetDir = o.sysNetDir || '/sys/class/net';

    var state = {
        p2pIface: '',
        parentIface: 'wlan0',
        phy: 'phy0',
        driver: '',
        ssid: '',
        currentChannel: 0,
        currentFreq: 0,
        currentBand: 'unknown',
        currentWidth: '',
        country: 'UNKNOWN',
        carplayActive: false,
        androidAutoActive: false,
        clients: 0,
        availableChannels5: [],
        availableChannels24: [],
        tools: {
            iw: false,
            wpa_cli: false,
            dbus_send: false,
            busctl: false
        }
    };

    var p2pRx = parseProcNetDev(readTextSafe(fsOps, path.join(procDir, 'net', 'dev')));
    var tcp4 = parseProcNetTcp(readTextSafe(fsOps, path.join(procDir, 'net', 'tcp')));
    var tcp6 = parseProcNetTcp(readTextSafe(fsOps, path.join(procDir, 'net', 'tcp6')));
    state.carplayActive = !!(tcp4[UID_CARPLAY] || tcp6[UID_CARPLAY]);
    state.androidAutoActive = !!(tcp4[UID_ANDROID_AUTO] || tcp6[UID_ANDROID_AUTO]);

    return Promise.all([
        execFn('which', ['iw'], 1500),
        execFn('which', ['wpa_cli'], 1500),
        execFn('which', ['dbus-send'], 1500),
        execFn('which', ['busctl'], 1500),
        execFn('iw', ['dev'], 2500),
        execFn('iw', ['reg', 'get'], 2500)
    ]).then(function (res) {
        state.tools.iw = res[0].ok;
        state.tools.wpa_cli = res[1].ok;
        state.tools.dbus_send = res[2].ok;
        state.tools.busctl = res[3].ok;

        var ifaces = parseIwDev(res[4].stdout);
        state.country = parseIwReg(res[5].stdout).country;

        var p2p = null;
        var parent = null;
        var i;
        for (i = 0; i < ifaces.length; i += 1) {
            var iface = ifaces[i];
            if ((iface.type === 'P2P-GO' || iface.name.indexOf('p2p-wlan') === 0) && !p2p) {
                p2p = iface;
            }
            if ((iface.name === 'wlan0' || iface.type === 'managed') && !parent) {
                parent = iface;
            }
        }
        if (parent) {
            state.parentIface = parent.name;
            state.phy = parent.phy || state.phy;
        }
        if (p2p) {
            state.p2pIface = p2p.name;
            state.phy = p2p.phy || state.phy;
            state.ssid = p2p.ssid;
            state.currentChannel = p2p.channel;
            state.currentFreq = p2p.freq;
            state.currentBand = channels.bandOfFreq(p2p.freq);
            state.currentWidth = p2p.width;
        } else {
            var rxNames = Object.keys(p2pRx);
            if (rxNames.length > 0) {
                state.p2pIface = rxNames[0];
            }
        }

        try {
            var uevent = readTextSafe(fsOps, path.join(sysNetDir, state.parentIface, 'device', 'uevent'));
            var drvMatch = uevent.match(/^DRIVER=(.+)$/m);
            if (drvMatch) {
                state.driver = drvMatch[1].trim();
            }
        } catch (e) {
            // ignore
        }

        var extra = [execFn('iw', ['phy', state.phy, 'channels'], 2500)];
        if (state.p2pIface) {
            extra.push(execFn('iw', ['dev', state.p2pIface, 'station', 'dump'], 2500));
        }
        return Promise.all(extra);
    }).then(function (extraRes) {
        var parsedCh = parseIwPhyChannels(extraRes[0].stdout);
        state.availableChannels24 = parsedCh.ch24;
        state.availableChannels5 = parsedCh.ch5;
        if (extraRes[1]) {
            state.clients = parseIwStationDump(extraRes[1].stdout).length;
        }
        return state;
    });
}

module.exports = {
    UID_CARPLAY: UID_CARPLAY,
    UID_ANDROID_AUTO: UID_ANDROID_AUTO,
    defaultExec: defaultExec,
    parseIwDev: parseIwDev,
    parseIwReg: parseIwReg,
    parseIwPhyChannels: parseIwPhyChannels,
    parseIwStationDump: parseIwStationDump,
    parseProcNetDev: parseProcNetDev,
    parseProcNetTcp: parseProcNetTcp,
    inspectWifi: inspectWifi
};
