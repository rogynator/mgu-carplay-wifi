'use strict';

var assert = require('assert');
var EventEmitter = require('events');
var fs = require('fs');
var Module = require('module');
var os = require('os');
var path = require('path');

var ROOT = path.resolve(__dirname, '..');
var HMI = process.env.CPW_HMI === 'ID8' ? 'ID8' : 'ID7';
var CarPlayWifiDaemon = require(path.join(ROOT, 'native', 'carplay-wifi-daemon', 'daemon.js')).CarPlayWifiDaemon;

function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function waitFor(pred, timeoutMs, label) {
    var deadline = Date.now() + (timeoutMs || 3000);
    return new Promise(function (resolve, reject) {
        function check() {
            if (pred()) {
                return resolve();
            }
            if (Date.now() > deadline) {
                return reject(new Error('Timeout waiting for: ' + (label || 'condition')));
            }
            setTimeout(check, 20);
        }
        check();
    });
}

function run() {
    var tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpw-e2e-'));
    var cfgPath = path.join(tmpDir, 'config.json');
    var diagPath = path.join(tmpDir, 'diag-latest.json');
    var procNetDir = path.join(tmpDir, 'net');
    fs.mkdirSync(procNetDir);
    fs.writeFileSync(path.join(procNetDir, 'dev'), 'p2p-wlan0-0: 12345 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0\n');
    fs.writeFileSync(path.join(procNetDir, 'tcp'),
        '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid\n' +
        '   0: 017EA8C0:1388 027EA8C0:C001 01 00000000:00000000 00:00000000 00000000 13002\n');
    fs.writeFileSync(path.join(procNetDir, 'tcp6'), '');

    var sockPath = process.platform === 'win32'
        ? '\\\\.\\pipe\\cpw-e2e-' + HMI + '-' + process.pid + '-' + Date.now()
        : path.join(tmpDir, 'control.sock');
    process.env.CARPLAY_WIFI_SOCKET = sockPath;
    process.env.CARPLAY_WIFI_DATA_DIR = tmpDir;
    process.env.CARPLAY_WIFI_NO_EXIT = '1';

    var cmdCalls = [];
    var mockExec = function (bin, args) {
        cmdCalls.push([bin].concat(args || []).join(' '));
        if (bin === 'which') {
            return Promise.resolve({ ok: true, code: 0, stdout: '/usr/bin/' + args[0], stderr: '' });
        }
        if (bin === 'iw' && args[0] === 'dev') {
            return Promise.resolve({
                ok: true, code: 0,
                stdout: 'phy#0\n\tInterface p2p-wlan0-0\n\t\ttype P2P-GO\n\t\tchannel 36 (5180 MHz), width: 80 MHz\n\tInterface wlan0\n\t\ttype managed\n',
                stderr: ''
            });
        }
        if (bin === 'iw' && args[0] === 'reg') {
            return Promise.resolve({ ok: true, code: 0, stdout: 'country RU: DFS-ETSI\n', stderr: '' });
        }
        if (bin === 'iw' && args[1] === 'phy0') {
            return Promise.resolve({
                ok: true, code: 0,
                stdout: '* 2412 MHz [1]\n* 5180 MHz [36]\n* 5745 MHz [149]\n* 5825 MHz [165] (disabled)\n',
                stderr: ''
            });
        }
        return Promise.resolve({ ok: true, code: 0, stdout: 'OK', stderr: '' });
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

    // Load real generated uiDescription.json & application.json
    var ui = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', 'mgu_carplay_wifi', 'package', 'rhmiData', 'uiDescriptions', HMI, 'uiDescription.json'), 'utf8'));
    var appDesc = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', 'mgu_carplay_wifi', 'package', 'rhmiData', 'application.json'), 'utf8'));

    var writes = {};
    var statesLog = [];
    var byName = {};
    var components = {};

    function Comp(name, id) {
        EventEmitter.call(this);
        this.name = name;
        this.id = id;
    }
    Comp.prototype = Object.create(EventEmitter.prototype);
    Comp.prototype.getId = function () { return this.id; };
    Comp.prototype.setValue = function (r, c, v) {
        writes[this.name + '.' + r + '.' + c] = v;
        return Promise.resolve();
    };
    Comp.prototype.setProperty = function (p, v) {
        writes[this.name + '.' + p] = v;
        return Promise.resolve();
    };
    Comp.prototype.setRowCount = function (n) {
        writes[this.name + '.rows'] = n;
        return Promise.resolve();
    };
    Comp.prototype.updateResources = function () {
        statesLog.push('values:' + this.name);
        return Promise.resolve();
    };

    Object.keys(ui.containers).forEach(function (cid) {
        var c = ui.containers[cid];
        byName[c.name] = new Comp(c.name, cid);
        components[cid] = { uiDescription: { name: c.name }, instance: byName[c.name] };
        Object.keys(c.components).forEach(function (id) {
            var comp = c.components[id];
            byName[comp.name] = new Comp(comp.name, id);
            components[id] = { uiDescription: { name: comp.name }, instance: byName[comp.name] };
        });
    });

    function Rhmi() {
        EventEmitter.call(this);
        this.components = components;
    }
    Rhmi.prototype = Object.create(EventEmitter.prototype);
    Rhmi.prototype.getByName = function (n) { return byName[n]; };
    Rhmi.prototype.getById = function (id) { return components[id] && components[id].instance; };
    Rhmi.prototype.openState = function (n) {
        var name = typeof n === 'string' ? n : n.name;
        statesLog.push('open:' + name);
        byName[name].emit('visible', { visible: true });
        return Promise.resolve();
    };
    Rhmi.prototype.closeState = function (n) {
        var name = typeof n === 'string' ? n : n.name;
        statesLog.push('close:' + name);
        byName[name].emit('visible', { visible: false });
        return Promise.resolve();
    };
    Rhmi.prototype.mapEntryState = function (uuid, st) {
        statesLog.push('map:' + st.name);
        return Promise.resolve();
    };
    Rhmi.prototype.openEntryState = function () {
        statesLog.push('openEntry');
        byName.ST_OnlineApps_CpWifiMain.emit('visible', { visible: true });
        return Promise.resolve();
    };

    var rhmi = new Rhmi();
    var langCallback = null;
    var resolveLangAvail = null;
    var appInstance = null;
    var destroyedBundles = false;
    var hmiVisibleCalls = 0;

    // Faithful ES6 class OnlineApp stand-in
    class FakeOnlineApp extends EventEmitter {
        constructor() {
            super();
            this.rhmiApplication = rhmi;
            this.appDescription = appDesc;
            this.startReason = 'ENTRY_POINT';
            appInstance = this;
        }
        start() {
            var self = this;
            return Promise.resolve().then(function () {
                self.emit('initialized');
            });
        }
        initialized() { return Promise.resolve(); }
        registerActive() { return Promise.resolve(); }
        registerInactive() { return Promise.resolve(); }
        registerHmiVisible() { hmiVisibleCalls += 1; return Promise.resolve(); }
        unregisterHmiVisible() { return Promise.resolve(); }
        getLastExecutedEntryPointUuid() { return appDesc.application.entryPoints[0].uuid; }
        getEntryPoints() {
            return [{
                getDescription: function () { return appDesc.application.entryPoints[0]; },
                init: function () { return Promise.resolve(); },
                setAvailability: function () { return Promise.resolve(); }
            }];
        }
        destroyBundles() {
            destroyedBundles = true;
            return Promise.resolve();
        }
    }

    var fakeModules = {
        'oap-sdk/src/core/OnlineApp.js': FakeOnlineApp,
        'oap-sdk/src/logging/logging': {
            getSDKLogger: function () {
                return { info: function () {}, warn: function () {}, error: function () {} };
            }
        },
        'oap-sdk/src/someip/someipBuilders': {
            buildTypedProxy: function () {
                return Promise.resolve({
                    init: function () { return Promise.resolve(); },
                    // Gate availability to verify startup NEVER blocks on HMIContext!
                    waitUntilAvailable: function () {
                        return new Promise(function (resolve) { resolveLangAvail = resolve; });
                    },
                    currentDisplayLanguage: {
                        subscribe: function (cb) { langCallback = cb; return Promise.resolve(); },
                        getValue: function () { return Promise.resolve('en_GB'); }
                    }
                });
            }
        }
    };

    var origResolve = Module._resolveFilename;
    Module._resolveFilename = function (request, parent, isMain, options) {
        if (Object.prototype.hasOwnProperty.call(fakeModules, request)) {
            return request;
        }
        return origResolve.call(this, request, parent, isMain, options);
    };
    Object.keys(fakeModules).forEach(function (k) {
        require.cache[k] = { id: k, filename: k, loaded: true, exports: fakeModules[k] };
    });

    return daemon.start()
        .then(function () {
            require(path.join(ROOT, 'apps', 'mgu_carplay_wifi', 'src', 'app.js'));
            return waitFor(function () {
                return writes['cpwStatus.0.Text'] && writes['cpwStatus.0.Text'].indexOf('36') >= 0;
            }, 3000, 'initial CarPlay ch 36 status');
        })
        .then(function () {
            // Startup succeeded EVEN WHILE HMIContext waitUntilAvailable() is still pending!
            assert.ok(hmiVisibleCalls >= 1, 'registerHmiVisible should be called on foreground start');
            assert.ok(fs.existsSync(path.join(tmpDir, 'mgu_carplay_wifi.log')), 'diagnostic log file should be written');
            // Now let HMIContext become available and switch to Russian
            assert.strictEqual(typeof resolveLangAvail, 'function', 'HMIContext proxy should have been requested');
            resolveLangAvail();
            return waitFor(function () { return typeof langCallback === 'function'; }, 2000, 'lang subscribe');
        })
        .then(function () {
            langCallback('RUSSISCH');
            return waitFor(function () {
                return writes['cpwStatus.0.Text'] && writes['cpwStatus.0.Text'].indexOf('CarPlay активен') >= 0;
            }, 2000, 'Russian localization');
        })
        .then(function () {
            // Open Band screen and select 5 GHz (row 1)
            byName.cpwBandNav.emit('action', { row: 0 });
            return waitFor(function () { return statesLog.indexOf('open:ST_OnlineApps_CpWifiBand') >= 0; }, 2000, 'open Band');
        })
        .then(function () {
            byName.cpwBandList.emit('action', { row: 1 });
            return waitFor(function () { return daemon.config.band === '5ghz'; }, 2000, 'set band 5ghz');
        })
        .then(function () {
            // Open Ch5 screen, verify 149 is in list, select row for 149 (index 10)
            byName.cpwCh5Nav.emit('action', { row: 0 });
            return waitFor(function () { return writes['cpwCh5List.rows'] >= 15; }, 2000, 'Ch5 rows');
        })
        .then(function () {
            byName.cpwCh5List.emit('action', { row: 10 });
            return waitFor(function () { return daemon.config.channel === 149; }, 2000, 'set channel 149');
        })
        .then(function () {
            // Toggle Apply on boot
            byName.cpwBootToggle.emit('action', { row: 0 });
            return waitFor(function () { return daemon.config.applyOnBoot === true; }, 2000, 'toggle boot');
        })
        .then(function () {
            // Apply while CarPlay is active -> must open Confirm screen
            byName.cpwApplyBtn.emit('action', { row: 0 });
            return waitFor(function () { return statesLog.indexOf('open:ST_OnlineApps_CpWifiConfirm') >= 0; }, 2000, 'open Confirm');
        })
        .then(function () {
            byName.cpwConfirmOk.emit('action', { row: 0 });
            return waitFor(function () { return daemon.lastResult && daemon.lastResult.appliedChannel === 149; }, 2000, 'apply ch 149');
        })
        .then(function () {
            assert.strictEqual(cmdCalls.some(function (c) { return c.indexOf('carplay.service') >= 0; }), false, 'Must never touch carplay.service');
            // Diagnostics
            byName.cpwDiagNav.emit('action', { row: 0 });
            byName.cpwDiagRun.emit('action', { row: 0 });
            return waitFor(function () { return fs.existsSync(diagPath); }, 2000, 'diag file');
        })
        .then(function () {
            // Reset to Auto
            byName.cpwResetBtn.emit('action', { row: 0 });
            return waitFor(function () { return daemon.config.mode === 'auto'; }, 2000, 'reset auto');
        })
        .then(function () {
            // Shutdown
            appInstance.emit('shutdown', 'TEST');
            return wait(50);
        })
        .then(function () {
            assert.strictEqual(destroyedBundles, true, 'destroyBundles should be called on shutdown');
            return daemon.stop();
        })
        .then(function () {
            console.log('test_app_e2e [' + HMI + ']: PASSED');
        });
}

run().catch(function (err) {
    console.error(err);
    process.exit(1);
});
