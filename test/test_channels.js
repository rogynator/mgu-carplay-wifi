'use strict';

var assert = require('assert');
var channels = require('../native/carplay-wifi-daemon/channels.js');

assert.strictEqual(channels.channelByNumber(149).freq, 5745);
assert.strictEqual(channels.channelByNumber(149).regClass, 124);
assert.strictEqual(channels.channelByNumber(36).regClass, 115);
assert.strictEqual(channels.channelByNumber(6).freq, 2437);
assert.strictEqual(channels.channelByNumber(6).regClass, 81);

assert.strictEqual(channels.bandOfFreq(5745), '5ghz');
assert.strictEqual(channels.bandOfFreq(2437), '2.4ghz');
assert.strictEqual(channels.bandOfFreq(900), 'unknown');

assert.strictEqual(channels.isValidSelection('5ghz', 149), true);
assert.strictEqual(channels.isValidSelection('5ghz', 6), false);
assert.strictEqual(channels.isValidSelection('2.4ghz', 6), true);
assert.strictEqual(channels.isValidSelection('2.4ghz', 36), false);
assert.strictEqual(channels.isValidSelection('auto', 0), true);

assert.strictEqual(channels.buildDisallowFreqRanges('auto', 0), '');
assert.strictEqual(channels.buildDisallowFreqRanges('5ghz', 0), '2412-2484');
assert.strictEqual(channels.buildDisallowFreqRanges('2.4ghz', 0), '4900-5895');
assert.strictEqual(channels.buildDisallowFreqRanges('5ghz', 165), '2412-5820');
assert.strictEqual(channels.buildDisallowFreqRanges('5ghz', 149), '2412-5740,5750-5825');

console.log('test_channels: PASSED');
