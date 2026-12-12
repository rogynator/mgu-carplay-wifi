'use strict';

var fs = require('fs');
var net = require('net');
var path = require('path');
var channels = require('./channels.js');
var configMod = require('./config.js');
var wifiInspect = require('./wifi_inspect.js');
var wifiApply = require('./wifi_apply.js');
var diagMod = require('./diag.js');

var VERSION = '0.1.1';
var DEFAULT_SOCKET = process.env.CARPLAY_WIFI_SOCKET || '/dev/shm/carplay-wifi-daemon/control.sock';
var DEFAULT_CONFIG = process.env.CARPLAY_WIFI_CONFIG || '/var/opt/carplay-wifi-daemon/config.json';
var DEFAULT_DIAG = process.env.CARPLAY_WIFI_DIAG || '/var/opt/carplay-wifi-daemon/diag-latest.json';
var APP_GID = 12202; // tm_oap_app

function isNamedPipe(sockPath) {
    return typeof sockPath === 'string' && sockPath.indexOf('\\\\.\\pipe\\') === 0;
}

function CarPlayWifiDaemon(opts) {
    var o = opts || {};
    this.socketPath = o.socketPath || DEFAULT_SOCKET;
    this.configPath = o.configPath || DEFAULT_CONFIG;
    this.diagPath = o.diagPath || DEFAULT_DIAG;
    this.execFn = o.execFn || wifiInspect.defaultExec;
    this.fsOps = o.fsOps || fs;
    this.procDir = o.procDir || '/proc';
    this.sysNetDir = o.sysNetDir || '/sys/class/net';
    this.pollMs = o.pollMs || 5000;

    this.config = configMod.loadConfig(this.configPath);
    this.wifi = {};
    this.lastResult = null;
    this.diagSummary = null;
    this.clients = [];
    this.server = null;
    this.pollTimer = null;
    this.bootTimer = null;
}

CarPlayWifiDaemon.prototype.statePayload = function () {
    return {
        type: 'state',
        version: VERSION,
        config: this.config,
        wifi: this.wifi,
        lastResult: this.lastResult,
        diagSummary: this.diagSummary,
        updatedAt: new Date().toISOString()
    };
};

CarPlayWifiDaemon.prototype.broadcast = function () {
    var line = JSON.stringify(this.statePayload()) + '\n';
    var i;
    for (i = 0; i < this.clients.length; i += 1) {
        try {
            this.clients[i].write(line);
        } catch (e) {
            // ignore broken pipe
        }
    }
};

CarPlayWifiDaemon.prototype.refresh = function () {
    var self = this;
    return wifiInspect.inspectWifi({
        execFn: self.execFn,
        fsOps: self.fsOps,
        procDir: self.procDir,
        sysNetDir: self.sysNetDir
    }).then(function (st) {
        self.wifi = st;
        self.broadcast();
        return st;
    });
};

CarPlayWifiDaemon.prototype.handleRequest = function (sock, req) {
    var self = this;
    var op = req && req.op;
    var reply = function (obj) {
        try {
            sock.write(JSON.stringify(obj) + '\n');
        } catch (e) {
            // ignore
        }
    };

    if (op === 'hello' || op === 'refresh') {
        return self.refresh().then(function () {
            reply(self.statePayload());
        });
    }

    if (op === 'set-band') {
        var band = req.band;
        if (band !== 'auto' && band !== '5ghz' && band !== '2.4ghz') {
            return reply({ type: 'error', op: op, error: 'Unsupported band' });
        }
        var nextCh = band === 'auto' ? 0 : (channels.isValidSelection(band, self.config.channel) ? self.config.channel : 0);
        self.config = configMod.saveConfig(self.configPath, Object.assign({}, self.config, {
            band: band,
            channel: nextCh
        }));
        self.broadcast();
        return reply({ type: 'ok', op: op });
    }

    if (op === 'set-channel') {
        var chBand = req.band || self.config.band;
        var ch = Number(req.channel) || 0;
        if (!channels.isValidSelection(chBand, ch)) {
            return reply({ type: 'error', op: op, error: 'Invalid channel for band' });
        }
        self.config = configMod.saveConfig(self.configPath, Object.assign({}, self.config, {
            band: chBand,
            channel: ch
        }));
        self.broadcast();
        return reply({ type: 'ok', op: op });
    }

    if (op === 'set-boot') {
        self.config = configMod.saveConfig(self.configPath, Object.assign({}, self.config, {
            applyOnBoot: !!req.on
        }));
        self.broadcast();
        return reply({ type: 'ok', op: op });
    }

    if (op === 'reset-auto') {
        self.config = configMod.saveConfig(self.configPath, Object.assign({}, self.config, {
            mode: 'auto',
            band: 'auto',
            channel: 0
        }));
        return self.refresh().then(function () {
            return wifiApply.applySettings(self.config, self.wifi, { execFn: self.execFn });
        }).then(function (res) {
            self.lastResult = res;
            self.broadcast();
            reply({ type: 'ok', op: op, result: res });
        });
    }

    if (op === 'apply') {
        return self.refresh().then(function () {
            return wifiApply.applySettings(self.config, self.wifi, {
                execFn: self.execFn,
                reconnect: !!req.reconnect
            });
        }).then(function (res) {
            self.lastResult = res;
            return self.refresh().then(function () {
                reply({ type: res.ok ? 'ok' : 'error', op: op, result: res, error: res.error });
            });
        });
    }

    if (op === 'diagnose') {
        return self.refresh().then(function () {
            return diagMod.collectDiagnostics({
                execFn: self.execFn,
                outFile: self.diagPath,
                wifiState: self.wifi,
                lastResult: self.lastResult
            });
        }).then(function (diag) {
            self.diagSummary = diag;
            self.broadcast();
            reply({ type: 'ok', op: op, diag: diag });
        });
    }

    return reply({ type: 'error', op: op || '', error: 'Unknown op' });
};

CarPlayWifiDaemon.prototype.start = function () {
    var self = this;
    return new Promise(function (resolve, reject) {
        if (!isNamedPipe(self.socketPath)) {
            var sockDir = path.dirname(self.socketPath);
            configMod.mkdirp(sockDir, 493);
            if (process.platform !== 'win32') {
                try {
                    fs.chmodSync(sockDir, 493); // 0755, unaffected by systemd umask
                } catch (e) {
                    // ignore
                }
            }
            try {
                fs.unlinkSync(self.socketPath);
            } catch (e) {
                // ignore
            }
        }

        self.server = net.createServer(function (sock) {
            self.clients.push(sock);
            sock.setEncoding('utf8');
            var buf = '';
            sock.on('data', function (chunk) {
                buf += chunk;
                var nl;
                while ((nl = buf.indexOf('\n')) >= 0) {
                    var line = buf.slice(0, nl).trim();
                    buf = buf.slice(nl + 1);
                    if (!line) {
                        continue;
                    }
                    try {
                        var req = JSON.parse(line);
                        self.handleRequest(sock, req);
                    } catch (e) {
                        sock.write(JSON.stringify({ type: 'error', error: 'Invalid JSON' }) + '\n');
                    }
                }
            });
            sock.on('close', function () {
                self.clients = self.clients.filter(function (c) { return c !== sock; });
            });
            sock.on('error', function () {
                self.clients = self.clients.filter(function (c) { return c !== sock; });
            });
        });

        self.server.on('error', reject);
        self.server.listen(self.socketPath, function () {
            if (!isNamedPipe(self.socketPath) && process.platform !== 'win32') {
                try {
                    fs.chmodSync(self.socketPath, 432); // 0660
                    if (typeof fs.chownSync === 'function') {
                        fs.chownSync(self.socketPath, 0, APP_GID);
                    }
                } catch (e) {
                    // non-root test environment
                }
            }
            self.refresh().then(function () {
                self.pollTimer = setInterval(function () {
                    if (self.clients.length > 0) {
                        self.refresh();
                    }
                }, self.pollMs);
                if (self.config.applyOnBoot && self.config.mode === 'fixed') {
                    self.bootTimer = setTimeout(function () {
                        wifiApply.applySettings(self.config, self.wifi, { execFn: self.execFn }).then(function (r) {
                            self.lastResult = r;
                        });
                    }, 15000);
                    if (self.bootTimer.unref) {
                        self.bootTimer.unref();
                    }
                }
                resolve();
            });
        });
    });
};

CarPlayWifiDaemon.prototype.stop = function () {
    var self = this;
    clearInterval(self.pollTimer);
    clearTimeout(self.bootTimer);
    var i;
    for (i = 0; i < self.clients.length; i += 1) {
        try {
            self.clients[i].destroy();
        } catch (e) {
            // ignore
        }
    }
    self.clients = [];
    return new Promise(function (resolve) {
        if (!self.server) {
            return resolve();
        }
        self.server.close(function () {
            if (!isNamedPipe(self.socketPath)) {
                try {
                    fs.unlinkSync(self.socketPath);
                } catch (e) {
                    // ignore
                }
            }
            resolve();
        });
    });
};

if (require.main === module) {
    var d = new CarPlayWifiDaemon();
    d.start().then(function () {
        console.log('carplay-wifi-daemon v' + VERSION + ' listening on ' + d.socketPath);
    }).catch(function (err) {
        console.error('carplay-wifi-daemon failed:', err && err.message);
        process.exit(1);
    });
    process.on('SIGTERM', function () {
        d.stop().then(function () { process.exit(0); });
    });
    process.on('SIGINT', function () {
        d.stop().then(function () { process.exit(0); });
    });
}

module.exports = { CarPlayWifiDaemon: CarPlayWifiDaemon, VERSION: VERSION };
