'use strict';

var fs = require('fs');
var path = require('path');
var i18n = require('../src/i18n.js');

var PKG = path.join(__dirname, '..', 'package');
var DIR = function (hmi) { return path.join(PKG, 'rhmiData', 'uiDescriptions', hmi); };
var TEXTS = path.join(PKG, 'rhmiData', 'variantGroups', 'Common', 'texts');

function mkdirp(dirPath) {
    var parts = path.resolve(dirPath).split(path.sep);
    var cur = parts[0] === '' ? path.sep : parts[0];
    var i;
    for (i = 1; i < parts.length; i += 1) {
        if (!parts[i]) {
            continue;
        }
        cur = path.join(cur, parts[i]);
        if (!fs.existsSync(cur)) {
            fs.mkdirSync(cur);
        }
    }
}

var button = function (id, name, text) { return { id: id, kind: 'button', name: name, text: text, focusable: 3 }; };
var row = function (id, name, text) { return { id: id, kind: 'row', name: name, text: text, focusable: 3 }; };
var list = function (id, name) { return { id: id, kind: 'row', name: name, text: '', focusable: 3 }; };
var label = function (id, name, text) { return { id: id, kind: 'label', name: name, text: text || '', focusable: 0 }; };
var textComp = function (id, name, t) { return { id: id, kind: 'text', name: name, text: t || '', focusable: 0 }; };

var media = function (primary, freq) {
    return {
        PrimaryText: primary,
        FrequencyText: freq || '',
        FrequencyVisible: freq !== null,
        IconVisible: false,
        ProgressVisible: false,
        IsPlaying: false
    };
};

var WIDGETS = {
    ID7: {
        state: 'LT_State_Wide',
        button: function (c) { return { type: 'button', widget: 'LT_Button_1Row', cells: { Text: c.text } }; },
        row: function (c) { return { type: 'button', widget: 'LT_Button_1Row_2Col7030_2Text', cells: { Text1stCol: c.text, Text2ndCol: '' } }; },
        label: function (c) { return { type: 'label', widget: 'LT_Label_1Row', cells: { Text: c.text } }; },
        text: function (c) { return { type: 'label', widget: 'LT_Label_4Row_1TextDyn', cells: { Text: c.text } }; }
    },
    ID8: {
        state: 'LT_State_Wide_List',
        button: function (c) { return { type: 'button', widget: 'LT_Button_MediaEntry_1Row', cells: media(c.text, null) }; },
        row: function (c) { return { type: 'button', widget: 'LT_Button_MediaEntry_1Row', cells: media(c.text, null) }; },
        label: function (c) { return { type: 'label', widget: 'LT_ScrollLabel', cells: { Text: c.text } }; },
        text: function (c) { return { type: 'label', widget: 'LT_ScrollLabel', cells: { Text: c.text } }; }
    }
};

var sid = function (words) {
    return 'SID_CPWIFI_' + words.replace(/\?/g, ' Q').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
};

var words = function (t) {
    return t ? { value: sid(t), type: 'StringId' } : { value: '', type: 'Text' };
};

function makeState(id, name, titleId, title, parent, components) {
    return { id: id, name: name, titleId: titleId, title: words(title), titleText: title, parent: parent, components: components };
}

var BASE_STATES = [
    {
        id: 1,
        name: 'ST_OnlineApps_CpWifiMain',
        titleId: 10,
        title: { value: 'SID_CPWIFI_TITLE', type: 'StringId' },
        titleText: 'CarPlay Wi-Fi',
        parent: null,
        components: [
            label(20, 'cpwStatus', 'CarPlay Wi-Fi'),
            row(21, 'cpwCurrentLink', 'Current link'),
            row(22, 'cpwBandNav', 'Band'),
            row(23, 'cpwCh5Nav', '5 GHz channel'),
            row(24, 'cpwCh24Nav', '2.4 GHz channel'),
            row(25, 'cpwBootToggle', 'Apply on boot'),
            button(26, 'cpwApplyBtn', 'Apply now'),
            button(27, 'cpwResetBtn', 'Reset to Auto'),
            row(28, 'cpwDiagNav', 'Diagnostics'),
            textComp(29, 'cpwNote', '')
        ]
    },
    makeState(2, 'ST_OnlineApps_CpWifiBand', 11, 'Band', 1, [
        list(30, 'cpwBandList')
    ]),
    makeState(3, 'ST_OnlineApps_CpWifiCh5', 12, '5 GHz channel', 1, [
        list(31, 'cpwCh5List')
    ]),
    makeState(4, 'ST_OnlineApps_CpWifiCh24', 13, '2.4 GHz channel', 1, [
        list(32, 'cpwCh24List')
    ]),
    makeState(5, 'ST_OnlineApps_CpWifiConfirm', 14, 'Confirm apply', 1, [
        textComp(33, 'cpwConfirmText', 'CarPlay will reconnect briefly if needed.'),
        button(34, 'cpwConfirmCancel', 'Cancel'),
        button(35, 'cpwConfirmOk', 'Apply')
    ]),
    makeState(6, 'ST_OnlineApps_CpWifiDiag', 15, 'Diagnostics', 1, [
        textComp(36, 'cpwDiagSummary', ''),
        button(37, 'cpwDiagRun', 'Run diagnostics')
    ])
];

function statesFor(hmi) {
    var states = BASE_STATES.map(function (s) {
        return Object.assign({}, s, { components: s.components.slice() });
    });
    if (hmi === 'ID8') {
        states = states.map(function (s) { return Object.assign({}, s, { parent: null }); });
        var marker = label(70, 'cpwHmiID8', '');
        marker.visible = 0;
        states[0].components.push(marker);
    }
    return states;
}

function widgetOf(hmi, c) {
    return WIDGETS[hmi][c.kind](c);
}

function xml(hmi) {
    var lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<application>'];
    statesFor(hmi).forEach(function (s) {
        lines.push('    <container id="' + s.id + '" type="state" widget="' + WIDGETS[hmi].state + '">');
        if (s.parent) {
            lines.push('        <property id="9" value="' + s.parent + '"/>');
        }
        lines.push(
            '        <layoutGroup id="' + (100 + 2 * s.id) + '" name="Titlebar">',
            '            <component id="' + s.titleId + '" type="title">',
            '                <property id="2" value="1"/>',
            '            </component>',
            '        </layoutGroup>',
            '        <layoutGroup id="' + (101 + 2 * s.id) + '" name="List">',
            '            <property id="3" value="1"/>'
        );
        s.components.forEach(function (c) {
            var w = widgetOf(hmi, c);
            lines.push(
                '            <component id="' + c.id + '" type="' + w.type + '" widget="' + w.widget + '">',
                '                <property id="2" value="' + (c.visible === 0 ? 0 : 1) + '"/>',
                '                <property id="3" value="' + c.focusable + '"/>',
                '            </component>'
            );
        });
        lines.push('        </layoutGroup>', '    </container>');
    });
    lines.push('</application>', '');
    return lines.join('\n');
}

function uiDescription(hmi) {
    var containers = {};
    statesFor(hmi).forEach(function (s) {
        var components = {};
        components[s.titleId] = {
            type: 'title',
            name: s.name + '_Title',
            properties: { Visible: { value: 1, type: 'UInt' } },
            rows: [{ Text: s.title }]
        };
        s.components.forEach(function (c) {
            var w = widgetOf(hmi, c);
            var cells = {};
            Object.keys(w.cells).forEach(function (k) {
                var v = w.cells[k];
                cells[k] = typeof v === 'boolean' ? { value: v, type: 'Bool' } : words(v);
            });
            components[c.id] = {
                type: w.type,
                name: c.name,
                properties: {
                    Visible: { value: c.visible === 0 ? 0 : 1, type: 'UInt' },
                    Focusable: { value: c.focusable, type: 'UInt' }
                },
                rows: [cells]
            };
        });
        var entry = { type: 'state', name: s.name };
        if (s.parent) {
            entry.properties = { ParentState: { value: s.parent, type: 'UInt' } };
        }
        entry.components = components;
        containers[s.id] = entry;
    });
    return { schemaVersion: '1.3.0', containers: containers };
}

function texts() {
    var en = { SID_CPWIFI_TITLE: 'CarPlay Wi-Fi' };
    ['ID7', 'ID8'].forEach(function (hmi) {
        statesFor(hmi).forEach(function (s) {
            [s.titleText].concat(s.components.map(function (c) { return c.text; }))
                .filter(Boolean)
                .forEach(function (t) { en[sid(t)] = t; });
        });
    });
    var ru = {};
    Object.keys(en).forEach(function (id) {
        var engWord = en[id];
        ru[id] = Object.prototype.hasOwnProperty.call(i18n.STRINGS.ru, engWord) ? i18n.STRINGS.ru[engWord] : engWord;
    });
    return {
        'en_GB.json': en,
        'en_US.json': en,
        'ru_RU.json': ru
    };
}

function write() {
    ['ID7', 'ID8'].forEach(function (hmi) {
        mkdirp(DIR(hmi));
        fs.writeFileSync(path.join(DIR(hmi), 'application.xml'), xml(hmi), 'utf8');
        fs.writeFileSync(path.join(DIR(hmi), 'uiDescription.json'), JSON.stringify(uiDescription(hmi), null, 2) + '\n', 'utf8');
    });
    mkdirp(TEXTS);
    var files = texts();
    Object.keys(files).forEach(function (n) {
        fs.writeFileSync(path.join(TEXTS, n), JSON.stringify(files[n], null, 2) + '\n', 'utf8');
    });
}

if (require.main === module) {
    write();
    ['ID7', 'ID8'].forEach(function (hmi) {
        var st = statesFor(hmi);
        var count = st.reduce(function (n, s) { return n + s.components.length; }, 0);
        console.log('wrote ' + hmi + ': ' + st.length + ' states, ' + count + ' components');
    });
}

module.exports = { write: write, statesFor: statesFor, uiDescription: uiDescription, texts: texts };
