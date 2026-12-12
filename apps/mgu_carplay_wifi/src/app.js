'use strict';

var OnlineApp = require('oap-sdk/src/core/OnlineApp.js');
var logging = require('oap-sdk/src/logging/logging');
var someipBuilders = require('oap-sdk/src/someip/someipBuilders');
var DaemonClient = require('./client.js').DaemonClient;
var i18n = require('./i18n.js');
var view = require('./view.js');

var logger = (logging.getSDKLogger && logging.getSDKLogger()) || (logging.getLogger && logging.getLogger('mgu_carplay_wifi')) || console;
var SOCKET = process.env.CARPLAY_WIFI_SOCKET || '/dev/shm/carplay-wifi-daemon/control.sock';
var PRESS_DEDUPE_MS = 250;
var ROW_KEY = 2;

var S = {
    main: 'ST_OnlineApps_CpWifiMain',
    band: 'ST_OnlineApps_CpWifiBand',
    ch5: 'ST_OnlineApps_CpWifiCh5',
    ch24: 'ST_OnlineApps_CpWifiCh24',
    confirm: 'ST_OnlineApps_CpWifiConfirm',
    diag: 'ST_OnlineApps_CpWifiDiag'
};

var C = {
    status: 'cpwStatus',
    currentLink: 'cpwCurrentLink',
    bandNav: 'cpwBandNav',
    ch5Nav: 'cpwCh5Nav',
    ch24Nav: 'cpwCh24Nav',
    bootToggle: 'cpwBootToggle',
    applyBtn: 'cpwApplyBtn',
    resetBtn: 'cpwResetBtn',
    diagNav: 'cpwDiagNav',
    note: 'cpwNote',
    bandList: 'cpwBandList',
    ch5List: 'cpwCh5List',
    ch24List: 'cpwCh24List',
    confirmText: 'cpwConfirmText',
    confirmCancel: 'cpwConfirmCancel',
    confirmOk: 'cpwConfirmOk',
    diagSummary: 'cpwDiagSummary',
    diagRun: 'cpwDiagRun'
};

var ID8_CELLS = {
    Text: 'PrimaryText',
    Text1stCol: 'PrimaryText',
    Text2ndCol: 'FrequencyText'
};

var ID8_LABELS = {
    cpwStatus: true,
    cpwNote: true,
    cpwConfirmText: true,
    cpwDiagSummary: true
};

function isTrue(raw) {
    return raw === true || raw === 'true' || raw === 1 || raw === '1';
}

function byNameLookup(rhmi) {
    var comps = rhmi.components;
    if (!comps || typeof comps !== 'object' || typeof rhmi.getById !== 'function') {
        return function (name) { return rhmi.getByName(name); };
    }
    var ids = {};
    Object.keys(comps).forEach(function (id) {
        var d = comps[id] && comps[id].uiDescription;
        if (d && d.name && !ids[d.name]) {
            ids[d.name] = id;
        }
    });
    return function (name) {
        return (ids[name] && rhmi.getById(ids[name])) || rhmi.getByName(name);
    };
}

class CarPlayWifiApp extends OnlineApp {
    constructor() {
        super();
        this._states = {};
        this._components = {};
        this._actionById = {};
        this._written = {};
        this._sizing = {};
        this._lastPress = {};
        this._valuesIn = {};
        this._valuesSent = {};
        this._visibleStates = {};
        this._visible = false;
        this._sawForeground = false;
        this._hmi = 'ID7';
        this._connected = false;
        this._state = null;
        this._note = '';
        this._rows = { band: [], ch5: [], ch24: [] };
        this._client = new DaemonClient(SOCKET, { reconnectMs: 2000 });
        this._shutdownPromise = null;

        var self = this;
        this._client.on('connect', function () {
            self._connected = true;
            self._render();
        });
        this._client.on('state', function (st) {
            self._connected = true;
            self._state = st;
            self._render();
        });
        this._client.on('reply-error', function (err) {
            self._note = String(err || 'Error');
            self._render();
        });
        this._client.on('down', function () {
            self._connected = false;
            self._render();
        });

        this.on('initialized', function () {
            self._appInitialized().catch(function (err) {
                logger.error('mgu_carplay_wifi init failed: ' + (err && err.message));
            });
        });
        this.on('entryPointExecute', function (uuid) {
            self._onEntryPointExecute(uuid, true);
        });
        this.on('changeVisibility', function (data) {
            if (data && data.visible === false) {
                self._visibleStates = {};
                self._setVisible(false);
            }
        });
        this.on('shutdown', function (reason) {
            self._handleShutdown(reason);
        });
        this.on('error', function (err) {
            logger.warn('OnlineApp error: ' + (err && err.message));
        });
    }
}

CarPlayWifiApp.prototype._appInitialized = function () {
    var self = this;
    logger.info('mgu_carplay_wifi starting');
    self._client.connect();
    if (!self.rhmiApplication) {
        return self.initialized();
    }
    var foregroundStart = self._startedForeground();
    return self._setupRhmi()
        .then(function () { return self._setupLanguage(); })
        .then(function () { return self._registerEntryPoints(); })
        .then(function () {
            if (foregroundStart) {
                self.registerActive();
            }
            return self.initialized();
        })
        .then(function () {
            if (foregroundStart) {
                self._sawForeground = true;
                self._setVisible(true);
            }
            return self._startingValues([S.main]);
        })
        .then(function () {
            var lastUuid = self.getLastExecutedEntryPointUuid && self.getLastExecutedEntryPointUuid();
            if (lastUuid) {
                return self._onEntryPointExecute(lastUuid, foregroundStart);
            }
            return undefined;
        });
};

CarPlayWifiApp.prototype._startedForeground = function () {
    var FOREGROUND_REASONS = ['ENTRY_POINT', 'LUM', 'BOOKMARK', 'START_WIDGET', 'TRIGGER_HMI', 'SPEECH_COMMAND'];
    var data = this.getVisibilityData && this.getVisibilityData();
    var reason = (data && data.reason) || this.startReason;
    return FOREGROUND_REASONS.indexOf(reason) >= 0;
};

CarPlayWifiApp.prototype._setupLanguage = function () {
    var self = this;
    var contexts = self._hmi === 'ID8'
        ? [['de.bmw.infotainment.hmi.hmicontext2.HMIContext2', '1'], ['de.bmw.infotainment.hmi.hmicontext.HMIContext', 'HMI_CID']]
        : [['de.bmw.infotainment.hmi.hmicontext.HMIContext', 'HMI_CID'], ['de.bmw.infotainment.hmi.hmicontext2.HMIContext2', '1']];
    var onLang = function (v) {
        if (i18n.setHmiLanguage(v)) {
            self._written = {};
            self._render();
        }
    };
    var follow = function (idx) {
        if (idx >= contexts.length) {
            return Promise.resolve();
        }
        var pair = contexts[idx];
        var proxy;
        return someipBuilders.buildTypedProxy(pair[0], pair[1])
            .then(function (p) { proxy = p; return proxy.init(); })
            .then(function () { return proxy.waitUntilAvailable(); })
            .then(function () { return proxy.currentDisplayLanguage.subscribe(onLang); })
            .then(function () { return proxy.currentDisplayLanguage.getValue(); })
            .then(onLang)
            .catch(function () { return follow(idx + 1); });
    };
    return follow(0);
};

CarPlayWifiApp.prototype._setupRhmi = function () {
    var self = this;
    var rhmi = self.rhmiApplication;
    var byName = byNameLookup(rhmi);
    var stateNames = Object.keys(S).map(function (k) { return S[k]; });
    var i;
    for (i = 0; i < stateNames.length; i += 1) {
        var sName = stateNames[i];
        self._states[sName] = byName(sName);
        if (!self._states[sName]) {
            return Promise.reject(new Error('uiDescription missing ' + sName));
        }
    }
    self._hmi = byName('cpwHmiID8') ? 'ID8' : 'ID7';

    Object.keys(C).forEach(function (k) {
        self._components[C[k]] = byName(C[k]);
    });

    self._bind(C.bandNav, function () { self._openState(S.band); });
    self._bind(C.ch5Nav, function () { self._openState(S.ch5); });
    self._bind(C.ch24Nav, function () { self._openState(S.ch24); });
    self._bind(C.diagNav, function () { self._openState(S.diag); });
    self._bind(C.bootToggle, function () {
        var on = !(self._state && self._state.config && self._state.config.applyOnBoot);
        self._client.setBoot(on);
    });
    self._bind(C.applyBtn, function () {
        var active = self._state && self._state.wifi && self._state.wifi.carplayActive;
        if (active) {
            self._openState(S.confirm);
        } else {
            self._note = '';
            self._client.apply(false);
        }
    });
    self._bind(C.resetBtn, function () {
        self._note = '';
        self._client.resetAuto();
    });
    self._bind(C.confirmCancel, function () { self._closeState(S.confirm); });
    self._bind(C.confirmOk, function () {
        self._closeState(S.confirm);
        self._note = '';
        self._client.apply(true);
    });
    self._bind(C.diagRun, function () {
        self._client.diagnose();
    });
    self._bind(C.bandList, function (row) {
        var item = self._rows.band[row];
        if (item) {
            self._client.setBand(item.id);
            self._closeState(S.band);
        }
    });
    self._bind(C.ch5List, function (row) {
        var item = self._rows.ch5[row];
        if (item) {
            self._client.setChannel('5ghz', item.ch);
            self._closeState(S.ch5);
        }
    });
    self._bind(C.ch24List, function (row) {
        var item = self._rows.ch24[row];
        if (item) {
            self._client.setChannel('2.4ghz', item.ch);
            self._closeState(S.ch24);
        }
    });

    rhmi.on('userEvent', function (ev) {
        var entry = ev && ev.eventType === 'ACTION' && self._actionById[Number(ev.sourceId)];
        if (entry) {
            self._press(entry.name, entry.handler, Number((ev.parameterMap || {})[ROW_KEY]) || 0);
        }
    });

    rhmi.on('applicationStackChanged', function (stack) {
        var keys = stack && typeof stack === 'object' ? Object.keys(stack) : [];
        if (!keys.length) {
            return;
        }
        if (Object.prototype.hasOwnProperty.call(stack, 'ROOT_APP')) {
            self._sawForeground = true;
            self._setVisible(true);
        } else if (self._sawForeground) {
            self._visibleStates = {};
            self._setVisible(false);
        }
    });

    rhmi.on('restoreHmi', function () {
        self._written = {};
        self._render();
    });

    stateNames.forEach(function (name) {
        self._states[name].on('visible', function (ev) {
            if (isTrue(ev && ev.visible)) {
                self._visibleStates[name] = true;
                self._sawForeground = true;
                self._setVisible(true);
                self._startingValues([name]).then(function () { self._render(); });
            } else {
                delete self._visibleStates[name];
                if (Object.keys(self._visibleStates).length === 0) {
                    self._setVisible(false);
                }
            }
        });
    });

    return Promise.resolve();
};

CarPlayWifiApp.prototype._registerEntryPoints = function () {
    var self = this;
    var descriptions = (self.appDescription && self.appDescription.application.entryPoints) || [];
    var ours = self.getEntryPoints().find(function (ep) {
        return descriptions.some(function (d) { return d.uuid === ep.getDescription().uuid; });
    });
    if (!ours) {
        return Promise.reject(new Error('No entry point handed over by manager'));
    }
    var desc = ours.getDescription();
    return ours.init()
        .then(function () { return self.rhmiApplication.mapEntryState(desc.uuid, self._states[S.main]); })
        .then(function () { return ours.setAvailability('ENABLED'); });
};

CarPlayWifiApp.prototype._onEntryPointExecute = function (uuid, fallback) {
    var self = this;
    if (!self.rhmiApplication || !uuid) {
        return Promise.resolve();
    }
    self._sawForeground = true;
    self._setVisible(true);
    return Promise.resolve(self.rhmiApplication.openEntryState(uuid)).catch(function () {
        if (fallback) {
            return self._openState(S.main);
        }
        return undefined;
    });
};

CarPlayWifiApp.prototype._startingValues = function (names) {
    var self = this;
    var pending = names.filter(function (n) { return !self._valuesSent[n] && self._states[n]; });
    pending.forEach(function (n) {
        self._valuesSent[n] = Promise.resolve()
            .then(function () { return self._states[n].updateResources(); })
            .catch(function () { /* ignore */ })
            .then(function () { self._valuesIn[n] = true; });
    });
    return Promise.all(names.map(function (n) { return self._valuesSent[n]; }));
};

CarPlayWifiApp.prototype._openState = function (name) {
    var self = this;
    return self._startingValues([name]).then(function () {
        return self.rhmiApplication.openState(self._states[name] || name);
    }).catch(function (err) {
        logger.warn('openState ' + name + ' failed: ' + (err && err.message));
    });
};

CarPlayWifiApp.prototype._closeState = function (name) {
    return Promise.resolve(this.rhmiApplication.closeState(this._states[name] || name)).catch(function () {});
};

CarPlayWifiApp.prototype._bind = function (name, handler) {
    var self = this;
    var comp = self._components[name];
    if (!comp) {
        return;
    }
    try {
        var id = comp.getId();
        if (id !== null && id !== undefined) {
            self._actionById[Number(id)] = { name: name, handler: handler };
        }
    } catch (e) {
        // ignore
    }
    comp.on('action', function (ev) {
        self._press(name, handler, Number(ev && ev.row) || 0);
    });
};

CarPlayWifiApp.prototype._press = function (name, handler, row) {
    var now = Date.now();
    var key = name + '.' + row;
    if (now - (this._lastPress[key] || 0) < PRESS_DEDUPE_MS) {
        return;
    }
    this._lastPress[key] = now;
    try {
        handler(row);
    } catch (err) {
        logger.warn(name + ' failed: ' + (err && err.message));
    }
};

CarPlayWifiApp.prototype._set = function (name, cell, value, type, row) {
    var comp = this._components[name];
    var r = row || 0;
    if (this._hmi === 'ID8' && !ID8_LABELS[name]) {
        cell = ID8_CELLS[cell] || cell;
    }
    var key = name + '.' + r + '.' + cell;
    if (!comp || this._written[key] === value) {
        return;
    }
    this._written[key] = value;
    Promise.resolve(comp.setValue(r, cell, value, type)).catch(function () {});
};

CarPlayWifiApp.prototype._show = function (name, visible) {
    var comp = this._components[name];
    var key = name + '.visible';
    if (!comp || this._written[key] === visible) {
        return;
    }
    this._written[key] = visible;
    Promise.resolve(comp.setProperty('Visible', visible ? 1 : 0, 'UInt')).catch(function () {});
};

CarPlayWifiApp.prototype._cols = function (name, state) {
    return this._hmi === 'ID8'
        ? [[name, state].filter(Boolean).join(' · '), '']
        : [name, state];
};

CarPlayWifiApp.prototype._stateRow = function (name, left, right) {
    var cols = this._cols(left, right);
    this._set(name, 'Text1stCol', cols[0], 'Text', 0);
    if (this._hmi !== 'ID8') {
        this._set(name, 'Text2ndCol', cols[1], 'Text', 0);
    }
};

CarPlayWifiApp.prototype._renderList = function (name, rows) {
    var self = this;
    var comp = self._components[name];
    self._show(name, rows.length > 0);
    if (!comp || self._sizing[name]) {
        return;
    }
    var countKey = name + '.rows';
    if (self._written[countKey] !== rows.length) {
        Object.keys(self._written).forEach(function (k) {
            if (k.indexOf(name + '.') === 0) {
                delete self._written[k];
            }
        });
        self._written[countKey] = rows.length;
        self._sizing[name] = true;
        Promise.resolve(comp.setRowCount(rows.length))
            .catch(function () {})
            .then(function () {
                self._sizing[name] = false;
                self._render();
            });
        return;
    }
    rows.forEach(function (r, idx) {
        var cols = self._cols(r.label, r.state);
        self._set(name, 'Text1stCol', cols[0], 'Text', idx);
        if (self._hmi !== 'ID8') {
            self._set(name, 'Text2ndCol', cols[1], 'Text', idx);
        }
    });
};

CarPlayWifiApp.prototype._render = function () {
    if (!this._visible) {
        return;
    }
    var tr = i18n.tr;
    var mv = view.buildMainView({ connected: this._connected, state: this._state, note: this._note });
    this._set(C.status, 'Text', mv.status, 'Text');
    this._stateRow(C.currentLink, tr('Current link'), mv.currentLink);
    this._stateRow(C.bandNav, tr('Band'), mv.band);
    this._stateRow(C.ch5Nav, tr('5 GHz channel'), mv.ch5);
    this._stateRow(C.ch24Nav, tr('2.4 GHz channel'), mv.ch24);
    this._stateRow(C.bootToggle, tr('Apply on boot'), mv.boot);
    this._set(C.applyBtn, 'Text', tr('Apply now'), 'Text');
    this._set(C.resetBtn, 'Text', tr('Reset to Auto'), 'Text');
    this._stateRow(C.diagNav, tr('Diagnostics'), '');
    this._set(C.note, 'Text', mv.note, 'Text');
    this._show(C.note, !!mv.note);

    var cfg = (this._state && this._state.config) || {};
    var wifi = (this._state && this._state.wifi) || {};
    this._rows.band = view.buildBandRows(cfg);
    this._renderList(C.bandList, this._rows.band);
    this._rows.ch5 = view.buildCh5Rows(cfg, wifi);
    this._renderList(C.ch5List, this._rows.ch5);
    this._rows.ch24 = view.buildCh24Rows(cfg, wifi);
    this._renderList(C.ch24List, this._rows.ch24);

    this._set(C.confirmText, 'Text', tr('CarPlay will reconnect briefly if needed.'), 'Text');
    this._set(C.confirmCancel, 'Text', tr('Cancel'), 'Text');
    this._set(C.confirmOk, 'Text', tr('Apply'), 'Text');

    var dv = view.buildDiagView(this._state);
    this._set(C.diagSummary, 'Text', dv.summary, 'Text');
    this._set(C.diagRun, 'Text', tr('Run diagnostics'), 'Text');
};

CarPlayWifiApp.prototype._setVisible = function (visible) {
    if (this._visible === visible) {
        return;
    }
    this._visible = visible;
    if (visible) {
        this._client.refresh();
        this._render();
    }
};

CarPlayWifiApp.prototype._handleShutdown = function (reason) {
    if (this._shutdownPromise) {
        return this._shutdownPromise;
    }
    logger.info('mgu_carplay_wifi shutting down (' + (reason || 'unknown') + ')');
    this._client.close();
    var destroy = typeof this.destroyBundles === 'function' ? this.destroyBundles() : Promise.resolve();
    this._shutdownPromise = Promise.resolve(destroy).catch(function () {});
    return this._shutdownPromise;
};

var app = new CarPlayWifiApp();
app.start().catch(function (err) {
    logger.error('mgu_carplay_wifi failed to start: ' + (err && err.message));
});
