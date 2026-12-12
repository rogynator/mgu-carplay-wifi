'use strict';

var assert = require('assert');
var i18n = require('../apps/mgu_carplay_wifi/src/i18n.js');
var view = require('../apps/mgu_carplay_wifi/src/view.js');

i18n.setHmiLanguage('en_GB');
var mvEn = view.buildMainView({
    connected: true,
    state: {
        config: { band: '5ghz', channel: 149, applyOnBoot: true },
        wifi: { carplayActive: true, currentChannel: 149, currentFreq: 5745, currentBand: '5ghz', p2pIface: 'p2p-wlan0-0' }
    }
});
assert.ok(mvEn.status.indexOf('149') >= 0);
assert.strictEqual(mvEn.band, '5 GHz');

i18n.setHmiLanguage('RUSSISCH');
var mvRu = view.buildMainView({
    connected: true,
    state: {
        config: { band: '5ghz', channel: 149, applyOnBoot: true },
        wifi: { carplayActive: true, currentChannel: 149, currentFreq: 5745, currentBand: '5ghz', p2pIface: 'p2p-wlan0-0' }
    }
});
assert.ok(mvRu.status.indexOf('CarPlay активен') >= 0);
assert.strictEqual(mvRu.band, '5 ГГц');

var ch5 = view.buildCh5Rows({ band: '5ghz', channel: 149 }, { currentChannel: 149 });
assert.ok(ch5.length >= 10);

console.log('test_view_rhmi: PASSED');
