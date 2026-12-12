'use strict';

var assert = require('assert');
var fs = require('fs');
var os = require('os');
var path = require('path');
var CarPlayWifiDaemon = require('../native/carplay-wifi-daemon/daemon.js').CarPlayWifiDaemon;
var DaemonClient = require('../apps/mgu_carplay_wifi/src/client.js').DaemonClient;

function run() {
    var tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpwifi-test-'));
    var cfgPath = path.join(tmpDir, 'config.json');
    var diagPath = path.join(tmpDir, 'diag.json');
    var sockPath = process.platform === 'win32'
        ? '\\\\.\\pipe\\cpwifi-test-' + process.pid + '-' + Date.now()
        : path.join(tmpDir, 'control.sock');

    var mockExec = function (bin, args) {
        if (bin === 'iw' && args[0] === 'dev') {
            return Promise.resolve({ ok: true, code: 0, stdout: 'phy#0\n\tInterface p2p-wlan0-0\n\t\ttype P2P-GO\n\t\tchannel 36 (5180 MHz), width: 80 MHz\n\tInterface wlan0\n\t\ttype managed\n', stderr: '' });
        }
        if (bin === 'iw' && args[0] === 'reg') {
            return Promise.resolve({ ok: true, code: 0, stdout: 'country US: DFS-FCC\n', stderr: '' });
        }
        if (bin === 'iw' && args[1] === 'phy0') {
            return Promise.resolve({ ok: true, code: 0, stdout: '* 5180 MHz [36]\n* 5745 MHz [149]\n', stderr: '' });
        }
        return Promise.resolve({ ok: true, code: 0, stdout: '', stderr: '' });
    };

    var daemon = new CarPlayWifiDaemon({
        socketPath: sockPath,
        configPath: cfgPath,
        diagPath: diagPath,
        execFn: mockExec,
        procDir: tmpDir,
        sysNetDir: tmpDir,
        pollMs: 60000
    });

    var client = new DaemonClient(sockPath, { reconnectMs: 0 });

    return daemon.start().then(function () {
        return new Promise(function (resolve, reject) {
            var step = 0;
            client.on('state', function (st) {
                if (step === 0) {
                    step = 1;
                    assert.strictEqual(st.wifi.currentChannel, 36);
                    client.setChannel('5ghz', 149);
                } else if (step === 1 && st.config.channel === 149) {
                    step = 2;
                    client.diagnose();
                } else if (step === 2 && st.diagSummary) {
                    assert.ok(fs.existsSync(diagPath), 'diag-latest.json should be written');
                    assert.ok(fs.existsSync(cfgPath), 'config.json should be persisted');
                    resolve();
                }
            });
            client.on('reply-error', function (err) {
                reject(new Error('Unexpected reply-error: ' + err));
            });
            client.connect();
        });
    }).then(function () {
        client.close();
        return daemon.stop();
    }).then(function () {
        console.log('test_daemon_ipc: PASSED');
    });
}

run().catch(function (err) {
    console.error(err);
    process.exit(1);
});
