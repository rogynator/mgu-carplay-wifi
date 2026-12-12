'use strict';

var assert = require('assert');
var inspect = require('../native/carplay-wifi-daemon/wifi_inspect.js');

var SAMPLE_IW_DEV = [
    'phy#0',
    '\tInterface p2p-wlan0-0',
    '\t\tifindex 14',
    '\t\twdev 0x4',
    '\t\taddr 02:11:22:33:44:55',
    '\t\tssid DIRECT-xy-BMW_12345',
    '\t\ttype P2P-GO',
    '\t\tchannel 149 (5745 MHz), width: 80 MHz, center1: 5775 MHz',
    '\t\ttxpower 20.00 dBm',
    '\tInterface wlan0',
    '\t\tifindex 3',
    '\t\ttype managed'
].join('\n');

var ifaces = inspect.parseIwDev(SAMPLE_IW_DEV);
assert.strictEqual(ifaces.length, 2);
assert.strictEqual(ifaces[0].name, 'p2p-wlan0-0');
assert.strictEqual(ifaces[0].type, 'P2P-GO');
assert.strictEqual(ifaces[0].channel, 149);
assert.strictEqual(ifaces[0].freq, 5745);
assert.strictEqual(ifaces[0].width, '80 MHz');

var reg = inspect.parseIwReg('global\ncountry RU: DFS-ETSI\n\t(2402 - 2482 @ 40), (N/A, 20), (N/A)');
assert.strictEqual(reg.country, 'RU');

var phyCh = inspect.parseIwPhyChannels([
    '\t\t\t* 2412 MHz [1] (20.0 dBm)',
    '\t\t\t* 5180 MHz [36] (20.0 dBm)',
    '\t\t\t* 5260 MHz [52] (20.0 dBm, no IR, radar detection)',
    '\t\t\t* 5825 MHz [165] (disabled)'
].join('\n'));
assert.strictEqual(phyCh.ch24.length, 1);
assert.strictEqual(phyCh.ch5.length, 3);
assert.strictEqual(phyCh.ch5[1].dfs, true);
assert.strictEqual(phyCh.ch5[2].disabled, true);

var tcp = inspect.parseProcNetTcp([
    '  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode',
    '   0: 017EA8C0:1388 027EA8C0:C001 01 00000000:00000000 00:00000000 00000000 13002        0 12345',
    '   1: 0100007F:1F90 0100007F:9999 01 00000000:00000000 00:00000000 00000000 13006        0 12346'
].join('\n'));
assert.strictEqual(!!tcp[13002], true, 'CarPlay UID 13002 should be detected');
assert.strictEqual(!!tcp[13006], false, 'Loopback connection should be ignored');

console.log('test_inspect: PASSED');
