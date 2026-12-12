'use strict';

var channels = require('./channels.js');
var wifiInspect = require('./wifi_inspect.js');

function isChannelSupported(wifiState, targetBand, targetChannel) {
    var ch = Number(targetChannel) || 0;
    if (ch === 0) {
        return true;
    }
    var list = targetBand === '2.4ghz' ? (wifiState.availableChannels24 || []) : (wifiState.availableChannels5 || []);
    if (list.length === 0) {
        // When iw phy channels returned nothing (e.g. restricted or before init), rely on table validation.
        return channels.isValidSelection(targetBand, ch);
    }
    var i;
    for (i = 0; i < list.length; i += 1) {
        if (list[i].channel === ch) {
            return !list[i].disabled;
        }
    }
    return false;
}

function recordStep(steps, name, res) {
    steps.push({
        step: name,
        ok: !!res.ok,
        code: res.code,
        detail: (res.stdout || res.stderr || '').trim().slice(0, 160)
    });
    return !!res.ok;
}

/**
 * Applies Wi-Fi channel/band policy for Wireless CarPlay without ever
 * restarting carplay.service (which would trigger BMW recmgr watchdog reboot).
 */
function applySettings(cfg, wifiState, opts) {
    var o = opts || {};
    var execFn = o.execFn || wifiInspect.defaultExec;
    var steps = [];
    var targetBand = cfg.band || 'auto';
    var targetChannel = Number(cfg.channel) || 0;
    var parentIface = (wifiState && wifiState.parentIface) || 'wlan0';
    var p2pIface = (wifiState && wifiState.p2pIface) || '';
    var chInfo = targetChannel > 0 ? channels.channelByNumber(targetChannel) : null;

    if (!channels.isValidSelection(targetBand, targetChannel)) {
        return Promise.resolve({
            ok: false,
            method: 'none',
            appliedChannel: 0,
            appliedFreq: 0,
            needsReconnect: false,
            steps: steps,
            error: 'Invalid band/channel selection: ' + targetBand + ' / ' + targetChannel
        });
    }

    if (targetChannel > 0 && !isChannelSupported(wifiState || {}, targetBand, targetChannel)) {
        return Promise.resolve({
            ok: false,
            method: 'none',
            appliedChannel: 0,
            appliedFreq: 0,
            needsReconnect: false,
            steps: steps,
            error: 'Channel ' + targetChannel + ' is disabled or unsupported in current regulatory domain'
        });
    }

    var disallow = channels.buildDisallowFreqRanges(targetBand, targetChannel);
    var csaOk = false;
    var policyOk = false;

    // 1. Reset to Auto mode
    if (cfg.mode === 'auto' || (targetBand === 'auto' && targetChannel === 0)) {
        return execFn('wpa_cli', ['-i', parentIface, 'p2p_set', 'disallow_freq', ''], 2500)
            .then(function (r) {
                recordStep(steps, 'wpa_cli:clear_disallow_freq', r);
                return {
                    ok: true,
                    method: r.ok ? 'wpa_cli' : 'config',
                    appliedChannel: 0,
                    appliedFreq: 0,
                    needsReconnect: false,
                    steps: steps,
                    message: 'Auto channel selection restored'
                };
            });
    }

    // 2. Step A: Try live CSA channel switch on active P2P-GO if a specific channel is chosen
    var chain = Promise.resolve();
    if (p2pIface && chInfo) {
        chain = chain.then(function () {
            return execFn('wpa_cli', ['-i', p2pIface, 'chan_switch', '5', String(chInfo.freq)], 2500)
                .then(function (r) {
                    if (recordStep(steps, 'wpa_cli:chan_switch', r)) {
                        csaOk = true;
                        return null;
                    }
                    return execFn('iw', ['dev', p2pIface, 'switch', String(chInfo.freq), '20'], 2500)
                        .then(function (r2) {
                            if (recordStep(steps, 'iw:chan_switch', r2)) {
                                csaOk = true;
                            }
                        });
                });
        });
    }

    // 3. Step B: Persist P2P policy in car's wpa_supplicant (D-Bus P2PDeviceConfig + wpa_cli disallow_freq)
    chain = chain.then(function () {
        var dbusPromise = Promise.resolve();
        if (chInfo) {
            // Set OperRegClass & OperChannel on fi.w1.wpa_supplicant1.Interface.P2PDevice
            dbusPromise = execFn('dbus-send', [
                '--system',
                '--print-reply',
                '--dest=fi.w1.wpa_supplicant1',
                '/fi/w1/wpa_supplicant1/Interfaces/0',
                'org.freedesktop.DBus.Properties.Set',
                'string:fi.w1.wpa_supplicant1.Interface.P2PDevice',
                'string:P2PDeviceConfig',
                'variant:dict:string:uint32:OperRegClass,' + chInfo.regClass + ',OperChannel,' + chInfo.channel
            ], 2500).then(function (r) {
                if (recordStep(steps, 'dbus:P2PDeviceConfig', r)) {
                    policyOk = true;
                }
            });
        }
        return dbusPromise.then(function () {
            return execFn('wpa_cli', ['-i', parentIface, 'p2p_set', 'disallow_freq', disallow], 2500)
                .then(function (r) {
                    if (recordStep(steps, 'wpa_cli:disallow_freq', r)) {
                        policyOk = true;
                    }
                });
        });
    });

    // 4. Step C: Optional graceful P2P group reform (never restarts carplay.service)
    chain = chain.then(function () {
        if (o.reconnect && p2pIface && !csaOk) {
            return execFn('wpa_cli', ['-i', parentIface, 'p2p_group_remove', p2pIface], 2500)
                .then(function (r) {
                    recordStep(steps, 'wpa_cli:p2p_group_remove', r);
                });
        }
        return null;
    });

    return chain.then(function () {
        var method = csaOk ? 'csa' : (policyOk ? 'p2p_policy' : 'config_only');
        return {
            ok: true,
            method: method,
            appliedChannel: chInfo ? chInfo.channel : 0,
            appliedFreq: chInfo ? chInfo.freq : 0,
            needsReconnect: !!(p2pIface && !csaOk && !o.reconnect),
            steps: steps,
            message: csaOk
                ? ('Switched active CarPlay link to ch ' + chInfo.channel)
                : (policyOk
                    ? 'P2P policy updated; takes effect on next CarPlay connection'
                    : 'Saved in daemon config; no live supplicant control socket responded')
        };
    });
}

module.exports = {
    isChannelSupported: isChannelSupported,
    applySettings: applySettings
};
