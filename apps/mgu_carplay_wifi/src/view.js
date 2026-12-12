'use strict';

var i18n = require('./i18n.js');

var CH5_LIST = [
    { ch: 0, freq: 0, label: 'Auto (Car decides)', dfs: false, rec: false },
    { ch: 36, freq: 5180, dfs: false, rec: true },
    { ch: 40, freq: 5200, dfs: false, rec: true },
    { ch: 44, freq: 5220, dfs: false, rec: true },
    { ch: 48, freq: 5240, dfs: false, rec: true },
    { ch: 52, freq: 5260, dfs: true, rec: false },
    { ch: 56, freq: 5280, dfs: true, rec: false },
    { ch: 60, freq: 5300, dfs: true, rec: false },
    { ch: 64, freq: 5320, dfs: true, rec: false },
    { ch: 100, freq: 5500, dfs: true, rec: false },
    { ch: 149, freq: 5745, dfs: false, rec: true },
    { ch: 153, freq: 5765, dfs: false, rec: true },
    { ch: 157, freq: 5785, dfs: false, rec: true },
    { ch: 161, freq: 5805, dfs: false, rec: true },
    { ch: 165, freq: 5825, dfs: false, rec: true }
];

var CH24_LIST = [
    { ch: 0, freq: 0, rec: false },
    { ch: 1, freq: 2412, rec: true },
    { ch: 2, freq: 2417, rec: false },
    { ch: 3, freq: 2422, rec: false },
    { ch: 4, freq: 2427, rec: false },
    { ch: 5, freq: 2432, rec: false },
    { ch: 6, freq: 2437, rec: true },
    { ch: 7, freq: 2442, rec: false },
    { ch: 8, freq: 2447, rec: false },
    { ch: 9, freq: 2452, rec: false },
    { ch: 10, freq: 2457, rec: false },
    { ch: 11, freq: 2462, rec: true },
    { ch: 12, freq: 2467, rec: false },
    { ch: 13, freq: 2472, rec: false }
];

function bandLabel(band) {
    if (band === '5ghz') {
        return i18n.tr('5 GHz');
    }
    if (band === '2.4ghz') {
        return i18n.tr('2.4 GHz');
    }
    return i18n.tr('Auto');
}

function buildMainView(model) {
    var tr = i18n.tr;
    if (!model.connected || !model.state) {
        return {
            status: tr('Daemon not running'),
            currentLink: '-',
            band: '-',
            ch5: '-',
            ch24: '-',
            boot: '-',
            note: model.note || ''
        };
    }
    var st = model.state;
    var cfg = st.config || {};
    var wifi = st.wifi || {};

    var status;
    if (wifi.carplayActive && wifi.currentChannel > 0) {
        status = tr('CarPlay active on ch {0}', wifi.currentChannel, wifi.currentFreq || 0, bandLabel(wifi.currentBand));
    } else if (wifi.p2pIface) {
        status = tr('CarPlay idle (P2P {0})', wifi.p2pIface);
    } else {
        status = tr('CarPlay idle');
    }

    var currentLink = wifi.currentChannel > 0
        ? tr('Ch {0} ({1} MHz)', wifi.currentChannel, wifi.currentFreq || 0)
        : tr('Auto');

    var ch5Val = (cfg.band === '5ghz' && cfg.channel > 0) ? String(cfg.channel) : tr('Auto');
    var ch24Val = (cfg.band === '2.4ghz' && cfg.channel > 0) ? String(cfg.channel) : tr('Auto');

    var note = model.note || '';
    if (!note && st.lastResult) {
        note = st.lastResult.error || st.lastResult.message || '';
    }

    return {
        status: status,
        currentLink: currentLink,
        band: bandLabel(cfg.band),
        ch5: ch5Val,
        ch24: ch24Val,
        boot: cfg.applyOnBoot ? tr('On') : tr('Off'),
        note: note
    };
}

function buildBandRows(cfg) {
    var tr = i18n.tr;
    var cur = (cfg && cfg.band) || 'auto';
    return [
        { id: 'auto', label: tr('Auto'), state: cur === 'auto' ? tr('Selected') : '' },
        { id: '5ghz', label: tr('5 GHz'), state: cur === '5ghz' ? tr('Selected') : '' },
        { id: '2.4ghz', label: tr('2.4 GHz'), state: cur === '2.4ghz' ? tr('Selected') : '' }
    ];
}

function findAvail(availList, ch) {
    if (!Array.isArray(availList) || availList.length === 0) {
        return null;
    }
    var i;
    for (i = 0; i < availList.length; i += 1) {
        if (availList[i].channel === ch) {
            return availList[i];
        }
    }
    return { channel: ch, disabled: true };
}

function buildCh5Rows(cfg, wifi) {
    var tr = i18n.tr;
    var cur = (cfg && cfg.band === '5ghz') ? (Number(cfg.channel) || 0) : 0;
    var activeCh = (wifi && wifi.currentChannel) || 0;
    var avail = (wifi && wifi.availableChannels5) || [];
    return CH5_LIST.map(function (item) {
        if (item.ch === 0) {
            return {
                ch: 0,
                label: tr('Auto (Car decides)'),
                state: cur === 0 ? tr('Selected') : ''
            };
        }
        var tags = [];
        if (item.ch === activeCh) {
            tags.push(tr('Active'));
        }
        if (item.ch === cur) {
            tags.push(tr('Selected'));
        }
        var hw = findAvail(avail, item.ch);
        if (hw && hw.disabled) {
            tags.push(tr('Region N/A'));
        } else if (item.dfs) {
            tags.push(tr('DFS'));
        } else if (item.rec && tags.length === 0) {
            tags.push(tr('Recommended'));
        }
        return {
            ch: item.ch,
            label: tr('Ch {0} ({1} MHz)', item.ch, item.freq),
            state: tags.join(' · ')
        };
    });
}

function buildCh24Rows(cfg, wifi) {
    var tr = i18n.tr;
    var cur = (cfg && cfg.band === '2.4ghz') ? (Number(cfg.channel) || 0) : 0;
    var activeCh = (wifi && wifi.currentChannel) || 0;
    var avail = (wifi && wifi.availableChannels24) || [];
    return CH24_LIST.map(function (item) {
        if (item.ch === 0) {
            return {
                ch: 0,
                label: tr('Auto (Car decides)'),
                state: cur === 0 ? tr('Selected') : ''
            };
        }
        var tags = [];
        if (item.ch === activeCh) {
            tags.push(tr('Active'));
        }
        if (item.ch === cur) {
            tags.push(tr('Selected'));
        }
        var hw = findAvail(avail, item.ch);
        if (hw && hw.disabled) {
            tags.push(tr('Region N/A'));
        } else if (item.rec && tags.length === 0) {
            tags.push(tr('Recommended'));
        }
        return {
            ch: item.ch,
            label: tr('Ch {0} ({1} MHz)', item.ch, item.freq),
            state: tags.join(' · ')
        };
    });
}

function buildDiagView(state) {
    var tr = i18n.tr;
    var wifi = (state && state.wifi) || {};
    var diag = state && state.diagSummary;
    var lines = [
        tr('Driver') + ': ' + (wifi.driver || '-'),
        tr('Country') + ': ' + (wifi.country || 'UNKNOWN'),
        tr('P2P interface') + ': ' + (wifi.p2pIface || '-')
    ];
    if (diag && diag.file) {
        lines.push(tr('Diag saved to {0}', diag.file));
    }
    return {
        summary: lines.join('\n')
    };
}

module.exports = {
    CH5_LIST: CH5_LIST,
    CH24_LIST: CH24_LIST,
    buildMainView: buildMainView,
    buildBandRows: buildBandRows,
    buildCh5Rows: buildCh5Rows,
    buildCh24Rows: buildCh24Rows,
    buildDiagView: buildDiagView
};
