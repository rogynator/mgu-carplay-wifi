'use strict';

var assert = require('assert');
var wifiApply = require('../native/carplay-wifi-daemon/wifi_apply.js');

function run() {
    var calls = [];
    var mockExec = function (bin, args) {
        calls.push([bin].concat(args || []).join(' '));
        if (bin === 'wpa_cli' && args.indexOf('chan_switch') >= 0) {
            return Promise.resolve({ ok: true, code: 0, stdout: 'OK', stderr: '' });
        }
        return Promise.resolve({ ok: true, code: 0, stdout: '', stderr: '' });
    };

    var wifiState = {
        parentIface: 'wlan0',
        p2pIface: 'p2p-wlan0-0',
        availableChannels5: [{ channel: 149, freq: 5745, disabled: false }]
    };

    return wifiApply.applySettings({ mode: 'fixed', band: '5ghz', channel: 149 }, wifiState, { execFn: mockExec })
        .then(function (res) {
            assert.strictEqual(res.ok, true);
            assert.strictEqual(res.method, 'csa');
            assert.strictEqual(res.appliedChannel, 149);
            assert.strictEqual(calls.some(function (c) { return c.indexOf('carplay.service') >= 0; }), false, 'Must NEVER touch carplay.service');

            // Test disabled channel rejection
            var badState = {
                parentIface: 'wlan0',
                p2pIface: 'p2p-wlan0-0',
                availableChannels5: [{ channel: 165, freq: 5825, disabled: true }]
            };
            return wifiApply.applySettings({ mode: 'fixed', band: '5ghz', channel: 165 }, badState, { execFn: mockExec });
        })
        .then(function (res2) {
            assert.strictEqual(res2.ok, false);
            console.log('test_apply: PASSED');
        });
}

run().catch(function (err) {
    console.error(err);
    process.exit(1);
});
