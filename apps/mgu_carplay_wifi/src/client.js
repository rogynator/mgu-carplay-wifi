'use strict';

var net = require('net');
var EventEmitter = require('events');

/**
 * NDJSON socket client for carplay-wifi-daemon.
 * Node.js 8.9.4 compatible.
 */
function DaemonClient(socketPath, opts) {
    EventEmitter.call(this);
    this.path = socketPath;
    this.reconnectMs = (opts && opts.reconnectMs) || 2000;
    this.sock = null;
    this.closed = false;
    this.timer = null;
}

DaemonClient.prototype = Object.create(EventEmitter.prototype);
DaemonClient.prototype.constructor = DaemonClient;

DaemonClient.prototype.connect = function () {
    var self = this;
    if (self.closed || self.sock) {
        return;
    }
    var buf = '';
    var sock = net.connect(self.path);
    self.sock = sock;
    sock.setEncoding('utf8');
    sock.on('connect', function () {
        self.emit('connect');
        self.send({ op: 'hello' });
    });
    sock.on('data', function (chunk) {
        buf += chunk;
        var nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
            var line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) {
                continue;
            }
            var msg;
            try {
                msg = JSON.parse(line);
            } catch (e) {
                continue;
            }
            if (msg.type === 'state') {
                self.emit('state', msg);
            } else if (msg.type === 'ok') {
                self.emit('reply-ok', msg);
            } else if (msg.type === 'error') {
                self.emit('reply-error', msg.error, msg.op);
            }
        }
    });
    sock.on('error', function () {
        // handled by close
    });
    sock.on('close', function () {
        self.sock = null;
        if (self.closed) {
            return;
        }
        self.emit('down');
        if (self.reconnectMs > 0) {
            self.timer = setTimeout(function () {
                self.timer = null;
                self.connect();
            }, self.reconnectMs);
        }
    });
};

DaemonClient.prototype.send = function (req) {
    if (!this.sock) {
        return false;
    }
    try {
        this.sock.write(JSON.stringify(req) + '\n');
        return true;
    } catch (e) {
        return false;
    }
};

DaemonClient.prototype.refresh = function () {
    return this.send({ op: 'refresh' });
};

DaemonClient.prototype.setBand = function (band) {
    return this.send({ op: 'set-band', band: band });
};

DaemonClient.prototype.setChannel = function (band, channel) {
    return this.send({ op: 'set-channel', band: band, channel: Number(channel) || 0 });
};

DaemonClient.prototype.setBoot = function (on) {
    return this.send({ op: 'set-boot', on: !!on });
};

DaemonClient.prototype.apply = function (reconnect) {
    return this.send({ op: 'apply', reconnect: !!reconnect });
};

DaemonClient.prototype.resetAuto = function () {
    return this.send({ op: 'reset-auto' });
};

DaemonClient.prototype.diagnose = function () {
    return this.send({ op: 'diagnose' });
};

DaemonClient.prototype.close = function () {
    this.closed = true;
    clearTimeout(this.timer);
    this.timer = null;
    if (this.sock) {
        this.sock.end();
        this.sock = null;
    }
};

module.exports = { DaemonClient: DaemonClient };
